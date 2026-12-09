import { Prisma } from '../../generated/prisma/client.js'
import type { Db } from '../../lib/db.js'
import { computeQuestionContentHash } from '../../shared/cbtLifecycle.js'
import { InputError } from '../admin/crud.js'
import { questionInput, validateQuestionInputRules } from './schemas.js'
import type { z } from 'zod'

export type QuestionInput = z.infer<typeof questionInput>

const questionInclude = {
  options: { orderBy: { sort: 'asc' as const } },
  subjectRef: { select: { id: true, name: true, slug: true } },
  chapterRef: { select: { id: true, name: true } },
  topicRef: { select: { id: true, name: true } },
  subtopicRef: { select: { id: true, name: true } },
  passage: true,
  examMaps: { include: { exam: { select: { id: true, name: true, slug: true } } } },
} satisfies Prisma.QuestionInclude

const toJson = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v))

const VALID_WORKFLOW: Record<string, string[]> = {
  DRAFT: ['REVIEW', 'APPROVED', 'PUBLISHED', 'ARCHIVED'],
  REVIEW: ['DRAFT', 'APPROVED', 'PUBLISHED', 'ARCHIVED'],
  APPROVED: ['DRAFT', 'REVIEW', 'PUBLISHED', 'ARCHIVED'],
  PUBLISHED: ['APPROVED', 'ARCHIVED', 'DRAFT'],
  ARCHIVED: ['DRAFT', 'PUBLISHED'],
}

export async function listQuestions(
  db: Db,
  q: {
    q?: string
    examId?: string
    subjectId?: string
    chapterId?: string
    topicId?: string
    subtopicId?: string
    type?: string
    difficulty?: number
    status?: string
    previousYear?: number
    page: number
    pageSize: number
  },
) {
  const where: Prisma.QuestionWhereInput = {
    ...(q.subjectId ? { subjectId: q.subjectId } : {}),
    ...(q.chapterId ? { chapterId: q.chapterId } : {}),
    ...(q.topicId ? { topicId: q.topicId } : {}),
    ...(q.subtopicId ? { subtopicId: q.subtopicId } : {}),
    ...(q.type ? { type: q.type as never } : {}),
    ...(q.difficulty ? { difficulty: q.difficulty } : {}),
    ...(q.status ? { status: q.status as never } : {}),
    ...(q.previousYear ? { previousYear: q.previousYear } : {}),
    ...(q.examId ? { examMaps: { some: { examId: q.examId } } } : {}),
    ...(q.q
      ? {
          OR: [
            { code: { contains: q.q } },
            { source: { contains: q.q } },
            { shift: { contains: q.q } },
            { subject: { contains: q.q } },
            { topic: { contains: q.q } },
          ],
        }
      : {}),
  }

  const [items, total] = await Promise.all([
    db.question.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: questionInclude,
    }),
    db.question.count({ where }),
  ])
  return { items, total, page: q.page, pageSize: q.pageSize }
}

export async function getQuestionById(db: Db, id: string) {
  return db.question.findUnique({ where: { id }, include: questionInclude })
}

export async function findDuplicateQuestions(db: Db, contentHash: string, excludeId?: string) {
  return db.question.findMany({
    where: { contentHash, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true, code: true, status: true, type: true, createdAt: true },
    take: 5,
  })
}

export async function createQuestion(db: Db, input: QuestionInput, actorId: string | null, ip: string) {
  const issues = validateQuestionInputRules(input)
  if (issues.length) throw new InputError(issues)

  const contentHash = computeQuestionContentHash(input.body)
  const duplicates = await findDuplicateQuestions(db, contentHash)

  const created = await db.$transaction(async (tx) => {
    const row = await tx.question.create({
      data: {
        code: input.code ?? null,
        contentHash,
        type: input.type,
        body: toJson(input.body),
        explanation: input.explanation ? toJson(input.explanation) : undefined,
        stageName: input.stageName ?? null,
        subjectId: input.subjectId ?? null,
        chapterId: input.chapterId ?? null,
        topicId: input.topicId ?? null,
        subtopicId: input.subtopicId ?? null,
        passageId: input.passageId ?? null,
        difficulty: input.difficulty ?? null,
        numericAnswer: input.numericAnswer ?? null,
        numericMin: input.numericMin ?? null,
        numericMax: input.numericMax ?? null,
        numericTolerance: input.numericTolerance ?? null,
        acceptedAnswers: input.acceptedAnswers ? toJson(input.acceptedAnswers) : undefined,
        answerKey: input.answerKey ? toJson(input.answerKey) : undefined,
        rubric: input.rubric ? toJson(input.rubric) : undefined,
        defaultMarks: input.defaultMarks,
        defaultNegativeMarks: input.defaultNegativeMarks,
        source: input.source ?? null,
        previousYear: input.previousYear ?? null,
        examDate: input.examDate ?? null,
        shift: input.shift ?? null,
        tags: input.tags ? toJson(input.tags) : undefined,
        status: input.status,
        createdById: actorId,
        updatedById: actorId,
        options: input.options.length
          ? {
              create: input.options.map((o, idx) => ({
                code: o.code ?? String.fromCharCode(65 + idx),
                body: toJson(o.body),
                isCorrect: o.isCorrect,
                sort: o.sort ?? idx,
              })),
            }
          : undefined,
        examMaps: input.examIds?.length
          ? { create: input.examIds.map((examId) => ({ examId, stageName: input.stageName ?? null })) }
          : undefined,
      },
      include: questionInclude,
    })

    await tx.auditLog.create({
      data: { actorId, action: 'question.create', entityType: 'question', entityId: row.id, diff: { code: row.code, type: row.type, status: row.status }, ip },
    })
    return row
  })

  return { question: created, duplicateWarnings: duplicates }
}

