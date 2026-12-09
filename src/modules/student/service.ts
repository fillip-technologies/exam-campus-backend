import type { Db } from '../../lib/db.js'
import { round2 } from '../../modules/results/evaluation.js'
import { isPolicyReleased } from '../results/service.js'
import { doesEnrollmentUnlockTest, type EnrollmentLike, type TestTargetLike } from '../enrollment/entitlements.js'

const enrollmentStatus = (e: { revokedAt: Date | null; expiresAt: Date }, now = new Date()): 'ACTIVE' | 'EXPIRED' | 'REVOKED' => {
  if (e.revokedAt) return 'REVOKED'
  if (e.expiresAt <= now) return 'EXPIRED'
  return 'ACTIVE'
}

export function resolveTestTileStatus({
  test,
  enrollments,
  attemptsForTest,
  now = new Date(),
}: {
  test: TestTargetLike & {
    status?: string
    isFree: boolean
    attemptLimit: number | null
    availableFrom: Date | null
    availableUntil: Date | null
    freeTests: { attemptLimit: number | null; availableFrom: Date | null; availableUntil: Date | null }[]
  }
  enrollments: EnrollmentLike[]
  attemptsForTest: { id: string; status: string; score: unknown; maxScore: unknown; expiresAt: Date | null; enrollmentId: string | null }[]
  now?: Date
}) {
  const activeAttempt = attemptsForTest.find((a) => a.status === 'IN_PROGRESS' && (!a.expiresAt || a.expiresAt > now))
  if (activeAttempt) {
    return {
      accessStatus: 'IN_PROGRESS' as const,
      unlocked: true,
      canStart: true,
      inProgressAttemptId: activeAttempt.id,
      latestAttemptId: activeAttempt.id,
    }
  }

  const latestFinalized = attemptsForTest.find((a) => a.status !== 'IN_PROGRESS' && a.status !== 'INVALIDATED') ?? null
  const nonInvalidatedCount = attemptsForTest.filter((a) => a.status !== 'INVALIDATED').length
  const linkedFree = test.freeTests[0] ?? null
  const effectiveLimit = test.attemptLimit ?? linkedFree?.attemptLimit ?? null

  const unlocked = Boolean(test.isFree || linkedFree || enrollments.some((e) => doesEnrollmentUnlockTest(e, test, now)))

  if (test.availableFrom && test.availableFrom > now) {
    return { accessStatus: 'UPCOMING' as const, unlocked, canStart: false, inProgressAttemptId: null, latestAttemptId: latestFinalized?.id ?? null }
  }
  if (test.availableUntil && test.availableUntil < now) {
    return { accessStatus: 'EXPIRED' as const, unlocked, canStart: false, inProgressAttemptId: null, latestAttemptId: latestFinalized?.id ?? null }
  }
  if (effectiveLimit != null && nonInvalidatedCount >= effectiveLimit) {
    return { accessStatus: 'LIMIT_REACHED' as const, unlocked, canStart: false, inProgressAttemptId: null, latestAttemptId: latestFinalized?.id ?? null }
  }
  if (!unlocked) {
    return { accessStatus: 'LOCKED' as const, unlocked: false, canStart: false, inProgressAttemptId: null, latestAttemptId: latestFinalized?.id ?? null }
  }
  if (latestFinalized) {
    return { accessStatus: 'COMPLETED' as const, unlocked: true, canStart: true, inProgressAttemptId: null, latestAttemptId: latestFinalized.id }
  }
  return { accessStatus: 'AVAILABLE' as const, unlocked: true, canStart: true, inProgressAttemptId: null, latestAttemptId: null }
}

