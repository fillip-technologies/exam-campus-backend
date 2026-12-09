import { z } from 'zod'

/**
 * Shared Zod contracts for the Multi-Exam CBT System (Phase 1 Foundation).
 * All question content, multilingual blocks, marking rules, test versions,
 * and attempt payloads are database-driven and validated here.
 */

// ---------------------------------------------------------------------------
// 1. Multilingual Question & Solution Content Blocks
// ---------------------------------------------------------------------------

export const contentBlock = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), value: z.string().min(1) }),
  z.object({ type: z.literal('rich_text'), value: z.string().min(1) }),
  z.object({ type: z.literal('latex'), value: z.string().min(1), display: z.boolean().optional() }),
  z.object({
    type: z.literal('image'),
    mediaId: z.string().min(1).optional(),
    url: z.string().min(1).max(2048),
    alt: z.string().max(500).optional(),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
  }),
  z.object({
    type: z.literal('table'),
    headers: z.array(z.string()).default([]),
    rows: z.array(z.array(z.string())).min(1),
    caption: z.string().max(500).optional(),
  }),
  z.object({ type: z.literal('passage'), title: z.string().max(500).optional(), value: z.string().min(1) }),
  z.object({ type: z.literal('diagram'), url: z.string().min(1).max(2048), alt: z.string().max(500).optional() }),
  z.object({ type: z.literal('list'), ordered: z.boolean().optional(), items: z.array(z.string().min(1)).min(1) }),
])

export type ContentBlock = z.infer<typeof contentBlock>

export const languageCode = z.string().trim().min(2).max(16)

export const multilingualContent = z
  .object({
    schemaVersion: z.literal(1).default(1),
    translations: z.record(languageCode, z.array(contentBlock)).default({}),
    commonBlocks: z.array(contentBlock).default([]),
  })
  .refine(
    (v) => Object.values(v.translations).some((blocks) => blocks.length > 0) || v.commonBlocks.length > 0,
    { message: 'Provide content in at least one language or commonBlocks' },
  )

export type MultilingualContent = z.infer<typeof multilingualContent>

/**
 * Normalizes legacy JSON shapes ({"en": "...", "hi": "..."} or raw strings) into
 * the canonical schemaVersion: 1 MultilingualContent contract for backward compatibility.
 */
export function normalizeMultilingualContent(raw: unknown): MultilingualContent {
  const already = multilingualContent.safeParse(raw)
  if (already.success) return already.data

  if (typeof raw === 'string' && raw.trim()) {
    return { schemaVersion: 1, translations: { en: [{ type: 'text', value: raw.trim() }] }, commonBlocks: [] }
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const translations: Record<string, ContentBlock[]> = {}
    for (const [lang, val] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof val === 'string' && val.trim()) {
        translations[lang] = [{ type: 'text', value: val.trim() }]
      } else if (Array.isArray(val)) {
        const parsed = z.array(contentBlock).safeParse(val)
        if (parsed.success && parsed.data.length > 0) translations[lang] = parsed.data
      }
    }
    if (Object.keys(translations).length > 0) {
      return { schemaVersion: 1, translations, commonBlocks: [] }
    }
  }

  throw new Error('Invalid multilingual content payload')
}

// ---------------------------------------------------------------------------
// 2. Question Types, Workflow Statuses & Answer Keys
// ---------------------------------------------------------------------------

export const cbtQuestionType = z.enum([
  'MCQ_SINGLE',
  'MCQ_MULTI',
  'NUMERIC',
  'FILL_BLANK',
  'TRUE_FALSE',
  'ASSERTION_REASON',
  'MATCHING',
  'DESCRIPTIVE',
])
export type CbtQuestionType = z.infer<typeof cbtQuestionType>

export const questionWorkflowStatus = z.enum(['DRAFT', 'REVIEW', 'APPROVED', 'PUBLISHED', 'ARCHIVED'])
export type QuestionWorkflowStatus = z.infer<typeof questionWorkflowStatus>

export const numericAnswerConfig = z
  .object({
    exact: z.number().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    tolerance: z.number().nonnegative().default(0),
  })
  .refine((v) => v.exact !== undefined || (v.min !== undefined && v.max !== undefined), {
    message: 'Provide an exact numeric answer or a min/max range',
  })

