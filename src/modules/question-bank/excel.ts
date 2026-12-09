import ExcelJS from 'exceljs'
import type { Prisma } from '../../generated/prisma/client.js'
import type { Db } from '../../lib/db.js'
import { computeQuestionContentHash } from '../../shared/cbtLifecycle.js'
import { cbtQuestionType, type CbtQuestionType, type MultilingualContent } from '../../shared/cbtSchemas.js'
import { slugify } from '../../shared/schemas.js'
import { validateQuestionInputRules } from './schemas.js'

export const IMPORT_COLUMNS = [
  'exam',
  'stage',
  'subject',
  'chapter',
  'topic',
  'type',
  'english_question',
  'hindi_question',
  'option_a_en',
  'option_a_hi',
  'option_b_en',
  'option_b_hi',
  'option_c_en',
  'option_c_hi',
  'option_d_en',
  'option_d_hi',
  'correct_answers',
  'numeric_answer',
  'numeric_min',
  'numeric_max',
  'marks',
  'negative_marks',
  'difficulty',
  'explanation_en',
  'explanation_hi',
  'previous_year',
  'shift',
  'image_url',
  'tags',
] as const

export const TEMPLATE_KINDS = ['english_mcq', 'hindi_mcq', 'bilingual_mcq', 'mcq_multi', 'numeric', 'descriptive', 'pyq'] as const
export type TemplateKind = (typeof TEMPLATE_KINDS)[number]

const SAMPLE_ROWS: Record<TemplateKind, Partial<Record<(typeof IMPORT_COLUMNS)[number], string | number>>> = {
  english_mcq: {
    exam: 'ssc-cgl',
    stage: 'Tier 1',
    subject: 'Quantitative Aptitude',
    chapter: 'Algebra',
    topic: 'Quadratic Equations',
    type: 'MCQ_SINGLE',
    english_question: 'If x^2 = 144 and x > 0, find x.',
    option_a_en: '10',
    option_b_en: '12',
    option_c_en: '14',
    option_d_en: '16',
    correct_answers: 'B',
    marks: 2,
    negative_marks: 0.5,
    difficulty: 2,
    explanation_en: 'Positive square root of 144 is 12.',
    tags: 'algebra,tier-1',
  },
  hindi_mcq: {
    exam: 'bpsc',
    stage: 'Prelims',
    subject: 'General Studies',
    chapter: 'Indian Polity',
    topic: 'Constitution',
    type: 'MCQ_SINGLE',
    hindi_question: 'भारत के संविधान को किस वर्ष अपनाया गया था?',
    option_a_hi: '1947',
    option_b_hi: '1949',
    option_c_hi: '1950',
    option_d_hi: '1952',
    correct_answers: 'B',
    marks: 1,
    negative_marks: 0.33,
    difficulty: 2,
    explanation_hi: 'संविधान सभा ने 26 नवंबर 1949 को संविधान अपनाया।',
    tags: 'polity,hindi',
  },
  bilingual_mcq: {
    exam: 'ibps-po',
    stage: 'Prelims',
    subject: 'Reasoning',
    chapter: 'Syllogism',
    topic: 'Basic Syllogism',
    type: 'MCQ_SINGLE',
    english_question: 'All pens are books. Some books are pencils.',
    hindi_question: 'सभी पेन किताबें हैं। कुछ किताबें पेंसिल हैं।',
    option_a_en: 'Only I follows',
    option_a_hi: 'केवल I अनुसरण करता है',
    option_b_en: 'Only II follows',
    option_b_hi: 'केवल II अनुसरण करता है',
    option_c_en: 'Either I or II',
    option_c_hi: 'या तो I या II',
    option_d_en: 'Neither I nor II',
    option_d_hi: 'न तो I और न ही II',
    correct_answers: 'D',
    marks: 1,
    negative_marks: 0.25,
    difficulty: 3,
  },
  mcq_multi: {
    exam: 'upsc-cse',
    stage: 'Prelims',
    subject: 'Geography',
    chapter: 'Rivers',
    topic: 'Peninsular Rivers',
    type: 'MCQ_MULTI',
    english_question: 'Which of the following are east-flowing rivers?',
    option_a_en: 'Godavari',
    option_b_en: 'Narmada',
    option_c_en: 'Krishna',
    option_d_en: 'Tapi',
    correct_answers: 'A,C',
    marks: 2,
    negative_marks: 0,
    difficulty: 3,
  },
  numeric: {
    exam: 'ssc-cgl',
    stage: 'Tier 2',
    subject: 'Mathematics',
    chapter: 'Geometry',
    topic: 'Triangles',
    type: 'NUMERIC',
    english_question: 'Find the area of a triangle with base 10 cm and height 5.5 cm.',
    numeric_answer: 27.5,
    numeric_min: 27.49,
    numeric_max: 27.51,
    marks: 3,
    negative_marks: 0,
    difficulty: 2,
    explanation_en: 'Area = 0.5 * 10 * 5.5 = 27.5',
  },
  descriptive: {
    exam: 'upsc-cse',
    stage: 'Mains',
    subject: 'Indian Polity',
    chapter: 'Federalism',
    topic: 'Cooperative Federalism',
    type: 'DESCRIPTIVE',
    english_question: 'Discuss the role of GST Council in strengthening cooperative federalism in India (150 words).',
    hindi_question: 'भारत में सहकारी संघवाद को मजबूत करने में जीएसटी परिषद की भूमिका पर चर्चा करें (150 शब्द)।',
    marks: 10,
    negative_marks: 0,
    difficulty: 4,
  },
  pyq: {
    exam: 'railway-ntpc',
    stage: 'CBT 1',
    subject: 'General Science',
    chapter: 'Physics',
    topic: 'Units',
    type: 'MCQ_SINGLE',
    english_question: 'What is the SI unit of force?',
    hindi_question: 'बल की SI इकाई क्या है?',
    option_a_en: 'Joule',
    option_a_hi: 'जूल',
    option_b_en: 'Newton',
    option_b_hi: 'न्यूटन',
    option_c_en: 'Watt',
    option_c_hi: 'वाट',
    option_d_en: 'Pascal',
    option_d_hi: 'पास्कल',
    correct_answers: 'B',
    marks: 1,
    negative_marks: 0.33,
    difficulty: 1,
    previous_year: 2021,
    shift: 'Shift 1',
    tags: 'pyq,physics',
  },
}

