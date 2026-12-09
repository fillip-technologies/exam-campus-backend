import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import { broadcastNotifications } from '../notifications/service.js'
import { round2 } from './evaluation.js'

/**
 * Advanced CBT Reports, Scheduled Tests Monitor, Question Error Moderation, & Notification Broadcast (/api/v1/admin/*).
 */
export const adminReportsRoutes: FastifyPluginAsync = async (app) => {
  app.get('/reports/cbt', async () => {
    const now = new Date()

    const [
      totalAttempts,
      completedAttempts,
      pendingManual,
      openReports,
      typingAttemptsCount,
      revenueAgg,
      activeEnrollments,
      tests,
      questionReports,
      typingAttempts,
    ] = await Promise.all([
      app.db.attempt.count(),
      app.db.attempt.count({ where: { status: { in: ['EVALUATED', 'RESULT_PUBLISHED'] } } }),
      app.db.manualEvaluation.count({ where: { status: { in: ['PENDING', 'IN_REVIEW'] } } }),
      app.db.questionReport.count({ where: { status: { in: ['OPEN', 'IN_REVIEW'] } } }),
      app.db.typingAttempt.count(),
      app.db.order.aggregate({ where: { status: 'PAID' }, _sum: { amountPaise: true }, _count: { _all: true } }),
      app.db.enrollment.count({ where: { revokedAt: null, expiresAt: { gt: now } } }),
      app.db.test.findMany({
        where: { status: 'PUBLISHED' },
        orderBy: [{ publishedAt: 'desc' }],
        take: 40,
        include: {
          exam: { select: { name: true } },
          series: { select: { title: true } },
          attempts: {
            where: { status: { in: ['EVALUATED', 'RESULT_PUBLISHED'] }, score: { not: null } },
            select: { score: true },
          },
          _count: { select: { attempts: true, questions: true } },
        },
      }),
      app.db.questionReport.findMany({
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        take: 50,
        include: {
          user: { select: { name: true, email: true } },
          question: { select: { id: true, type: true, subjectRef: { select: { name: true } } } },
        },
      }),
      app.db.typingAttempt.findMany({
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          user: { select: { name: true } },
          passage: { select: { title: true, language: true, keyboardLayout: true } },
        },
      }),
    ])

    const testReports = tests.map((t) => {
      const scores = t.attempts.map((a) => Number(a.score ?? 0))
      const avgScore = scores.length > 0 ? round2(scores.reduce((s, x) => s + x, 0) / scores.length) : 0
      const topScore = scores.length > 0 ? round2(Math.max(...scores)) : 0
      const scheduleState =
        t.availableFrom && t.availableFrom > now
          ? 'UPCOMING'
          : t.availableUntil && t.availableUntil < now
            ? 'ENDED'
            : t.availableFrom || t.availableUntil
              ? 'LIVE_WINDOW'
              : 'ALWAYS_OPEN'

      return {
        id: t.id,
        title: t.title,
        kind: t.kind,
        examName: t.exam?.name ?? null,
        seriesTitle: t.series?.title ?? null,
        totalMarks: t.totalMarks,
        questionCount: t._count.questions,
        attemptCount: t._count.attempts,
        evaluatedCount: scores.length,
        avgScore,
        topScore,
        resultPolicy: t.resultPolicy,
        availableFrom: t.availableFrom?.toISOString() ?? null,
        availableUntil: t.availableUntil?.toISOString() ?? null,
        scheduleState,
      }
    })

    return {
      kpis: {
        totalAttempts,
        completedAttempts,
        pendingManual,
        openReports,
        typingAttemptsCount,
        activeEnrollments,
        paidOrders: revenueAgg._count._all,
        totalRevenuePaise: revenueAgg._sum.amountPaise ?? 0,
      },
      tests: testReports,
      questionReports,
      typingAttempts: typingAttempts.map((ta) => ({
        id: ta.id,
        userName: ta.user.name,
        passageTitle: ta.passage.title,
        language: ta.passage.language,
        keyboardLayout: ta.passage.keyboardLayout,
        netWpm: Number(ta.netWpm),
        grossWpm: Number(ta.grossWpm),
        accuracy: Number(ta.accuracy),
        qualified: ta.qualified,
        createdAt: ta.createdAt.toISOString(),
      })),
    }
  })

  app.get('/reports/cbt/export', async (_req, reply) => {
    const tests = await app.db.test.findMany({
      where: { status: 'PUBLISHED' },
      include: {
        exam: { select: { name: true } },
        attempts: { where: { status: { in: ['EVALUATED', 'RESULT_PUBLISHED'] }, score: { not: null } }, select: { score: true } },
        _count: { select: { attempts: true } },
      },
    })

    const esc = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`
    const rows = [
      ['TestId', 'Title', 'Exam', 'Kind', 'TotalMarks', 'TotalAttempts', 'Evaluated', 'AvgScore', 'TopScore'].join(','),
      ...tests.map((t) => {
        const scores = t.attempts.map((a) => Number(a.score ?? 0))
        const avg = scores.length > 0 ? round2(scores.reduce((s, x) => s + x, 0) / scores.length) : 0
        const top = scores.length > 0 ? round2(Math.max(...scores)) : 0
        return [t.id, t.title, t.exam?.name ?? '', t.kind, t.totalMarks, t._count.attempts, scores.length, avg, top].map(esc).join(',')
      }),
    ]
    reply.header('Content-Type', 'text/csv; charset=utf-8')
    reply.header('Content-Disposition', 'attachment; filename="cbt-test-reports.csv"')
    return rows.join('\r\n')
  })

  app.patch('/reports/question-reports/:id', { preHandler: app.requireRole('EDITOR') }, async (req, reply) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.params)
    const body = z.object({ status: z.enum(['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED']) }).parse(req.body)
    const existing = await app.db.questionReport.findUnique({ where: { id } })
    if (!existing) return reply.notFound('Question report not found')
    const updated = await app.db.questionReport.update({
      where: { id },
      data: { status: body.status, resolvedById: req.auth!.id },
    })
    await app.audit(req, { action: 'questionReport.update', entityType: 'questionReport', entityId: id, diff: body })
    return updated
  })

  app.post('/notifications/broadcast', { preHandler: app.requireRole('ADMIN') }, async (req) => {
    const body = z
      .object({
        audience: z.enum(['ALL_STUDENTS', 'SERIES_ENROLLED', 'USER']).default('ALL_STUDENTS'),
        seriesId: z.string().optional(),
        userId: z.string().optional(),
        type: z.string().trim().min(2).max(64).default('ANNOUNCEMENT'),
        title: z.string().trim().min(2).max(300),
        body: z.string().trim().min(2).max(2000),
        linkUrl: z.string().trim().max(500).optional(),
      })
      .parse(req.body)

    const out = await broadcastNotifications(app.db, body)
    await app.audit(req, { action: 'notification.broadcast', entityType: 'notification', diff: { ...body, ...out } })
    return out
  })
}
