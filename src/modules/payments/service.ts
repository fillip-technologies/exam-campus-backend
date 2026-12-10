import { randomBytes } from 'node:crypto'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Env } from '../../config/env.js'
import type { Db } from '../../lib/db.js'
import { InputError } from '../admin/crud.js'
import {
  createGatewayOrder,
  fetchGatewayOrderPayments,
  resolveGatewayConfig,
  resolvePaymentSecret,
  signPaymentPayload,
  verifyPaymentSignature,
} from './razorpay.js'

export function addCalendarMonths(startDate: Date, months: number): Date {
  const d = new Date(startDate.getTime())
  d.setUTCMonth(d.getUTCMonth() + Math.max(1, months))
  return d
}

/**
 * Pure GST-inclusive quote calculation matching Order schema (mrpPaise, discountPaise, taxPaise, amountPaise).
 */
export function computePriceQuote({
  mrpRupees,
  priceRupees,
  gstRatePercent = 18,
  coupon,
}: {
  mrpRupees: number
  priceRupees: number
  gstRatePercent?: number
  coupon?: { id: string; code: string; type: 'PERCENT' | 'FLAT'; value: number; label: string | null } | null
}) {
  const mrpPaise = Math.max(0, Math.round(mrpRupees * 100))
  const sellingPaise = Math.max(0, Math.round(priceRupees * 100))

  let discountPaise = 0
  if (coupon && sellingPaise > 0) {
    discountPaise =
      coupon.type === 'PERCENT'
        ? Math.min(sellingPaise, Math.round((sellingPaise * Math.min(100, Math.max(0, coupon.value))) / 100))
        : Math.min(sellingPaise, Math.round(Math.max(0, coupon.value) * 100))
  }

  const amountPaise = Math.max(0, sellingPaise - discountPaise)
  const taxPaise = amountPaise > 0 && gstRatePercent > 0 ? amountPaise - Math.round(amountPaise / (1 + gstRatePercent / 100)) : 0
  const taxablePaise = amountPaise - taxPaise

  return {
    mrpPaise,
    sellingPaise,
    discountPaise,
    taxablePaise,
    taxPaise,
    amountPaise,
    gstRatePercent,
    appliedCoupon: coupon ? { id: coupon.id, code: coupon.code, label: coupon.label, type: coupon.type, value: coupon.value } : null,
  }
}

export async function resolveCheckoutProduct(db: Db, slug: string) {
  const pass = await db.pass.findFirst({ where: { slug, active: true } })
  if (pass) {
    if (pass.redirectUrl) throw new InputError('This pass uses an external enrollment link.')
    return {
      productType: 'PASS' as const,
      passId: pass.id,
      seriesId: null as string | null,
      slug: pass.slug,
      title: pass.title,
      price: pass.price,
      mrp: pass.mrp,
      validityMonths: pass.validityMonths,
    }
  }

  const series =
    (await db.testSeries.findFirst({ where: { slug, status: 'PUBLISHED' } })) ??
    (await db.testSeries.findFirst({ where: { status: 'PUBLISHED', exam: { is: { slug } } }, orderBy: [{ isPrimary: 'desc' }, { sort: 'asc' }] })) ??
    (await db.testSeries.findFirst({ where: { status: 'PUBLISHED', class: { is: { slug } } }, orderBy: [{ isPrimary: 'desc' }, { sort: 'asc' }] }))

  if (!series) return null
  if (series.redirectUrl) throw new InputError('This test series uses an external enrollment link.')

  return {
    productType: 'SERIES' as const,
    passId: null as string | null,
    seriesId: series.id,
    slug: series.slug,
    title: series.title,
    price: series.price,
    mrp: series.mrp,
    validityMonths: series.validityMonths,
  }
}

