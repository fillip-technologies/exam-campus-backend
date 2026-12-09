import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { getTestLeaderboard } from './ranking.js'
import { getAttemptAnalytics, getDetailedSolutions, getScorecard, publishTestResults, reEvaluateAttempt } from './service.js'

const attemptParams = z.object({ attemptId: z.string().min(1).max(64) })

export const resultsRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', app.authenticate)

  app.get('/:attemptId', async (req, reply) => {
    const { attemptId } = attemptParams.parse(req.params)
    const res = await getScorecard(app.db, req.auth!.id, attemptId)
    if (res.status !== 200) return reply.code(res.status).send({ statusCode: res.status, error: 'Error', message: res.message })
    return res.data
  })

  app.get('/:attemptId/solutions', async (req, reply) => {
    const { attemptId } = attemptParams.parse(req.params)
    const res = await getDetailedSolutions(app.db, req.auth!.id, attemptId)
    if (res.status !== 200) return reply.code(res.status).send({ statusCode: res.status, error: 'Error', message: res.message })
    return res.data
  })

  app.get('/:attemptId/analytics', async (req, reply) => {
    const { attemptId } = attemptParams.parse(req.params)
    const res = await getAttemptAnalytics(app.db, req.auth!.id, attemptId)
    if (res.status !== 200) return reply.code(res.status).send({ statusCode: res.status, error: 'Error', message: res.message })
    return res.data
  })

  app.post('/:attemptId/questions/:questionId/bookmark', async (req, reply) => {
    const { attemptId, questionId } = z.object({ attemptId: z.string(), questionId: z.string() }).parse(req.params)
    const attempt = await app.db.attempt.findUnique({ where: { id: attemptId }, select: { userId: true } })
    if (!attempt || attempt.userId !== req.auth!.id) return reply.notFound('Attempt not found')

    const existing = await app.db.questionBookmark.findUnique({ where: { userId_questionId: { userId: req.auth!.id, questionId } } })
    if (existing) {
      await app.db.questionBookmark.delete({ where: { id: existing.id } })
      return { bookmarked: false }
    }
    await app.db.questionBookmark.create({ data: { userId: req.auth!.id, questionId } })
    return { bookmarked: true }
  })

  app.post('/:attemptId/questions/:questionId/report', async (req, reply) => {
    const { attemptId, questionId } = z.object({ attemptId: z.string(), questionId: z.string() }).parse(req.params)
    const body = z.object({ reason: z.string().trim().min(2).max(191), details: z.string().trim().max(2000).optional() }).parse(req.body)
    const attempt = await app.db.attempt.findUnique({ where: { id: attemptId }, select: { userId: true } })
    if (!attempt || attempt.userId !== req.auth!.id) return reply.notFound('Attempt not found')

    const created = await app.db.questionReport.create({
      data: { userId: req.auth!.id, questionId, attemptId, reason: body.reason, details: body.details ?? null },
    })
    return reply.code(201).send(created)
  })

  app.get('/tests/:testId/leaderboard', async (req) => {
    const { testId } = z.object({ testId: z.string().min(1) }).parse(req.params)
    return getTestLeaderboard(app.db, testId, req.auth!.id)
  })
}

export const adminResultsRoutes: FastifyPluginAsync = async (app) => {
  app.post('/tests/:id/publish-results', { preHandler: app.requireRole('EDITOR') }, async (req, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const out = await publishTestResults(app.db, id)
    if (!out) return reply.notFound('Test not found')
    await app.audit(req, { action: 'test.publishResults', entityType: 'test', entityId: id, diff: out })
    return out
  })

  app.post('/attempts/:attemptId/re-evaluate', { preHandler: app.requireRole('ADMIN') }, async (req, reply) => {
    const { attemptId } = attemptParams.parse(req.params)
    const body = z
      .object({
        cancelledQuestionIds: z.array(z.string()).optional(),
        graceMarksByQuestion: z.record(z.string(), z.number().min(0).max(1000)).optional(),
      })
      .optional()
      .parse(req.body)
    const res = await reEvaluateAttempt(app.db, attemptId, body)
    if (res.status !== 200) return reply.code(res.status).send({ statusCode: res.status, error: 'Error', message: res.message })
    await app.audit(req, {
      action: 'attempt.reEvaluate',
      entityType: 'attempt',
      entityId: attemptId,
      diff: { correctedScore: Number(res.data.correctedScore ?? res.data.score ?? 0), ...(body ?? {}) },
    })
    return res.data
  })
}
