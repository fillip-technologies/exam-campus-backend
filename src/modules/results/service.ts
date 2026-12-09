import type { Prisma } from '../../generated/prisma/client.js'
import type { Db } from '../../lib/db.js'
import { round2, scoreAttemptQuestions } from './evaluation.js'
import { getTestLeaderboard } from './ranking.js'

export function isPolicyReleased(policy: string, releaseAt: Date | null, status: string, publishedAt: Date | null) {
  if (status === 'RESULT_PUBLISHED' || publishedAt != null) return true
  if (policy === 'IMMEDIATE') return status === 'EVALUATED' || status === 'EVALUATING' || status === 'SUBMITTED' || status === 'AUTO_SUBMITTED'
  if (policy === 'SCHEDULED') return Boolean(releaseAt && releaseAt <= new Date())
  return false
}

export async function getScorecard(db: Db, userId: string, attemptId: string) {
  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    include: {
      user: { select: { name: true } },
      test: {
        select: {
          id: true,
          title: true,
          kind: true,
          totalMarks: true,
          resultPolicy: true,
          resultReleaseAt: true,
          solutionPolicy: true,
          solutionReleaseAt: true,
          rankingPolicy: true,
          exam: { select: { name: true, slug: true } },
        },
      },
      sections: { orderBy: { sort: 'asc' } },
      questions: { orderBy: { order: 'asc' } },
      answers: true,
    },
  })

  if (!attempt || attempt.userId !== userId) return { status: 404 as const, message: 'Attempt not found' }
  if (attempt.status === 'IN_PROGRESS') return { status: 409 as const, message: 'Submit your examination before viewing results.' }

  const released = isPolicyReleased(attempt.test.resultPolicy, attempt.test.resultReleaseAt, attempt.status, attempt.resultPublishedAt)
  if (!released) {
    return {
      status: 200 as const,
      data: {
        released: false,
        status: attempt.status,
        releaseAt: attempt.test.resultReleaseAt?.toISOString() ?? null,
        message:
          attempt.status === 'EVALUATING'
            ? 'Your descriptive responses are pending manual evaluation.'
            : 'Results will be published according to the scheduled release policy.',
        test: { id: attempt.test.id, title: attempt.test.title, exam: attempt.test.exam },
      },
    }
  }

  const ansMap = new Map(attempt.answers.map((a) => [a.questionId, a]))
  const sectionMap = new Map(attempt.sections.map((s) => [s.sectionKey, s.title]))

  const bySubject: Record<string, { name: string; total: number; correct: number; incorrect: number; unattempted: number; score: number; maxMarks: number; timeSec: number }> = {}
  const bySection: Record<string, { name: string; total: number; correct: number; incorrect: number; unattempted: number; score: number; maxMarks: number; timeSec: number }> = {}

  for (const aq of attempt.questions) {
    const snap = (aq.questionSnapshot ?? {}) as { subjectName?: string | null }
    const ans = ansMap.get(aq.questionId)
    const awarded = Number(ans?.marksAwarded ?? 0)
    const maxM = Number(aq.marks)
    const timeSec = ans?.timeSpentSec ?? 0

    const subName = snap.subjectName || 'General'
    bySubject[subName] ??= { name: subName, total: 0, correct: 0, incorrect: 0, unattempted: 0, score: 0, maxMarks: 0, timeSec: 0 }
    const subBucket = bySubject[subName]!
    subBucket.total++
    subBucket.maxMarks = round2(subBucket.maxMarks + maxM)
    subBucket.score = round2(subBucket.score + awarded)
    subBucket.timeSec += timeSec
    if (ans?.isCorrect === true) subBucket.correct++
    else if (ans?.isCorrect === false) subBucket.incorrect++
    else subBucket.unattempted++

    const secName = (aq.sectionKey && sectionMap.get(aq.sectionKey)) || 'Main Section'
    bySection[secName] ??= { name: secName, total: 0, correct: 0, incorrect: 0, unattempted: 0, score: 0, maxMarks: 0, timeSec: 0 }
    const secBucket = bySection[secName]!
    secBucket.total++
    secBucket.maxMarks = round2(secBucket.maxMarks + maxM)
    secBucket.score = round2(secBucket.score + awarded)
    secBucket.timeSec += timeSec
    if (ans?.isCorrect === true) secBucket.correct++
    else if (ans?.isCorrect === false) secBucket.incorrect++
    else secBucket.unattempted++
  }

  const leaderboard = attempt.test.rankingPolicy !== 'NONE' ? await getTestLeaderboard(db, attempt.test.id, userId) : null
  const solutionsAvailable = isPolicyReleased(attempt.test.solutionPolicy, attempt.test.solutionReleaseAt, attempt.status, attempt.resultPublishedAt)
  const summary = (attempt.summary ?? {}) as Record<string, unknown>

  return {
    status: 200 as const,
    data: {
      released: true,
      solutionsAvailable,
      attemptId: attempt.id,
      status: attempt.status,
      candidateName: attempt.user.name,
      startedAt: attempt.startedAt.toISOString(),
      submittedAt: attempt.submittedAt?.toISOString() ?? null,
      test: { id: attempt.test.id, title: attempt.test.title, kind: attempt.test.kind, exam: attempt.test.exam },
      summary: {
        ...summary,
        score: Number(attempt.correctedScore ?? attempt.score ?? 0),
        rawScore: Number(attempt.rawScore ?? attempt.score ?? 0),
        maxScore: Number(attempt.maxScore ?? attempt.test.totalMarks),
        rank: leaderboard?.viewerRank?.rank ?? attempt.rank ?? null,
        percentile: leaderboard?.viewerRank?.percentile ?? (attempt.percentile != null ? Number(attempt.percentile) : null),
        totalCandidates: leaderboard?.totalCandidates ?? null,
      },
      sections: Object.values(bySection),
      subjects: Object.values(bySubject),
    },
  }
}

