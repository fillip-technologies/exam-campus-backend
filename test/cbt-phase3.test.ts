import { describe, expect, it } from 'vitest'
import { computeLiveSeriesCounts } from '../src/modules/public/series.js'
import { validateTestForPublish } from '../src/modules/test-builder/schemas.js'

describe('Phase 3 Test Builder & TestSeries Integration', () => {
  it('validates fixed test publish rules: prevents missing keys, translations, or invalid section timers', () => {
    const valid = validateTestForPublish({
      durationMinutes: 60,
      languages: ['en', 'hi'],
      generationMode: 'FIXED',
      sections: [{ id: 's1', name: 'Quant', durationMinutes: 30, positiveMarks: 2, negativeMarks: 0.5 }],
      questions: [
        {
          questionId: 'q1',
          marks: 2,
          negativeMarks: 0.5,
          type: 'MCQ_SINGLE',
          status: 'PUBLISHED',
          body: {
            schemaVersion: 1,
            translations: { en: [{ type: 'text', value: 'Q1' }], hi: [{ type: 'text', value: 'प्र1' }] },
            commonBlocks: [],
          },
          options: [{ isCorrect: true }, { isCorrect: false }],
          numericAnswer: null,
          numericMin: null,
          numericMax: null,
          acceptedAnswers: null,
          answerKey: null,
        },
      ],
      randomRules: [],
    })
    expect(valid).toEqual([])

    const invalid = validateTestForPublish({
      durationMinutes: 30,
      languages: ['en', 'hi'],
      generationMode: 'FIXED',
      sections: [{ id: 's1', name: 'Quant', durationMinutes: 45, positiveMarks: 1, negativeMarks: 0 }],
      questions: [
        {
          questionId: 'q2',
          marks: 1,
          negativeMarks: 0,
          type: 'NUMERIC',
          status: 'DRAFT',
          body: { schemaVersion: 1, translations: { en: [{ type: 'text', value: 'Missing HI' }] }, commonBlocks: [] },
          options: [],
          numericAnswer: null,
          numericMin: null,
          numericMax: null,
          acceptedAnswers: null,
          answerKey: null,
        },
      ],
      randomRules: [],
    })
    expect(invalid.length).toBeGreaterThanOrEqual(3)
  })

  it('computes live published test counts on TestSeries and preserves fallback static counts', () => {
    const fallback = computeLiveSeriesCounts({
      totalTests: 50,
      fullLengthTests: 20,
      sectionalTests: 15,
      topicTests: 10,
      pyqTests: 5,
      tests: [],
    })
    expect(fallback.totalTests).toBe(50)

    const live = computeLiveSeriesCounts({
      totalTests: 50,
      fullLengthTests: 20,
      sectionalTests: 15,
      topicTests: 10,
      pyqTests: 5,
      tests: [
        { kind: 'FULL_LENGTH', isFree: false },
        { kind: 'SECTIONAL', isFree: false },
        { kind: 'TOPIC', isFree: true },
        { kind: 'PYQ', isFree: false },
      ],
    })
    expect(live).toEqual({ totalTests: 4, fullLengthTests: 1, sectionalTests: 1, topicTests: 1, pyqTests: 1 })
  })
})