async function validateCouponForProduct(
  db: Db,
  rawCode: string,
  product: { productType: 'PASS' | 'SERIES'; seriesId: string | null },
) {
  const code = rawCode.trim().toUpperCase()
  const coupon = await db.coupon.findUnique({
    where: { code },
    include: { series: { select: { seriesId: true } } },
  })
  const now = new Date()
  if (!coupon || !coupon.active) throw new InputError('Coupon code is invalid or inactive.')
  if (coupon.validFrom && coupon.validFrom > now) throw new InputError('This coupon is not active yet.')
  if (coupon.validTo && coupon.validTo < now) throw new InputError('This coupon has expired.')
  if (coupon.maxUses != null && coupon.usedCount >= coupon.maxUses) throw new InputError('Coupon usage limit reached.')

  if (product.productType === 'SERIES') {
    const eligible = coupon.allSeries || coupon.series.some((s) => s.seriesId === product.seriesId)
    if (!eligible) throw new InputError('This coupon does not apply to the selected test series.')
  } else if (!coupon.allSeries) {
    throw new InputError('This coupon does not apply to this pass.')
  }

  return coupon
}

export async function calculateCheckoutQuote(
  db: Db,
  env: Env,
  userId: string,
  { slug, couponCode }: { slug: string; couponCode?: string },
) {
  const product = await resolveCheckoutProduct(db, slug)
  if (!product) return null

  const coupon = couponCode?.trim() ? await validateCouponForProduct(db, couponCode, product) : null
  const quote = computePriceQuote({
    mrpRupees: product.mrp,
    priceRupees: product.price,
    gstRatePercent: env.GST_RATE_PERCENT,
    coupon,
  })

  const now = new Date()
  const existingEnrollment = await db.enrollment.findFirst({
    where: {
      userId,
      productType: product.productType,
      ...(product.seriesId ? { seriesId: product.seriesId } : { passId: product.passId! }),
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { expiresAt: 'desc' },
    select: { id: true, expiresAt: true },
  })

  return {
    product,
    ...quote,
    alreadyEnrolled: Boolean(existingEnrollment),
    existingEnrollment: existingEnrollment
      ? { id: existingEnrollment.id, expiresAt: existingEnrollment.expiresAt.toISOString() }
      : null,
  }
}

function buildInvoiceNo(orderId: string, when: Date) {
  return `EC-${when.getUTCFullYear()}-${orderId.slice(-8).toUpperCase()}`
}

/**
 * Atomically transitions Order -> PAID, safely increments coupon usedCount, records Payment, and creates Enrollment.
 */
export async function activateOrderEnrollment(
  db: Db,
  orderId: string,
  paymentInfo?: {
    provider?: string
    providerPaymentId?: string | null
    amountPaise?: number | null
    raw?: unknown
  },
) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      include: {
        series: { select: { id: true, validityMonths: true } },
        pass: { select: { id: true, validityMonths: true } },
      },
    })
    if (!order) throw new InputError('Order not found')
    if (order.status === 'REFUNDED') throw new InputError('Refunded orders cannot be activated')

    if (paymentInfo?.amountPaise != null && paymentInfo.amountPaise < order.amountPaise) {
      throw new InputError('Captured payment amount does not match order payable amount')
    }

    const now = new Date()
    const validityMonths = order.series?.validityMonths ?? order.pass?.validityMonths ?? 12
    const invoiceNo = order.invoiceNo ?? buildInvoiceNo(order.id, now)

    const transitioned = await tx.order.updateMany({
      where: { id: order.id, status: { in: ['CREATED', 'FAILED'] } },
      data: {
        status: 'PAID',
        paidAt: now,
        invoiceNo,
        failureReason: null,
      },
    })

    if (transitioned.count === 1 && order.couponId) {
      await tx.$executeRaw`
        UPDATE Coupon
        SET usedCount = usedCount + 1
        WHERE id = ${order.couponId}
          AND (maxUses IS NULL OR usedCount < maxUses)
      `
    }

    if (paymentInfo?.providerPaymentId) {
      await tx.payment.upsert({
        where: { providerPaymentId: paymentInfo.providerPaymentId },
        create: {
          orderId: order.id,
          provider: paymentInfo.provider ?? 'razorpay',
          providerPaymentId: paymentInfo.providerPaymentId,
          amountPaise: paymentInfo.amountPaise ?? order.amountPaise,
          status: 'captured',
          raw: (paymentInfo.raw ?? undefined) as Prisma.InputJsonValue | undefined,
        },
        update: {
          status: 'captured',
          raw: (paymentInfo.raw ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      })
    } else if (transitioned.count === 1) {
      await tx.payment.create({
        data: {
          orderId: order.id,
          provider: paymentInfo?.provider ?? 'free',
          amountPaise: order.amountPaise,
          status: 'captured',
        },
      })
    }

    const enrollment = await tx.enrollment.upsert({
      where: { orderId: order.id },
      create: {
        userId: order.userId,
        productType: order.productType,
        seriesId: order.seriesId,
        passId: order.passId,
        orderId: order.id,
        source: order.amountPaise === 0 ? 'PROMO' : 'PURCHASE',
        startsAt: now,
        expiresAt: addCalendarMonths(now, validityMonths),
      },
      update: {},
    })

    const updatedOrder = await tx.order.findUniqueOrThrow({ where: { id: order.id } })
    return { order: updatedOrder, enrollment, activatedNow: transitioned.count === 1 }
  })
}

