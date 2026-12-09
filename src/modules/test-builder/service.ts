import type { Prisma } from '../../generated/prisma/client.js'
import type { Db } from '../../lib/db.js'
import { strings } from '../../lib/format.js'
import type { randomSectionRule } from '../../shared/cbtSchemas.js'
import { InputError } from '../admin/crud.js'
import { validateTestForPublish } from './schemas.js'
import type { z } from 'zod'

type RandomRule = z.infer<typeof randomSectionRule>
const toJson = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v))

const testDetailInclude = {
  series: { select: { id: true, title: true, slug: true } },
  exam: { select: { id: true, name: true, slug: true } },
  sections: { orderBy: { sort: 'asc' as const }, include: { subject: { select: { id: true, name: true } } } },
  questions: {
    orderBy: { sort: 'asc' as const },
    include: {
      question: {
        include: {
          options: { orderBy: { sort: 'asc' as const } },
          subjectRef: { select: { id: true, name: true } },
          topicRef: { select: { id: true, name: true } },
          passage: true,
        },
      },
    },
  },
  _count: { select: { attempts: true, versions: true } },
} satisfies Prisma.TestInclude

export async function listTests(
  db: Db,
  q: { q?: string; seriesId?: string; examId?: string; kind?: string; status?: string; page: number; pageSize: number },
) {
  const where: Prisma.TestWhereInput = {
    ...(q.seriesId ? { seriesId: q.seriesId } : {}),
    ...(q.examId ? { examId: q.examId } : {}),
    ...(q.kind ? { kind: q.kind as never } : {}),
    ...(q.status ? { status: q.status as never } : {}),
    ...(q.q ? { OR: [{ title: { contains: q.q } }, { stageName: { contains: q.q } }] } : {}),
  }
  const [items, total] = await Promise.all([
    db.test.findMany({
      where,
      orderBy: [{ sort: 'asc' }, { createdAt: 'desc' }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        series: { select: { id: true, title: true } },
        exam: { select: { id: true, name: true } },
        _count: { select: { sections: true, questions: true, attempts: true } },
      },
    }),
    db.test.count({ where }),
  ])
  return { items, total, page: q.page, pageSize: q.pageSize }
}

export async function getTestDetail(db: Db, id: string) {
  return db.test.findUnique({ where: { id }, include: testDetailInclude })
}

/** Clones an existing ExamPatternStage + sections into a Test (published versions stay independent later). */
export async function clonePatternToTest(db: Db, testId: string, stageId: string, actorId: string | null, ip: string) {
  const stage = await db.examPatternStage.findUnique({
    where: { id: stageId },
    include: { sections: { orderBy: { sort: 'asc' } }, exam: { select: { id: true, name: true } } },
  })
  if (!stage) return null

  return db.$transaction(async (tx) => {
    const totalDuration = stage.sections.reduce((n, s) => n + (s.durationMinutes ?? 0), 0)
    const totalMarks = stage.sections.reduce((n, s) => n + (s.marks ?? 0), 0)

    await tx.testSection.deleteMany({ where: { testId } })
    if (stage.sections.length > 0) {
      await tx.testSection.createMany({
        data: stage.sections.map((s, idx) => ({
          testId,
          name: s.name,
          durationMinutes: s.durationMinutes,
          positiveMarks: s.positiveMarks,
          negativeMarks: s.negativeMarks,
          isQualifying: s.isQualifying,
          isOptional: s.isOptional,
          minQualifyingMarks: s.minQualifyingMarks,
          sort: idx,
        })),
      })
    }

    await tx.test.update({
      where: { id: testId },
      data: {
        examId: stage.examId,
        stageName: stage.name,
        ...(totalDuration > 0 ? { durationMinutes: totalDuration } : {}),
        ...(totalMarks > 0 ? { totalMarks } : {}),
        ...(stage.allowedLanguages ? { language: stage.allowedLanguages as Prisma.InputJsonValue } : {}),
        calculatorAllowed: stage.calculatorAllowed,
        roughWorkAllowed: stage.roughWorkAllowed,
        sectionLocking: stage.sectionLocking,
        allowSectionSwitch: stage.allowSectionSwitch,
        ...(stage.instructions ? { instructions: stage.instructions } : {}),
      },
    })

    await tx.auditLog.create({
      data: { actorId, action: 'test.clonePattern', entityType: 'test', entityId: testId, diff: { stageId, stageName: stage.name }, ip },
    })
    return tx.test.findUnique({ where: { id: testId }, include: testDetailInclude })
  })
}

