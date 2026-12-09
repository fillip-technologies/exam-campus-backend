import type { Prisma } from '../../generated/prisma/client.js'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { testInput, testListQuery, testQuestionsAssignInput, testSectionInput } from './schemas.js'
import { clonePatternToTest, duplicateTest, getTestDetail, listTests, pickRandomQuestionsForRules, publishTest } from './service.js'

const idParams = z.object({ id: z.string().min(1).max(64) })

/**
 * Dynamic Test Paper Builder routes under /api/v1/admin/tests*.
 * Integrates directly with existing TestSeries, FreeTest, ExamPatternStage & PreviousYearPaper.
 */
export const testBuilderRoutes: FastifyPluginAsync = async (app) => {
  const read = app.requireRole('SUPPORT')
  const write = app.requireRole('EDITOR')

  app.get('/tests', { preHandler: read }, async (req) => {
    const q = testListQuery.parse(req.query)
    return listTests(app.db, q)
  })

  app.patch('/tests/reorder', { preHandler: write }, async (req) => {
    const { ids } = z.object({ ids: z.array(z.string().min(1)).min(1).max(500) }).parse(req.body)
    await app.db.$transaction(async (tx) => {
      for (const [idx, id] of ids.entries()) await tx.test.update({ where: { id }, data: { sort: idx } })
      await tx.auditLog.create({ data: { actorId: req.auth?.id ?? null, action: 'test.reorder', entityType: 'test', diff: { ids }, ip: req.ip } })
    })
    return { ok: true }
  })

  app.get('/tests/:id', { preHandler: read }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const test = await getTestDetail(app.db, id)
    if (!test) return reply.notFound('Test not found')
    return test
  })

  app.post('/tests', { preHandler: write }, async (req, reply) => {
    const data = testInput.parse(req.body)
    const created = await app.db.$transaction(async (tx) => {
      const row = await tx.test.create({
        data: {
          seriesId: data.seriesId ?? null,
          examId: data.examId ?? null,
          stageName: data.stageName ?? null,
          title: data.title,
          kind: data.kind,
          difficulty: data.difficulty ?? null,
          language: data.language as Prisma.InputJsonValue,
          durationMinutes: data.durationMinutes,
          totalMarks: data.totalMarks,
          instructions: data.instructions ?? null,
          isFree: data.isFree,
          generationMode: data.generationMode,
          randomRules: data.randomRules ? (data.randomRules as Prisma.InputJsonValue) : undefined,
          attemptLimit: data.attemptLimit ?? null,
          availableFrom: data.availableFrom ?? null,
          availableUntil: data.availableUntil ?? null,
          resultPolicy: data.resultPolicy,
          resultReleaseAt: data.resultReleaseAt ?? null,
          solutionPolicy: data.solutionPolicy,
          solutionReleaseAt: data.solutionReleaseAt ?? null,
          rankingPolicy: data.rankingPolicy,
          shuffleQuestions: data.shuffleQuestions,
          shuffleOptions: data.shuffleOptions,
          allowLanguageSwitch: data.allowLanguageSwitch,
          calculatorAllowed: data.calculatorAllowed,
          roughWorkAllowed: data.roughWorkAllowed,
          sectionLocking: data.sectionLocking,
          allowSectionSwitch: data.allowSectionSwitch,
          integrityConfig: data.integrityConfig ? (data.integrityConfig as Prisma.InputJsonValue) : undefined,
          typingConfig: data.typingConfig ? (data.typingConfig as Prisma.InputJsonValue) : undefined,
          status: data.status ?? 'DRAFT',
          sort: data.sort,
        },
      })
      await tx.auditLog.create({ data: { actorId: req.auth?.id ?? null, action: 'test.create', entityType: 'test', entityId: row.id, diff: { title: row.title }, ip: req.ip } })
      return row
    })
    return reply.code(201).send(await getTestDetail(app.db, created.id))
  })

  app.patch('/tests/:id', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const data = testInput.partial().parse(req.body)
    const existing = await app.db.test.findUnique({ where: { id } })
    if (!existing) return reply.notFound('Test not found')

    await app.db.$transaction(async (tx) => {
      await tx.contentRevision.create({ data: { entityType: 'test', entityId: id, snapshot: JSON.parse(JSON.stringify(existing)), createdById: req.auth?.id ?? null } })
      await tx.test.update({
        where: { id },
        data: {
          ...data,
          ...(data.language ? { language: data.language as Prisma.InputJsonValue } : {}),
          ...(data.randomRules !== undefined ? { randomRules: data.randomRules ? (data.randomRules as Prisma.InputJsonValue) : undefined } : {}),
          ...(data.integrityConfig !== undefined ? { integrityConfig: data.integrityConfig ? (data.integrityConfig as Prisma.InputJsonValue) : undefined } : {}),
          ...(data.typingConfig !== undefined ? { typingConfig: data.typingConfig ? (data.typingConfig as Prisma.InputJsonValue) : undefined } : {}),
        } as Prisma.TestUncheckedUpdateInput,
      })
      await tx.auditLog.create({ data: { actorId: req.auth?.id ?? null, action: 'test.update', entityType: 'test', entityId: id, ip: req.ip } })
    })
    return getTestDetail(app.db, id)
  })

  app.delete('/tests/:id', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const existing = await app.db.test.findUnique({ where: { id }, include: { _count: { select: { attempts: true } } } })
    if (!existing) return reply.notFound('Test not found')
    if (existing._count.attempts > 0) {
      return reply.code(409).send({ statusCode: 409, error: 'Conflict', message: 'Cannot delete a test with student attempts; archive it instead.' })
    }
    await app.db.test.delete({ where: { id } })
    await app.audit(req, { action: 'test.delete', entityType: 'test', entityId: id })
    return reply.code(204).send()
  })

  app.post('/tests/:id/duplicate', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const copy = await duplicateTest(app.db, id, req.auth?.id ?? null, req.ip)
    if (!copy) return reply.notFound('Test not found')
    return reply.code(201).send(copy)
  })

  app.post('/tests/:id/clone-pattern', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const { stageId } = z.object({ stageId: z.string().min(1) }).parse(req.body)
    const updated = await clonePatternToTest(app.db, id, stageId, req.auth?.id ?? null, req.ip)
    if (!updated) return reply.notFound('Test or pattern stage not found')
    return updated
  })

  // ---- Sections ----
  app.post('/tests/:id/sections', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const data = testSectionInput.parse(req.body)
    const sec = await app.db.testSection.create({
      data: {
        testId: id,
        subjectId: data.subjectId ?? null,
        name: data.name,
        durationMinutes: data.durationMinutes ?? null,
        positiveMarks: data.positiveMarks,
        negativeMarks: data.negativeMarks,
        isQualifying: data.isQualifying,
        isOptional: data.isOptional,
        minQualifyingMarks: data.minQualifyingMarks ?? null,
        instructions: data.instructions ?? null,
        sort: data.sort,
      },
    })
    return reply.code(201).send(sec)
  })

  app.patch('/tests/:id/sections/:sectionId', { preHandler: write }, async (req) => {
    const { id, sectionId } = z.object({ id: z.string(), sectionId: z.string() }).parse(req.params)
    const data = testSectionInput.partial().parse(req.body)
    return app.db.testSection.update({ where: { id: sectionId, testId: id }, data })
  })

  app.delete('/tests/:id/sections/:sectionId', { preHandler: write }, async (req, reply) => {
    const { id, sectionId } = z.object({ id: z.string(), sectionId: z.string() }).parse(req.params)
    await app.db.testSection.delete({ where: { id: sectionId, testId: id } })
    return reply.code(204).send()
  })

  app.patch('/tests/:id/sections/reorder', { preHandler: write }, async (req) => {
    const { id } = idParams.parse(req.params)
    const { ids } = z.object({ ids: z.array(z.string().min(1)).min(1) }).parse(req.body)
    await app.db.$transaction(async (tx) => {
      for (const [idx, secId] of ids.entries()) await tx.testSection.update({ where: { id: secId, testId: id }, data: { sort: idx } })
    })
    return { ok: true }
  })

  // ---- Question Assignment ----
  app.put('/tests/:id/questions', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const { items } = testQuestionsAssignInput.parse(req.body)
    const exists = await app.db.test.findUnique({ where: { id }, select: { id: true } })
    if (!exists) return reply.notFound('Test not found')

    await app.db.$transaction(async (tx) => {
      await tx.testQuestion.deleteMany({ where: { testId: id } })
      if (items.length > 0) {
        await tx.testQuestion.createMany({
          data: items.map((it, idx) => ({
            testId: id,
            questionId: it.questionId,
            sectionId: it.sectionId ?? null,
            marks: it.marks,
            negativeMarks: it.negativeMarks,
            isMandatory: it.isMandatory,
            isCancelled: it.isCancelled,
            graceMarks: it.graceMarks,
            sort: it.sort ?? idx,
          })),
        })
      }
      await tx.auditLog.create({ data: { actorId: req.auth?.id ?? null, action: 'test.assignQuestions', entityType: 'test', entityId: id, diff: { count: items.length }, ip: req.ip } })
    })
    return getTestDetail(app.db, id)
  })

  app.post('/tests/:id/random-preview', { preHandler: read }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const test = await app.db.test.findUnique({ where: { id }, select: { randomRules: true } })
    if (!test) return reply.notFound('Test not found')
    const rules = Array.isArray(test.randomRules) ? (test.randomRules as never[]) : []
    const picked = await pickRandomQuestionsForRules(app.db, rules)
    return { ok: true, sections: picked }
  })

  // ---- Publish / Unpublish / Archive / Preview / Attempts ----
  app.post('/tests/:id/publish', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const published = await publishTest(app.db, id, req.auth?.id ?? null, req.ip)
    if (!published) return reply.notFound('Test not found')
    return published
  })

  app.post('/tests/:id/unpublish', { preHandler: write }, async (req) => {
    const { id } = idParams.parse(req.params)
    const updated = await app.db.test.update({ where: { id }, data: { status: 'DRAFT' } })
    await app.audit(req, { action: 'test.unpublish', entityType: 'test', entityId: id })
    return updated
  })

  app.post('/tests/:id/archive', { preHandler: write }, async (req) => {
    const { id } = idParams.parse(req.params)
    const updated = await app.db.test.update({ where: { id }, data: { status: 'ARCHIVED' } })
    await app.audit(req, { action: 'test.archive', entityType: 'test', entityId: id })
    return updated
  })

  app.get('/tests/:id/preview', { preHandler: read }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const test = await getTestDetail(app.db, id)
    if (!test) return reply.notFound('Test not found')
    return test
  })

  app.get('/tests/:id/attempts', { preHandler: read }, async (req) => {
    const { id } = idParams.parse(req.params)
    const items = await app.db.attempt.findMany({
      where: { testId: id },
      orderBy: { startedAt: 'desc' },
      take: 200,
      include: { user: { select: { id: true, name: true, email: true, mobile: true } } },
    })
    return { items }
  })
}