export async function buildTemplateBuffer(kind: TemplateKind, format: 'xlsx' | 'csv') {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Questions')
  ws.addRow([...IMPORT_COLUMNS])
  const sample = SAMPLE_ROWS[kind]
  ws.addRow(IMPORT_COLUMNS.map((col) => sample[col] ?? ''))

  if (format === 'csv') {
    const lines = [
      IMPORT_COLUMNS.join(','),
      IMPORT_COLUMNS.map((col) => csvCell(String(sample[col] ?? ''))).join(','),
    ]
    return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8')
  }
  return Buffer.from(await wb.xlsx.writeBuffer())
}

const csvCell = (val: string) => (/[",\r\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val)

export function parseCsvText(text: string): Record<string, string>[] {
  const clean = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!
    const next = clean[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field.trim())
      field = ''
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
      i++
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim())
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim())
    rows.push(row)
  }

  if (rows.length < 2) return []
  const headers = rows[0]!.map((h) => h.toLowerCase().trim())
  return rows.slice(1).filter((r) => r.some((c) => c !== '')).map((r) => {
    const rec: Record<string, string> = {}
    headers.forEach((h, idx) => {
      rec[h] = r[idx] ?? ''
    })
    return rec
  })
}

export async function parseSpreadsheetRows(buffer: Buffer, filename: string): Promise<{ format: 'xlsx' | 'csv'; rows: Record<string, string>[] }> {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.csv')) {
    return { format: 'csv', rows: parseCsvText(buffer.toString('utf8')) }
  }
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer as unknown as ArrayBuffer)
  const ws = wb.worksheets[0]
  if (!ws) return { format: 'xlsx', rows: [] }

  const headers: string[] = []
  const rows: Record<string, string>[] = []
  ws.eachRow((row, rowNumber) => {
    const vals = row.values as unknown[]
    if (rowNumber === 1) {
      for (let i = 1; i < vals.length; i++) headers[i - 1] = String(vals[i] ?? '').toLowerCase().trim()
      return
    }
    const rec: Record<string, string> = {}
    let nonEmpty = false
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i]
      if (!h) continue
      const cell = vals[i + 1]
      const str = cell == null ? '' : typeof cell === 'object' && 'text' in cell ? String((cell as { text: unknown }).text) : String(cell)
      if (str.trim() !== '') nonEmpty = true
      rec[h] = str.trim()
    }
    if (nonEmpty) rows.push(rec)
  })
  return { format: 'xlsx', rows }
}

