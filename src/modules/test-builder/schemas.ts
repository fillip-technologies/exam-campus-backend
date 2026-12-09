import { z } from 'zod'
import { languageCode, randomSectionRule, rankingPolicy, releasePolicy, testGenerationMode } from '../../shared/cbtSchemas.js'
import { publishStatus } from '../../shared/schemas.js'

const emptyToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v)
const optStr = (max = 191) => z.preprocess(emptyToNull, z.string().trim().max(max).nullable()).optional()
const optId = () => z.preprocess(emptyToNull, z.string().min(1).max(64).nullable()).optional()
const optDateTime = () => z.preprocess(emptyToNull, z.coerce.date().nullable()).optional()

export const cbtTestKind = z.enum([
  'FULL_LENGTH',
  'SECTIONAL',
  'TOPIC',
  'PYQ',
  'CHAPTER',
  'UNIT',
  'FREE',
  'SUBJECT',
  'MINI_MOCK',
  'DAILY_PRACTICE',
  'WEEKLY',
  'CUSTOM',
  'TYPING',
])

export const testInput = z.object({
  seriesId: optId(),
  examId: optId(),
  stageName: optStr(191),
  title: z.string().trim().min(1).max(500),
  kind: cbtTestKind.default('FULL_LENGTH'),
  difficulty: optStr(64),
  language: z.array(languageCode).min(1).default(['en']),
  durationMinutes: z.number().int().min(1).max(1440),
  totalMarks: z.number().int().min(0).max(100_000),
  instructions: z.preprocess(emptyToNull, z.string().max(20_000).nullable()).optional(),
  isFree: z.boolean().default(false),
  generationMode: testGenerationMode.default('FIXED'),
  randomRules: z.array(randomSectionRule).max(50).nullable().optional(),
  attemptLimit: z.number().int().min(1).max(1000).nullable().optional(),
  availableFrom: optDateTime(),
  availableUntil: optDateTime(),
  resultPolicy: releasePolicy.default('IMMEDIATE'),
  resultReleaseAt: optDateTime(),
  solutionPolicy: releasePolicy.default('IMMEDIATE'),
  solutionReleaseAt: optDateTime(),
  rankingPolicy: rankingPolicy.default('NONE'),
  shuffleQuestions: z.boolean().default(true),
  shuffleOptions: z.boolean().default(true),
  allowLanguageSwitch: z.boolean().default(true),
  calculatorAllowed: z.boolean().default(false),
  roughWorkAllowed: z.boolean().default(true),
  sectionLocking: z.boolean().default(false),
  allowSectionSwitch: z.boolean().default(true),
  integrityConfig: z.record(z.string(), z.unknown()).nullable().optional(),
  typingConfig: z.record(z.string(), z.unknown()).nullable().optional(),
  status: publishStatus.optional(),
  sort: z.number().int().min(0).default(0),
})

export const testSectionInput = z.object({
  subjectId: optId(),
  name: z.string().trim().min(1).max(191),
  durationMinutes: z.number().int().min(1).max(1440).nullable().optional(),
  positiveMarks: z.number().nonnegative().default(1),
  negativeMarks: z.number().nonnegative().default(0),
  isQualifying: z.boolean().default(false),
  isOptional: z.boolean().default(false),
  minQualifyingMarks: z.number().nonnegative().nullable().optional(),
  instructions: z.preprocess(emptyToNull, z.string().max(10_000).nullable()).optional(),
  sort: z.number().int().min(0).default(0),
})

export const testQuestionsAssignInput = z.object({
  items: z
    .array(
      z.object({
        questionId: z.string().min(1).max(64),
        sectionId: optId(),
        marks: z.number().nonnegative().default(1),
        negativeMarks: z.number().nonnegative().default(0),
        isMandatory: z.boolean().default(true),
        isCancelled: z.boolean().default(false),
        graceMarks: z.number().nonnegative().default(0),
        sort: z.number().int().min(0).default(0),
      }),
    )
    .max(1000),
})

export const testListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  seriesId: z.string().min(1).optional(),
  examId: z.string().min(1).optional(),
  kind: cbtTestKind.optional(),
  status: publishStatus.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
})

