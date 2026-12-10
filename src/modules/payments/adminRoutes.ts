import type { FastifyPluginAsync } from 'fastify'
import { z } from 'zod'
import type { Env } from '../../config/env.js'
import { InputError } from '../admin/crud.js'
import { resolveGatewayConfig, testRazorpayCredentials } from './razorpay.js'

const optTrim = (max = 256) => z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? null : v), z.string().trim().max(max).nullable()).optional()

function maskSecret(secret: string | null | undefined) {
  if (!secret) return null
  const s = secret.trim()
  if (!s) return null
  if (s.length <= 4) return '••••'
  return `••••••••${s.slice(-4)}`
}

const paymentSettingInput = z.object({
  mode: z.enum(['DEVELOPMENT', 'PRODUCTION']),
  devKeyId: optTrim(191),
  devKeySecret: optTrim(500),
  devWebhookSecret: optTrim(500),
  prodKeyId: optTrim(191),
  prodKeySecret: optTrim(500),
  prodWebhookSecret: optTrim(500),
  sandboxFallback: z.boolean().default(true),
  clearDevKeySecret: z.boolean().optional(),
  clearDevWebhookSecret: z.boolean().optional(),
  clearProdKeySecret: z.boolean().optional(),
  clearProdWebhookSecret: z.boolean().optional(),
})

/**
 * Super-Admin-only Razorpay Gateway configuration endpoints under /api/v1/admin/payment-settings*.
 * Secrets are never returned in plaintext once stored; audit logs redact secret values.
 */
