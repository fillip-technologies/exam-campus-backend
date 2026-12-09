import type { FastifyInstance } from 'fastify'
import { z } from 'zod'
import { chapterInput, subjectInput, subtopicInput, topicInput } from './schemas.js'

const idParams = z.object({ id: z.string().min(1).max(64) })
const pagination = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(100),
})

/**
 * Curriculum hierarchy CRUD under /api/v1/admin/taxonomy/* (and /subjects, /chapters, /topics, /subtopics).
 * Subjects, chapters, topics, and subtopics are normalized and reusable across all exams.
 */
export async function registerTaxonomyRoutes(app: FastifyInstance) {
  const read = app.requireRole('SUPPORT')
  const write = app.requireRole('EDITOR')

  // Full dependent tree for Question Bank & Test Builder dropdowns
  app.get('/taxonomy/tree', { preHandler: read }, async () => {
    const subjects = await app.db.subject.findMany({
      where: { active: true },
      orderBy: [{ sort: 'asc' }, { name: 'asc' }],
      include: {
        chapters: {
          where: { active: true },
          orderBy: [{ sort: 'asc' }, { name: 'asc' }],
          include: {
            topics: {
              where: { active: true },
              orderBy: [{ sort: 'asc' }, { name: 'asc' }],
              include: {
                subtopics: { where: { active: true }, orderBy: [{ sort: 'asc' }, { name: 'asc' }] },
              },
            },
          },
        },
      },
    })
    return { items: subjects }
  })

  // ---- Subjects ----
  app.get('/subjects', { preHandler: read }, async (req) => {
    const q = pagination.parse(req.query)
    const where = q.q ? { OR: [{ name: { contains: q.q } }, { slug: { contains: q.q } }] } : {}
    const [items, total] = await Promise.all([
      app.db.subject.findMany({
        where,
        orderBy: [{ sort: 'asc' }, { name: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { _count: { select: { chapters: true, questions: true } } },
      }),
      app.db.subject.count({ where }),
    ])
    return { items, total, page: q.page, pageSize: q.pageSize }
  })

  app.post('/subjects', { preHandler: write }, async (req, reply) => {
    const data = subjectInput.parse(req.body)
    const created = await app.db.subject.create({ data })
    await app.audit(req, { action: 'subject.create', entityType: 'subject', entityId: created.id, diff: data })
    return reply.code(201).send(created)
  })

  app.patch('/subjects/:id', { preHandler: write }, async (req) => {
    const { id } = idParams.parse(req.params)
    const data = subjectInput.partial().parse(req.body)
    const updated = await app.db.subject.update({ where: { id }, data })
    await app.audit(req, { action: 'subject.update', entityType: 'subject', entityId: id, diff: data })
    return updated
  })

  app.delete('/subjects/:id', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    await app.db.subject.delete({ where: { id } })
    await app.audit(req, { action: 'subject.delete', entityType: 'subject', entityId: id })
    return reply.code(204).send()
  })

  // ---- Chapters ----
  app.get('/chapters', { preHandler: read }, async (req) => {
    const q = pagination.extend({ subjectId: z.string().min(1).optional() }).parse(req.query)
    const where = {
      ...(q.subjectId ? { subjectId: q.subjectId } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q } }, { slug: { contains: q.q } }] } : {}),
    }
    const [items, total] = await Promise.all([
      app.db.chapter.findMany({
        where,
        orderBy: [{ sort: 'asc' }, { name: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { subject: { select: { id: true, name: true } }, _count: { select: { topics: true, questions: true } } },
      }),
      app.db.chapter.count({ where }),
    ])
    return { items, total, page: q.page, pageSize: q.pageSize }
  })

  app.post('/chapters', { preHandler: write }, async (req, reply) => {
    const data = chapterInput.parse(req.body)
    const created = await app.db.chapter.create({ data })
    await app.audit(req, { action: 'chapter.create', entityType: 'chapter', entityId: created.id, diff: data })
    return reply.code(201).send(created)
  })

  app.patch('/chapters/:id', { preHandler: write }, async (req) => {
    const { id } = idParams.parse(req.params)
    const data = chapterInput.partial().parse(req.body)
    const updated = await app.db.chapter.update({ where: { id }, data })
    await app.audit(req, { action: 'chapter.update', entityType: 'chapter', entityId: id, diff: data })
    return updated
  })

  app.delete('/chapters/:id', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    await app.db.chapter.delete({ where: { id } })
    await app.audit(req, { action: 'chapter.delete', entityType: 'chapter', entityId: id })
    return reply.code(204).send()
  })

  // ---- Topics ----
  app.get('/topics', { preHandler: read }, async (req) => {
    const q = pagination.extend({ chapterId: z.string().min(1).optional() }).parse(req.query)
    const where = {
      ...(q.chapterId ? { chapterId: q.chapterId } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q } }, { slug: { contains: q.q } }] } : {}),
    }
    const [items, total] = await Promise.all([
      app.db.topic.findMany({
        where,
        orderBy: [{ sort: 'asc' }, { name: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: { chapter: { select: { id: true, name: true, subjectId: true } }, _count: { select: { subtopics: true, questions: true } } },
      }),
      app.db.topic.count({ where }),
    ])
    return { items, total, page: q.page, pageSize: q.pageSize }
  })

  app.post('/topics', { preHandler: write }, async (req, reply) => {
    const data = topicInput.parse(req.body)
    const created = await app.db.topic.create({ data })
    await app.audit(req, { action: 'topic.create', entityType: 'topic', entityId: created.id, diff: data })
    return reply.code(201).send(created)
  })

  app.patch('/topics/:id', { preHandler: write }, async (req) => {
    const { id } = idParams.parse(req.params)
    const data = topicInput.partial().parse(req.body)
    const updated = await app.db.topic.update({ where: { id }, data })
    await app.audit(req, { action: 'topic.update', entityType: 'topic', entityId: id, diff: data })
    return updated
  })

  app.delete('/topics/:id', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    await app.db.topic.delete({ where: { id } })
    await app.audit(req, { action: 'topic.delete', entityType: 'topic', entityId: id })
    return reply.code(204).send()
  })

  // ---- Subtopics ----
  app.get('/subtopics', { preHandler: read }, async (req) => {
    const q = pagination.extend({ topicId: z.string().min(1).optional() }).parse(req.query)
    const where = {
      ...(q.topicId ? { topicId: q.topicId } : {}),
      ...(q.q ? { OR: [{ name: { contains: q.q } }, { slug: { contains: q.q } }] } : {}),
    }
    const [items, total] = await Promise.all([
      app.db.subtopic.findMany({
        where,
        orderBy: [{ sort: 'asc' }, { name: 'asc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      app.db.subtopic.count({ where }),
    ])
    return { items, total, page: q.page, pageSize: q.pageSize }
  })

  app.post('/subtopics', { preHandler: write }, async (req, reply) => {
    const data = subtopicInput.parse(req.body)
    const created = await app.db.subtopic.create({ data })
    await app.audit(req, { action: 'subtopic.create', entityType: 'subtopic', entityId: created.id, diff: data })
    return reply.code(201).send(created)
  })

  app.patch('/subtopics/:id', { preHandler: write }, async (req) => {
    const { id } = idParams.parse(req.params)
    const data = subtopicInput.partial().parse(req.body)
    const updated = await app.db.subtopic.update({ where: { id }, data })
    await app.audit(req, { action: 'subtopic.update', entityType: 'subtopic', entityId: id, diff: data })
    return updated
  })

  app.delete('/subtopics/:id', { preHandler: write }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    await app.db.subtopic.delete({ where: { id } })
    await app.audit(req, { action: 'subtopic.delete', entityType: 'subtopic', entityId: id })
    return reply.code(204).send()
  })
}
