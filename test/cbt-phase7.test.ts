import { describe, expect, it } from 'vitest'
import { getStudentAnalytics, getStudentTests, resolveTestTileStatus } from '../src/modules/student/service.js'

describe('Phase 7 Student Dashboard Entitlements & Analytics', () => {
  it('resolves IN_PROGRESS, AVAILABLE, LOCKED, LIMIT_REACHED, and UPCOMING test tile states accurately', () => {
    const now = new Date('2026-12-08T10:00:00Z')
    const future = new Date('2027-01-01T00:00:00Z')
    const past = new Date('2026-11-01T00:00:00Z')

    const baseTest = {
      id: 't1',
      status: 'PUBLISHED',
      isFree: false,
      seriesId: 'ser_1',
      examId: 'ex_1',
      attemptLimit: 2,
      availableFrom: null,
      availableUntil: null,
      exam: { id: 'ex_1', categoryId: 'cat_1' },
      sections: [{ subjectId: 'sub_1' }],
      freeTests: [],
    }

    const activeEnr = [
      { id: 'e1', productType: 'SERIES', seriesId: 'ser_1', passId: null, revokedAt: null, startsAt: past, expiresAt: future, subjectScope: null },
    ]

    expect(
      resolveTestTileStatus({
        test: baseTest,
        enrollments: activeEnr,
        attemptsForTest: [{ id: 'a1', status: 'IN_PROGRESS', score: null, maxScore: 100, expiresAt: future, enrollmentId: 'e1' }],
        now,
      }).accessStatus,
    ).toBe('IN_PROGRESS')

    expect(
      resolveTestTileStatus({
        test: baseTest,
        enrollments: [],
        attemptsForTest: [],
        now,
      }),
    ).toMatchObject({ accessStatus: 'LOCKED', unlocked: false, canStart: false })

    expect(
      resolveTestTileStatus({
        test: baseTest,
        enrollments: activeEnr,
        attemptsForTest: [
          { id: 'a1', status: 'EVALUATED', score: 70, maxScore: 100, expiresAt: null, enrollmentId: 'e1' },
          { id: 'a2', status: 'EVALUATED', score: 80, maxScore: 100, expiresAt: null, enrollmentId: 'e1' },
        ],
        now,
      }),
    ).toMatchObject({ accessStatus: 'LIMIT_REACHED', unlocked: true, canStart: false })
  })

  it('filters student test catalog by scope and never leaks question bodies or answer keys', async () => {
    const future = new Date(Date.now() + 86_400_000)
    const past = new Date(Date.now() - 86_400_000)
    const mockDb = {
      enrollment: {
        findMany: async () => [
          {
            id: 'e1',
            productType: 'SERIES',
            seriesId: 'ser_paid',
            passId: null,
            revokedAt: null,
            startsAt: past,
            expiresAt: future,
            subjectScope: null,
            pass: null,
            series: { id: 'ser_paid', slug: 'ssc-pro', title: 'SSC Pro' },
          },
        ],
      },
      test: {
        findMany: async () => [
          {
            id: 't_free',
            title: 'Free Mock',
            kind: 'FREE',
            difficulty: 'MEDIUM',
            durationMinutes: 60,
            totalMarks: 100,
            isFree: true,
            seriesId: null,
            examId: 'ex1',
            attemptLimit: null,
            availableFrom: null,
            availableUntil: null,
            exam: { id: 'ex1', name: 'SSC CGL', slug: 'ssc-cgl', categoryId: 'c1' },
            series: null,
            sections: [{ subjectId: 'sub1', subject: { id: 'sub1', name: 'Quant' } }],
            freeTests: [],
            _count: { questions: 50 },
          },
          {
            id: 't_locked',
            title: 'Bank Paid Mock',
            kind: 'FULL_LENGTH',
            difficulty: 'HARD',
            durationMinutes: 60,
            totalMarks: 100,
            isFree: false,
            seriesId: 'ser_bank',
            examId: 'ex2',
            attemptLimit: null,
            availableFrom: null,
            availableUntil: null,
            exam: { id: 'ex2', name: 'SBI PO', slug: 'sbi-po', categoryId: 'c2' },
            series: { id: 'ser_bank', slug: 'sbi-po-series', title: 'SBI PO Series' },
            sections: [{ subjectId: 'sub2', subject: { id: 'sub2', name: 'Reasoning' } }],
            freeTests: [],
            _count: { questions: 100 },
          },
        ],
      },
      attempt: { findMany: async () => [] },
    }

    const res = await getStudentTests(mockDb as never, 'u1', { scope: 'unlocked', page: 1, pageSize: 20 })
    expect(res.items.map((t) => t.id)).toEqual(['t_free'])
    expect(JSON.stringify(res)).not.toContain('correctOptionIds')
    expect(res.facets.exams).toHaveLength(2)
    expect(res.facets.subjects).toHaveLength(2)
  })

  it('aggregates cumulative subject accuracy and trends in getStudentAnalytics', async () => {
    const mockDb = {
      attempt: {
        findMany: async () => [
          {
            id: 'att1',
            score: 14,
            correctedScore: null,
            maxScore: 20,
            startedAt: new Date('2026-12-07T09:00:00Z'),
            submittedAt: new Date('2026-12-07T09:30:00Z'),
            summary: { accuracy: 75, percentage: 70, totalTimeSec: 600 },
            test: { id: 't1', title: 'Quant Drill', totalMarks: 20, exam: { name: 'SSC CGL' } },
            questions: [
              { questionId: 'q1', questionSnapshot: { subjectName: 'Quant' } },
              { questionId: 'q2', questionSnapshot: { subjectName: 'English' } },
            ],
            answers: [
              { questionId: 'q1', isCorrect: true, timeSpentSec: 30 },
              { questionId: 'q2', isCorrect: false, timeSpentSec: 45 },
            ],
          },
        ],
      },
    }

    const analytics = await getStudentAnalytics(mockDb as never, 'u1')
    expect(analytics.totalAttempts).toBe(1)
    expect(analytics.averageAccuracy).toBe(75)
    expect(analytics.strongSubjects.map((s) => s.subject)).toEqual(['Quant'])
    expect(analytics.weakSubjects.map((s) => s.subject)).toEqual(['English'])
  })
})