/**
 * Selects random eligible questions matching rule criteria + difficulty mix without duplicating
 * across sections or silently shrinking required counts.
 */
export async function pickRandomQuestionsForRules(db: Db, rules: RandomRule[], excludeQuestionIds: string[] = []) {
  const used = new Set(excludeQuestionIds)
  const pickedBySection: Record<string, { questionId: string; sectionKey: string }[]> = {}

  const pickPool = (pool: { id: string }[], count: number, label: string) => {
    const available = pool.filter((q) => !used.has(q.id))
    if (available.length < count) {
      throw new InputError([{ path: 'randomRules', message: `Insufficient questions for "${label}": need ${count}, found ${available.length}` }])
    }
    const shuffled = [...available].sort(() => Math.random() - 0.5).slice(0, count)
    for (const q of shuffled) used.add(q.id)
    return shuffled
  }

  for (const rule of rules) {
    const baseWhere: Prisma.QuestionWhereInput = {
      status: { in: ['APPROVED', 'PUBLISHED'] },
      ...(rule.subjectId ? { subjectId: rule.subjectId } : {}),
      ...(rule.chapterId ? { chapterId: rule.chapterId } : {}),
      ...(rule.topicId ? { topicId: rule.topicId } : {}),
      ...(rule.questionTypes?.length ? { type: { in: rule.questionTypes as never } } : {}),
      ...(rule.previousYearOnly ? { previousYear: { not: null } } : {}),
    }

    const candidates = await db.question.findMany({
      where: baseWhere,
      select: { id: true, difficulty: true, tags: true },
    })

    const filtered = rule.tags?.length
      ? candidates.filter((c) => {
          const tags = Array.isArray(c.tags) ? (c.tags as string[]) : []
          return rule.tags!.some((t) => tags.includes(t))
        })
      : candidates

    const sectionPicks: { id: string }[] = []
    if (rule.difficultyMix) {
      const { easy, medium, hard } = rule.difficultyMix
      if (easy + medium + hard !== rule.count) {
        throw new InputError([{ path: 'randomRules', message: `Section "${rule.sectionKey}" difficultyMix (${easy + medium + hard}) must equal count (${rule.count})` }])
      }
      if (easy > 0) sectionPicks.push(...pickPool(filtered.filter((q) => (q.difficulty ?? 2) <= 2), easy, `${rule.sectionKey} (easy)`))
      if (medium > 0) sectionPicks.push(...pickPool(filtered.filter((q) => q.difficulty === 3), medium, `${rule.sectionKey} (medium)`))
      if (hard > 0) sectionPicks.push(...pickPool(filtered.filter((q) => (q.difficulty ?? 0) >= 4), hard, `${rule.sectionKey} (hard)`))
    } else {
      sectionPicks.push(...pickPool(filtered, rule.count, rule.sectionKey))
    }

    pickedBySection[rule.sectionKey] = sectionPicks.map((q) => ({ questionId: q.id, sectionKey: rule.sectionKey }))
  }

  return pickedBySection
}

