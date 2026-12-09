import { createHmac, randomBytes } from 'node:crypto'
import type { Env } from '../../config/env.js'
import { safeEqual } from '../../lib/password.js'

const SANDBOX_FALLBACK_SECRET = 'examcampus_dev_sandbox_payment_secret_only'

export function resolvePaymentSecret(env: Pick<Env, 'RAZORPAY_KEY_SECRET' | 'NODE_ENV'>) {
  if (env.RAZORPAY_KEY_SECRET) return env.RAZORPAY_KEY_SECRET
  if (env.NODE_ENV !== 'production') return SANDBOX_FALLBACK_SECRET
  throw new Error('RAZORPAY_KEY_SECRET is not configured')
}

export function resolveWebhookSecret(env: Pick<Env, 'RAZORPAY_WEBHOOK_SECRET' | 'RAZORPAY_KEY_SECRET' | 'NODE_ENV'>) {
  if (env.RAZORPAY_WEBHOOK_SECRET) return env.RAZORPAY_WEBHOOK_SECRET
  if (env.NODE_ENV !== 'production') return env.RAZORPAY_KEY_SECRET ?? SANDBOX_FALLBACK_SECRET
  throw new Error('RAZORPAY_WEBHOOK_SECRET is not configured')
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
  if (!providerOrderId || !providerPaymentId || !signature) return false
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
  if (!signature) return false
  const expected = signWebhookBody(rawBody, secret)
  return safeEqual(expected, signature.trim().toLowerCase())
}

export function canUseSandboxPayment(env: Pick<Env, 'NODE_ENV' | 'PAYMENT_PROVIDER' | 'RAZORPAY_KEY_ID' | 'RAZORPAY_KEY_SECRET'>) {
  return env.NODE_ENV !== 'production' && (env.PAYMENT_PROVIDER === 'mock' || !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET)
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
 * Creates a payment order on Razorpay REST API, or a signed sandbox order in non-production dev/test.
 */
export async function createGatewayOrder({
  env,
  receipt,
  amountPaise,
  currency = 'INR',
  notes = {},
}: {
  env: Env
  receipt: string
  amountPaise: number
  currency?: string
  notes?: Record<string, string>
}): Promise<GatewayOrderResult> {
  if (canUseSandboxPayment(env)) {
    return {
      providerOrderId: `order_dev_${randomBytes(8).toString('hex')}`,
      mode: 'sandbox',
      keyId: env.RAZORPAY_KEY_ID || 'rzp_test_sandbox',
    }
  }

  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new Error('Payment gateway credentials are missing')
  }

  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: authHeader(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET),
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
    keyId: env.RAZORPAY_KEY_ID,
  }
}

export async function fetchGatewayOrderPayments(env: Env, providerOrderId: string) {
  if (canUseSandboxPayment(env) || !env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    return [] as { id: string; status: string; amount: number; currency: string; amount_refunded?: number }[]
  }
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(providerOrderId)}/payments`, {
    headers: { Authorization: authHeader(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET) },
  })
  if (!res.ok) return []
  const data = (await res.json()) as { items?: { id: string; status: string; amount: number; currency: string; amount_refunded?: number }[] }
  return data.items ?? []
}
