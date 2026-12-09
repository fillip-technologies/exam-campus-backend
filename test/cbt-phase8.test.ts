import { describe, expect, it } from 'vitest'
import { computeCombinedAttemptScore } from '../src/modules/results/manualEvalRoutes.js'
import { broadcastNotifications } from '../src/modules/notifications/service.js'
import { evaluateTypingSubmission, getTypingPassageSession } from '../src/modules/typing/service.js'

describe('Phase 8 Typing Evaluation, Access Control, Manual Grading & Notifications', () => {
  it('evaluates English typing with LCS word alignment without cascading skip penalties', () => {
    const res = evaluateTypingSubmission({
      passageText: 'The quick brown fox jumps over the lazy dog today',
      // Skipped 'brown' intentionally: remaining 9 words must still match accurately
      typedText: 'The quick fox jumps over the lazy dog today',
      durationSeconds: 60,
      minWordCount: 5,
      qualifyingNetWpm: 5,
    })

    expect(res.correctWords).toBe(9)
    expect(res.missingWords).toBe(1)
    expect(res.incorrectWords).toBe(0)
    expect(res.extraWords).toBe(0)
    expect(res.accuracy).toBe(90)
    expect(res.qualified).toBe(true)
  })

  it('evaluates Unicode Hindi typing passages and enforces qualifying Net WPM threshold', () => {
    const res = evaluateTypingSubmission({
      passageText: 'भारत एक विशाल लोकतांत्रिक देश है और इसका संविधान सर्वोच्च है',
      typedText: 'भारत एक विशाल लोकतांत्रिक देश है',
      durationSeconds: 120,
      minWordCount: 5,
      qualifyingNetWpm: 30,
    })

    expect(res.correctWords).toBe(6)
    expect(res.missingWords).toBe(5)
    expect(res.qualified).toBe(false)
    expect(res.errorPercent).toBeGreaterThan(0)
  })

  it('blocks unauthorized access to series-linked typing passages via centralized checkTestAccess', async () => {
    const mockDb = {
      typingPassage: {
        findUnique: async () => ({
          id: 'tp_paid',
          testId: 'test_paid_typing',
          title: 'Paid SSC DEST Mock',
          language: 'en',
          keyboardLayout: 'QWERTY',
          passageText: 'Sample passage text',
          durationSeconds: 600,
          minWordCount: 10,
          qualifyingNetWpm: 35,
          allowBackspace: true,
          allowCopyPaste: false,
          allowAutocomplete: false,
          active: true,
          test: { id: 'test_paid_typing', title: 'SSC DEST', exam: null, series: null },
        }),
      },
      test: {
        findUnique: async () => ({
          id: 'test_paid_typing',
          status: 'PUBLISHED',
          isFree: false,
          seriesId: 'ser_paid',
          examId: 'ex1',
          availableFrom: null,
          availableUntil: null,
          attemptLimit: null,
          exam: { id: 'ex1', categoryId: 'c1' },
          sections: [],
          freeTests: [],
        }),
      },
      attempt: { findFirst: async () => null, count: async () => 0 },
      enrollment: { findMany: async () => [] },
    }

    const res = await getTypingPassageSession(mockDb as never, 'user_1', 'tp_paid')
    expect(res.status).toBe(403)
  })

  it('computes decimal-safe combined attempt scores after manual descriptive grading', () => {
    const out = computeCombinedAttemptScore([2, -0.33, 18.5, 14.25], 50)
    expect(out.totalScore).toBe(34.42)
    expect(out.percentage).toBe(68.84)
  })

  it('broadcasts notifications only to active enrolled students of a target series', async () => {
    const inserted: unknown[] = []
    const mockDb = {
      enrollment: {
        findMany: async () => [{ userId: 'u1' }, { userId: 'u2' }],
      },
      notification: {
        createMany: async ({ data }: { data: unknown[] }) => {
          inserted.push(...data)
          return { count: data.length }
        },
      },
    }

    const out = await broadcastNotifications(mockDb as never, {
      audience: 'SERIES_ENROLLED',
      seriesId: 'ser_1',
      type: 'SCHEDULED_TEST',
      title: 'Live Mock Opens Soon',
      body: 'Join SSC CGL Live Mock at 10 AM.',
      linkUrl: '/student/tests',
    })

    expect(out.sentCount).toBe(2)
    expect(inserted).toHaveLength(2)
  })
})