export const fillBlankConfig = z.object({
  acceptedAnswers: z.array(z.string().trim().min(1)).min(1),
  caseSensitive: z.boolean().default(false),
  trimWhitespace: z.boolean().default(true),
})

export const matchingPair = z.object({
  leftId: z.string().min(1),
  rightId: z.string().min(1),
})

export const descriptiveRubric = z.object({
  wordLimit: z.number().int().positive().optional(),
  charLimit: z.number().int().positive().optional(),
  allowMathInput: z.boolean().default(false),
  allowAttachment: z.boolean().default(false),
  rubricNotes: z.string().max(5000).optional(),
})

// ---------------------------------------------------------------------------
// 3. Test Configuration, Generation Rules & Version Snapshots
// ---------------------------------------------------------------------------

export const testGenerationMode = z.enum(['FIXED', 'RANDOM'])
export const releasePolicy = z.enum(['IMMEDIATE', 'SCHEDULED', 'MANUAL'])
export const rankingPolicy = z.enum(['NONE', 'FIRST_ATTEMPT', 'BEST_ATTEMPT'])

export const randomDifficultyMix = z.object({
  easy: z.number().int().nonnegative().default(0),
  medium: z.number().int().nonnegative().default(0),
  hard: z.number().int().nonnegative().default(0),
})

export const randomSectionRule = z.object({
  sectionKey: z.string().min(1),
  subjectId: z.string().min(1).optional(),
  chapterId: z.string().min(1).optional(),
  topicId: z.string().min(1).optional(),
  questionTypes: z.array(cbtQuestionType).optional(),
  tags: z.array(z.string()).optional(),
  previousYearOnly: z.boolean().optional(),
  excludeRecentDays: z.number().int().nonnegative().optional(),
  count: z.number().int().positive(),
  difficultyMix: randomDifficultyMix.optional(),
})

export const typingConfig = z.object({
  language: z.enum(['en', 'hi']),
  keyboardLayout: z.enum(['QWERTY', 'INSCRIPT', 'REMINGTON_GAIL']),
  durationSeconds: z.number().int().positive(),
  minWordCount: z.number().int().nonnegative().default(0),
  qualifyingNetWpm: z.number().nonnegative().default(0),
  allowBackspace: z.boolean().default(true),
  allowCopyPaste: z.boolean().default(false),
  allowAutocomplete: z.boolean().default(false),
})

export const testVersionConfigSnapshot = z.object({
  title: z.string().min(1),
  kind: z.string().min(1),
  durationMinutes: z.number().int().positive(),
  totalMarks: z.number().int().nonnegative(),
  languages: z.array(languageCode).min(1),
  generationMode: testGenerationMode,
  shuffleQuestions: z.boolean(),
  shuffleOptions: z.boolean(),
  allowLanguageSwitch: z.boolean(),
  calculatorAllowed: z.boolean(),
  roughWorkAllowed: z.boolean(),
  sectionLocking: z.boolean(),
  allowSectionSwitch: z.boolean(),
  resultPolicy: releasePolicy,
  solutionPolicy: releasePolicy,
  rankingPolicy: rankingPolicy,
})

// ---------------------------------------------------------------------------
// 4. Attempt Lifecycle, Palette States & Autosave
// ---------------------------------------------------------------------------

export const attemptLifecycleStatus = z.enum([
  'NOT_STARTED',
  'IN_PROGRESS',
  'SUBMITTED',
  'AUTO_SUBMITTED',
  'EVALUATING',
  'EVALUATED',
  'RESULT_PUBLISHED',
  'INVALIDATED',
  'EXPIRED',
])
export type AttemptLifecycleStatus = z.infer<typeof attemptLifecycleStatus>

export const attemptVisitState = z.enum([
  'NOT_VISITED',
  'NOT_ANSWERED',
  'ANSWERED',
  'MARKED_REVIEW',
  'ANSWERED_MARKED',
])
export type AttemptVisitState = z.infer<typeof attemptVisitState>

export const autosaveAnswerInput = z.object({
  selected: z.unknown().nullable().optional(),
  visitState: attemptVisitState,
  markedReview: z.boolean().default(false),
  timeSpentDeltaSec: z.number().int().min(0).max(3600).default(0),
  revision: z.number().int().nonnegative(),
  language: languageCode.optional(),
})