export async function duplicateTest(db: Db, id: string, actorId: string | null, ip: string) {
  const src = await db.test.findUnique({
    where: { id },
    include: { sections: { orderBy: { sort: 'asc' } }, questions: { orderBy: { sort: 'asc' } } },
  })
  if (!src) return null

  return db.$transaction(async (tx) => {
    const created = await tx.test.create({
      data: {
        seriesId: src.seriesId,
        examId: src.examId,
        stageName: src.stageName,
        title: `${src.title} (Copy)`,
        kind: src.kind,
        difficulty: src.difficulty,
        language: src.language == null ? undefined : (src.language as Prisma.InputJsonValue),
        durationMinutes: src.durationMinutes,
        totalMarks: src.totalMarks,
        instructions: src.instructions,
        isFree: src.isFree,
        generationMode: src.generationMode,
        randomRules: src.randomRules == null ? undefined : (src.randomRules as Prisma.InputJsonValue),
        attemptLimit: src.attemptLimit,
        availableFrom: src.availableFrom,
        availableUntil: src.availableUntil,
        resultPolicy: src.resultPolicy,
        resultReleaseAt: src.resultReleaseAt,
        solutionPolicy: src.solutionPolicy,
        solutionReleaseAt: src.solutionReleaseAt,
        rankingPolicy: src.rankingPolicy,
        shuffleQuestions: src.shuffleQuestions,
        shuffleOptions: src.shuffleOptions,
        allowLanguageSwitch: src.allowLanguageSwitch,
        calculatorAllowed: src.calculatorAllowed,
        roughWorkAllowed: src.roughWorkAllowed,
        sectionLocking: src.sectionLocking,
        allowSectionSwitch: src.allowSectionSwitch,
        integrityConfig: src.integrityConfig == null ? undefined : (src.integrityConfig as Prisma.InputJsonValue),
        typingConfig: src.typingConfig == null ? undefined : (src.typingConfig as Prisma.InputJsonValue),
        status: 'DRAFT',
        sort: src.sort,
      },
    })

    const secMap = new Map<string, string>()
    for (const sec of src.sections) {
      const clonedSec = await tx.testSection.create({
        data: {
          testId: created.id,
          subjectId: sec.subjectId,
          name: sec.name,
          durationMinutes: sec.durationMinutes,
          positiveMarks: sec.positiveMarks,
          negativeMarks: sec.negativeMarks,
          isQualifying: sec.isQualifying,
          isOptional: sec.isOptional,
          minQualifyingMarks: sec.minQualifyingMarks,
          instructions: sec.instructions,
          sort: sec.sort,
        },
      })
      secMap.set(sec.id, clonedSec.id)
    }

    if (src.questions.length > 0) {
      await tx.testQuestion.createMany({
        data: src.questions.map((q) => ({
          testId: created.id,
          questionId: q.questionId,
          sectionId: q.sectionId ? secMap.get(q.sectionId) ?? null : null,
          marks: q.marks,
          negativeMarks: q.negativeMarks,
          isMandatory: q.isMandatory,
          isCancelled: q.isCancelled,
          graceMarks: q.graceMarks,
          sort: q.sort,
        })),
      })
    }

    await tx.auditLog.create({
      data: { actorId, action: 'test.duplicate', entityType: 'test', entityId: created.id, diff: { sourceId: id }, ip },
    })
    return tx.test.findUnique({ where: { id: created.id }, include: testDetailInclude })
  })
}