export interface ValidatedImportRow {
  rowNumber: number
  valid: boolean
  errors: string[]
  duplicateOfId: string | null
  contentHash: string | null
  raw: Record<string, string>
  normalized?: {
    examSlug: string | null
    stageName: string | null
    subjectName: string | null
    chapterName: string | null
    topicName: string | null
    type: CbtQuestionType
    body: MultilingualContent
    explanation: MultilingualContent | null
    options: { code: string; body: MultilingualContent; isCorrect: boolean; sort: number }[]
    numericAnswer: number | null
    numericMin: number | null
    numericMax: number | null
    marks: number
    negativeMarks: number
    difficulty: number | null
    previousYear: number | null
    shift: string | null
    tags: string[]
  }
}

function buildLangBlocks(en?: string, hi?: string, imageUrl?: string): MultilingualContent | null {
  const translations: Record<string, { type: 'text'; value: string }[]> = {}
  if (en && en.trim()) translations.en = [{ type: 'text', value: en.trim() }]
  if (hi && hi.trim()) translations.hi = [{ type: 'text', value: hi.trim() }]
  const commonBlocks = imageUrl && imageUrl.trim() ? [{ type: 'image' as const, url: imageUrl.trim() }] : []
  if (Object.keys(translations).length === 0 && commonBlocks.length === 0) return null
  return { schemaVersion: 1, translations, commonBlocks }
}

export function validateImportRows(rows: Record<string, string>[], existingHashes = new Map<string, string>()): ValidatedImportRow[] {
  const seenHashes = new Map<string, number>()

  return rows.map((raw, idx) => {
    const rowNumber = idx + 2
    const errors: string[] = []
    const parsedType = cbtQuestionType.safeParse((raw.type || 'MCQ_SINGLE').toUpperCase())
    if (!parsedType.success) errors.push(`Unsupported question type "${raw.type}"`)
    const qType: CbtQuestionType = parsedType.success ? parsedType.data : 'MCQ_SINGLE'

    const body = buildLangBlocks(raw.english_question, raw.hindi_question, raw.image_url)
    if (!body) errors.push('Provide english_question, hindi_question, or image_url')

    const correctCodes = new Set(
      (raw.correct_answers || '')
        .split(/[,;|]/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    )

    const optionDefs = [
      { code: 'A', en: raw.option_a_en, hi: raw.option_a_hi },
      { code: 'B', en: raw.option_b_en, hi: raw.option_b_hi },
      { code: 'C', en: raw.option_c_en, hi: raw.option_c_hi },
      { code: 'D', en: raw.option_d_en, hi: raw.option_d_hi },
    ]
    const options: { code: string; body: MultilingualContent; isCorrect: boolean; sort: number }[] = []
    optionDefs.forEach((opt, oIdx) => {
      const ob = buildLangBlocks(opt.en, opt.hi)
      if (ob) {
        options.push({ code: opt.code, body: ob, isCorrect: correctCodes.has(opt.code), sort: oIdx })
      }
    })

    const numVal = (v?: string) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null)
    const numericAnswer = numVal(raw.numeric_answer)
    const numericMin = numVal(raw.numeric_min)
    const numericMax = numVal(raw.numeric_max)
    const marks = numVal(raw.marks) ?? 1
    const negativeMarks = numVal(raw.negative_marks) ?? 0
    const difficulty = numVal(raw.difficulty)
    const previousYear = numVal(raw.previous_year)

    if (difficulty != null && (difficulty < 1 || difficulty > 5)) errors.push('Difficulty must be between 1 and 5')

    const acceptedList =
      qType === 'FILL_BLANK'
        ? (raw.correct_answers || '')
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean)
        : []

    if (body) {
      const ruleIssues = validateQuestionInputRules({
        type: qType,
        body,
        options,
        numericAnswer,
        numericMin,
        numericMax,
        numericTolerance: 0,
        acceptedAnswers: acceptedList.length ? { acceptedAnswers: acceptedList, caseSensitive: false, trimWhitespace: true } : null,
        answerKey: null,
        defaultMarks: marks,
        defaultNegativeMarks: negativeMarks,
        status: 'DRAFT',
      })
      for (const iss of ruleIssues) errors.push(iss.message)
    }

    const contentHash = body ? computeQuestionContentHash(body) : null
    let duplicateOfId: string | null = null
    if (contentHash) {
      if (existingHashes.has(contentHash)) duplicateOfId = existingHashes.get(contentHash)!
      else if (seenHashes.has(contentHash)) errors.push(`Duplicate of row ${seenHashes.get(contentHash)} in this file`)
      else seenHashes.set(contentHash, rowNumber)
    }

    const explanation = buildLangBlocks(raw.explanation_en, raw.explanation_hi)
    const tags = (raw.tags || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)

    return {
      rowNumber,
      valid: errors.length === 0,
      errors,
      duplicateOfId,
      contentHash,
      raw,
      ...(errors.length === 0 && body
        ? {
            normalized: {
              examSlug: raw.exam ? slugify(raw.exam) : null,
              stageName: raw.stage || null,
              subjectName: raw.subject || null,
              chapterName: raw.chapter || null,
              topicName: raw.topic || null,
              type: qType,
              body,
              explanation,
              options,
              numericAnswer,
              numericMin,
              numericMax,
              marks,
              negativeMarks,
              difficulty,
              previousYear,
              shift: raw.shift || null,
              tags,
            },
          }
        : {}),
    }
  })
}

