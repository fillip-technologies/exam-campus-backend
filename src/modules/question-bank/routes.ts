import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { buildTemplateBuffer, commitQuestionImport, exportQuestionsBuffer, previewQuestionImport, TEMPLATE_KINDS } from './excel.js'
import { passageInput, questionInput, questionListQuery, questionStatusInput } from './schemas.js'
import { createQuestion, duplicateQuestion, getQuestionById, listQuestions, transitionQuestionStatus, updateQuestion } from './service.js'
import { registerTaxonomyRoutes } from './taxonomyRoutes.js'

const idParams = z.object({ id: z.string().min(1).max(64) })

/**
 * Centralized Question Bank, Passages & Subject Hierarchy routes under /api/v1/admin/*.
 * Note: multipart is already registered in admin/routes.ts; bulk import reads the uploaded file stream here.
 */
export const questionBankRoutes: FastifyPluginAsync = async (app) => {
  const read = app.requireRole('SUPPORT')
  const write = app.requireRole('EDITOR')

  await registerTaxonomyRoutes(app)

  // ---- Shared Passages (Reading Comprehension / DI) ----
  app.get('/passages', { preHandler: read }, async (req) => {
    const q = z.object({ q: z.string().trim().max(100).optional(), page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(50) }).parse(req.query)
    const where = q.q ? { title: { contains: q.q } } : {}
    const [items, total] = await Promise.all([
      app.db.questionPassage.findMany({ where, orderBy: { updatedAt: 'desc' }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { _count: { select: { questions: true } } } }),
      app.db.questionPassage.count({ where }),
    ])
    return { items, total, page: q.page, pageSize: q.pageSize }
  })

  app.post('/passages', { preHandler: write }, async (req, reply) => {
    const data = passageInput.parse(req.body)
    const created = await app.db.questionPassage.create({
      data: { title: data.title ?? null, content: data.content as never, mediaIds: data.mediaIds ? (data.mediaIds as never) : undefined },
    })
    await app.audit(req, { action: 'passage.create', entityType: 'questionPassage', entityId: created.id })
    return reply.code(201).send(created)
  })

  app.patch('/passages/:id', { preHandler: write }, async (req) => {
    const { id } = idParams.parse(req.params)
    const data = passageInput.partial().parse(req.body)
    const updated = await app.db.questionPassage.update({
      where: { id },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.content ? { content: data.content as never } : {}),
        ...(data.mediaIds !== undefined ? { mediaIds: data.mediaIds as never } : {}),
      },
    })
    await app.audit(req, { action: 'passage.update', entityType: 'questionPassage', entityId: id })
    return updated
  })

  app.delete('/passages/:id', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    await app.db.questionPassage.delete({ where: { id } })
    await app.audit(req, { action: 'passage.delete', entityType: 'questionPassage', entityId: id })
    return reply.code(204).send()
  })

  // ---- Bulk Excel/CSV Templates, Export & Import ----
  app.get('/questions/templates/:kind', { preHandler: read }, async (req, reply) => {
    const { kind } = z.object({ kind: z.enum(TEMPLATE_KINDS) }).parse(req.params)
    const { format } = z.object({ format: z.enum(['xlsx', 'csv']).default('xlsx') }).parse(req.query)
    const buf = await buildTemplateBuffer(kind, format)
    reply.header('content-disposition', `attachment; filename="examcampus-${kind}-template.${format}"`)
    reply.header('content-type', format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    return reply.send(buf)
  })

  app.get('/questions/export', { preHandler: read }, async (req, reply) => {
    const { format } = z.object({ format: z.enum(['xlsx', 'csv']).default('xlsx') }).parse(req.query)
    const buf = await exportQuestionsBuffer(app.db, format)
    reply.header('content-disposition', `attachment; filename="examcampus-questions.${format}"`)
    reply.header('content-type', format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    return reply.send(buf)
  })

  app.get('/questions/imports', { preHandler: read }, async () => {
    const items = await app.db.questionImportBatch.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: { uploadedBy: { select: { id: true, name: true } } },
    })
    return { items }
  })

  app.post('/questions/import/preview', { preHandler: write }, async (req, reply) => {
    const file = await req.file()
    if (!file) return reply.badRequest('Attach a CSV or XLSX file in the "file" field')
    const buffer = await file.toBuffer()
    return previewQuestionImport(app.db, buffer, file.filename)
  })

  app.post('/questions/import/commit', { preHandler: write }, async (req, reply) => {
    const file = await req.file()
    if (!file) return reply.badRequest('Attach a CSV or XLSX file in the "file" field')
    const { skipDuplicates } = z.object({ skipDuplicates: z.coerce.boolean().default(true) }).parse(req.query)
    const buffer = await file.toBuffer()
    const result = await commitQuestionImport(app.db, buffer, file.filename, { skipDuplicates, actorId: req.auth?.id ?? null })
    if (!result.committed) return reply.code(400).send({ statusCode: 400, error: 'Bad Request', message: result.message, preview: result })
    return reply.code(201).send(result)
  })

  // ---- Questions CRUD & Workflow ----
  app.get('/questions', { preHandler: read }, async (req) => {
    const q = questionListQuery.parse(req.query)
    return listQuestions(app.db, q)
  })

  app.get('/questions/:id', { preHandler: read }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const row = await getQuestionById(app.db, id)
    if (!row) return reply.notFound('Question not found')
    return row
  })

  app.post('/questions', { preHandler: write }, async (req, reply) => {
    const input = questionInput.parse(req.body)
    const result = await createQuestion(app.db, input, req.auth?.id ?? null, req.ip)
    return reply.code(201).send(result)
  })

  app.patch('/questions/:id', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const result = await updateQuestion(app.db, id, req.body, req.auth?.id ?? null, req.ip)
    if (!result) return reply.notFound('Question not found')
    return result
  })

  app.post('/questions/:id/duplicate', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const copy = await duplicateQuestion(app.db, id, req.auth?.id ?? null, req.ip)
    if (!copy) return reply.notFound('Question not found')
    return reply.code(201).send(copy)
  })

  app.post('/questions/:id/status', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const { status } = questionStatusInput.parse(req.body)
    const updated = await transitionQuestionStatus(app.db, id, status, req.auth?.id ?? null, req.ip)
    if (!updated) return reply.notFound('Question not found')
    return updated
  })

  app.get('/questions/:id/revisions', { preHandler: read }, async (req) => {
    const { id } = idParams.parse(req.params)
    const items = await app.db.contentRevision.findMany({
      where: { entityType: 'question', entityId: id },
      orderBy: { createdAt: 'desc' },
      take: 30,
    })
    return { items }
  })

  app.post('/questions/:id/revisions/:revId/restore', { preHandler: write }, async (req, reply) => {
    const { id, revId } = z.object({ id: z.string().min(1), revId: z.string().min(1) }).parse(req.params)
    const rev = await app.db.contentRevision.findFirst({ where: { id: revId, entityType: 'question', entityId: id } })
    if (!rev) return reply.notFound('Revision not found')
    const snap = rev.snapshot as Record<string, unknown>
    const restored = await updateQuestion(
      app.db,
      id,
      {
        code: snap.code ?? null,
        type: snap.type,
        body: snap.body,
        explanation: snap.explanation ?? null,
        stageName: snap.stageName ?? null,
        subjectId: snap.subjectId ?? null,
        chapterId: snap.chapterId ?? null,
        topicId: snap.topicId ?? null,
        subtopicId: snap.subtopicId ?? null,
        passageId: snap.passageId ?? null,
        difficulty: snap.difficulty ?? null,
        numericAnswer: snap.numericAnswer != null ? Number(snap.numericAnswer) : null,
        numericMin: snap.numericMin != null ? Number(snap.numericMin) : null,
        numericMax: snap.numericMax != null ? Number(snap.numericMax) : null,
        numericTolerance: snap.numericTolerance != null ? Number(snap.numericTolerance) : null,
        acceptedAnswers: snap.acceptedAnswers ?? null,
        answerKey: snap.answerKey ?? null,
        rubric: snap.rubric ?? null,
        defaultMarks: snap.defaultMarks != null ? Number(snap.defaultMarks) : 1,
        defaultNegativeMarks: snap.defaultNegativeMarks != null ? Number(snap.defaultNegativeMarks) : 0,
        source: snap.source ?? null,
        previousYear: snap.previousYear ?? null,
        shift: snap.shift ?? null,
        tags: snap.tags ?? null,
        status: snap.status ?? 'DRAFT',
        options: Array.isArray(snap.options) ? snap.options : undefined,
        examIds: Array.isArray(snap.examMaps) ? (snap.examMaps as { examId: string }[]).map((m) => m.examId) : undefined,
      },
      req.auth?.id ?? null,
      req.ip,
    )
    if (!restored) return reply.notFound('Question not found')
    return restored
  })

  app.delete('/questions/:id', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const existing = await app.db.question.findUnique({ where: { id } })
    if (!existing) return reply.notFound('Question not found')
    await app.db.$transaction(async (tx) => {
      await tx.contentRevision.create({ data: { entityType: 'question', entityId: id, snapshot: JSON.parse(JSON.stringify(existing)), createdById: req.auth?.id ?? null } })
      await tx.question.delete({ where: { id } })
      await tx.auditLog.create({ data: { actorId: req.auth?.id ?? null, action: 'question.delete', entityType: 'question', entityId: id, ip: req.ip } })
    })
    return reply.code(204).send()
  })
}