export async function createCheckoutOrder(
  db: Db,
  env: Env,
  user: { id: string; name: string; email: string | null; mobile: string | null },
  input: {
    slug: string
    couponCode?: string
    billingName?: string
    billingEmail?: string
    billingState?: string
    gstin?: string
  },
) {
  const quote = await calculateCheckoutQuote(db, env, user.id, { slug: input.slug, couponCode: input.couponCode })
  if (!quote) return null

  const order = await db.order.create({
    data: {
      userId: user.id,
      productType: quote.product.productType,
      seriesId: quote.product.seriesId,
      passId: quote.product.passId,
      couponId: quote.appliedCoupon?.id ?? null,
      productTitle: quote.product.title,
      mrpPaise: quote.mrpPaise,
      discountPaise: quote.discountPaise,
      taxPaise: quote.taxPaise,
      amountPaise: quote.amountPaise,
      status: 'CREATED',
      billingName: input.billingName ?? user.name,
      billingEmail: input.billingEmail ?? user.email,
      billingState: input.billingState ?? null,
      gstin: input.gstin ?? null,
    },
  })

  if (order.amountPaise === 0) {
    const activated = await activateOrderEnrollment(db, order.id, { provider: 'free', amountPaise: 0 })
    return {
      orderId: activated.order.id,
      providerOrderId: null,
      amountPaise: 0,
      taxPaise: 0,
      discountPaise: quote.discountPaise,
      mrpPaise: quote.mrpPaise,
      currency: 'INR',
      mode: 'free' as const,
      keyId: null,
      alreadyPaid: true,
      enrollmentId: activated.enrollment.id,
      invoiceNo: activated.order.invoiceNo,
      product: quote.product,
      prefill: { name: user.name, email: user.email ?? '', contact: user.mobile ?? '' },
    }
  }

  const config = await resolveGatewayConfig(db, env)
  const gw = await createGatewayOrder({
    config,
    receipt: order.id,
    amountPaise: order.amountPaise,
    notes: {
      orderId: order.id,
      userId: user.id,
      productType: order.productType,
    },
  })

  await db.order.update({ where: { id: order.id }, data: { providerOrderId: gw.providerOrderId } })

  return {
    orderId: order.id,
    providerOrderId: gw.providerOrderId,
    amountPaise: order.amountPaise,
    taxPaise: quote.taxPaise,
    discountPaise: quote.discountPaise,
    mrpPaise: quote.mrpPaise,
    currency: 'INR',
    mode: gw.mode,
    gatewayMode: config.mode,
    keyId: gw.keyId,
    alreadyPaid: false,
    product: quote.product,
    prefill: { name: user.name, email: user.email ?? '', contact: user.mobile ?? '' },
  }
}

