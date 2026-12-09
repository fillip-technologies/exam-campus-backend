import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { f } from '../admin/fields.js'
import { getTypingPassageSession, listStudentTypingPassages, submitTypingAttempt } from './service.js'

const passageIdParams = z.object({ passageId: z.string().min(1).max(64) })

/** Student Typing Test endpoints under /api/v1/typing/*. */
export const typingRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', app.authenticate)

  app.get('/passages', async (req) => {
    const { language } = z.object({ language: z.enum(['en', 'hi']).optional() }).parse(req.query)
    return listStudentTypingPassages(app.db, req.auth!.id, { language })
  })

  app.get('/passages/:passageId', async (req, reply) => {
    const { passageId } = passageIdParams.parse(req.params)
    const res = await getTypingPassageSession(app.db, req.auth!.id, passageId)
    if (res.status !== 200) return reply.code(res.status).send({ statusCode: res.status, error: 'Error', message: res.message })
    return res.data
  })

  app.post('/passages/:passageId/submit', async (req, reply) => {
    const { passageId } = passageIdParams.parse(req.params)
    const body = z
      .object({
        typedText: z.string().max(100_000),
        elapsedSeconds: z.coerce.number().int().min(1).max(7200),
      })
      .parse(req.body)

    const res = await submitTypingAttempt(app.db, req.auth!.id, passageId, body)
    if (res.status !== 201) return reply.code(res.status).send({ statusCode: res.status, error: 'Error', message: res.message })
    return reply.code(201).send(res.data)
  })
}

const typingBody = z.object({
  testId: f.optId(),
  title: f.str(500),
  language: z.enum(['en', 'hi']).default('en'),
  keyboardLayout: z.enum(['QWERTY', 'INSCRIPT', 'REMINGTON_GAIL']).default('QWERTY'),
  passageText: z.string().trim().min(10).max(50_000),
  durationSeconds: z.coerce.number().int().min(30).max(3600).default(600),
  minWordCount: z.coerce.number().int().min(0).max(5000).default(0),
  qualifyingNetWpm: z.coerce.number().min(0).max(200).default(30),
  allowBackspace: z.boolean().default(true),
  allowCopyPaste: z.boolean().default(false),
  allowAutocomplete: z.boolean().default(false),
  active: z.boolean().default(true),
})

/** Admin Typing Passages CRUD under /api/v1/admin/typing-passages*. */
export const adminTypingRoutes: FastifyPluginAsync = async (app) => {
  app.get('/typing-passages', async () => {
    const items = await app.db.typingPassage.findMany({
      orderBy: [{ createdAt: 'desc' }],
      include: {
        test: { select: { id: true, title: true } },
        _count: { select: { attempts: true } },
      },
    })
    return { items }
  })

  app.post('/typing-passages', { preHandler: app.requireRole('EDITOR') }, async (req, reply) => {
    const input = typingBody.parse(req.body)
    const created = await app.db.typingPassage.create({
      data: { ...input, testId: input.testId ?? null },
    })
    await app.audit(req, { action: 'typingPassage.create', entityType: 'typingPassage', entityId: created.id, diff: input })
    return reply.code(201).send(created)
  })

  app.patch('/typing-passages/:id', { preHandler: app.requireRole('EDITOR') }, async (req, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const input = typingBody.partial().parse(req.body)
    const existing = await app.db.typingPassage.findUnique({ where: { id } })
    if (!existing) return reply.notFound('Typing passage not found')
    const updated = await app.db.typingPassage.update({ where: { id }, data: input })
    await app.audit(req, { action: 'typingPassage.update', entityType: 'typingPassage', entityId: id, diff: input })
    return updated
  })

  app.delete('/typing-passages/:id', { preHandler: app.requireRole('EDITOR') }, async (req, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const existing = await app.db.typingPassage.findUnique({ where: { id } })
    if (!existing) return reply.notFound('Typing passage not found')
    await app.db.typingPassage.delete({ where: { id } })
    await app.audit(req, { action: 'typingPassage.delete', entityType: 'typingPassage', entityId: id })
    return reply.code(204).send()
  })
}