export async function previewQuestionImport(db: Db, buffer: Buffer, filename: string) {
  const { format, rows } = await parseSpreadsheetRows(buffer, filename)
  const existing = await db.question.findMany({ where: { contentHash: { not: null } }, select: { id: true, contentHash: true } })
  const hashMap = new Map<string, string>()
  for (const row of existing) if (row.contentHash) hashMap.set(row.contentHash, row.id)

  const validated = validateImportRows(rows, hashMap)
  return {
    format,
    filename,
    totalRows: validated.length,
    validRows: validated.filter((r) => r.valid && !r.duplicateOfId).length,
    invalidRows: validated.filter((r) => !r.valid).length,
    duplicateRows: validated.filter((r) => Boolean(r.duplicateOfId)).length,
    rows: validated,
  }
}

export async function commitQuestionImport(
  db: Db,
  buffer: Buffer,
  filename: string,
  { skipDuplicates = true, actorId }: { skipDuplicates?: boolean; actorId: string | null },
) {
  const preview = await previewQuestionImport(db, buffer, filename)
  const invalid = preview.rows.filter((r) => !r.valid)
  if (invalid.length > 0) {
    return {
      committed: false as const,
      message: 'Fix invalid rows before importing (no rows were partially inserted).',
      ...preview,
    }
  }

  const toInsert = preview.rows.filter((r) => r.valid && (!skipDuplicates || !r.duplicateOfId))
  const exams = await db.exam.findMany({ select: { id: true, slug: true, name: true } })
  const examByKey = new Map<string, string>()
  for (const e of exams) {
    examByKey.set(e.slug, e.id)
    examByKey.set(slugify(e.name), e.id)
  }

  const batch = await db.$transaction(async (tx) => {
    let insertedCount = 0
    for (const item of toInsert) {
      const n = item.normalized!
      let subjectId: string | null = null
      let chapterId: string | null = null
      let topicId: string | null = null

      if (n.subjectName) {
        const sSlug = slugify(n.subjectName)
        const s = await tx.subject.upsert({ where: { slug: sSlug }, create: { slug: sSlug, name: n.subjectName }, update: {} })
        subjectId = s.id
      }
      if (subjectId && n.chapterName) {
        const cSlug = slugify(n.chapterName)
        const c = await tx.chapter.upsert({
          where: { subjectId_slug: { subjectId, slug: cSlug } },
          create: { subjectId, slug: cSlug, name: n.chapterName },
          update: {},
        })
        chapterId = c.id
      }
      if (chapterId && n.topicName) {
        const tSlug = slugify(n.topicName)
        const t = await tx.topic.upsert({
          where: { chapterId_slug: { chapterId, slug: tSlug } },
          create: { chapterId, slug: tSlug, name: n.topicName },
          update: {},
        })
        topicId = t.id
      }

      const examId = n.examSlug ? examByKey.get(n.examSlug) ?? null : null
      await tx.question.create({
        data: {
          contentHash: item.contentHash,
          type: n.type,
          body: n.body as unknown as Prisma.InputJsonValue,
          explanation: n.explanation ? (n.explanation as unknown as Prisma.InputJsonValue) : undefined,
          stageName: n.stageName,
          subjectId,
          chapterId,
          topicId,
          difficulty: n.difficulty,
          numericAnswer: n.numericAnswer,
          numericMin: n.numericMin,
          numericMax: n.numericMax,
          defaultMarks: n.marks,
          defaultNegativeMarks: n.negativeMarks,
          previousYear: n.previousYear,
          shift: n.shift,
          tags: n.tags.length ? (n.tags as unknown as Prisma.InputJsonValue) : undefined,
          status: 'DRAFT',
          createdById: actorId,
          updatedById: actorId,
          options: n.options.length
            ? {
                create: n.options.map((o) => ({
                  code: o.code,
                  body: o.body as unknown as Prisma.InputJsonValue,
                  isCorrect: o.isCorrect,
                  sort: o.sort,
                })),
              }
            : undefined,
          examMaps: examId ? { create: [{ examId, stageName: n.stageName }] } : undefined,
        },
      })
      insertedCount++
    }

    return tx.questionImportBatch.create({
      data: {
        uploadedById: actorId,
        filename,
        format: preview.format,
        totalRows: preview.totalRows,
        successRows: insertedCount,
        failedRows: 0,
        errors: preview.duplicateRows > 0 ? { skippedDuplicates: preview.duplicateRows } : undefined,
      },
    })
  })

  return { committed: true as const, batch, ...preview }
}