export async function getDetailedSolutions(db: Db, userId: string, attemptId: string) {
  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    include: {
      test: { select: { id: true, title: true, solutionPolicy: true, solutionReleaseAt: true } },
      questions: { orderBy: { order: 'asc' } },
      answers: true,
    },
  })
  if (!attempt || attempt.userId !== userId) return { status: 404 as const, message: 'Attempt not found' }
  if (attempt.status === 'IN_PROGRESS') return { status: 409 as const, message: 'Solutions are unavailable while attempt is in progress.' }

  const allowed = isPolicyReleased(attempt.test.solutionPolicy, attempt.test.solutionReleaseAt, attempt.status, attempt.resultPublishedAt)
  if (!allowed) {
    return { status: 403 as const, message: 'Solutions have not been released yet.' }
  }

  const bookmarks = await db.questionBookmark.findMany({
    where: { userId, questionId: { in: attempt.questions.map((q) => q.questionId) } },
    select: { questionId: true },
  })
  const bmSet = new Set(bookmarks.map((b) => b.questionId))
  const ansMap = new Map(attempt.answers.map((a) => [a.questionId, a]))

  return {
    status: 200 as const,
    data: {
      attemptId: attempt.id,
      test: { id: attempt.test.id, title: attempt.test.title },
      items: attempt.questions.map((aq) => {
        const snap = (aq.questionSnapshot ?? {}) as Record<string, unknown>
        const key = (aq.answerKeySnapshot ?? {}) as Record<string, unknown>
        const ans = ansMap.get(aq.questionId)
        return {
          order: aq.order,
          questionId: aq.questionId,
          type: snap.type,
          body: snap.body,
          passage: snap.passage ?? null,
          options: snap.options ?? [],
          subjectName: snap.subjectName ?? null,
          topicName: snap.topicName ?? null,
          marks: Number(aq.marks),
          negativeMarks: Number(aq.negativeMarks),
          selected: ans?.selected ?? null,
          visitState: ans?.visitState ?? 'NOT_VISITED',
          markedReview: ans?.markedReview ?? false,
          timeSpentSec: ans?.timeSpentSec ?? 0,
          marksAwarded: ans?.marksAwarded != null ? Number(ans.marksAwarded) : 0,
          isCorrect: ans?.isCorrect ?? null,
          correctOptionIds: key.correctOptionIds ?? [],
          numericAnswer: key.numericAnswer ?? null,
          numericMin: key.numericMin ?? null,
          numericMax: key.numericMax ?? null,
          acceptedAnswers: key.acceptedAnswers ?? null,
          answerKey: key.answerKey ?? null,
          explanation: key.explanation ?? null,
          bookmarked: bmSet.has(aq.questionId),
        }
      }),
    },
  }
}

