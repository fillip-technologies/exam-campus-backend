import { z } from 'zod'
import {
  cbtQuestionType,
  descriptiveRubric,
  fillBlankConfig,
  matchingPair,
  multilingualContent,
  numericAnswerConfig,
  questionWorkflowStatus,
} from '../../shared/cbtSchemas.js'
import { slug } from '../../shared/schemas.js'

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v)
const optStr = (max = 191) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable()).optional()
const optId = () => z.preprocess(emptyToNull, z.string().min(1).max(64).nullable()).optional()

// ---------------------------------------------------------------------------
// Taxonomy Schemas (Subject -> Chapter -> Topic -> Subtopic)
// ---------------------------------------------------------------------------

export const subjectInput = z.object({
  slug,
  name: z.string().trim().min(1).max(191),
  description: optStr(5000),
  sort: z.number().int().min(0).default(0),
  active: z.boolean().default(true),
})

export const chapterInput = z.object({
  subjectId: z.string().min(1).max(64),
  slug,
  name: z.string().trim().min(1).max(191),
  sort: z.number().int().min(0).default(0),
  active: z.boolean().default(true),
})

export const topicInput = z.object({
  chapterId: z.string().min(1).max(64),
  slug,
  name: z.string().trim().min(1).max(191),
  sort: z.number().int().min(0).default(0),
  active: z.boolean().default(true),
})

export const subtopicInput = z.object({
  topicId: z.string().min(1).max(64),
  slug,
  name: z.string().trim().min(1).max(191),
  sort: z.number().int().min(0).default(0),
  active: z.boolean().default(true),
})

// ---------------------------------------------------------------------------
// Passage & Question Bank Schemas
// ---------------------------------------------------------------------------

export const passageInput = z.object({
  title: optStr(500),
  content: multilingualContent,
  mediaIds: z.array(z.string().min(1)).max(20).nullable().optional(),
})

export const questionOptionInput = z.object({
  id: z.string().min(1).max(64).optional(),
  code: z.string().trim().min(1).max(16).optional(),
  body: multilingualContent,
  isCorrect: z.boolean().default(false),
  sort: z.number().int().min(0).default(0),
})

export const questionInput = z.object({
  code: optStr(64),
  type: cbtQuestionType.default('MCQ_SINGLE'),
  body: multilingualContent,
  explanation: multilingualContent.nullable().optional(),
  stageName: optStr(191),
  subjectId: optId(),
  chapterId: optId(),
  topicId: optId(),
  subtopicId: optId(),
  passageId: optId(),
  examIds: z.array(z.string().min(1).max(64)).max(100).optional(),
  difficulty: z.number().int().min(1).max(5).nullable().optional(),
  numericAnswer: z.number().nullable().optional(),
  numericMin: z.number().nullable().optional(),
  numericMax: z.number().nullable().optional(),
  numericTolerance: z.number().nonnegative().nullable().optional(),
  acceptedAnswers: fillBlankConfig.nullable().optional(),
  answerKey: z.array(matchingPair).nullable().optional(),
  rubric: descriptiveRubric.nullable().optional(),
  defaultMarks: z.number().nonnegative().default(1),
  defaultNegativeMarks: z.number().nonnegative().default(0),
  source: optStr(191),
  previousYear: z.number().int().min(1950).max(2100).nullable().optional(),
  examDate: z
    .preprocess(emptyToNull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').nullable())
    .transform((v) => (v ? new Date(`${v}T00:00:00Z`) : v))
    .optional(),
  shift: optStr(191),
  tags: z.array(z.string().trim().min(1).max(64)).max(50).nullable().optional(),
  status: questionWorkflowStatus.default('DRAFT'),
  options: z.array(questionOptionInput).max(12).default([]),
})

export const questionListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  examId: z.string().min(1).optional(),
  subjectId: z.string().min(1).optional(),
  chapterId: z.string().min(1).optional(),
  topicId: z.string().min(1).optional(),
  subtopicId: z.string().min(1).optional(),
  type: cbtQuestionType.optional(),
  difficulty: z.coerce.number().int().min(1).max(5).optional(),
  status: questionWorkflowStatus.optional(),
  previousYear: z.coerce.number().int().min(1950).max(2100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
})

export const questionStatusInput = z.object({
  status: questionWorkflowStatus,
})

/** Validates question type-specific answer key completeness before publish/approval. */
export function validateQuestionInputRules(input: z.infer<typeof questionInput>): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = []
  const t = input.type

  if (t === 'MCQ_SINGLE' || t === 'TRUE_FALSE' || t === 'ASSERTION_REASON') {
    if (input.options.length < 2) issues.push({ path: 'options', message: 'Provide at least 2 options' })
    const correctCount = input.options.filter((o) => o.isCorrect).length
    if (correctCount !== 1) issues.push({ path: 'options', message: 'Select exactly 1 correct option' })
  } else if (t === 'MCQ_MULTI') {
    if (input.options.length < 2) issues.push({ path: 'options', message: 'Provide at least 2 options' })
    if (!input.options.some((o) => o.isCorrect)) issues.push({ path: 'options', message: 'Select at least 1 correct option' })
  } else if (t === 'NUMERIC') {
    const parsed = numericAnswerConfig.safeParse({
      exact: input.numericAnswer ?? undefined,
      min: input.numericMin ?? undefined,
      max: input.numericMax ?? undefined,
      tolerance: input.numericTolerance ?? 0,
    })
    if (!parsed.success) {
      issues.push({ path: 'numericAnswer', message: 'Provide an exact numeric answer or min/max range' })
    } else if (input.numericMin != null && input.numericMax != null && input.numericMin > input.numericMax) {
      issues.push({ path: 'numericMax', message: 'Max value must be >= Min value' })
    }
  } else if (t === 'FILL_BLANK') {
    if (!input.acceptedAnswers || input.acceptedAnswers.acceptedAnswers.length === 0) {
      issues.push({ path: 'acceptedAnswers', message: 'Provide at least one accepted answer' })
    }
  } else if (t === 'MATCHING') {
    if (!input.answerKey || input.answerKey.length === 0) {
      issues.push({ path: 'answerKey', message: 'Provide matching left-right pairs' })
    }
  }

  return issues
}