export async function exportQuestionsBuffer(db: Db, format: 'xlsx' | 'csv' = 'xlsx') {
  const rows = await db.question.findMany({
    orderBy: { createdAt: 'desc' },
    take: 2000,
    include: {
      options: { orderBy: { sort: 'asc' } },
      subjectRef: { select: { name: true } },
      chapterRef: { select: { name: true } },
      topicRef: { select: { name: true } },
      examMaps: { include: { exam: { select: { slug: true } } }, take: 1 },
    },
  })

  const blockText = (body: unknown, lang: string) => {
    const obj = body as { translations?: Record<string, { type: string; value?: string }[]>; [k: string]: unknown } | null
    if (!obj) return ''
    if (typeof obj[lang] === 'string') return String(obj[lang])
    const arr = obj.translations?.[lang]
    return Array.isArray(arr) ? arr.map((b) => b.value ?? '').filter(Boolean).join(' ') : ''
  }

  const dataRows = rows.map((q) => {
    const opt = (i: number) => q.options[i]
    const correct = q.options.filter((o) => o.isCorrect).map((o, idx) => o.code ?? String.fromCharCode(65 + idx)).join(',')
    return [
      q.examMaps[0]?.exam.slug ?? '',
      q.stageName ?? '',
      q.subjectRef?.name ?? q.subject ?? '',
      q.chapterRef?.name ?? '',
      q.topicRef?.name ?? q.topic ?? '',
      q.type,
      blockText(q.body, 'en'),
      blockText(q.body, 'hi'),
      opt(0) ? blockText(opt(0)!.body, 'en') : '',
      opt(0) ? blockText(opt(0)!.body, 'hi') : '',
      opt(1) ? blockText(opt(1)!.body, 'en') : '',
      opt(1) ? blockText(opt(1)!.body, 'hi') : '',
      opt(2) ? blockText(opt(2)!.body, 'en') : '',
      opt(2) ? blockText(opt(2)!.body, 'hi') : '',
      opt(3) ? blockText(opt(3)!.body, 'en') : '',
      opt(3) ? blockText(opt(3)!.body, 'hi') : '',
      correct,
      q.numericAnswer != null ? String(q.numericAnswer) : '',
      q.numericMin != null ? String(q.numericMin) : '',
      q.numericMax != null ? String(q.numericMax) : '',
      String(q.defaultMarks),
      String(q.defaultNegativeMarks),
      q.difficulty != null ? String(q.difficulty) : '',
      blockText(q.explanation, 'en'),
      blockText(q.explanation, 'hi'),
      q.previousYear != null ? String(q.previousYear) : '',
      q.shift ?? '',
      '',
      Array.isArray(q.tags) ? (q.tags as string[]).join(',') : '',
    ]
  })

  if (format === 'csv') {
    const lines = [IMPORT_COLUMNS.join(','), ...dataRows.map((r) => r.map((c) => csvCell(String(c))).join(','))]
    return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8')
  }

  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Questions')
  ws.addRow([...IMPORT_COLUMNS])
  for (const r of dataRows) ws.addRow(r)
  return Buffer.from(await wb.xlsx.writeBuffer())
}