/** Pure validation before publishing a TestVersion. */
export function validateTestForPublish({
  durationMinutes,
  languages,
  generationMode,
  sections,
  questions,
  randomRules,
}: {
  durationMinutes: number
  languages: string[]
  generationMode: 'FIXED' | 'RANDOM'
  sections: { id: string; name: string; durationMinutes: number | null; positiveMarks: number; negativeMarks: number }[]
  questions: {
    questionId: string
    marks: number
    negativeMarks: number
    type: string
    status: string
    body: unknown
    options: { isCorrect: boolean }[]
    numericAnswer: unknown
    numericMin: unknown
    numericMax: unknown
    acceptedAnswers: unknown
    answerKey: unknown
  }[]
  randomRules: z.infer<typeof randomSectionRule>[]
}): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = []
  if (durationMinutes <= 0) issues.push({ path: 'durationMinutes', message: 'Duration must be positive' })
  if (languages.length === 0) issues.push({ path: 'language', message: 'Select at least one allowed language' })

  const timedSections = sections.filter((s) => s.durationMinutes != null)
  if (timedSections.length > 0) {
    const sumSec = timedSections.reduce((sum, s) => sum + (s.durationMinutes ?? 0), 0)
    if (sumSec > durationMinutes) {
      issues.push({ path: 'sections', message: `Sum of section durations (${sumSec}m) exceeds total test duration (${durationMinutes}m)` })
    }
  }

  for (const s of sections) {
    if (s.positiveMarks < 0 || s.negativeMarks < 0) {
      issues.push({ path: 'sections', message: `Invalid marking rule in section "${s.name}"` })
    }
  }

  if (generationMode === 'FIXED') {
    if (questions.length === 0) {
      issues.push({ path: 'questions', message: 'Assign at least 1 question before publishing a fixed paper' })
    }
    for (const q of questions) {
      if (q.status === 'ARCHIVED') {
        issues.push({ path: 'questions', message: `Question ${q.questionId} is archived` })
      }
      if (q.marks < 0 || q.negativeMarks < 0) {
        issues.push({ path: 'questions', message: `Invalid marks on question ${q.questionId}` })
      }
      const bodyObj = q.body as { translations?: Record<string, unknown[]>; commonBlocks?: unknown[]; [k: string]: unknown } | null
      const hasTranslation = (lang: string) => {
        if (!bodyObj) return false
        if (typeof bodyObj[lang] === 'string' && String(bodyObj[lang]).trim()) return true
        const blocks = bodyObj.translations?.[lang]
        return Array.isArray(blocks) && blocks.length > 0
      }
      const hasCommon = Array.isArray(bodyObj?.commonBlocks) && bodyObj!.commonBlocks!.length > 0
      for (const lang of languages) {
        if (!hasTranslation(lang) && !hasCommon) {
          issues.push({ path: 'questions', message: `Question ${q.questionId} is missing "${lang}" translation` })
        }
      }
      if (['MCQ_SINGLE', 'TRUE_FALSE', 'ASSERTION_REASON'].includes(q.type)) {
        if (q.options.filter((o) => o.isCorrect).length !== 1) {
          issues.push({ path: 'questions', message: `Question ${q.questionId} needs exactly 1 correct option` })
        }
      } else if (q.type === 'MCQ_MULTI') {
        if (!q.options.some((o) => o.isCorrect)) {
          issues.push({ path: 'questions', message: `Question ${q.questionId} needs at least 1 correct option` })
        }
      } else if (q.type === 'NUMERIC') {
        if (q.numericAnswer == null && (q.numericMin == null || q.numericMax == null)) {
          issues.push({ path: 'questions', message: `Numeric question ${q.questionId} is missing answer key` })
        }
      } else if (q.type === 'FILL_BLANK' && !q.acceptedAnswers) {
        issues.push({ path: 'questions', message: `Fill-in-blank question ${q.questionId} is missing accepted answers` })
      } else if (q.type === 'MATCHING' && !q.answerKey) {
        issues.push({ path: 'questions', message: `Matching question ${q.questionId} is missing answerKey` })
      }
    }
  } else {
    if (randomRules.length === 0) {
      issues.push({ path: 'randomRules', message: 'Configure at least one random question selection rule' })
    }
  }

  return issues
}