export async function verifyCheckoutPayment(
  db: Db,
  env: Env,
  userId: string,
  input: { orderId: string; razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string },
) {
  const order = await db.order.findUnique({ where: { id: input.orderId } })
  if (!order || order.userId !== userId) {
    return { status: 404 as const, message: 'Order not found' }
  }
  if (order.providerOrderId && order.providerOrderId !== input.razorpayOrderId) {
    return { status: 400 as const, message: 'Order ID mismatch during verification' }
  }

  const config = await resolveGatewayConfig(db, env)
  const secret = resolvePaymentSecret(config)
  const valid = verifyPaymentSignature({
    providerOrderId: input.razorpayOrderId,
    providerPaymentId: input.razorpayPaymentId,
    signature: input.razorpaySignature,
    secret,
  })

  if (!valid) {
    await db.order.updateMany({
      where: { id: order.id, status: 'CREATED' },
      data: { status: 'FAILED', failureReason: 'Invalid payment signature' },
    })
    return { status: 400 as const, message: 'Payment signature verification failed' }
  }

  const res = await activateOrderEnrollment(db, order.id, {
    provider: config.allowSandbox ? 'sandbox' : 'razorpay',
    providerPaymentId: input.razorpayPaymentId,
    amountPaise: order.amountPaise,
    raw: { source: 'client_verify', gatewayMode: config.mode, razorpayOrderId: input.razorpayOrderId },
  })

  return {
    status: 200 as const,
    data: {
      ok: true,
      orderId: res.order.id,
      invoiceNo: res.order.invoiceNo,
      enrollmentId: res.enrollment.id,
      expiresAt: res.enrollment.expiresAt.toISOString(),
      redirectTo: '/student/test-series',
    },
  }
}

export async function generateSandboxSignature(db: Db, env: Env, providerOrderId: string, providerPaymentId?: string) {
  const config = await resolveGatewayConfig(db, env)
  if (!config.allowSandbox) {
    throw new InputError('Sandbox payment helper is disabled when live/test Razorpay credentials or Production mode are active.')
  }
  const paymentId = providerPaymentId ?? `pay_dev_${randomBytes(6).toString('hex')}`
  const signature = signPaymentPayload(providerOrderId, paymentId, resolvePaymentSecret(config))
  return { razorpayOrderId: providerOrderId, razorpayPaymentId: paymentId, razorpaySignature: signature }
}

