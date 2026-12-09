import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'
import { loadEnv } from '../src/config/env.js'

describe('Phase 9 Security, RBAC, IDOR & Webhook Verification Audit (HTTP Inject)', () => {
  const env = loadEnv({
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    DATABASE_URL: 'mysql://examcampus:examcampus@127.0.0.1:3307/examcampus',
    JWT_SECRET: 'test_secret_key_for_vitest_audit_suite_at_least_32_chars',
    RAZORPAY_WEBHOOK_SECRET: 'test_webhook_secret_123',
  })

  const future = new Date(Date.now() + 86_400_000)

  const mockDb = {
    $disconnect: async () => {},
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => ({
        id: where.id,
        name: where.id === 'student_a' ? 'Student A' : 'Support Staff',
        email: `${where.id}@example.com`,
        mobile: null,
        role: where.id === 'student_a' ? 'STUDENT' : 'SUPPORT',
        isActive: true,
      }),
    },
    session: {
      findUnique: async () => ({ revokedAt: null, expiresAt: future }),
    },
    attempt: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        if (where.id === 'attempt_student_b') {
          return {
            id: 'attempt_student_b',
            userId: 'student_b',
            testId: 'test_1',
            status: 'IN_PROGRESS',
            startedAt: new Date(),
            expiresAt: future,
            language: 'en',
            test: {
              id: 'test_1',
              title: 'Demo',
              allowLanguageSwitch: true,
              calculatorAllowed: false,
              roughWorkAllowed: true,
              sectionLocking: false,
              allowSectionSwitch: true,
              totalMarks: 100,
              resultPolicy: 'IMMEDIATE',
              resultReleaseAt: null,
              solutionPolicy: 'IMMEDIATE',
              solutionReleaseAt: null,
              rankingPolicy: 'NONE',
              exam: null,
            },
            sections: [],
            questions: [],
            answers: [],
            user: { name: 'Student B' },
          }
        }
        return null
      },
    },
  }

  let app: Awaited<ReturnType<typeof buildApp>>

  beforeAll(async () => {
    app = await buildApp({ env, db: mockDb as never })
  })

  afterAll(async () => {
    await app.close()
  })

  it('rejects unauthenticated access to CBT, Results, Student, Typing, Payments, and Admin endpoints with 401', async () => {
    const endpoints = [
      { method: 'GET' as const, url: '/api/v1/cbt/tests/t1/instructions' },
      { method: 'GET' as const, url: '/api/v1/results/a1' },
      { method: 'GET' as const, url: '/api/v1/student/overview' },
      { method: 'GET' as const, url: '/api/v1/typing/passages' },
      { method: 'POST' as const, url: '/api/v1/payments/quote', payload: { slug: 'pass' } },
      { method: 'GET' as const, url: '/api/v1/admin/questions' },
    ]
    for (const ep of endpoints) {
      const res = await app.inject({ method: ep.method, url: ep.url, ...(ep.payload ? { payload: ep.payload } : {}) })
      expect(res.statusCode).toBe(401)
    }
  })

  it('enforces RBAC so STUDENT tokens cannot access Admin endpoints (403)', async () => {
    const studentToken = app.jwt.sign({ sub: 'student_a', role: 'STUDENT', sid: 'sess_a' })
    const res1 = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/questions',
      headers: { authorization: `Bearer ${studentToken}` },
    })
    expect(res1.statusCode).toBe(403)

    const res2 = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/enrollments',
      headers: { authorization: `Bearer ${studentToken}` },
    })
    expect(res2.statusCode).toBe(403)
  })

  it('blocks cross-student IDOR access on attempts and results (404)', async () => {
    const studentToken = app.jwt.sign({ sub: 'student_a', role: 'STUDENT', sid: 'sess_a' })
    const resCbt = await app.inject({
      method: 'GET',
      url: '/api/v1/cbt/attempts/attempt_student_b',
      headers: { authorization: `Bearer ${studentToken}` },
    })
    expect(resCbt.statusCode).toBe(404)

    const resResults = await app.inject({
      method: 'GET',
      url: '/api/v1/results/attempt_student_b',
      headers: { authorization: `Bearer ${studentToken}` },
    })
    expect(resResults.statusCode).toBe(404)
  })

  it('rejects Razorpay webhooks with missing or invalid HMAC signatures (400)', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay',
      headers: { 'content-type': 'application/json', 'x-razorpay-signature': 'deadbeef' },
      payload: { id: 'evt_forged', event: 'payment.captured' },
    })
    expect(res.statusCode).toBe(400)
  })

  it('prevents mock payment provider from being enabled in production env validation', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://u:p@127.0.0.1:3306/db',
        JWT_SECRET: 'a_very_long_production_jwt_secret_key_123456',
        PUBLIC_UPLOAD_URL: 'https://api.example.com/uploads',
        ALLOW_OTP_LOG_IN_PRODUCTION: 'true',
        PAYMENT_PROVIDER: 'mock',
      }),
    ).toThrow(/Mock payment provider/i)
  })
})
