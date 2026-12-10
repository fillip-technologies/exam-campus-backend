import { createHmac, randomBytes } from 'node:crypto'
import type { Env } from '../../config/env.js'
import type { Db } from '../../lib/db.js'
import { safeEqual } from '../../lib/password.js'

const SANDBOX_FALLBACK_SECRET = 'examcampus_dev_sandbox_payment_secret_only'

export type GatewayMode = 'DEVELOPMENT' | 'PRODUCTION'

export interface GatewayRuntimeConfig {
  mode: GatewayMode
  keyId: string
  keySecret: string
  webhookSecret: string
  allowSandbox: boolean
}

/**
 * Loads active Razorpay configuration from DB (`PaymentSetting`, managed by SUPER_ADMIN),
 * falling back cleanly to `.env` defaults when DB settings aren't saved yet.
 */
export async function resolveGatewayConfig(db: Db, env: Env): Promise<GatewayRuntimeConfig> {
  const row = await db.paymentSetting.findUnique({ where: { id: 1 } }).catch(() => null)
  const mode: GatewayMode = row?.mode ?? (env.NODE_ENV === 'production' ? 'PRODUCTION' : 'DEVELOPMENT')

  if (mode === 'PRODUCTION') {
    const keyId = row?.prodKeyId?.trim() || env.RAZORPAY_KEY_ID?.trim() || ''
    const keySecret = row?.prodKeySecret?.trim() || env.RAZORPAY_KEY_SECRET?.trim() || ''
    const webhookSecret = row?.prodWebhookSecret?.trim() || env.RAZORPAY_WEBHOOK_SECRET?.trim() || keySecret
    return {
      mode: 'PRODUCTION',
      keyId,
      keySecret,
      webhookSecret,
      allowSandbox: false, // Sandbox is never allowed in Production mode
    }
  }

  const keyId = row?.devKeyId?.trim() || env.RAZORPAY_KEY_ID?.trim() || ''
  const keySecret = row?.devKeySecret?.trim() || env.RAZORPAY_KEY_SECRET?.trim() || ''
  const webhookSecret = row?.devWebhookSecret?.trim() || env.RAZORPAY_WEBHOOK_SECRET?.trim() || keySecret || SANDBOX_FALLBACK_SECRET
  const sandboxFallback = row?.sandboxFallback ?? true
  const allowSandbox = env.NODE_ENV !== 'production' && (env.PAYMENT_PROVIDER === 'mock' || (sandboxFallback && (!keyId || !keySecret)))

  return {
    mode: 'DEVELOPMENT',
    keyId,
    keySecret,
    webhookSecret,
    allowSandbox,
  }
}

export function resolvePaymentSecret(cfg: Pick<GatewayRuntimeConfig, 'mode' | 'keySecret' | 'allowSandbox'>) {
  if (cfg.keySecret) return cfg.keySecret
  if (cfg.mode === 'DEVELOPMENT' && cfg.allowSandbox) return SANDBOX_FALLBACK_SECRET
  throw new Error(`Razorpay ${cfg.mode.toLowerCase()} secret key is not configured`)
}

export function resolveWebhookSecret(cfg: Pick<GatewayRuntimeConfig, 'mode' | 'webhookSecret' | 'keySecret' | 'allowSandbox'>) {
  if (cfg.webhookSecret) return cfg.webhookSecret
  if (cfg.keySecret) return cfg.keySecret
  if (cfg.mode === 'DEVELOPMENT' && cfg.allowSandbox) return SANDBOX_FALLBACK_SECRET
  throw new Error('Razorpay webhook secret is not configured')
}

export function signPaymentPayload(providerOrderId: string, providerPaymentId: string, secret: string) {
  return createHmac('sha256', secret).update(`${providerOrderId}|${providerPaymentId}`).digest('hex')
}

export function verifyPaymentSignature({
  providerOrderId,
  providerPaymentId,
  signature,
  secret,
}: {
  providerOrderId: string
  providerPaymentId: string
  signature: string
  secret: string
}) {
  if (!providerOrderId || !providerPaymentId || !signature || !secret) return false
  const expected = signPaymentPayload(providerOrderId, providerPaymentId, secret)
  return safeEqual(expected, signature.trim().toLowerCase())
}

export function signWebhookBody(rawBody: string | Buffer, secret: string) {
  return createHmac('sha256', secret).update(rawBody).digest('hex')
}

export function verifyWebhookSignature({
  rawBody,
  signature,
  secret,
}: {
  rawBody: string | Buffer
  signature: string | undefined
  secret: string
}) {
  if (!signature || !secret) return false
  const expected = signWebhookBody(rawBody, secret)
  return safeEqual(expected, signature.trim().toLowerCase())
}

function authHeader(keyId: string, keySecret: string) {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`
}

export interface GatewayOrderResult {
  providerOrderId: string
  mode: 'razorpay' | 'sandbox'
  keyId: string
}

/**
 * Creates a payment order via Razorpay Orders API (using active Development Test or Production Live keys),
 * or falls back to a signed sandbox order in Development when keys aren't provided.
 */
export async function createGatewayOrder({
  config,
  receipt,
  amountPaise,
  currency = 'INR',
  notes = {},
}: {
  config: GatewayRuntimeConfig
  receipt: string
  amountPaise: number
  currency?: string
  notes?: Record<string, string>
}): Promise<GatewayOrderResult> {
  if (config.allowSandbox) {
    return {
      providerOrderId: `order_dev_${randomBytes(8).toString('hex')}`,
      mode: 'sandbox',
      keyId: config.keyId || 'rzp_test_sandbox',
    }
  }

  if (!config.keyId || !config.keySecret) {
    throw new Error(`Razorpay ${config.mode} API Key & Secret are not configured in Super Admin → Payment Gateway.`)
  }

  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader(config.keyId, config.keySecret),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency,
      receipt: receipt.slice(0, 40),
      notes,
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Razorpay order creation failed (${res.status}): ${errText.slice(0, 200)}`)
  }

  const data = (await res.json()) as { id: string }
  return {
    providerOrderId: data.id,
    mode: 'razorpay',
    keyId: config.keyId,
  }
}

export async function fetchGatewayOrderPayments(config: GatewayRuntimeConfig, providerOrderId: string) {
  if (config.allowSandbox || !config.keyId || !config.keySecret) {
    return [] as { id: string; status: string; amount: number; currency: string; amount_refunded?: number }[]
  }
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(providerOrderId)}/payments`, {
    headers: { Authorization: authHeader(config.keyId, config.keySecret) },
  })
  if (!res.ok) return []
  const data = (await res.json()) as { items?: { id: string; status: string; amount: number; currency: string; amount_refunded?: number }[] }
  return data.items ?? []
}

/** Verifies Razorpay Key ID & Secret Key via lightweight Orders GET call. */
export async function testRazorpayCredentials(keyId: string, keySecret: string) {
  const res = await fetch('https://api.razorpay.com/v1/orders?count=1', {
    headers: { Authorization: authHeader(keyId, keySecret) },
  })
  if (res.ok) return { ok: true as const, message: 'Razorpay API Key ID and Secret Key verified successfully.' }
  const errText = await res.text().catch(() => '')
  return {
    ok: false as const,
    status: res.status,
    message: res.status === 401 ? 'Authentication failed: Invalid Razorpay Key ID or Secret Key.' : `Razorpay responded ${res.status}: ${errText.slice(0, 180)}`,
  }
}