async function loadActiveEnrollments(db: Db, userId: string, now = new Date()) {
  return db.enrollment.findMany({
    where: { userId, revokedAt: null, startsAt: { lte: now }, expiresAt: { gt: now } },
    orderBy: { expiresAt: 'desc' },
    include: {
      series: { select: { id: true, slug: true, title: true } },
      pass: {
        include: {
          entitlements: {
            include: {
              series: { select: { id: true, title: true, slug: true } },
              exam: { select: { id: true, name: true, slug: true } },
              category: { select: { id: true, label: true, slug: true } },
              subject: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      },
    },
  })
}

export async function getStudentEnrollments(db: Db, userId: string) {
  const now = new Date()
  const rows = await db.enrollment.findMany({
    where: { userId },
    orderBy: [{ startsAt: 'desc' }],
    include: {
      series: {
        select: {
          id: true,
          slug: true,
          title: true,
          subtitle: true,
          stageTag: true,
          posterUrl: true,
          exam: { select: { id: true, name: true, slug: true } },
          _count: { select: { tests: { where: { status: 'PUBLISHED' } } } },
        },
      },
      pass: {
        include: {
          entitlements: {
            include: {
              series: { select: { id: true, title: true, slug: true } },
              exam: { select: { id: true, name: true, slug: true } },
              category: { select: { id: true, label: true, slug: true } },
              subject: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      },
      order: { select: { id: true, invoiceNo: true, amountPaise: true, paidAt: true, status: true } },
    },
  })

  const items = rows.map((r) => ({
    id: r.id,
    productType: r.productType,
    source: r.source,
    status: enrollmentStatus(r, now),
    startsAt: r.startsAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    revokedAt: r.revokedAt?.toISOString() ?? null,
    subjectScope: Array.isArray(r.subjectScope) ? r.subjectScope : null,
    series: r.series
      ? {
          ...r.series,
          publishedTestCount: r.series._count.tests,
        }
      : null,
    pass: r.pass
      ? {
          id: r.pass.id,
          slug: r.pass.slug,
          title: r.pass.title,
          validityMonths: r.pass.validityMonths,
          allExams: r.pass.allExams,
          benefits: r.pass.benefits,
          entitlements: r.pass.entitlements,
        }
      : null,
    order: r.order,
  }))

  return {
    items,
    seriesEnrollments: items.filter((i) => i.productType === 'SERIES'),
    passEnrollments: items.filter((i) => i.productType === 'PASS'),
    activeCount: items.filter((i) => i.status === 'ACTIVE').length,
  }
}

export async function getStudentTestSeries(db: Db, userId: string) {
  const now = new Date()
  const activeEnrs = await loadActiveEnrollments(db, userId, now)
  if (activeEnrs.length === 0) return { items: [], totalSeries: 0 }

  // Fetch all published series + published tests; filter strictly via doesEnrollmentUnlockTest
  const seriesRows = await db.testSeries.findMany({
    where: { status: 'PUBLISHED' },
    orderBy: [{ sort: 'asc' }, { title: 'asc' }],
    include: {
      exam: { select: { id: true, name: true, slug: true, categoryId: true } },
      tests: {
        where: { status: 'PUBLISHED' },
        orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          seriesId: true,
          examId: true,
          title: true,
          kind: true,
          difficulty: true,
          durationMinutes: true,
          totalMarks: true,
          isFree: true,
          attemptLimit: true,
          availableFrom: true,
          availableUntil: true,
          exam: { select: { id: true, name: true, categoryId: true } },
          sections: { select: { subjectId: true, subject: { select: { id: true, name: true } } } },
          freeTests: { where: { status: 'PUBLISHED' }, select: { attemptLimit: true, availableFrom: true, availableUntil: true } },
          _count: { select: { questions: true } },
        },
      },
    },
  })

  const userAttempts = await db.attempt.findMany({
    where: { userId },
    orderBy: { startedAt: 'desc' },
    select: { id: true, testId: true, status: true, score: true, maxScore: true, expiresAt: true, enrollmentId: true },
  })
  const attemptsByTest = new Map<string, typeof userAttempts>()
  for (const a of userAttempts) {
    const arr = attemptsByTest.get(a.testId) ?? []
    arr.push(a)
    attemptsByTest.set(a.testId, arr)
  }

  const unlockedSeries = []

  for (const s of seriesRows) {
    // Check if an active SERIES enrollment or PASS matches the series or any of its tests
    const matchingEnrForSeries = activeEnrs.find((enr) => {
      if (enr.productType === 'SERIES' && enr.seriesId === s.id) return true
      if (enr.productType === 'PASS' && enr.pass?.active) {
        if (enr.pass.allExams) return true
        return enr.pass.entitlements.some(
          (ent) =>
            (ent.seriesId && ent.seriesId === s.id) ||
            (ent.examId && ent.examId === s.examId) ||
            (ent.categoryId && s.exam?.categoryId === ent.categoryId),
        )
      }
      return false
    })

    const unlockedTests = []
    for (const t of s.tests) {
      const canAccess = Boolean(t.isFree || activeEnrs.some((e) => doesEnrollmentUnlockTest(e, t, now)))
      if (!canAccess && !matchingEnrForSeries) continue
      if (!canAccess) continue
      const tile = resolveTestTileStatus({ test: t, enrollments: activeEnrs, attemptsForTest: attemptsByTest.get(t.id) ?? [], now })
      unlockedTests.push({
        id: t.id,
        title: t.title,
        kind: t.kind,
        difficulty: t.difficulty,
        durationMinutes: t.durationMinutes,
        totalMarks: t.totalMarks,
        questionCount: t._count.questions,
        isFree: t.isFree,
        subjects: [...new Set(t.sections.map((sec) => sec.subject?.name).filter(Boolean))],
        ...tile,
      })
    }

    if (matchingEnrForSeries || unlockedTests.length > 0) {
      const sourceEnr =
        matchingEnrForSeries ??
        activeEnrs.find((e) => s.tests.some((t) => doesEnrollmentUnlockTest(e, t, now))) ??
        activeEnrs[0]!
      unlockedSeries.push({
        id: s.id,
        slug: s.slug,
        title: s.title,
        subtitle: s.subtitle,
        stageTag: s.stageTag,
        posterUrl: s.posterUrl,
        examName: s.exam?.name ?? null,
        examSlug: s.exam?.slug ?? null,
        unlockedBy: sourceEnr.productType === 'PASS' ? sourceEnr.pass?.title ?? 'ExamCampus Pass' : 'Direct Purchase',
        expiresAt: sourceEnr.expiresAt.toISOString(),
        testCount: unlockedTests.length,
        completedCount: unlockedTests.filter((t) => t.accessStatus === 'COMPLETED').length,
        tests: unlockedTests,
      })
    }
  }

  return { items: unlockedSeries, totalSeries: unlockedSeries.length }
}

export async function getStudentTests(
  db: Db,
  userId: string,
  filters: {
    examId?: string
    subjectId?: string
    seriesId?: string
    kind?: string
    scope?: 'all' | 'unlocked' | 'free' | 'locked'
    q?: string
    page: number
    pageSize: number
  },
) {
  const now = new Date()
  const activeEnrs = await loadActiveEnrollments(db, userId, now)

  const tests = await db.test.findMany({
    where: {
      status: 'PUBLISHED',
      ...(filters.examId ? { examId: filters.examId } : {}),
      ...(filters.seriesId ? { seriesId: filters.seriesId } : {}),
      ...(filters.kind ? { kind: filters.kind as never } : {}),
      ...(filters.subjectId ? { sections: { some: { subjectId: filters.subjectId } } } : {}),
      ...(filters.q ? { title: { contains: filters.q } } : {}),
    },
    orderBy: [{ sort: 'asc' }, { publishedAt: 'desc' }],
    select: {
      id: true,
      title: true,
      kind: true,
      difficulty: true,
      durationMinutes: true,
      totalMarks: true,
      isFree: true,
      seriesId: true,
      examId: true,
      attemptLimit: true,
      availableFrom: true,
      availableUntil: true,
      exam: { select: { id: true, name: true, slug: true, categoryId: true } },
      series: { select: { id: true, slug: true, title: true } },
      sections: { select: { subjectId: true, subject: { select: { id: true, name: true } } } },
      freeTests: { where: { status: 'PUBLISHED' }, select: { attemptLimit: true, availableFrom: true, availableUntil: true } },
      _count: { select: { questions: true } },
    },
  })

  const attempts = await db.attempt.findMany({
    where: { userId, testId: { in: tests.map((t) => t.id) } },
    orderBy: { startedAt: 'desc' },
    select: { id: true, testId: true, status: true, score: true, maxScore: true, expiresAt: true, enrollmentId: true },
  })
  const attemptsByTest = new Map<string, typeof attempts>()
  for (const a of attempts) {
    const arr = attemptsByTest.get(a.testId) ?? []
    arr.push(a)
    attemptsByTest.set(a.testId, arr)
  }

  const annotated = tests.map((t) => {
    const tile = resolveTestTileStatus({ test: t, enrollments: activeEnrs, attemptsForTest: attemptsByTest.get(t.id) ?? [], now })
    const subjects = t.sections
      .map((s) => (s.subject ? { id: s.subject.id, name: s.subject.name } : null))
      .filter((x): x is { id: string; name: string } => Boolean(x))

    return {
      id: t.id,
      title: t.title,
      kind: t.kind,
      difficulty: t.difficulty,
      durationMinutes: t.durationMinutes,
      totalMarks: t.totalMarks,
      questionCount: t._count.questions,
      isFree: t.isFree,
      exam: t.exam,
      series: t.series,
      subjects,
      enrollHref: t.series?.slug ? `/enroll/${t.series.slug}` : t.exam?.slug ? `/enroll/${t.exam.slug}` : '/test-series',
      ...tile,
    }
  })

  const filtered = annotated.filter((t) => {
    if (filters.scope === 'free') return t.isFree
    if (filters.scope === 'unlocked') return t.unlocked
    if (filters.scope === 'locked') return !t.unlocked
    return true
  })

  const examFacets = [...new Map(annotated.filter((t) => t.exam).map((t) => [t.exam!.id, t.exam!])).values()]
  const subjectFacets = [...new Map(annotated.flatMap((t) => t.subjects).map((s) => [s.id, s])).values()]

  const start = (filters.page - 1) * filters.pageSize
  return {
    items: filtered.slice(start, start + filters.pageSize),
    total: filtered.length,
    page: filters.page,
    pageSize: filters.pageSize,
    facets: { exams: examFacets, subjects: subjectFacets },
  }
}

export async function getStudentHistory(db: Db, userId: string, { page = 1, pageSize = 25, status }: { page?: number; pageSize?: number; status?: string }) {
  const where = { userId, ...(status ? { status: status as never } : {}) }
  const [rows, total] = await Promise.all([
    db.attempt.findMany({
      where,
      orderBy: [{ startedAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        test: {
          select: {
            id: true,
            title: true,
            kind: true,
            totalMarks: true,
            resultPolicy: true,
            resultReleaseAt: true,
            solutionPolicy: true,
            solutionReleaseAt: true,
            exam: { select: { id: true, name: true, slug: true } },
            series: { select: { id: true, title: true, slug: true } },
          },
        },
      },
    }),
    db.attempt.count({ where }),
  ])

  return {
    total,
    page,
    pageSize,
    items: rows.map((a) => {
      const sum = (a.summary ?? {}) as { accuracy?: number; percentage?: number; totalTimeSec?: number; correct?: number; incorrect?: number; attempted?: number; totalQuestions?: number }
      return {
        id: a.id,
        status: a.status,
        startedAt: a.startedAt.toISOString(),
        submittedAt: a.submittedAt?.toISOString() ?? null,
        expiresAt: a.expiresAt?.toISOString() ?? null,
        score: a.correctedScore != null ? Number(a.correctedScore) : a.score != null ? Number(a.score) : null,
        maxScore: a.maxScore != null ? Number(a.maxScore) : a.test.totalMarks,
        rank: a.rank,
        percentile: a.percentile != null ? Number(a.percentile) : null,
        accuracy: sum.accuracy ?? null,
        percentage: sum.percentage ?? null,
        totalTimeSec: sum.totalTimeSec ?? 0,
        test: a.test,
        resultAvailable: a.status !== 'IN_PROGRESS' && isPolicyReleased(a.test.resultPolicy, a.test.resultReleaseAt, a.status, a.resultPublishedAt),
        solutionsAvailable: a.status !== 'IN_PROGRESS' && isPolicyReleased(a.test.solutionPolicy, a.test.solutionReleaseAt, a.status, a.resultPublishedAt),
      }
    }),
  }
}

export async function getStudentAnalytics(db: Db, userId: string) {
  const attempts = await db.attempt.findMany({
    where: { userId, status: { in: ['EVALUATED', 'RESULT_PUBLISHED'] }, score: { not: null } },
    orderBy: [{ submittedAt: 'asc' }],
    include: {
      test: { select: { id: true, title: true, totalMarks: true, exam: { select: { name: true } } } },
      questions: { select: { questionId: true, questionSnapshot: true } },
      answers: { select: { questionId: true, isCorrect: true, timeSpentSec: true } },
    },
  })

  const bySubject: Record<string, { subject: string; total: number; correct: number; incorrect: number; timeSec: number; accuracy: number }> = {}
  let sumAcc = 0
  let sumPct = 0
  let totalTimeSec = 0

  const trend = attempts.map((a) => {
    const score = Number(a.correctedScore ?? a.score ?? 0)
    const maxScore = Number(a.maxScore ?? a.test.totalMarks)
    const sum = (a.summary ?? {}) as { accuracy?: number; percentage?: number; totalTimeSec?: number }
    const pct = sum.percentage ?? (maxScore > 0 ? round2((score / maxScore) * 100) : 0)
    const acc = sum.accuracy ?? 0
    sumAcc += acc
    sumPct += pct
    totalTimeSec += sum.totalTimeSec ?? 0

    const ansMap = new Map(a.answers.map((x) => [x.questionId, x]))
    for (const q of a.questions) {
      const snap = (q.questionSnapshot ?? {}) as { subjectName?: string | null }
      const subName = snap.subjectName || a.test.exam?.name || 'General'
      const ans = ansMap.get(q.questionId)
      bySubject[subName] ??= { subject: subName, total: 0, correct: 0, incorrect: 0, timeSec: 0, accuracy: 0 }
      bySubject[subName]!.total++
      bySubject[subName]!.timeSec += ans?.timeSpentSec ?? 0
      if (ans?.isCorrect === true) bySubject[subName]!.correct++
      else if (ans?.isCorrect === false) bySubject[subName]!.incorrect++
    }

    return {
      attemptId: a.id,
      testTitle: a.test.title,
      submittedAt: a.submittedAt?.toISOString() ?? a.startedAt.toISOString(),
      score,
      maxScore,
      percentage: pct,
      accuracy: acc,
    }
  })

  const subjects = Object.values(bySubject).map((s) => {
    const att = s.correct + s.incorrect
    return { ...s, accuracy: att > 0 ? round2((s.correct / att) * 100) : 0 }
  })

  return {
    totalAttempts: attempts.length,
    averagePercentage: attempts.length > 0 ? round2(sumPct / attempts.length) : 0,
    averageAccuracy: attempts.length > 0 ? round2(sumAcc / attempts.length) : 0,
    totalTimeSec,
    trend: trend.slice(-12),
    subjects,
    strongSubjects: subjects.filter((s) => s.accuracy >= 70).sort((a, b) => b.accuracy - a.accuracy),
    weakSubjects: subjects.filter((s) => s.correct + s.incorrect > 0 && s.accuracy < 60).sort((a, b) => a.accuracy - b.accuracy),
  }
}

export async function getStudentBookmarks(db: Db, userId: string) {
  const rows = await db.questionBookmark.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }],
    include: {
      question: {
        include: {
          subjectRef: { select: { name: true } },
          topicRef: { select: { name: true } },
          options: { orderBy: { sort: 'asc' }, select: { id: true, code: true, body: true, isCorrect: true } },
        },
      },
    },
  })

  return {
    items: rows.map((b) => ({
      id: b.id,
      questionId: b.questionId,
      note: b.note,
      createdAt: b.createdAt.toISOString(),
      question: {
        id: b.question.id,
        type: b.question.type,
        body: b.question.body,
        explanation: b.question.explanation,
        subjectName: b.question.subjectRef?.name ?? b.question.subject ?? null,
        topicName: b.question.topicRef?.name ?? b.question.topic ?? null,
        options: b.question.options,
        numericAnswer: b.question.numericAnswer != null ? Number(b.question.numericAnswer) : null,
      },
    })),
  }
}

export async function getStudentInvoices(db: Db, userId: string) {
  const orders = await db.order.findMany({
    where: { userId },
    orderBy: [{ createdAt: 'desc' }],
    include: {
      payments: { orderBy: { createdAt: 'desc' }, take: 2 },
      enrollments: { select: { id: true, expiresAt: true, revokedAt: true } },
    },
  })

  return {
    items: orders.map((o) => ({
      id: o.id,
      productType: o.productType,
      productTitle: o.productTitle,
      mrpPaise: o.mrpPaise,
      discountPaise: o.discountPaise,
      taxPaise: o.taxPaise,
      amountPaise: o.amountPaise,
      status: o.status,
      invoiceNo: o.invoiceNo,
      billingName: o.billingName,
      billingEmail: o.billingEmail,
      billingState: o.billingState,
      gstin: o.gstin,
      createdAt: o.createdAt.toISOString(),
      paidAt: o.paidAt?.toISOString() ?? null,
      paymentId: o.payments[0]?.providerPaymentId ?? null,
      enrollment: o.enrollments[0]
        ? {
            id: o.enrollments[0].id,
            expiresAt: o.enrollments[0].expiresAt.toISOString(),
            revokedAt: o.enrollments[0].revokedAt?.toISOString() ?? null,
          }
        : null,
    })),
  }
}

export async function getStudentOverview(db: Db, userId: string) {
  const [enrollments, history, analytics, bookmarkCount, orderCount] = await Promise.all([
    getStudentEnrollments(db, userId),
    getStudentHistory(db, userId, { page: 1, pageSize: 5 }),
    getStudentAnalytics(db, userId),
    db.questionBookmark.count({ where: { userId } }),
    db.order.count({ where: { userId, status: 'PAID' } }),
  ])

  const inProgress = history.items.filter((a) => a.status === 'IN_PROGRESS')
  const recentResults = history.items.filter((a) => a.status !== 'IN_PROGRESS')

  return {
    stats: {
      activeEnrollments: enrollments.activeCount,
      activePasses: enrollments.passEnrollments.filter((p) => p.status === 'ACTIVE').length,
      activeSeries: enrollments.seriesEnrollments.filter((s) => s.status === 'ACTIVE').length,
      testsAttempted: history.total,
      averageAccuracy: analytics.averageAccuracy,
      averagePercentage: analytics.averagePercentage,
      bookmarksCount: bookmarkCount,
      paidOrdersCount: orderCount,
    },
    continueAttempts: inProgress,
    recentAttempts: recentResults,
    activeEnrollments: enrollments.items.filter((e) => e.status === 'ACTIVE').slice(0, 6),
    subjectSummary: analytics.subjects.slice(0, 6),
  }
}