export async function getAttemptAnalytics(db: Db, userId: string, attemptId: string) {
  const scorecard = await getScorecard(db, userId, attemptId)
  if (scorecard.status !== 200) return scorecard
  if (!scorecard.data.released) return scorecard

  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    include: { questions: true, answers: true },
  })
  if (!attempt) return { status: 404 as const, message: 'Attempt not found' }

  const ansMap = new Map(attempt.answers.map((a) => [a.questionId, a]))
  const byTopic: Record<string, { topic: string; subject: string; total: number; correct: number; incorrect: number; accuracy: number; timeSec: number }> = {}

  let correctTime = 0
  let correctCount = 0
  let incorrectTime = 0
  let incorrectCount = 0

  for (const aq of attempt.questions) {
    const snap = (aq.questionSnapshot ?? {}) as { topicName?: string | null; subjectName?: string | null }
    const ans = ansMap.get(aq.questionId)
    const tName = snap.topicName || snap.subjectName || 'General'
    const sName = snap.subjectName || 'General'
    const time = ans?.timeSpentSec ?? 0

    byTopic[tName] ??= { topic: tName, subject: sName, total: 0, correct: 0, incorrect: 0, accuracy: 0, timeSec: 0 }
    byTopic[tName]!.total++
    byTopic[tName]!.timeSec += time

    if (ans?.isCorrect === true) {
      byTopic[tName]!.correct++
      correctTime += time
      correctCount++
    } else if (ans?.isCorrect === false) {
      byTopic[tName]!.incorrect++
      incorrectTime += time
      incorrectCount++
    }
  }

  const topics = Object.values(byTopic).map((t) => {
    const attempted = t.correct + t.incorrect
    return { ...t, accuracy: attempted > 0 ? round2((t.correct / attempted) * 100) : 0 }
  })

  const peerStats = await db.attempt.aggregate({
    where: { testId: attempt.testId, status: { in: ['EVALUATED', 'RESULT_PUBLISHED'] }, score: { not: null } },
    _avg: { score: true },
    _max: { score: true },
  })

  return {
    status: 200 as const,
    data: {
      scorecard: scorecard.data,
      topics,
      strongTopics: topics.filter((t) => t.accuracy >= 70).sort((a, b) => b.accuracy - a.accuracy),
      weakTopics: topics.filter((t) => t.correct + t.incorrect > 0 && t.accuracy < 60).sort((a, b) => a.accuracy - b.accuracy),
      timeAnalysis: {
        avgCorrectSec: correctCount > 0 ? round2(correctTime / correctCount) : 0,
        avgIncorrectSec: incorrectCount > 0 ? round2(incorrectTime / incorrectCount) : 0,
      },
      peerComparison: {
        peerAverageScore: peerStats._avg.score != null ? round2(Number(peerStats._avg.score)) : 0,
        topperScore: peerStats._max.score != null ? round2(Number(peerStats._max.score)) : 0,
      },
    },
  }
}

/** Publishes all evaluated attempts for a test (used when resultPolicy is MANUAL). */
export async function publishTestResults(db: Db, testId: string) {
  const test = await db.test.findUnique({ where: { id: testId }, select: { id: true } })
  if (!test) return null
  const now = new Date()
  const updated = await db.attempt.updateMany({
    where: { testId, status: { in: ['EVALUATED', 'SUBMITTED', 'AUTO_SUBMITTED'] } },
    data: { status: 'RESULT_PUBLISHED', resultPublishedAt: now, evaluatedAt: now },
  })
  return { testId, publishedCount: updated.count, publishedAt: now.toISOString() }
}

/**
 * Re-evaluates a finalized attempt (e.g. after marking a question cancelled/grace or fixing its key)
 * while preserving rawScore and storing audited correctedScore.
 */
export async function reEvaluateAttempt(
  db: Db,
  attemptId: string,
  overrides?: { cancelledQuestionIds?: string[]; graceMarksByQuestion?: Record<string, number> },
) {
  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    include: {
      test: { select: { totalMarks: true } },
      questions: { orderBy: { order: 'asc' } },
      answers: true,
    },
  })
  if (!attempt) return { status: 404 as const, message: 'Attempt not found' }
  if (attempt.status === 'IN_PROGRESS') return { status: 409 as const, message: 'Cannot re-evaluate an IN_PROGRESS attempt' }

  const cancelledSet = new Set(overrides?.cancelledQuestionIds ?? [])
  const graceMap = overrides?.graceMarksByQuestion ?? {}

  const questionsWithOverrides = attempt.questions.map((aq) => {
    const keySnap = { ...((aq.answerKeySnapshot ?? {}) as Record<string, unknown>) }
    if (cancelledSet.has(aq.questionId)) keySnap.isCancelled = true
    if (graceMap[aq.questionId] != null) keySnap.graceMarks = graceMap[aq.questionId]
    return { ...aq, answerKeySnapshot: keySnap }
  })

  const maxScore = attempt.maxScore != null ? Number(attempt.maxScore) : attempt.test.totalMarks
  const evalOut = scoreAttemptQuestions(questionsWithOverrides, attempt.answers, maxScore)
  const prevSummary = ((attempt.summary ?? {}) as Record<string, unknown>)
  const summary = {
    ...prevSummary,
    totalQuestions: attempt.questions.length,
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
    reEvaluatedAt: new Date().toISOString(),
  }

  const updated = await db.$transaction(async (tx) => {
    for (const r of evalOut.perQuestionResults) {
      await tx.attemptAnswer.updateMany({
        where: { attemptId, questionId: r.questionId },
        data: { marksAwarded: r.awarded, isCorrect: r.isCorrect },
      })
    }
    for (const q of questionsWithOverrides) {
      if (cancelledSet.has(q.questionId) || graceMap[q.questionId] != null) {
        await tx.attemptQuestion.update({
          where: { id: q.id },
          data: { answerKeySnapshot: q.answerKeySnapshot as Prisma.InputJsonValue },
        })
      }
    }
    return tx.attempt.update({
      where: { id: attemptId },
      data: {
        score: evalOut.totalScore,
        rawScore: attempt.rawScore ?? attempt.score ?? evalOut.totalScore,
        correctedScore: evalOut.totalScore,
        evaluatedAt: new Date(),
        summary: summary as Prisma.InputJsonValue,
      },
    })
  })

  return { status: 200 as const, data: updated }
}