export async function publishTest(db: Db, id: string, actorId: string | null, ip: string | null = null) {
  const test = await db.test.findUnique({ where: { id }, include: testDetailInclude })
  if (!test) return null

  const langs = strings(test.language).length ? strings(test.language) : ['en']
  const randomRules = Array.isArray(test.randomRules) ? (test.randomRules as RandomRule[]) : []

  const issues = validateTestForPublish({
    durationMinutes: test.durationMinutes,
    languages: langs,
    generationMode: test.generationMode,
    sections: test.sections.map((s) => ({
      id: s.id,
      name: s.name,
      durationMinutes: s.durationMinutes,
      positiveMarks: Number(s.positiveMarks),
      negativeMarks: Number(s.negativeMarks),
    })),
    questions: test.questions.map((tq) => ({
      questionId: tq.questionId,
      marks: Number(tq.marks),
      negativeMarks: Number(tq.negativeMarks),
      type: tq.question.type,
      status: tq.question.status,
      body: tq.question.body,
      options: tq.question.options.map((o) => ({ isCorrect: o.isCorrect })),
      numericAnswer: tq.question.numericAnswer,
      numericMin: tq.question.numericMin,
      numericMax: tq.question.numericMax,
      acceptedAnswers: tq.question.acceptedAnswers,
      answerKey: tq.question.answerKey,
    })),
    randomRules,
  })
  if (issues.length) throw new InputError(issues)

  if (test.generationMode === 'RANDOM') {
    await pickRandomQuestionsForRules(db, randomRules)
  }

  return db.$transaction(async (tx) => {
    const latest = await tx.testVersion.findFirst({ where: { testId: id }, orderBy: { versionNumber: 'desc' }, select: { versionNumber: true } })
    const versionNumber = (latest?.versionNumber ?? 0) + 1

    const configSnapshot = {
      title: test.title,
      kind: test.kind,
      stageName: test.stageName,
      difficulty: test.difficulty,
      durationMinutes: test.durationMinutes,
      totalMarks: test.totalMarks,
      instructions: test.instructions,
      languages: langs,
      isFree: test.isFree,
      generationMode: test.generationMode,
      randomRules,
      attemptLimit: test.attemptLimit,
      shuffleQuestions: test.shuffleQuestions,
      shuffleOptions: test.shuffleOptions,
      allowLanguageSwitch: test.allowLanguageSwitch,
      calculatorAllowed: test.calculatorAllowed,
      roughWorkAllowed: test.roughWorkAllowed,
      sectionLocking: test.sectionLocking,
      allowSectionSwitch: test.allowSectionSwitch,
      resultPolicy: test.resultPolicy,
      resultReleaseAt: test.resultReleaseAt,
      solutionPolicy: test.solutionPolicy,
      solutionReleaseAt: test.solutionReleaseAt,
      rankingPolicy: test.rankingPolicy,
      integrityConfig: test.integrityConfig,
      typingConfig: test.typingConfig,
    }

    const sectionsSnapshot = test.sections.map((s) => ({
      id: s.id,
      name: s.name,
      subjectId: s.subjectId,
      durationMinutes: s.durationMinutes,
      positiveMarks: Number(s.positiveMarks),
      negativeMarks: Number(s.negativeMarks),
      isQualifying: s.isQualifying,
      isOptional: s.isOptional,
      minQualifyingMarks: s.minQualifyingMarks != null ? Number(s.minQualifyingMarks) : null,
      instructions: s.instructions,
      sort: s.sort,
    }))

    const questionsSnapshot = test.questions.map((tq) => ({
      questionId: tq.questionId,
      sectionId: tq.sectionId,
      marks: Number(tq.marks),
      negativeMarks: Number(tq.negativeMarks),
      isMandatory: tq.isMandatory,
      isCancelled: tq.isCancelled,
      graceMarks: Number(tq.graceMarks),
      sort: tq.sort,
    }))

    const version = await tx.testVersion.create({
      data: {
        testId: id,
        versionNumber,
        configSnapshot: toJson(configSnapshot),
        sectionsSnapshot: toJson(sectionsSnapshot),
        questionsSnapshot: toJson(questionsSnapshot),
        publishedById: actorId,
      },
    })

    const updated = await tx.test.update({
      where: { id },
      data: { status: 'PUBLISHED', activeVersionId: version.id, publishedAt: test.publishedAt ?? new Date() },
      include: testDetailInclude,
    })

    await tx.auditLog.create({
      data: { actorId, action: 'test.publish', entityType: 'test', entityId: id, diff: { versionNumber, versionId: version.id }, ip },
    })

    return updated
  })
}