export const adminPaymentRoutes: FastifyPluginAsync<{ env: Env }> = async (app, { env }) => {
  const superAdmin = app.requireRole('SUPER_ADMIN')

  app.get('/payment-settings', { preHandler: superAdmin }, async () => {
    const [row, runtime] = await Promise.all([
      app.db.paymentSetting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} }),
      resolveGatewayConfig(app.db, env),
    ])

    return {
      provider: row.provider,
      mode: row.mode,
      devKeyId: row.devKeyId ?? '',
      hasDevKeySecret: Boolean(row.devKeySecret),
      devKeySecretMasked: maskSecret(row.devKeySecret),
      hasDevWebhookSecret: Boolean(row.devWebhookSecret),
      devWebhookSecretMasked: maskSecret(row.devWebhookSecret),
      prodKeyId: row.prodKeyId ?? '',
      hasProdKeySecret: Boolean(row.prodKeySecret),
      prodKeySecretMasked: maskSecret(row.prodKeySecret),
      hasProdWebhookSecret: Boolean(row.prodWebhookSecret),
      prodWebhookSecretMasked: maskSecret(row.prodWebhookSecret),
      sandboxFallback: row.sandboxFallback,
      runtime: {
        activeMode: runtime.mode,
        allowSandbox: runtime.allowSandbox,
        hasActiveKeyId: Boolean(runtime.keyId),
        hasActiveKeySecret: Boolean(runtime.keySecret),
        usingEnvFallback:
          runtime.mode === 'PRODUCTION'
            ? !row.prodKeyId && Boolean(env.RAZORPAY_KEY_ID)
            : !row.devKeyId && Boolean(env.RAZORPAY_KEY_ID),
      },
      webhookPath: '/api/v1/webhooks/razorpay',
      updatedAt: row.updatedAt.toISOString(),
    }
  })

  app.put('/payment-settings', { preHandler: superAdmin }, async (req) => {
    const body = paymentSettingInput.parse(req.body)
    const existing = await app.db.paymentSetting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} })

    const nextDevKeyId = body.devKeyId !== undefined ? body.devKeyId : existing.devKeyId
    const nextProdKeyId = body.prodKeyId !== undefined ? body.prodKeyId : existing.prodKeyId
    const nextDevKeySecret = body.clearDevKeySecret ? null : (body.devKeySecret ?? existing.devKeySecret)
    const nextDevWebhookSecret = body.clearDevWebhookSecret ? null : (body.devWebhookSecret ?? existing.devWebhookSecret)
    const nextProdKeySecret = body.clearProdKeySecret ? null : (body.prodKeySecret ?? existing.prodKeySecret)
    const nextProdWebhookSecret = body.clearProdWebhookSecret ? null : (body.prodWebhookSecret ?? existing.prodWebhookSecret)

    if (body.mode === 'PRODUCTION') {
      const effectiveProdId = nextProdKeyId?.trim() || env.RAZORPAY_KEY_ID?.trim() || ''
      const effectiveProdSecret = nextProdKeySecret?.trim() || env.RAZORPAY_KEY_SECRET?.trim() || ''
      if (!effectiveProdId || !effectiveProdSecret) {
        throw new InputError([
          { path: 'prodKeyId', message: 'Production API Key ID and Secret Key are required before enabling Production mode.' },
        ])
      }
    }

    const updated = await app.db.$transaction(async (tx) => {
      const row = await tx.paymentSetting.update({
        where: { id: 1 },
        data: {
          mode: body.mode,
          devKeyId: nextDevKeyId,
          devKeySecret: nextDevKeySecret,
          devWebhookSecret: nextDevWebhookSecret,
          prodKeyId: nextProdKeyId,
          prodKeySecret: nextProdKeySecret,
          prodWebhookSecret: nextProdWebhookSecret,
          sandboxFallback: body.sandboxFallback,
          updatedById: req.auth!.id,
        },
      })
      await tx.auditLog.create({
        data: {
          actorId: req.auth!.id,
          action: 'paymentSetting.update',
          entityType: 'paymentSetting',
          entityId: '1',
          diff: {
            mode: body.mode,
            sandboxFallback: body.sandboxFallback,
            devKeyId: nextDevKeyId ?? null,
            prodKeyId: nextProdKeyId ?? null,
            devKeySecret: body.devKeySecret ? '[UPDATED]' : body.clearDevKeySecret ? '[CLEARED]' : '[UNCHANGED]',
            prodKeySecret: body.prodKeySecret ? '[UPDATED]' : body.clearProdKeySecret ? '[CLEARED]' : '[UNCHANGED]',
          },
          ip: req.ip,
        },
      })
      return row
    })

    const runtime = await resolveGatewayConfig(app.db, env)
    return {
      ok: true,
      mode: updated.mode,
      devKeyId: updated.devKeyId ?? '',
      hasDevKeySecret: Boolean(updated.devKeySecret),
      devKeySecretMasked: maskSecret(updated.devKeySecret),
      hasDevWebhookSecret: Boolean(updated.devWebhookSecret),
      devWebhookSecretMasked: maskSecret(updated.devWebhookSecret),
      prodKeyId: updated.prodKeyId ?? '',
      hasProdKeySecret: Boolean(updated.prodKeySecret),
      prodKeySecretMasked: maskSecret(updated.prodKeySecret),
      hasProdWebhookSecret: Boolean(updated.prodWebhookSecret),
      prodWebhookSecretMasked: maskSecret(updated.prodWebhookSecret),
      sandboxFallback: updated.sandboxFallback,
      runtime: {
        activeMode: runtime.mode,
        allowSandbox: runtime.allowSandbox,
        hasActiveKeyId: Boolean(runtime.keyId),
        hasActiveKeySecret: Boolean(runtime.keySecret),
      },
      webhookPath: '/api/v1/webhooks/razorpay',
      updatedAt: updated.updatedAt.toISOString(),
    }
  })

  app.post('/payment-settings/test', { preHandler: superAdmin }, async (req) => {
    const body = z
      .object({
        mode: z.enum(['DEVELOPMENT', 'PRODUCTION']),
        keyId: optTrim(191),
        keySecret: optTrim(500),
      })
      .parse(req.body)

    const existing = await app.db.paymentSetting.findUnique({ where: { id: 1 } })
    const keyId =
      body.keyId || (body.mode === 'PRODUCTION' ? existing?.prodKeyId : existing?.devKeyId) || env.RAZORPAY_KEY_ID || ''
    const keySecret =
      body.keySecret || (body.mode === 'PRODUCTION' ? existing?.prodKeySecret : existing?.devKeySecret) || env.RAZORPAY_KEY_SECRET || ''

    if (!keyId || !keySecret) {
      return { ok: false, message: `Enter both ${body.mode} Key ID and Secret Key before verifying.` }
    }
    return testRazorpayCredentials(keyId, keySecret)
  })
}
