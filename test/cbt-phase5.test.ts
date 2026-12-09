import { describe, expect, it } from 'vitest'
import { evaluateAnswer, scoreAttemptQuestions, sumMarks } from '../src/modules/results/evaluation.js'
import { anonymizeName, rankCandidates } from '../src/modules/results/ranking.js'

describe('Phase 5 Decimal-Safe Evaluation & Deterministic Ranking', () => {
  it('avoids floating-point drift on decimal negative marks (0.33 * 3) and supports partial MCQ_MULTI', () => {
    const total = sumMarks([1, -0.33, -0.33, -0.33, 2.5])
    expect(total).toBe(2.51)

    const partial = evaluateAnswer({
      type: 'MCQ_MULTI',
      marks: 4,
      negativeMarks: 1,
      partialMarking: true,
      selected: ['opt_a', 'opt_b'],
      answerKey: { correctOptionIds: ['opt_a', 'opt_b', 'opt_c', 'opt_d'] },
    })
    expect(partial).toEqual({ status: 'PARTIAL', awarded: 2, isCorrect: false })

    const wrongPartial = evaluateAnswer({
      type: 'MCQ_MULTI',
      marks: 4,
      negativeMarks: 1,
      partialMarking: true,
      selected: ['opt_a', 'opt_wrong'],
      answerKey: { correctOptionIds: ['opt_a', 'opt_b'] },
    })
    expect(wrongPartial).toEqual({ status: 'INCORRECT', awarded: -1, isCorrect: false })
  })

  it('evaluates NUMERIC ranges, negative answers, FILL_BLANK, MATCHING, DESCRIPTIVE, and grace/cancelled questions', () => {
    expect(
      evaluateAnswer({
        type: 'NUMERIC',
        marks: 3,
        negativeMarks: 0.75,
        selected: '-4.25',
        answerKey: { numericAnswer: -4.25, numericTolerance: 0.01 },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 3, isCorrect: true })

    expect(
      evaluateAnswer({
        type: 'NUMERIC',
        marks: 3,
        negativeMarks: 0.75,
        selected: 10.15,
        answerKey: { numericMin: 9.5, numericMax: 10.0, numericTolerance: 0.2 },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 3, isCorrect: true })

    expect(
      evaluateAnswer({
        type: 'NUMERIC',
        marks: 3,
        negativeMarks: 0.75,
        selected: 'abc',
        answerKey: { numericAnswer: 5 },
      }),
    ).toEqual({ status: 'INCORRECT', awarded: -0.75, isCorrect: false })

    expect(
      evaluateAnswer({
        type: 'FILL_BLANK',
        marks: 2,
        negativeMarks: 0.5,
        selected: '  New Delhi ',
        answerKey: { acceptedAnswers: { acceptedAnswers: ['new delhi'], caseSensitive: false, trimWhitespace: true } },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 2, isCorrect: true })

    expect(
      evaluateAnswer({
        type: 'MATCHING',
        marks: 4,
        negativeMarks: 1,
        selected: { l1: 'r2', l2: 'r1' },
        answerKey: { answerKey: [{ leftId: 'l1', rightId: 'r2' }, { leftId: 'l2', rightId: 'r1' }] },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 4, isCorrect: true })

    expect(
      evaluateAnswer({
        type: 'DESCRIPTIVE',
        marks: 10,
        negativeMarks: 0,
        selected: 'Essay response text',
        answerKey: {},
      }),
    ).toEqual({ status: 'PENDING_MANUAL', awarded: 0, isCorrect: null })

    expect(
      evaluateAnswer({
        type: 'MCQ_SINGLE',
        marks: 2,
        negativeMarks: 0.5,
        isCancelled: true,
        graceMarks: 2,
        selected: null,
        answerKey: { correctOptionIds: ['opt_a'] },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 2, isCorrect: true })
  })

  it('aggregates full attempt scorecard totals accurately via scoreAttemptQuestions', () => {
    const out = scoreAttemptQuestions(
      [
        { questionId: 'q1', marks: 2, negativeMarks: 0.66, questionSnapshot: { type: 'MCQ_SINGLE' }, answerKeySnapshot: { correctOptionIds: ['a'] } },
        { questionId: 'q2', marks: 2, negativeMarks: 0.66, questionSnapshot: { type: 'MCQ_SINGLE' }, answerKeySnapshot: { correctOptionIds: ['b'] } },
        { questionId: 'q3', marks: 4, negativeMarks: 1, questionSnapshot: { type: 'MCQ_MULTI' }, answerKeySnapshot: { correctOptionIds: ['a', 'b'], partialMarking: true } },
        { questionId: 'q4', marks: 2, negativeMarks: 0.5, questionSnapshot: { type: 'NUMERIC' }, answerKeySnapshot: { numericAnswer: 42 } },
      ],
      [
        { questionId: 'q1', selected: 'a', timeSpentSec: 25 },
        { questionId: 'q2', selected: 'wrong', timeSpentSec: 35 },
        { questionId: 'q3', selected: ['a'], timeSpentSec: 40 },
      ],
      10,
    )

    expect(out.correctCount).toBe(1)
    expect(out.incorrectCount).toBe(1)
    expect(out.partialCount).toBe(1)
    expect(out.unattemptedCount).toBe(1)
    expect(out.positiveMarks).toBe(4)
    expect(out.negativeMarks).toBe(0.66)
    expect(out.totalScore).toBe(3.34)
    expect(out.percentage).toBe(33.4)
    expect(out.totalTimeSec).toBe(100)
  })

  it('ranks candidates deterministically (including ties) and anonymizes names', () => {
    const ranked = rankCandidates([
      { attemptId: 'a1', userId: 'u1', score: 80, accuracy: 85, totalTimeSec: 1800, submittedAt: new Date('2026-12-07T10:30:00Z') },
      { attemptId: 'a2', userId: 'u2', score: 90, accuracy: 90, totalTimeSec: 1500, submittedAt: new Date('2026-12-07T10:25:00Z') },
      { attemptId: 'a3', userId: 'u3', score: 90, accuracy: 90, totalTimeSec: 1500, submittedAt: new Date('2026-12-07T10:28:00Z') },
      { attemptId: 'a4', userId: 'u4', score: 80, accuracy: 90, totalTimeSec: 1700, submittedAt: new Date('2026-12-07T10:28:00Z') },
    ])
    expect(ranked.map((r) => [r.attemptId, r.rank])).toEqual([
      ['a2', 1],
      ['a3', 1],
      ['a4', 3],
      ['a1', 4],
    ])
    expect(ranked[0]?.percentile).toBe(100)
    expect(ranked[1]?.percentile).toBe(100)
    expect(ranked[3]?.percentile).toBe(0)
    expect(anonymizeName('Rahul Kumar Verma')).toBe('Rahul V.')
  })
})
