import type { Db } from '../../lib/db.js'

export interface EntitlementResult {
  allowed: boolean
  reason?: string
  enrollmentId?: string | null
  isFreeAccess: boolean
}

export interface EnrollmentLike {
  id: string
  productType: 'SERIES' | 'PASS' | string
  seriesId: string | null
  passId: string | null
  revokedAt: Date | null
  startsAt: Date
  expiresAt: Date
  subjectScope: unknown
  pass?: {
    active: boolean
    allExams: boolean
    entitlements: {
      seriesId: string | null
      examId: string | null
      categoryId: string | null
      subjectId: string | null
    }[]
  } | null
}

export interface TestTargetLike {
  id: string
  seriesId: string | null
  examId: string | null
  exam: { id: string; categoryId: string | null } | null
  sections: { subjectId: string | null }[]
}

/**
 * Pure predicate deciding whether a single Enrollment unlocks a paid Test at `now`.
 */
export function doesEnrollmentUnlockTest(enr: EnrollmentLike, test: TestTargetLike, now = new Date()): boolean {
  if (enr.revokedAt != null) return false
  if (enr.startsAt > now) return false
  if (enr.expiresAt <= now) return false

  const testSubjectIds = test.sections.map((s) => s.subjectId).filter((x): x is string => Boolean(x))
  const scopeSubjects = Array.isArray(enr.subjectScope) ? (enr.subjectScope as string[]) : null
  if (scopeSubjects && scopeSubjects.length > 0 && testSubjectIds.length > 0) {
    const hasSubjectOverlap = testSubjectIds.some((sid) => scopeSubjects.includes(sid))
    if (!hasSubjectOverlap) return false
  }

  if (enr.productType === 'SERIES' && test.seriesId && enr.seriesId === test.seriesId) {
    return true
  }

  if (enr.productType === 'PASS' && enr.pass?.active) {
    if (enr.pass.allExams) return true
    return enr.pass.entitlements.some((ent) => {
      if (ent.seriesId && ent.seriesId === test.seriesId) return true
      if (ent.examId && ent.examId === test.examId) return true
      if (ent.categoryId && test.exam?.categoryId === ent.categoryId) return true
      if (ent.subjectId && testSubjectIds.includes(ent.subjectId)) return true
      return false
    })
  }

  return false
}

/**
 * Centralized server-side entitlement guard.
 * Validates free test access, active TestSeries / Pass enrollments, PassEntitlement scopes,
 * availability windows, attempt limits, revocation, and mid-attempt expiry rules.
 */
export async function checkTestAccess(
  db: Db,
  userId: string,
  testId: string,
  { allowResumeOnly = false }: { allowResumeOnly?: boolean } = {},
): Promise<EntitlementResult> {
  const now = new Date()
  const test = await db.test.findUnique({
    where: { id: testId },
    include: {
      exam: { select: { id: true, categoryId: true } },
      sections: { select: { subjectId: true } },
      freeTests: { where: { status: 'PUBLISHED' }, select: { id: true, attemptLimit: true, availableFrom: true, availableUntil: true } },
    },
  })

  if (!test || test.status !== 'PUBLISHED') {
    return { allowed: false, reason: 'This test is not currently published.', isFreeAccess: false }
  }

  // Check if user already has an active IN_PROGRESS attempt (allowed within attempt.expiresAt unless enrollment was revoked)
  const activeAttempt = await db.attempt.findFirst({
    where: { userId, testId, status: 'IN_PROGRESS' },
    select: { id: true, enrollmentId: true, expiresAt: true, enrollment: { select: { revokedAt: true } } },
  })
  if (activeAttempt && (!activeAttempt.expiresAt || activeAttempt.expiresAt > now)) {
    if (activeAttempt.enrollmentId && activeAttempt.enrollment?.revokedAt != null) {
      return { allowed: false, reason: 'Your enrollment access for this test has been revoked.', isFreeAccess: false }
    }
    return { allowed: true, enrollmentId: activeAttempt.enrollmentId, isFreeAccess: test.isFree }
  }
  if (allowResumeOnly) {
    return { allowed: false, reason: 'No active attempt to resume.', isFreeAccess: test.isFree }
  }

  if (test.availableFrom && test.availableFrom > now) {
    return { allowed: false, reason: 'This test is not open yet.', isFreeAccess: test.isFree }
  }
  if (test.availableUntil && test.availableUntil < now) {
    return { allowed: false, reason: 'The availability window for this test has ended.', isFreeAccess: test.isFree }
  }

  // Attempt limit check (non-invalidated attempts)
  const linkedFree = test.freeTests[0] ?? null
  const effectiveLimit = test.attemptLimit ?? linkedFree?.attemptLimit ?? null
  if (effectiveLimit != null) {
    const used = await db.attempt.count({
      where: { userId, testId, status: { not: 'INVALIDATED' } },
    })
    if (used >= effectiveLimit) {
      return { allowed: false, reason: `Attempt limit (${effectiveLimit}) reached for this test.`, isFreeAccess: test.isFree }
    }
  }

  // Free test access (never grants access to non-free paid series tests)
  if (test.isFree || linkedFree) {
    if (linkedFree?.availableFrom && linkedFree.availableFrom > now) {
      return { allowed: false, reason: 'This free test is not open yet.', isFreeAccess: true }
    }
    if (linkedFree?.availableUntil && linkedFree.availableUntil < now) {
      return { allowed: false, reason: 'This free test has expired.', isFreeAccess: true }
    }
    return { allowed: true, enrollmentId: null, isFreeAccess: true }
  }

  // Paid test: check active non-revoked Enrollments
  const enrollments = await db.enrollment.findMany({
    where: {
      userId,
      revokedAt: null,
      startsAt: { lte: now },
      expiresAt: { gt: now },
    },
    include: {
      pass: { include: { entitlements: true } },
    },
  })

  for (const enr of enrollments) {
    if (doesEnrollmentUnlockTest(enr, test, now)) {
      return { allowed: true, enrollmentId: enr.id, isFreeAccess: false }
    }
  }

  return {
    allowed: false,
    reason: 'Purchase the Test Series or an eligible Pass to unlock this test.',
    isFreeAccess: false,
  }
}
