import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { listUserNotifications, markAllNotificationsRead, markNotificationRead } from '../notifications/service.js'
import {
  getStudentAnalytics,
  getStudentBookmarks,
  getStudentEnrollments,
  getStudentHistory,
  getStudentInvoices,
  getStudentOverview,
  getStudentTestSeries,
  getStudentTests,
} from './service.js'

/**
 * Authenticated student dashboard, notifications & entitlement API under /api/v1/student/*.
 */
export const studentRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', app.authenticate)

  app.get('/overview', async (req) => getStudentOverview(app.db, req.auth!.id))

  app.get('/enrollments', async (req) => getStudentEnrollments(app.db, req.auth!.id))

  app.get('/test-series', async (req) => getStudentTestSeries(app.db, req.auth!.id))

  app.get('/tests', async (req) => {
    const q = z
      .object({
        examId: z.string().optional(),
        subjectId: z.string().optional(),
        seriesId: z.string().optional(),
        kind: z.string().optional(),
        scope: z.enum(['all', 'unlocked', 'free', 'locked']).default('all'),
        q: z.string().max(120).optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(24),
      })
      .parse(req.query)
    return getStudentTests(app.db, req.auth!.id, q)
  })

  app.get('/test-history', async (req) => {
    const q = z
      .object({
        status: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(25),
      })
      .parse(req.query)
    return getStudentHistory(app.db, req.auth!.id, q)
  })

  app.get('/analytics', async (req) => getStudentAnalytics(app.db, req.auth!.id))

  app.get('/bookmarks', async (req) => getStudentBookmarks(app.db, req.auth!.id))

  app.delete('/bookmarks/:bookmarkId', async (req, reply) => {
    const { bookmarkId } = z.object({ bookmarkId: z.string().min(1) }).parse(req.params)
    const deleted = await app.db.questionBookmark.deleteMany({ where: { id: bookmarkId, userId: req.auth!.id } })
    if (deleted.count === 0) return reply.notFound('Bookmark not found')
    return reply.code(204).send()
  })

  app.get('/invoices', async (req) => getStudentInvoices(app.db, req.auth!.id))

  app.get('/notifications', async (req) => listUserNotifications(app.db, req.auth!.id))

  app.patch('/notifications/:id/read', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const ok = await markNotificationRead(app.db, req.auth!.id, id)
    return { ok }
  })

  app.post('/notifications/read-all', async (req) => markAllNotificationsRead(app.db, req.auth!.id))
}
