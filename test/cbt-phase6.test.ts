import { describe, expect, it } from 'vitest'
import { checkTestAccess, doesEnrollmentUnlockTest } from '../src/modules/enrollment/entitlements.js'
import { signPaymentPayload, signWebhookBody, verifyPaymentSignature, verifyWebhookSignature } from '../src/modules/payments/razorpay.js'
import { computePriceQuote, processRazorpayWebhook } from '../src/modules/payments/service.js'

const makeTestTarget = (overrides: Record<string, unknown> = {}) => ({
  id: 'test_1',
  status: 'PUBLISHED',
  isFree: false,
  seriesId: 'series_ssc',
  examId: 'exam_cgl',
  availableFrom: null,
  availableUntil: null,
  attemptLimit: null,
  exam: { id: 'exam_cgl', categoryId: 'cat_ssc' },
  sections: [{ subjectId: 'sub_quant' }],
  freeTests: [],
  ...overrides,
})

describe('Phase 6 Payments, Webhooks & Centralized Test Access Control', () => {
  it('computes server quotes with coupons and inclusive GST accurately', () => {
    const q1 = computePriceQuote({
      mrpRupees: 999,
      priceRupees: 590,
      gstRatePercent: 18,
      coupon: { id: 'c1', code: 'OFF50', type: 'FLAT', value: 590, label: 'Free!' },
    })
    expect(q1.mrpPaise).toBe(99900)
    expect(q1.discountPaise).toBe(59000)
    expect(q1.amountPaise).toBe(0)
    expect(q1.taxPaise).toBe(0)

    const q2 = computePriceQuote({
      mrpRupees: 999,
      priceRupees: 590,
      gstRatePercent: 18,
      coupon: null,
    })
    expect(q2.amountPaise).toBe(59000)
    expect(q2.taxPaise).toBe(9000) // 50000 + 9000 GST = 59000 paise
  })

  it('verifies Razorpay payment & webhook HMAC-SHA256 signatures strictly', () => {
    const secret = 'rzp_test_secret_key'
    const sig = signPaymentPayload('order_123', 'pay_456', secret)
    expect(verifyPaymentSignature({ providerOrderId: 'order_123', providerPaymentId: 'pay_456', signature: sig, secret })).toBe(true)
    expect(verifyPaymentSignature({ providerOrderId: 'order_123', providerPaymentId: 'pay_tampered', signature: sig, secret })).toBe(false)

    const raw = JSON.stringify({ event: 'payment.captured', id: 'evt_1' })
    const whSig = signWebhookBody(raw, 'wh_secret')
    expect(verifyWebhookSignature({ rawBody: raw, signature: whSig, secret: 'wh_secret' })).toBe(true)
    expect(verifyWebhookSignature({ rawBody: `${raw} `, signature: whSig, secret: 'wh_secret' })).toBe(false)
  })

  it('handles idempotent webhook delivery on duplicate eventId without double work', async () => {
    const processedEvent = { id: 'wh_1', provider: 'razorpay', eventId: 'evt_dup', processedAt: new Date() }
    const mockDb = {
      webhookEvent: {
        create: async () => {
          const err = new Error('Unique violation') as Error & { code?: string }
          err.code = 'P2002'
          throw err
        },
        findUnique: async () => processedEvent,
      },
    }

    const res = await processRazorpayWebhook(mockDb as never, {
      eventId: 'evt_dup',
      type: 'payment.captured',
      payload: { event: 'payment.captured' },
    })
    expect(res).toEqual({ ok: true, duplicate: true })
  })

  it('evaluates enrollment predicates for active, expired, revoked, PassEntitlement, and subjectScope', () => {
    const now = new Date('2026-12-08T10:00:00Z')
    const future = new Date('2027-06-08T10:00:00Z')
    const past = new Date('2026-12-01T10:00:00Z')
    const target = makeTestTarget()

    // Authorized active series enrollment
    expect(
      doesEnrollmentUnlockTest(
        { id: 'e1', productType: 'SERIES', seriesId: 'series_ssc', passId: null, revokedAt: null, startsAt: past, expiresAt: future, subjectScope: null },
        target,
        now,
      ),
    ).toBe(true)

    // Unauthorized: expired enrollment
    expect(
      doesEnrollmentUnlockTest(
        { id: 'e2', productType: 'SERIES', seriesId: 'series_ssc', passId: null, revokedAt: null, startsAt: past, expiresAt: past, subjectScope: null },
        target,
        now,
      ),
    ).toBe(false)

    // Unauthorized: revoked enrollment
    expect(
      doesEnrollmentUnlockTest(
        { id: 'e3', productType: 'SERIES', seriesId: 'series_ssc', passId: null, revokedAt: now, startsAt: past, expiresAt: future, subjectScope: null },
        target,
        now,
      ),
    ).toBe(false)

    // Pass allExams vs PassEntitlement scope
    expect(
      doesEnrollmentUnlockTest(
        {
          id: 'e4',
          productType: 'PASS',
          seriesId: null,
          passId: 'pass_pro',
          revokedAt: null,
          startsAt: past,
          expiresAt: future,
          subjectScope: null,
          pass: { active: true, allExams: false, entitlements: [{ seriesId: null, examId: null, categoryId: 'cat_ssc', subjectId: null }] },
        },
        target,
        now,
      ),
    ).toBe(true)

    expect(
      doesEnrollmentUnlockTest(
        {
          id: 'e5',
          productType: 'PASS',
          seriesId: null,
          passId: 'pass_rail',
          revokedAt: null,
          startsAt: past,
          expiresAt: future,
          subjectScope: null,
          pass: { active: true, allExams: false, entitlements: [{ seriesId: null, examId: 'exam_ntpc', categoryId: null, subjectId: null }] },
        },
        target,
        now,
      ),
    ).toBe(false)

    // Unauthorized when subjectScope does not overlap test section subjects
    expect(
      doesEnrollmentUnlockTest(
        { id: 'e6', productType: 'SERIES', seriesId: 'series_ssc', passId: null, revokedAt: null, startsAt: past, expiresAt: future, subjectScope: ['sub_english'] },
        target,
        now,
      ),
    ).toBe(false)
  })

  it('enforces checkTestAccess for authorized, unauthorized, free, attempt-limited, and revoked-mid-attempt scenarios', async () => {
    const future = new Date(Date.now() + 86_400_000)
    const past = new Date(Date.now() - 86_400_000)

    const createMockDb = ({
      test = makeTestTarget(),
      activeAttempt = null as { id: string; enrollmentId: string | null; expiresAt: Date | null; enrollment: { revokedAt: Date | null } | null } | null,
      attemptCount = 0,
      enrollments = [] as Record<string, unknown>[],
    }) => ({
      test: { findUnique: async () => test },
      attempt: {
        findFirst: async () => activeAttempt,
        count: async () => attemptCount,
      },
      enrollment: { findMany: async () => enrollments },
    })

    // 1. Unauthorized: paid test with zero enrollments
    const unauth = await checkTestAccess(createMockDb({}) as never, 'u1', 'test_1')
    expect(unauth.allowed).toBe(false)
    expect(unauth.isFreeAccess).toBe(false)

    // 2. Authorized: free test without purchase
    const freeOk = await checkTestAccess(createMockDb({ test: makeTestTarget({ isFree: true }) }) as never, 'u1', 'test_1')
    expect(freeOk).toEqual({ allowed: true, enrollmentId: null, isFreeAccess: true })

    // 3. Authorized: paid test unlocked by active SERIES enrollment
    const paidOk = await checkTestAccess(
      createMockDb({
        enrollments: [
          { id: 'enr_1', productType: 'SERIES', seriesId: 'series_ssc', passId: null, revokedAt: null, startsAt: past, expiresAt: future, subjectScope: null, pass: null },
        ],
      }) as never,
      'u1',
      'test_1',
    )
    expect(paidOk).toEqual({ allowed: true, enrollmentId: 'enr_1', isFreeAccess: false })

    // 4. Unauthorized: attempt limit exhausted
    const limited = await checkTestAccess(
      createMockDb({ test: makeTestTarget({ isFree: true, attemptLimit: 1 }), attemptCount: 1 }) as never,
      'u1',
      'test_1',
    )
    expect(limited.allowed).toBe(false)

    // 5. Mid-attempt resume denied if linked enrollment was revoked (refunded)
    const revokedResume = await checkTestAccess(
      createMockDb({
        activeAttempt: { id: 'att_1', enrollmentId: 'enr_1', expiresAt: future, enrollment: { revokedAt: new Date() } },
      }) as never,
      'u1',
      'test_1',
    )
    expect(revokedResume.allowed).toBe(false)
  })
})
