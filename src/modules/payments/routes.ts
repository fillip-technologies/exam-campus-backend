import type { FastifyPluginAsync, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { Env } from '../../config/env.js'
import { resolveGatewayConfig, resolveWebhookSecret, verifyWebhookSignature } from './razorpay.js'
import {
  calculateCheckoutQuote,
  createCheckoutOrder,
  generateSandboxSignature,
  processRazorpayWebhook,
  reconcileOrder,
  verifyCheckoutPayment,
} from './service.js'

/**
 * Payment checkout routes under /api/v1/payments/*.
 * All endpoints except webhooks require authenticated user.
 */
export const paymentRoutes: FastifyPluginAsync<{ env: Env }> = async (app, { env }) => {
  app.addHook('preHandler', app.authenticate)

  app.post('/quote', async (req, reply) => {
    const body = z.object({ slug: z.string().min(1).max(120), couponCode: z.string().max(40).optional() }).parse(req.body)
    const quote = await calculateCheckoutQuote(app.db, env, req.auth!.id, body)
    if (!quote) return reply.notFound('Product not found')
    return quote
  })

  app.post('/orders', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = z
      .object({
        slug: z.string().min(1).max(120),
        couponCode: z.string().max(40).optional(),
        billingName: z.string().trim().min(1).max(120).optional(),
        billingEmail: z.email().optional(),
        billingState: z.string().trim().max(80).optional(),
        gstin: z.string().trim().max(15).optional(),
      })
      .parse(req.body)

    const order = await createCheckoutOrder(app.db, env, req.auth!, body)
    if (!order) return reply.notFound('Product not found')
    return reply.code(201).send(order)
  })

  app.post('/verify', async (req, reply) => {
    const body = z
      .object({
        orderId: z.string().min(1).max(64),
        razorpayOrderId: z.string().min(1).max(128),
        razorpayPaymentId: z.string().min(1).max(128),
        razorpaySignature: z.string().min(1).max(256),
      })
      .parse(req.body)

    const res = await verifyCheckoutPayment(app.db, env, req.auth!.id, body)
    if (res.status !== 200) return reply.code(res.status).send({ statusCode: res.status, error: 'Payment Error', message: res.message })
    return res.data
  })

  app.post('/orders/:orderId/sandbox-sign', async (req, reply) => {
    const config = await resolveGatewayConfig(app.db, env)
    if (!config.allowSandbox) {
      return reply.forbidden('Sandbox signing is disabled when Razorpay API credentials or Production mode are active.')
    }
    const { orderId } = z.object({ orderId: z.string().min(1) }).parse(req.params)
    const order = await app.db.order.findUnique({ where: { id: orderId } })
    if (!order || order.userId !== req.auth!.id) return reply.notFound('Order not found')
    if (!order.providerOrderId) return reply.badRequest('Order has no providerOrderId')
    return generateSandboxSignature(app.db, env, order.providerOrderId)
  })

  app.get('/orders/:orderId', async (req, reply) => {
    const { orderId } = z.object({ orderId: z.string().min(1) }).parse(req.params)
    const order = await app.db.order.findUnique({ where: { id: orderId }, select: { userId: true } })
    if (!order || order.userId !== req.auth!.id) return reply.notFound('Order not found')
    return reconcileOrder(app.db, env, orderId)
  })
}

/**
 * Encapsulated webhook plugin (/api/v1/webhooks/*) capturing exact raw bytes for HMAC verification.
 */
export const webhookRoutes: FastifyPluginAsync<{ env: Env }> = async (app, { env }) => {
  app.addContentTypeParser('application/json', { parseAs: 'buffer' }, (req, body, done) => {
    const rawBuf = Buffer.isBuffer(body) ? body : Buffer.from(body)
    ;(req as FastifyRequest & { rawBody?: Buffer }).rawBody = rawBuf
    try {
      done(null, JSON.parse(rawBuf.toString('utf8')))
    } catch (err) {
      done(err as Error, undefined)
    }
  })

  app.post('/razorpay', async (req, reply) => {
    const rawBody = (req as FastifyRequest & { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}))
    const sigHeader = req.headers['x-razorpay-signature']
    const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader

    const config = await resolveGatewayConfig(app.db, env)
    const secret = resolveWebhookSecret(config)
    if (!verifyWebhookSignature({ rawBody, signature, secret })) {
      return reply.code(400).send({ statusCode: 400, error: 'Bad Request', message: 'Invalid webhook signature' })
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const eventHeader = req.headers['x-razorpay-event-id']
    const eventId = (Array.isArray(eventHeader) ? eventHeader[0] : eventHeader) ?? String(body.id ?? body.event ?? Date.now())
    const type = String(body.event ?? 'unknown')

    const result = await processRazorpayWebhook(app.db, { eventId, type, payload: body })
    return reply.code(200).send(result)
  })
}
