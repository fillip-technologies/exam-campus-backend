import { describe, expect, it } from 'vitest'
import { parseCsvText, validateImportRows } from '../src/modules/question-bank/excel.js'
import { questionInput, validateQuestionInputRules } from '../src/modules/question-bank/schemas.js'

describe('Phase 2 Question Bank Validation & Bulk Import', () => {
  it('validates bilingual MCQ_SINGLE, NUMERIC range, and DESCRIPTIVE questions', () => {
    const mcq = questionInput.parse({
      type: 'MCQ_SINGLE',
      body: {
        schemaVersion: 1,
        translations: {
          en: [{ type: 'text', value: 'Find x' }, { type: 'latex', value: '2x=10' }],
          hi: [{ type: 'text', value: 'x ज्ञात करें' }],
        },
        commonBlocks: [{ type: 'image', url: '/uploads/2026/12/math.png', alt: 'Equation' }],
      },
      options: [
        { code: 'A', body: { schemaVersion: 1, translations: { en: [{ type: 'text', value: '5' }] }, commonBlocks: [] }, isCorrect: true, sort: 0 },
        { code: 'B', body: { schemaVersion: 1, translations: { en: [{ type: 'image', url: '/uploads/2026/12/optB.png' }] }, commonBlocks: [] }, isCorrect: false, sort: 1 },
      ],
      status: 'PUBLISHED',
    })
    expect(validateQuestionInputRules(mcq)).toEqual([])

    const badMcq = questionInput.parse({
      type: 'MCQ_SINGLE',
      body: { schemaVersion: 1, translations: { en: [{ type: 'text', value: 'Incomplete' }] }, commonBlocks: [] },
      options: [{ code: 'A', body: { schemaVersion: 1, translations: { en: [{ type: 'text', value: 'Only 1' }] }, commonBlocks: [] }, isCorrect: false, sort: 0 }],
    })
    expect(validateQuestionInputRules(badMcq).length).toBeGreaterThan(0)

    const numeric = questionInput.parse({
      type: 'NUMERIC',
      body: { schemaVersion: 1, translations: { en: [{ type: 'text', value: 'Compute area' }] }, commonBlocks: [] },
      numericMin: 12.4,
      numericMax: 12.6,
      numericTolerance: 0.01,
    })
    expect(validateQuestionInputRules(numeric)).toEqual([])

    const descriptive = questionInput.parse({
      type: 'DESCRIPTIVE',
      body: { schemaVersion: 1, translations: { hi: [{ type: 'text', value: 'निबंध लिखिए' }] }, commonBlocks: [] },
      rubric: { wordLimit: 250, allowMathInput: false, rubricNotes: 'Check structure and clarity' },
    })
    expect(validateQuestionInputRules(descriptive)).toEqual([])
  })

  it('parses Hindi Unicode CSV and detects invalid & duplicate rows', () => {
    const csv = [
      'exam,stage,subject,chapter,topic,type,english_question,hindi_question,option_a_en,option_a_hi,option_b_en,option_b_hi,correct_answers,marks,negative_marks,difficulty',
      'ssc-cgl,Tier 1,Maths,Algebra,Linear,MCQ_SINGLE,Solve 2x=6,2x=6 हल करें,2,2,3,3,B,2,0.5,1',
      'ssc-cgl,Tier 1,Maths,Algebra,Linear,MCQ_SINGLE,Solve 2x=6,2x=6 हल करें,2,2,3,3,B,2,0.5,1',
      'ssc-cgl,Tier 1,Maths,Algebra,Linear,MCQ_SINGLE,Missing options,,,,,,"",2,0.5,9',
    ].join('\n')

    const parsed = parseCsvText(csv)
    expect(parsed).toHaveLength(3)

    const validated = validateImportRows(parsed, new Map())
    expect(validated[0]?.valid).toBe(true)
    expect(validated[1]?.valid).toBe(false)
    expect(validated[1]?.errors.some((e) => e.includes('Duplicate'))).toBe(true)
    expect(validated[2]?.valid).toBe(false)
    expect(validated[2]?.errors.length).toBeGreaterThanOrEqual(2)
  })
})
