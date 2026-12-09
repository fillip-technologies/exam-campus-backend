import type { Prisma } from '../../generated/prisma/client.js'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { InputError } from '../admin/crud.js'
import { createNotification } from '../notifications/service.js'
import { round2, sumMarks } from './evaluation.js'
import { rankCandidates } from './ranking.js'

/**
 * Computes combined attempt score across objective + manual evaluations inside a clean pure helper.
 */
export function computeCombinedAttemptScore(marksList: number[], maxScore: number) {
  const totalScore = sumMarks(marksList)
  const percentage = maxScore > 0 ? round2((totalScore / maxScore) * 100) : 0
  return { totalScore, percentage }
}

/**
 * Admin Manual Descriptive Evaluation & Rank Calculation endpoints (/api/v1/admin/*).
 */
export const manualEvalRoutes: FastifyPluginAsync = async (app) => {
  app.get('/evaluations/pending', async (req) => {
    const q = z
      .object({
        status: z.enum(['PENDING', 'IN_REVIEW', 'EVALUATED', 'RE_EVALUATED', 'ALL']).default('PENDING'),
        testId: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(40),
      })
      .parse(req.query)

    const where: Prisma.ManualEvaluationWhereInput = {
      ...(q.status !== 'ALL' ? { status: q.status } : {}),
      ...(q.testId ? { attempt: { testId: q.testId } } : {}),
    }

    const [items, total] = await Promise.all([
      app.db.manualEvaluation.findMany({
        where,
        orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          attempt: {
            select: {
              id: true,
              status: true,
              submittedAt: true,
              user: { select: { id: true, name: true, email: true, mobile: true } },
              test: { select: { id: true, title: true, exam: { select: { name: true } } } },
              answers: true,
            },
          },
          question: {
            select: {
              id: true,
              body: true,
              rubric: true,
              explanation: true,
              subjectRef: { select: { name: true } },
            },
          },
          evaluator: { select: { id: true, name: true } },
        },
      }),
      app.db.manualEvaluation.count({ where }),
    ])

    return {
      total,
      page: q.page,
      pageSize: q.pageSize,
      items: items.map((ev) => {
        const ans = ev.attempt.answers.find((a) => a.questionId === ev.questionId)
        return {
          id: ev.id,
          attemptId: ev.attemptId,
          questionId: ev.questionId,
          status: ev.status,
          maxMarks: Number(ev.maxMarks),
          marksAwarded: ev.marksAwarded != null ? Number(ev.marksAwarded) : null,
          remarks: ev.remarks,
          evaluatedAt: ev.evaluatedAt?.toISOString() ?? null,
          evaluator: ev.evaluator,
          candidate: ev.attempt.user,
          test: ev.attempt.test,
          submittedAt: ev.attempt.submittedAt?.toISOString() ?? null,
          responseText: ans?.selected ?? '',
          question: ev.question,
        }
      }),
    }
  })

  app.post('/evaluations/:attemptId/:questionId', { preHandler: app.requireRole('EDITOR') }, async (req, reply) => {
    const { attemptId, questionId } = z.object({ attemptId: z.string().min(1), questionId: z.string().min(1) }).parse(req.params)
    const body = z
      .object({
        marksAwarded: z.coerce.number().min(0).max(1000),
        remarks: z.string().trim().max(2000).optional(),
      })
      .parse(req.body)

    const result = await app.db.$transaction(async (tx) => {
      const ev = await tx.manualEvaluation.findUnique({
        where: { attemptId_questionId: { attemptId, questionId } },
      })
      if (!ev) throw new InputError('Manual evaluation item not found')
      const maxM = Number(ev.maxMarks)
      if (body.marksAwarded > maxM) {
        throw new InputError(`Marks awarded (${body.marksAwarded}) cannot exceed maxMarks (${maxM})`)
      }

      const nextStatus = ev.status === 'EVALUATED' || ev.status === 'RE_EVALUATED' ? 'RE_EVALUATED' : 'EVALUATED'
      const awarded = round2(body.marksAwarded)

      await tx.manualEvaluation.update({
        where: { id: ev.id },
        data: {
          marksAwarded: awarded,
          remarks: body.remarks ?? null,
          evaluatorId: req.auth!.id,
          status: nextStatus,
          evaluatedAt: new Date(),
        },
      })

      await tx.attemptAnswer.updateMany({
        where: { attemptId, questionId },
        data: { marksAwarded: awarded, isCorrect: awarded > 0 },
      })

      const [pendingCount, attempt] = await Promise.all([
        tx.manualEvaluation.count({ where: { attemptId, status: { in: ['PENDING', 'IN_REVIEW'] } } }),
        tx.attempt.findUniqueOrThrow({
          where: { id: attemptId },
          include: {
            test: { select: { title: true, totalMarks: true, resultPolicy: true } },
            answers: true,
          },
        }),
      ])

      const allMarks = attempt.answers.map((a) => Number(a.marksAwarded ?? 0))
      const maxScore = attempt.maxScore != null ? Number(attempt.maxScore) : attempt.test.totalMarks
      const { totalScore, percentage } = computeCombinedAttemptScore(allMarks, maxScore)
      const prevSummary = (attempt.summary ?? {}) as Record<string, unknown>
      const now = new Date()

      const finalStatus =
        pendingCount > 0 ? 'EVALUATING' : attempt.test.resultPolicy === 'IMMEDIATE' ? 'RESULT_PUBLISHED' : 'EVALUATED'

      const updatedAttempt = await tx.attempt.update({
        where: { id: attemptId },
        data: {
          score: totalScore,
          correctedScore: totalScore,
          status: finalStatus,
          ...(pendingCount === 0 ? { evaluatedAt: now } : {}),
          ...(finalStatus === 'RESULT_PUBLISHED' ? { resultPublishedAt: attempt.resultPublishedAt ?? now } : {}),
          summary: {
            ...prevSummary,
            totalScore,
            percentage,
            pendingManual: pendingCount,
          } as Prisma.InputJsonValue,
        },
      })

      return { updatedAttempt, pendingCount, testTitle: attempt.test.title, userId: attempt.userId }
    })

    if (result.pendingCount === 0) {
      await createNotification(app.db, {
        userId: result.userId,
        type: 'RESULT_EVALUATED',
        title: `Result Evaluated: ${result.testTitle}`,
        body: `Your descriptive responses have been graded. Final Score: ${Number(result.updatedAttempt.score ?? 0)}.`,
        linkUrl: `/results/${attemptId}`,
      })
    }

    await app.audit(req, {
      action: 'evaluation.grade',
      entityType: 'attempt',
      entityId: attemptId,
      diff: { questionId, marksAwarded: body.marksAwarded, pendingRemaining: result.pendingCount },
    })

    return reply.send({
      ok: true,
      attemptId,
      questionId,
      score: Number(result.updatedAttempt.score ?? 0),
      status: result.updatedAttempt.status,
      pendingRemaining: result.pendingCount,
    })
  })

  app.post('/tests/:id/compute-ranks', { preHandler: app.requireRole('EDITOR') }, async (req, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const test = await app.db.test.findUnique({
      where: { id },
      select: { id: true, title: true, activeVersionId: true, rankingPolicy: true },
    })
    if (!test) return reply.notFound('Test not found')

    const attempts = await app.db.attempt.findMany({
      where: {
        testId: id,
        ...(test.activeVersionId ? { testVersionId: test.activeVersionId } : {}),
        status: { in: ['EVALUATED', 'RESULT_PUBLISHED'] },
        submittedAt: { not: null },
        score: { not: null },
      },
      orderBy: { startedAt: 'asc' },
    })

    const byUser = new Map<string, (typeof attempts)[number]>()
    for (const a of attempts) {
      const prev = byUser.get(a.userId)
      if (!prev || (test.rankingPolicy === 'BEST_ATTEMPT' && Number(a.score) > Number(prev.score))) {
        byUser.set(a.userId, a)
      }
    }

    const ranked = rankCandidates(
      [...byUser.values()].map((a) => {
        const sum = (a.summary ?? {}) as { accuracy?: number; totalTimeSec?: number }
        return {
          attemptId: a.id,
          userId: a.userId,
          score: Number(a.correctedScore ?? a.score ?? 0),
          accuracy: Number(sum.accuracy ?? 0),
          totalTimeSec: Number(sum.totalTimeSec ?? 0),
          submittedAt: a.submittedAt!,
        }
      }),
    )

    await app.db.$transaction(
      ranked.map((r) =>
        app.db.attempt.update({
          where: { id: r.attemptId },
          data: { rank: r.rank, percentile: r.percentile },
        }),
      ),
    )

    await app.audit(req, { action: 'test.computeRanks', entityType: 'test', entityId: id, diff: { rankedCount: ranked.length } })
    return { ok: true, rankedCount: ranked.length }
  })
}