export async function updateQuestion(db: Db, id: string, rawBody: unknown, actorId: string | null, ip: string) {
  const existing = await db.question.findUnique({ where: { id }, include: { options: true, examMaps: true } })
  if (!existing) return null

  const mergedInput = questionInput.parse({
    code: existing.code,
    type: existing.type,
    body: existing.body,
    explanation: existing.explanation ?? null,
    stageName: existing.stageName,
    subjectId: existing.subjectId,
    chapterId: existing.chapterId,
    topicId: existing.topicId,
    subtopicId: existing.subtopicId,
    passageId: existing.passageId,
    examIds: existing.examMaps.map((m) => m.examId),
    difficulty: existing.difficulty,
    numericAnswer: existing.numericAnswer != null ? Number(existing.numericAnswer) : null,
    numericMin: existing.numericMin != null ? Number(existing.numericMin) : null,
    numericMax: existing.numericMax != null ? Number(existing.numericMax) : null,
    numericTolerance: existing.numericTolerance != null ? Number(existing.numericTolerance) : null,
    acceptedAnswers: existing.acceptedAnswers ?? null,
    answerKey: existing.answerKey ?? null,
    rubric: existing.rubric ?? null,
    defaultMarks: Number(existing.defaultMarks),
    defaultNegativeMarks: Number(existing.defaultNegativeMarks),
    source: existing.source,
    previousYear: existing.previousYear,
    examDate: existing.examDate ? existing.examDate.toISOString().slice(0, 10) : null,
    shift: existing.shift,
    tags: existing.tags ?? null,
    status: existing.status,
    options: existing.options.map((o) => ({ id: o.id, code: o.code ?? undefined, body: o.body, isCorrect: o.isCorrect, sort: o.sort })),
    ...(rawBody && typeof rawBody === 'object' ? (rawBody as Record<string, unknown>) : {}),
  })

  const issues = validateQuestionInputRules(mergedInput)
  if (issues.length) throw new InputError(issues)

  const contentHash = computeQuestionContentHash(mergedInput.body)
  const duplicates = await findDuplicateQuestions(db, contentHash, id)

  const updated = await db.$transaction(async (tx) => {
    await tx.contentRevision.create({
      data: { entityType: 'question', entityId: id, snapshot: JSON.parse(JSON.stringify(existing)), createdById: actorId },
    })

    await tx.questionOption.deleteMany({ where: { questionId: id } })
    await tx.questionExamMap.deleteMany({ where: { questionId: id } })

    const row = await tx.question.update({
      where: { id },
      data: {
        code: mergedInput.code ?? null,
        contentHash,
        type: mergedInput.type,
        body: toJson(mergedInput.body),
        explanation: mergedInput.explanation ? toJson(mergedInput.explanation) : Prisma.JsonNull,
        stageName: mergedInput.stageName ?? null,
        subjectId: mergedInput.subjectId ?? null,
        chapterId: mergedInput.chapterId ?? null,
        topicId: mergedInput.topicId ?? null,
        subtopicId: mergedInput.subtopicId ?? null,
        passageId: mergedInput.passageId ?? null,
        difficulty: mergedInput.difficulty ?? null,
        numericAnswer: mergedInput.numericAnswer ?? null,
        numericMin: mergedInput.numericMin ?? null,
        numericMax: mergedInput.numericMax ?? null,
        numericTolerance: mergedInput.numericTolerance ?? null,
        acceptedAnswers: mergedInput.acceptedAnswers ? toJson(mergedInput.acceptedAnswers) : Prisma.JsonNull,
        answerKey: mergedInput.answerKey ? toJson(mergedInput.answerKey) : Prisma.JsonNull,
        rubric: mergedInput.rubric ? toJson(mergedInput.rubric) : Prisma.JsonNull,
        defaultMarks: mergedInput.defaultMarks,
        defaultNegativeMarks: mergedInput.defaultNegativeMarks,
        source: mergedInput.source ?? null,
        previousYear: mergedInput.previousYear ?? null,
        examDate: mergedInput.examDate ?? null,
        shift: mergedInput.shift ?? null,
        tags: mergedInput.tags ? toJson(mergedInput.tags) : Prisma.JsonNull,
        status: mergedInput.status,
        updatedById: actorId,
        options: mergedInput.options.length
          ? {
              create: mergedInput.options.map((o, idx) => ({
                code: o.code ?? String.fromCharCode(65 + idx),
                body: toJson(o.body),
                isCorrect: o.isCorrect,
                sort: o.sort ?? idx,
              })),
            }
          : undefined,
        examMaps: mergedInput.examIds?.length
          ? { create: mergedInput.examIds.map((examId) => ({ examId, stageName: mergedInput.stageName ?? null })) }
          : undefined,
      },
      include: questionInclude,
    })

    await tx.auditLog.create({
      data: { actorId, action: 'question.update', entityType: 'question', entityId: id, diff: { status: row.status, type: row.type }, ip },
    })
    return row
  })

  return { question: updated, duplicateWarnings: duplicates }
}

