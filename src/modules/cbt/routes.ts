import type { Prisma } from '../../generated/prisma/client.js'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { autosaveAnswerInput, languageCode } from '../../shared/cbtSchemas.js'
import { saveAttemptAnswer, submitAttemptSection } from './answerService.js'
import { getAttemptPayload, getTestInstructions, startOrResumeAttempt } from './attemptService.js'
import { finalizeAttempt } from './submitService.js'

const testIdParams = z.object({ testId: z.string().min(1).max(64) })
const attemptIdParams = z.object({ attemptId: z.string().min(1).max(64) })

/**
 * Reusable CBT Examination Engine routes under /api/v1/cbt/*.
 * Every endpoint requires authentication, verifies entitlement / attempt ownership,
 * and never exposes answer keys.
 */
export const cbtRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', app.authenticate)

  app.get('/tests/:testId/instructions', async (req, reply) => {
    const { testId } = testIdParams.parse(req.params)
    const res = await getTestInstructions(app.db, req.auth!.id, testId)
    if (res.status !== 200) return reply.code(res.status).send({ statusCode: res.status, error: 'Not Found', message: res.message })
    return res.data
  })

  app.post('/tests/:testId/start', async (req, reply) => {
    const { testId } = testIdParams.parse(req.params)
    const body = z.object({ language: languageCode.optional(), acknowledged: z.literal(true) }).parse(req.body ?? {})
    const res = await startOrResumeAttempt(app.db, req.auth!.id, testId, { language: body.language })
    if (!res.ok) return reply.code(res.status).send({ statusCode: res.status, error: res.status === 403 ? 'Forbidden' : 'Not Found', message: res.message })
    return { attemptId: res.attemptId, resumed: res.resumed }
  })

  app.get('/attempts/:attemptId', async (req, reply) => {
    const { attemptId } = attemptIdParams.parse(req.params)
    const res = await getAttemptPayload(app.db, req.auth!.id, attemptId)
    if (res.status !== 200) return reply.code(res.status).send({ statusCode: res.status, error: 'Not Found', message: res.message })
    if (res.data.attempt.expired || (res.data.attempt.status === 'IN_PROGRESS' && res.data.attempt.violationCount >= 3)) {
      await finalizeAttempt(app.db, attemptId, { userId: req.auth!.id, isAuto: true })
      const refreshed = await getAttemptPayload(app.db, req.auth!.id, attemptId)
      return refreshed.status === 200 ? refreshed.data : res.data
    }
    return res.data
  })

  app.put('/attempts/:attemptId/answers/:questionId', async (req, reply) => {
    const { attemptId, questionId } = z.object({ attemptId: z.string(), questionId: z.string() }).parse(req.params)
    const input = autosaveAnswerInput.parse(req.body)
    const res = await saveAttemptAnswer(app.db, req.auth!.id, attemptId, questionId, input)
    if (!res.ok) {
      if (res.code === 'ATTEMPT_EXPIRED') await finalizeAttempt(app.db, attemptId, { userId: req.auth!.id, isAuto: true })
      return reply.code(res.status).send({ statusCode: res.status, error: res.code ?? 'Conflict', message: res.message })
    }
    return { ok: true, stale: res.stale, revision: res.answer.revision, visitState: res.answer.visitState }
  })

  app.post('/attempts/:attemptId/answers/batch', async (req, reply) => {
    const { attemptId } = attemptIdParams.parse(req.params)
    const body = z
      .object({
        items: z.array(autosaveAnswerInput.extend({ questionId: z.string().min(1) })).max(500),
      })
      .parse(req.body)

    const results = []
    for (const item of body.items) {
      const r = await saveAttemptAnswer(app.db, req.auth!.id, attemptId, item.questionId, item)
      if (!r.ok) {
        if (r.code === 'ATTEMPT_EXPIRED') await finalizeAttempt(app.db, attemptId, { userId: req.auth!.id, isAuto: true })
        return reply.code(r.status).send({ statusCode: r.status, error: r.code ?? 'Conflict', message: r.message })
      }
      results.push({ questionId: item.questionId, stale: r.stale, revision: r.answer.revision })
    }
    return { ok: true, synced: results }
  })

  app.post('/attempts/:attemptId/submit-section', async (req, reply) => {
    const { attemptId } = attemptIdParams.parse(req.params)
    const { sectionKey } = z.object({ sectionKey: z.string().min(1) }).parse(req.body)
    const res = await submitAttemptSection(app.db, req.auth!.id, attemptId, sectionKey)
    if (!res.ok) return reply.code(res.status).send({ statusCode: res.status, error: 'Conflict', message: res.message })
    return res
  })

  app.get('/attempts/:attemptId/summary', async (req, reply) => {
    const { attemptId } = attemptIdParams.parse(req.params)
    const res = await getAttemptPayload(app.db, req.auth!.id, attemptId)
    if (res.status !== 200) return reply.code(res.status).send({ statusCode: res.status, error: 'Not Found', message: res.message })

    const ansMap = new Map(res.data.answers.map((a) => [a.questionId, a]))
    const counts = { NOT_VISITED: 0, NOT_ANSWERED: 0, ANSWERED: 0, MARKED_REVIEW: 0, ANSWERED_MARKED: 0 }
    for (const q of res.data.questions) {
      const st = ansMap.get(q.questionId)?.visitState ?? 'NOT_VISITED'
      counts[st] = (counts[st] ?? 0) + 1
    }
    return {
      totalQuestions: res.data.questions.length,
      counts,
      remainingSeconds: res.data.attempt.expiresAt
        ? Math.max(0, Math.floor((new Date(res.data.attempt.expiresAt).getTime() - Date.now()) / 1000))
        : null,
    }
  })

  app.post('/attempts/:attemptId/submit', async (req, reply) => {
    const { attemptId } = attemptIdParams.parse(req.params)
    const { isAuto } = z.object({ isAuto: z.boolean().default(false) }).parse(req.body ?? {})
    const res = await finalizeAttempt(app.db, attemptId, { userId: req.auth!.id, isAuto })
    if (!res.ok) return reply.code(res.status).send({ statusCode: res.status, error: 'Not Found', message: res.message })
    return { ok: true, attemptId, status: res.attempt?.status, alreadyFinalized: res.alreadyFinalized }
  })

  app.post('/attempts/:attemptId/integrity', async (req, reply) => {
    const { attemptId } = attemptIdParams.parse(req.params)
    const body = z
      .object({
        eventType: z.enum(['FULLSCREEN_EXIT', 'TAB_SWITCH', 'WINDOW_BLUR', 'COPY_PASTE']),
        metadata: z.record(z.string(), z.unknown()).optional(),
      })
      .parse(req.body)

    const attempt = await app.db.attempt.findUnique({ where: { id: attemptId }, select: { userId: true, status: true } })
    if (!attempt || attempt.userId !== req.auth!.id) return reply.notFound('Attempt not found')
    if (attempt.status !== 'IN_PROGRESS') return { ok: true }

    await app.db.attemptIntegrityEvent.create({
      data: {
        attemptId,
        eventType: body.eventType,
        metadata: body.metadata ? (body.metadata as Prisma.InputJsonValue) : undefined,
      },
    })
    const violationCount = await app.db.attemptIntegrityEvent.count({
      where: { attemptId, eventType: { in: ['FULLSCREEN_EXIT', 'TAB_SWITCH', 'WINDOW_BLUR'] } },
    })
    let autoSubmitted = false
    if (violationCount >= 3) {
      const fin = await finalizeAttempt(app.db, attemptId, { userId: req.auth!.id, isAuto: true })
      autoSubmitted = Boolean(fin.ok)
    }
    return { ok: true, violationCount, autoSubmitted }
  })
}
