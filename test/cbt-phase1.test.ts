import { describe, expect, it } from 'vitest'
import {
  autosaveAnswerInput,
  multilingualContent,
  normalizeMultilingualContent,
  numericAnswerConfig,
  randomSectionRule,
  typingConfig,
} from '../src/shared/cbtSchemas.js'
import {
  canTransitionAttemptStatus,
  computeQuestionContentHash,
  computeServerDeadline,
  computeVisitState,
  isDeadlineExpired,
  remainingSeconds,
} from '../src/shared/cbtLifecycle.js'

describe('Phase 1 CBT Contracts & Lifecycle', () => {
  it('validates canonical multilingual content blocks with Hindi Unicode & LaTeX', () => {
    const parsed = multilingualContent.parse({
      schemaVersion: 1,
      translations: {
        en: [
          { type: 'text', value: 'Find the positive value of x.' },
          { type: 'latex', value: 'x^2 = 144' },
        ],
        hi: [
          { type: 'text', value: 'x का धनात्मक मान ज्ञात कीजिए।' },
          { type: 'latex', value: 'x^2 = 144' },
        ],
      },
      commonBlocks: [{ type: 'image', url: '/uploads/2026/12/diagram.png', alt: 'Triangle ABC' }],
    })
    expect(parsed.translations.hi?.[0]).toEqual({ type: 'text', value: 'x का धनात्मक मान ज्ञात कीजिए।' })
  })

  it('normalizes legacy {"en","hi"} JSON strings into schemaVersion 1 blocks', () => {
    const normalized = normalizeMultilingualContent({
      en: 'What is the capital of India?',
      hi: 'भारत की राजधानी क्या है?',
    })
    expect(normalized.schemaVersion).toBe(1)
    expect(normalized.translations.en).toEqual([{ type: 'text', value: 'What is the capital of India?' }])
    expect(normalized.translations.hi).toEqual([{ type: 'text', value: 'भारत की राजधानी क्या है?' }])
  })

  it('produces identical contentHash for whitespace-normalized duplicate questions', () => {
    const a = normalizeMultilingualContent({ en: 'Find   the  sum of  2 + 2' })
    const b = normalizeMultilingualContent({ en: 'find the sum of 2 + 2' })
    expect(computeQuestionContentHash(a)).toBe(computeQuestionContentHash(b))
  })

  it('enforces valid attempt lifecycle transitions and rejects invalid backwards transitions', () => {
    expect(canTransitionAttemptStatus('NOT_STARTED', 'IN_PROGRESS')).toBe(true)
    expect(canTransitionAttemptStatus('IN_PROGRESS', 'SUBMITTED')).toBe(true)
    expect(canTransitionAttemptStatus('IN_PROGRESS', 'AUTO_SUBMITTED')).toBe(true)
    expect(canTransitionAttemptStatus('SUBMITTED', 'EVALUATED')).toBe(true)
    expect(canTransitionAttemptStatus('EVALUATED', 'RESULT_PUBLISHED')).toBe(true)
    expect(canTransitionAttemptStatus('SUBMITTED', 'IN_PROGRESS')).toBe(false)
    expect(canTransitionAttemptStatus('INVALIDATED', 'RESULT_PUBLISHED')).toBe(false)
  })

  it('computes all 5 Question Palette visit states accurately', () => {
    expect(computeVisitState({ hasAnswer: false, markedReview: false, visited: false })).toBe('NOT_VISITED')
    expect(computeVisitState({ hasAnswer: false, markedReview: false, visited: true })).toBe('NOT_ANSWERED')
    expect(computeVisitState({ hasAnswer: true, markedReview: false })).toBe('ANSWERED')
    expect(computeVisitState({ hasAnswer: false, markedReview: true })).toBe('MARKED_REVIEW')
    expect(computeVisitState({ hasAnswer: true, markedReview: true })).toBe('ANSWERED_MARKED')
  })

  it('calculates server-controlled deadlines and detects expiry', () => {
    const startedAt = new Date('2026-12-07T10:00:00Z')
    const expiresAt = computeServerDeadline(startedAt, 60)
    expect(expiresAt.toISOString()).toBe('2026-12-07T11:00:00.000Z')
    expect(isDeadlineExpired(expiresAt, new Date('2026-12-07T10:59:59Z'))).toBe(false)
    expect(remainingSeconds(expiresAt, new Date('2026-12-07T10:59:00Z'))).toBe(60)
    expect(isDeadlineExpired(expiresAt, new Date('2026-12-07T11:00:01Z'))).toBe(true)
    expect(remainingSeconds(expiresAt, new Date('2026-12-07T11:00:05Z'))).toBe(0)
  })

  it('validates numeric, random rule, typing, and autosave schemas', () => {
    expect(numericAnswerConfig.safeParse({ min: 1.5, max: 1.6, tolerance: 0.01 }).success).toBe(true)
    expect(numericAnswerConfig.safeParse({ tolerance: 0.01 }).success).toBe(false)
    expect(randomSectionRule.safeParse({ sectionKey: 'quant', count: 25, difficultyMix: { easy: 10, medium: 10, hard: 5 } }).success).toBe(true)
    expect(typingConfig.safeParse({ language: 'hi', keyboardLayout: 'INSCRIPT', durationSeconds: 600, qualifyingNetWpm: 30 }).success).toBe(true)
    expect(autosaveAnswerInput.safeParse({ selected: 'opt_a', visitState: 'ANSWERED', revision: 1 }).success).toBe(true)
  })
})
