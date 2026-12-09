import type { Prisma } from '../../generated/prisma/client.js'
import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import type { Env } from '../../config/env.js'
import { f } from '../admin/fields.js'
import { addCalendarMonths, reconcileOrder } from '../payments/service.js'

const idParams = z.object({ id: z.string().min(1).max(64) })

export const adminEnrollmentRoutes: FastifyPluginAsync<{ env: Env }> = async (app, { env }) => {
  app.get('/enrollments', async (req) => {
    const q = z
      .object({
        userId: z.string().optional(),
        productType: z.enum(['SERIES', 'PASS']).optional(),
        status: z.enum(['ACTIVE', 'EXPIRED', 'REVOKED']).optional(),
        q: z.string().max(120).optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(200).default(50),
      })
      .parse(req.query)

    const now = new Date()
    const where: Prisma.EnrollmentWhereInput = {
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.productType ? { productType: q.productType } : {}),
      ...(q.status === 'ACTIVE'
        ? { revokedAt: null, expiresAt: { gt: now } }
        : q.status === 'EXPIRED'
          ? { revokedAt: null, expiresAt: { lte: now } }
          : q.status === 'REVOKED'
            ? { revokedAt: { not: null } }
            : {}),
      ...(q.q
        ? {
            OR: [
              { user: { name: { contains: q.q } } },
              { user: { email: { contains: q.q } } },
              { user: { mobile: { contains: q.q } } },
              { series: { title: { contains: q.q } } },
              { pass: { title: { contains: q.q } } },
            ],
          }
        : {}),
    }

    const [items, total] = await Promise.all([
      app.db.enrollment.findMany({
        where,
        orderBy: [{ startsAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          user: { select: { id: true, name: true, email: true, mobile: true } },
          series: { select: { id: true, slug: true, title: true } },
          pass: { select: { id: true, slug: true, title: true } },
          order: { select: { id: true, invoiceNo: true, amountPaise: true, status: true } },
        },
      }),
      app.db.enrollment.count({ where }),
    ])

    return { items, total, page: q.page, pageSize: q.pageSize }
  })

  app.get('/enrollments/export', async (_req, reply) => {
    const rows = await app.db.enrollment.findMany({
      orderBy: [{ startsAt: 'desc' }],
      take: 5000,
      include: {
        user: { select: { name: true, email: true, mobile: true } },
        series: { select: { title: true } },
        pass: { select: { title: true } },
        order: { select: { invoiceNo: true, amountPaise: true } },
      },
    })

    const csvEscape = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`
    const header = ['EnrollmentId', 'StudentName', 'Email', 'Mobile', 'ProductType', 'ProductTitle', 'Source', 'StartsAt', 'ExpiresAt', 'RevokedAt', 'InvoiceNo', 'AmountINR']
    const lines = [
      header.join(','),
      ...rows.map((r) =>
        [
          r.id,
          r.user.name,
          r.user.email ?? '',
          r.user.mobile ?? '',
          r.productType,
          r.series?.title ?? r.pass?.title ?? '',
          r.source,
          r.startsAt.toISOString(),
          r.expiresAt.toISOString(),
          r.revokedAt?.toISOString() ?? '',
          r.order?.invoiceNo ?? '',
          r.order ? (r.order.amountPaise / 100).toFixed(2) : '0.00',
        ]
          .map(csvEscape)
          .join(','),
      ),
    ]

    reply.header('Content-Type', 'text/csv; charset=utf-8')
    reply.header('Content-Disposition', 'attachment; filename="enrollments-export.csv"')
    return lines.join('\r\n')
  })

  app.post('/enrollments', { preHandler: app.requireRole('ADMIN') }, async (req, reply) => {
    const body = z
      .object({
        userId: f.id(),
        productType: z.enum(['SERIES', 'PASS']),
        seriesId: f.optId(),
        passId: f.optId(),
        source: z.enum(['ADMIN_GRANT', 'PROMO', 'FREE']).default('ADMIN_GRANT'),
        validityMonths: z.coerce.number().int().min(1).max(120).optional(),
        expiresAt: f.optDateTime(),
        subjectScope: z.array(f.id()).max(100).nullable().optional(),
        notes: z.string().trim().max(500).optional(),
      })
      .parse(req.body)

    if (body.productType === 'SERIES' && !body.seriesId) return reply.badRequest('seriesId is required for SERIES enrollment')
    if (body.productType === 'PASS' && !body.passId) return reply.badRequest('passId is required for PASS enrollment')

    const now = new Date()
    let months = body.validityMonths
    if (!months && !body.expiresAt) {
      if (body.seriesId) {
        const s = await app.db.testSeries.findUnique({ where: { id: body.seriesId }, select: { validityMonths: true } })
        months = s?.validityMonths ?? 12
      } else if (body.passId) {
        const p = await app.db.pass.findUnique({ where: { id: body.passId }, select: { validityMonths: true } })
        months = p?.validityMonths ?? 12
      }
    }

    const expiresAt = body.expiresAt ? new Date(body.expiresAt) : addCalendarMonths(now, months ?? 12)
    const created = await app.db.enrollment.create({
      data: {
        userId: body.userId,
        productType: body.productType,
        seriesId: body.productType === 'SERIES' ? body.seriesId! : null,
        passId: body.productType === 'PASS' ? body.passId! : null,
        source: body.source,
        subjectScope: body.subjectScope ?? undefined,
        notes: body.notes ?? null,
        startsAt: now,
        expiresAt,
        grantedById: req.auth!.id,
      },
      include: {
        user: { select: { id: true, name: true, email: true, mobile: true } },
        series: { select: { id: true, slug: true, title: true } },
        pass: { select: { id: true, slug: true, title: true } },
      },
    })

    await app.audit(req, { action: 'enrollment.grant', entityType: 'enrollment', entityId: created.id, diff: body })
    return reply.code(201).send(created)
  })

  app.patch('/enrollments/:id', { preHandler: app.requireRole('ADMIN') }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const body = z
      .object({
        extendMonths: z.coerce.number().int().min(1).max(120).optional(),
        expiresAt: f.optDateTime(),
        revoke: z.boolean().optional(),
        notes: z.string().trim().max(500).nullable().optional(),
        subjectScope: z.array(f.id()).max(100).nullable().optional(),
      })
      .parse(req.body)

    const existing = await app.db.enrollment.findUnique({ where: { id } })
    if (!existing) return reply.notFound('Enrollment not found')

    const now = new Date()
    let nextExpires = existing.expiresAt
    if (body.expiresAt) {
      nextExpires = new Date(body.expiresAt)
    } else if (body.extendMonths) {
      const base = existing.expiresAt > now ? existing.expiresAt : now
      nextExpires = addCalendarMonths(base, body.extendMonths)
    }

    const updated = await app.db.enrollment.update({
      where: { id },
      data: {
        expiresAt: nextExpires,
        ...(body.revoke === true ? { revokedAt: now } : body.revoke === false ? { revokedAt: null } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.subjectScope !== undefined ? { subjectScope: body.subjectScope === null ? undefined : body.subjectScope } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true, mobile: true } },
        series: { select: { id: true, slug: true, title: true } },
        pass: { select: { id: true, slug: true, title: true } },
      },
    })

    await app.audit(req, { action: body.revoke ? 'enrollment.revoke' : 'enrollment.update', entityType: 'enrollment', entityId: id, diff: body })
    return updated
  })

  app.get('/orders', async (req) => {
    const q = z
      .object({
        status: z.enum(['CREATED', 'PAID', 'FAILED', 'REFUNDED']).optional(),
        q: z.string().max(120).optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(200).default(50),
      })
      .parse(req.query)

    const where: Prisma.OrderWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.q
        ? {
            OR: [
              { id: { contains: q.q } },
              { invoiceNo: { contains: q.q } },
              { providerOrderId: { contains: q.q } },
              { productTitle: { contains: q.q } },
              { user: { name: { contains: q.q } } },
              { user: { email: { contains: q.q } } },
            ],
          }
        : {}),
    }

    const [items, total] = await Promise.all([
      app.db.order.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          user: { select: { id: true, name: true, email: true, mobile: true } },
          payments: { orderBy: { createdAt: 'desc' }, take: 3 },
          enrollments: { select: { id: true, revokedAt: true, expiresAt: true } },
        },
      }),
      app.db.order.count({ where }),
    ])

    return { items, total, page: q.page, pageSize: q.pageSize }
  })

  app.post('/orders/:id/reconcile', { preHandler: app.requireRole('ADMIN') }, async (req, reply) => {
    const { id } = idParams.parse(req.params)
    const result = await reconcileOrder(app.db, env, id)
    if (!result) return reply.notFound('Order not found')
    await app.audit(req, { action: 'order.reconcile', entityType: 'order', entityId: id, diff: { action: result.action } })
    return result
  })
}