export async function processRazorpayWebhook(
  db: Db,
  { eventId, type, payload }: { eventId: string; type: string; payload: Record<string, unknown> },
) {
  let webhookRowId: string
  try {
    const created = await db.webhookEvent.create({
      data: { provider: 'razorpay', eventId, type, payload: payload as Prisma.InputJsonValue },
    })
    webhookRowId = created.id
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code
    if (code === 'P2002') {
      const existing = await db.webhookEvent.findUnique({ where: { provider_eventId: { provider: 'razorpay', eventId } } })
      if (existing?.processedAt) return { ok: true, duplicate: true }
      if (!existing) throw err
      webhookRowId = existing.id
    } else {
      throw err
    }
  }

  try {
    const pld = (payload.payload ?? {}) as {
      payment?: { entity?: { id?: string; order_id?: string; amount?: number; error_description?: string; notes?: { orderId?: string } } }
      order?: { entity?: { id?: string; amount?: number; notes?: { orderId?: string } } }
      refund?: { entity?: { id?: string; payment_id?: string; amount?: number } }
    }

    const payEntity = pld.payment?.entity
    const ordEntity = pld.order?.entity
    const providerOrderId = payEntity?.order_id ?? ordEntity?.id ?? null
    const localOrderId = payEntity?.notes?.orderId ?? ordEntity?.notes?.orderId ?? null

    const order = providerOrderId
      ? await db.order.findFirst({ where: { OR: [{ providerOrderId }, ...(localOrderId ? [{ id: localOrderId }] : [])] } })
      : localOrderId
        ? await db.order.findUnique({ where: { id: localOrderId } })
        : payEntity?.id
          ? await db.order.findFirst({ where: { payments: { some: { providerPaymentId: payEntity.id } } } })
          : pld.refund?.entity?.payment_id
            ? await db.order.findFirst({ where: { payments: { some: { providerPaymentId: pld.refund.entity.payment_id } } } })
            : null

    if (order) {
      if (type === 'payment.captured' || type === 'order.paid') {
        await activateOrderEnrollment(db, order.id, {
          provider: 'razorpay',
          providerPaymentId: payEntity?.id ?? null,
          amountPaise: payEntity?.amount ?? ordEntity?.amount ?? order.amountPaise,
          raw: payload,
        })
      } else if (type === 'payment.failed') {
        await db.$transaction(async (tx) => {
          await tx.order.updateMany({
            where: { id: order.id, status: 'CREATED' },
            data: { status: 'FAILED', failureReason: payEntity?.error_description ?? 'Payment failed at gateway' },
          })
          if (payEntity?.id) {
            await tx.payment.upsert({
              where: { providerPaymentId: payEntity.id },
              create: {
                orderId: order.id,
                provider: 'razorpay',
                providerPaymentId: payEntity.id,
                amountPaise: payEntity.amount ?? order.amountPaise,
                status: 'failed',
                raw: payload as Prisma.InputJsonValue,
              },
              update: { status: 'failed' },
            })
          }
        })
      } else if (type === 'refund.processed' || type === 'payment.refunded') {
        const payId = pld.refund?.entity?.payment_id ?? payEntity?.id ?? null
        await db.$transaction(async (tx) => {
          await tx.order.update({ where: { id: order.id }, data: { status: 'REFUNDED', failureReason: 'Refund processed' } })
          if (payId) {
            await tx.payment.updateMany({ where: { providerPaymentId: payId }, data: { status: 'refunded' } })
          }
          await tx.enrollment.updateMany({
            where: { orderId: order.id, revokedAt: null },
            data: { revokedAt: new Date(), notes: 'Auto-revoked on gateway refund' },
          })
        })
      }
    }

    await db.webhookEvent.update({ where: { id: webhookRowId }, data: { processedAt: new Date(), error: null } })
    return { ok: true, duplicate: false, matchedOrderId: order?.id ?? null }
  } catch (err: unknown) {
    await db.webhookEvent.update({
      where: { id: webhookRowId },
      data: { error: err instanceof Error ? err.message.slice(0, 2000) : 'Webhook processing error' },
    })
    throw err
  }
}

export async function reconcileOrder(db: Db, env: Env, orderId: string) {
  const order = await db.order.findUnique({
    where: { id: orderId },
    include: { payments: true, enrollments: true },
  })
  if (!order) return null

  if (order.status === 'PAID' && order.enrollments.length === 0) {
    const res = await activateOrderEnrollment(db, order.id)
    return { order: res.order, enrollment: res.enrollment, reconciled: true, action: 'created_missing_enrollment' }
  }

  if ((order.status === 'CREATED' || order.status === 'FAILED') && order.providerOrderId) {
    const config = await resolveGatewayConfig(db, env)
    const gatewayPayments = await fetchGatewayOrderPayments(config, order.providerOrderId)
    const captured = gatewayPayments.find((p) => p.status === 'captured')
    if (captured) {
      const res = await activateOrderEnrollment(db, order.id, {
        provider: 'razorpay',
        providerPaymentId: captured.id,
        amountPaise: captured.amount,
        raw: captured,
      })
      return { order: res.order, enrollment: res.enrollment, reconciled: true, action: 'activated_from_gateway' }
    }
  }

  return { order, enrollment: order.enrollments[0] ?? null, reconciled: false, action: 'no_change' }
}