export async function duplicateQuestion(db: Db, id: string, actorId: string | null, ip: string) {
  const src = await db.question.findUnique({ where: { id }, include: { options: { orderBy: { sort: 'asc' } }, examMaps: true } })
  if (!src) return null

  return db.$transaction(async (tx) => {
    const copy = await tx.question.create({
      data: {
        code: src.code ? `${src.code}-COPY-${Date.now().toString(36).slice(-4).toUpperCase()}` : null,
        contentHash: src.contentHash,
        type: src.type,
        body: src.body as Prisma.InputJsonValue,
        explanation: src.explanation == null ? undefined : (src.explanation as Prisma.InputJsonValue),
        stageName: src.stageName,
        subjectId: src.subjectId,
        chapterId: src.chapterId,
        topicId: src.topicId,
        subtopicId: src.subtopicId,
        passageId: src.passageId,
        difficulty: src.difficulty,
        numericAnswer: src.numericAnswer,
        numericMin: src.numericMin,
        numericMax: src.numericMax,
        numericTolerance: src.numericTolerance,
        acceptedAnswers: src.acceptedAnswers == null ? undefined : (src.acceptedAnswers as Prisma.InputJsonValue),
        answerKey: src.answerKey == null ? undefined : (src.answerKey as Prisma.InputJsonValue),
        rubric: src.rubric == null ? undefined : (src.rubric as Prisma.InputJsonValue),
        defaultMarks: src.defaultMarks,
        defaultNegativeMarks: src.defaultNegativeMarks,
        source: src.source,
        previousYear: src.previousYear,
        examDate: src.examDate,
        shift: src.shift,
        tags: src.tags == null ? undefined : (src.tags as Prisma.InputJsonValue),
        status: 'DRAFT',
        createdById: actorId,
        updatedById: actorId,
        options: src.options.length
          ? { create: src.options.map((o) => ({ code: o.code, body: o.body as Prisma.InputJsonValue, isCorrect: o.isCorrect, sort: o.sort })) }
          : undefined,
        examMaps: src.examMaps.length
          ? { create: src.examMaps.map((m) => ({ examId: m.examId, stageName: m.stageName })) }
          : undefined,
      },
      include: questionInclude,
    })
    await tx.auditLog.create({
      data: { actorId, action: 'question.duplicate', entityType: 'question', entityId: copy.id, diff: { sourceId: id }, ip },
    })
    return copy
  })
}

export async function transitionQuestionStatus(db: Db, id: string, nextStatus: string, actorId: string | null, ip: string) {
  const existing = await db.question.findUnique({ where: { id }, include: { options: true, examMaps: true } })
  if (!existing) return null

  if (existing.status !== nextStatus && !VALID_WORKFLOW[existing.status]?.includes(nextStatus)) {
    throw new InputError([{ path: 'status', message: `Cannot transition from ${existing.status} to ${nextStatus}` }])
  }

  if (nextStatus === 'APPROVED' || nextStatus === 'PUBLISHED') {
    const parsed = questionInput.parse({
      type: existing.type,
      body: existing.body,
      numericAnswer: existing.numericAnswer != null ? Number(existing.numericAnswer) : null,
      numericMin: existing.numericMin != null ? Number(existing.numericMin) : null,
      numericMax: existing.numericMax != null ? Number(existing.numericMax) : null,
      numericTolerance: existing.numericTolerance != null ? Number(existing.numericTolerance) : null,
      acceptedAnswers: existing.acceptedAnswers ?? null,
      answerKey: existing.answerKey ?? null,
      options: existing.options.map((o) => ({ id: o.id, code: o.code ?? undefined, body: o.body, isCorrect: o.isCorrect, sort: o.sort })),
    })
    const issues = validateQuestionInputRules(parsed)
    if (issues.length) throw new InputError(issues)
  }

  return db.$transaction(async (tx) => {
    await tx.contentRevision.create({
      data: { entityType: 'question', entityId: id, snapshot: JSON.parse(JSON.stringify(existing)), createdById: actorId },
    })
    const updated = await tx.question.update({ where: { id }, data: { status: nextStatus as never, updatedById: actorId }, include: questionInclude })
    await tx.auditLog.create({
      data: { actorId, action: 'question.status', entityType: 'question', entityId: id, diff: { status: [existing.status, nextStatus] }, ip },
    })
    return updated
  })
}
