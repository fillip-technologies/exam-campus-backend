import { describe, expect, it } from 'vitest'
import { sanitizeAttemptQuestion } from '../src/modules/cbt/serializers.js'
import { evaluateObjectiveAnswer } from '../src/modules/cbt/submitService.js'

describe('Phase 4 CBT Security & Objective Evaluation Engine', () => {
  it('strips all answer keys and explanations from student CBT payloads', () => {
    const sanitized = sanitizeAttemptQuestion({
      id: 'aq1',
      questionId: 'q1',
      sectionKey: 'sec1',
      order: 0,
      marks: 2,
      negativeMarks: 0.5,
      isMandatory: true,
      questionSnapshot: {
        questionId: 'q1',
        type: 'MCQ_SINGLE',
        body: { schemaVersion: 1, translations: { en: [{ type: 'text', value: 'Q1' }] }, commonBlocks: [] },
        passage: null,
        subjectName: 'Math',
        topicName: 'Algebra',
        rubric: null,
        isCorrect: true,
        numericAnswer: 42,
        explanation: { secret: 'should not leak' },
        options: [
          { id: 'o1', code: 'A', body: { schemaVersion: 1, translations: { en: [{ type: 'text', value: '10' }] }, commonBlocks: [] }, isCorrect: true, sort: 0 },
          { id: 'o2', code: 'B', body: { schemaVersion: 1, translations: { en: [{ type: 'text', value: '20' }] }, commonBlocks: [] }, isCorrect: false, sort: 1 },
        ],
      },
    })

    const rawJson = JSON.stringify(sanitized)
    expect(rawJson).not.toContain('isCorrect')
    expect(rawJson).not.toContain('numericAnswer')
    expect(rawJson).not.toContain('explanation')
    expect(sanitized.options).toHaveLength(2)
  })

  it('evaluates MCQ_SINGLE, MCQ_MULTI, NUMERIC tolerance, FILL_BLANK, MATCHING, DESCRIPTIVE & grace marks', () => {
    expect(
      evaluateObjectiveAnswer({
        type: 'MCQ_SINGLE',
        marks: 2,
        negativeMarks: 0.5,
        selected: 'o1',
        answerKey: { correctOptionIds: ['o1'] },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 2, isCorrect: true })

    expect(
      evaluateObjectiveAnswer({
        type: 'MCQ_SINGLE',
        marks: 2,
        negativeMarks: 0.5,
        selected: 'o2',
        answerKey: { correctOptionIds: ['o1'] },
      }),
    ).toEqual({ status: 'INCORRECT', awarded: -0.5, isCorrect: false })

    expect(
      evaluateObjectiveAnswer({
        type: 'MCQ_MULTI',
        marks: 4,
        negativeMarks: 1,
        selected: ['o2', 'o1'],
        answerKey: { correctOptionIds: ['o1', 'o2'] },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 4, isCorrect: true })

    expect(
      evaluateObjectiveAnswer({
        type: 'NUMERIC',
        marks: 3,
        negativeMarks: 0,
        selected: '27.505',
        answerKey: { numericMin: 27.49, numericMax: 27.51, numericTolerance: 0.01 },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 3, isCorrect: true })

    expect(
      evaluateObjectiveAnswer({
        type: 'FILL_BLANK',
        marks: 1,
        negativeMarks: 0,
        selected: '  new delhi ',
        answerKey: { acceptedAnswers: { acceptedAnswers: ['New Delhi'], caseSensitive: false, trimWhitespace: true } },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 1, isCorrect: true })

    expect(
      evaluateObjectiveAnswer({
        type: 'MATCHING',
        marks: 2,
        negativeMarks: 0.5,
        selected: { '1': 'B', '2': 'A' },
        answerKey: { answerKey: [{ leftId: '1', rightId: 'B' }, { leftId: '2', rightId: 'A' }] },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 2, isCorrect: true })

    expect(
      evaluateObjectiveAnswer({
        type: 'DESCRIPTIVE',
        marks: 10,
        negativeMarks: 0,
        selected: 'Essay text...',
        answerKey: {},
      }),
    ).toEqual({ status: 'PENDING_MANUAL', awarded: 0, isCorrect: null })

    expect(
      evaluateObjectiveAnswer({
        type: 'MCQ_SINGLE',
        marks: 2,
        negativeMarks: 0.5,
        isCancelled: true,
        graceMarks: 2,
        selected: null,
        answerKey: { correctOptionIds: ['o1'] },
      }),
    ).toEqual({ status: 'CORRECT', awarded: 2, isCorrect: true })
  })
})
