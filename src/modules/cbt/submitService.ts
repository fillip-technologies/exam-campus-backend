import type { Prisma } from '../../generated/prisma/client.js'
import type { Db } from '../../lib/db.js'
import { scoreAttemptQuestions } from '../results/evaluation.js'

export { evaluateAnswer as evaluateObjectiveAnswer } from '../results/evaluation.js'

/**
 * Atomically submits and evaluates an IN_PROGRESS attempt (safe against double-submit & auto-submit races).
 */
export async function finalizeAttempt(
  db: Db,
  attemptId: string,
  { userId, isAuto = false }: { userId?: string; isAuto?: boolean } = {},
) {
  const existing = await db.attempt.findUnique({
    where: { id: attemptId },
    include: {
      test: { select: { resultPolicy: true, totalMarks: true } },
      questions: { orderBy: { order: 'asc' } },
      answers: true,
    },
  })

  if (!existing || (userId && existing.userId !== userId)) {
    return { ok: false as const, status: 404 as const, message: 'Attempt not found' }
  }
  if (existing.status !== 'IN_PROGRESS') {
    return { ok: true as const, alreadyFinalized: true, attempt: existing }
  }

  const maxScore = existing.maxScore != null ? Number(existing.maxScore) : existing.test.totalMarks
  const evalOut = scoreAttemptQuestions(existing.questions, existing.answers, maxScore)

  const finalStatus =
    evalOut.pendingManualCount > 0
      ? 'EVALUATING'
      : existing.test.resultPolicy === 'IMMEDIATE'
        ? 'RESULT_PUBLISHED'
        : 'EVALUATED'

  const submittedAt = new Date()
  const summary = {
    totalQuestions: existing.questions.length,
    attempted: evalOut.attemptedCount,
    correct: evalOut.correctCount,
    partial: evalOut.partialCount,
    incorrect: evalOut.incorrectCount,
    unattempted: evalOut.unattemptedCount,
    pendingManual: evalOut.pendingManualCount,
    positiveMarks: evalOut.positiveMarks,
    negativeMarks: evalOut.negativeMarks,
    totalScore: evalOut.totalScore,
    maxScore,
    percentage: evalOut.percentage,
    accuracy: evalOut.accuracy,
    totalTimeSec: evalOut.totalTimeSec,
    typingStats: evalOut.typingStats,
    avgTypingWpm: evalOut.avgTypingWpm,
    submittedMode: isAuto ? 'AUTO_SUBMITTED' : 'SUBMITTED',
  }

  const updated = await db.$transaction(async (tx) => {
    const lock = await tx.attempt.updateMany({
      where: { id: attemptId, status: 'IN_PROGRESS' },
      data: {
        status: finalStatus,
        submittedAt,
        evaluatedAt: evalOut.pendingManualCount === 0 ? submittedAt : null,
        resultPublishedAt: finalStatus === 'RESULT_PUBLISHED' ? submittedAt : null,
        score: evalOut.totalScore,
        rawScore: evalOut.totalScore,
        maxScore,
        summary: summary as Prisma.InputJsonValue,
      },
    })
    if (lock.count === 0) return null

    for (const r of evalOut.perQuestionResults) {
      await tx.attemptAnswer.updateMany({
        where: { attemptId, questionId: r.questionId },
        data: { marksAwarded: r.awarded, isCorrect: r.isCorrect },
      })
    }

    if (evalOut.pendingManualCount > 0) {
      const manualQs = existing.questions.filter((aq) => ((aq.questionSnapshot as { type?: string })?.type ?? '') === 'DESCRIPTIVE')
      for (const mq of manualQs) {
        await tx.manualEvaluation.upsert({
          where: { attemptId_questionId: { attemptId, questionId: mq.questionId } },
          create: { attemptId, questionId: mq.questionId, maxMarks: mq.marks, status: 'PENDING' },
          update: {},
        })
      }
    }

    await tx.attemptSection.updateMany({ where: { attemptId, submittedAt: null }, data: { submittedAt, isLocked: true } })
    return tx.attempt.findUnique({ where: { id: attemptId } })
  })

  if (!updated) {
    const latest = await db.attempt.findUnique({ where: { id: attemptId } })
    return { ok: true as const, alreadyFinalized: true, attempt: latest }
  }
  return { ok: true as const, alreadyFinalized: false, attempt: updated }
}
