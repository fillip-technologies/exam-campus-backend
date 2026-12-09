import type { Prisma } from '../../generated/prisma/client.js'
import type { Db } from '../../lib/db.js'
import { strings } from '../../lib/format.js'
import { computeServerDeadline, computeVisitState, isDeadlineExpired } from '../../shared/cbtLifecycle.js'
import { normalizeMultilingualContent, type randomSectionRule } from '../../shared/cbtSchemas.js'
import { checkTestAccess } from '../enrollment/entitlements.js'
import { pickRandomQuestionsForRules } from '../test-builder/service.js'
import { sanitizeAttemptQuestion } from './serializers.js'
import type { z } from 'zod'

type RandomRule = z.infer<typeof randomSectionRule>
const toJson = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v))

function shuffleArray<T>(arr: readonly T[]): T[] {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const a = copy[i]
    const b = copy[j]
    if (a !== undefined && b !== undefined) {
      copy[i] = b
      copy[j] = a
    }
  }
  return copy
}

export async function getTestInstructions(db: Db, userId: string, testId: string) {
  const access = await checkTestAccess(db, userId, testId)
  const test = await db.test.findUnique({
    where: { id: testId },
    include: {
      exam: { select: { id: true, name: true, slug: true } },
      series: { select: { id: true, title: true, slug: true } },
      sections: { orderBy: { sort: 'asc' }, include: { _count: { select: { questions: true } } } },
      _count: { select: { questions: true } },
    },
  })
  if (!test || test.status !== 'PUBLISHED') return { status: 404 as const, message: 'Test not found' }

  const [activeAttempt, usedAttempts] = await Promise.all([
    db.attempt.findFirst({ where: { userId, testId, status: 'IN_PROGRESS' }, select: { id: true, startedAt: true, expiresAt: true } }),
    db.attempt.count({ where: { userId, testId, status: { not: 'INVALIDATED' } } }),
  ])

  const now = new Date()
  const resumable = activeAttempt && !isDeadlineExpired(activeAttempt.expiresAt, now) ? activeAttempt : null

  return {
    status: 200 as const,
    data: {
      allowed: access.allowed,
      accessReason: access.reason ?? null,
      resumableAttemptId: resumable?.id ?? null,
      usedAttempts,
      attemptLimit: test.attemptLimit,
      test: {
        id: test.id,
        title: test.title,
        kind: test.kind,
        exam: test.exam,
        series: test.series,
        languages: strings(test.language).length ? strings(test.language) : ['en'],
        durationMinutes: test.durationMinutes,
        totalMarks: test.totalMarks,
        totalQuestions: test._count.questions,
        instructions: test.instructions,
        calculatorAllowed: test.calculatorAllowed,
        roughWorkAllowed: test.roughWorkAllowed,
        sectionLocking: test.sectionLocking,
        allowSectionSwitch: test.allowSectionSwitch,
        allowLanguageSwitch: test.allowLanguageSwitch,
        sections: test.sections.map((s) => ({
          id: s.id,
          name: s.name,
          durationMinutes: s.durationMinutes,
          positiveMarks: Number(s.positiveMarks),
          negativeMarks: Number(s.negativeMarks),
          questionsCount: s._count.questions,
          isQualifying: s.isQualifying,
          isOptional: s.isOptional,
        })),
      },
    },
  }
}

function buildFrozenSnapshots(
  q: {
    id: string
    type: string
    body: unknown
    explanation: unknown
    numericAnswer: unknown
    numericMin: unknown
    numericMax: unknown
    numericTolerance: unknown
    acceptedAnswers: unknown
    answerKey: unknown
    rubric: unknown
    subjectRef: { name: string } | null
    topicRef: { name: string } | null
    passage: { id: string; title: string | null; content: unknown } | null
    options: { id: string; code: string | null; body: unknown; isCorrect: boolean; sort: number }[]
  },
  shuffleOptions: boolean,
) {
  const opts = shuffleOptions ? shuffleArray(q.options) : q.options
  const questionSnapshot = {
    questionId: q.id,
    type: q.type,
    body: normalizeMultilingualContent(q.body),
    passage: q.passage ? { id: q.passage.id, title: q.passage.title, content: normalizeMultilingualContent(q.passage.content) } : null,
    subjectName: q.subjectRef?.name ?? null,
    topicName: q.topicRef?.name ?? null,
    rubric: q.rubric ?? null,
    options: opts.map((o, idx) => ({
      id: o.id,
      code: shuffleOptions ? String.fromCharCode(65 + idx) : (o.code ?? String.fromCharCode(65 + idx)),
      body: normalizeMultilingualContent(o.body),
      sort: idx,
    })),
  }

  const answerKeySnapshot = {
    type: q.type,
    correctOptionIds: q.options.filter((o) => o.isCorrect).map((o) => o.id),
    numericAnswer: q.numericAnswer != null ? Number(q.numericAnswer) : null,
    numericMin: q.numericMin != null ? Number(q.numericMin) : null,
    numericMax: q.numericMax != null ? Number(q.numericMax) : null,
    numericTolerance: q.numericTolerance != null ? Number(q.numericTolerance) : 0,
    acceptedAnswers: q.acceptedAnswers ?? null,
    answerKey: q.answerKey ?? null,
    explanation: q.explanation ? normalizeMultilingualContent(q.explanation) : null,
  }

  return { questionSnapshot, answerKeySnapshot }
}

export async function startOrResumeAttempt(
  db: Db,
  userId: string,
  testId: string,
  { language }: { language?: string } = {},
) {
  const access = await checkTestAccess(db, userId, testId)
  if (!access.allowed) return { ok: false as const, status: 403 as const, message: access.reason ?? 'Access denied' }

  const now = new Date()
  const existing = await db.attempt.findFirst({
    where: { userId, testId, status: 'IN_PROGRESS' },
    orderBy: { startedAt: 'desc' },
  })
  if (existing && !isDeadlineExpired(existing.expiresAt, now)) {
    return { ok: true as const, attemptId: existing.id, resumed: true }
  }

  const test = await db.test.findUnique({
    where: { id: testId },
    include: {
      sections: { orderBy: { sort: 'asc' } },
      questions: {
        orderBy: { sort: 'asc' },
        include: {
          question: {
            include: {
              options: { orderBy: { sort: 'asc' } },
              subjectRef: { select: { name: true } },
              topicRef: { select: { name: true } },
              passage: true,
            },
          },
        },
      },
    },
  })
  if (!test) return { ok: false as const, status: 404 as const, message: 'Test not found' }

  const version = test.activeVersionId
    ? await db.testVersion.findUnique({ where: { id: test.activeVersionId } })
    : await db.testVersion.findFirst({ where: { testId }, orderBy: { versionNumber: 'desc' } })

  const allowedLangs = strings(test.language).length ? strings(test.language) : ['en']
  const chosenLang =
    language === 'bilingual' && allowedLangs.length > 1
      ? 'bilingual'
      : language && allowedLangs.includes(language)
        ? language
        : allowedLangs.length > 1
          ? 'bilingual'
          : allowedLangs[0]!

  // Build ordered question list (FIXED or RANDOM frozen into AttemptQuestion)
  let frozenItems: {
    questionId: string
    sectionKey: string | null
    marks: number
    negativeMarks: number
    isMandatory: boolean
    question: Parameters<typeof buildFrozenSnapshots>[0]
  }[] = []

  if (test.generationMode === 'RANDOM') {
    const rules = Array.isArray(test.randomRules) ? (test.randomRules as RandomRule[]) : []
    const picked = await pickRandomQuestionsForRules(db, rules)
    const ids = Object.values(picked).flat().map((p) => p.questionId)
    const loaded = await db.question.findMany({
      where: { id: { in: ids } },
      include: {
        options: { orderBy: { sort: 'asc' } },
        subjectRef: { select: { name: true } },
        topicRef: { select: { name: true } },
        passage: true,
      },
    })
    const qMap = new Map(loaded.map((q) => [q.id, q]))
    for (const [secKey, list] of Object.entries(picked)) {
      const sec = test.sections.find((s) => s.id === secKey || s.name === secKey)
      for (const item of list) {
        const q = qMap.get(item.questionId)
        if (!q) continue
        frozenItems.push({
          questionId: q.id,
          sectionKey: sec?.id ?? secKey,
          marks: sec ? Number(sec.positiveMarks) : Number(q.defaultMarks),
          negativeMarks: sec ? Number(sec.negativeMarks) : Number(q.defaultNegativeMarks),
          isMandatory: true,
          question: q,
        })
      }
    }
  } else {
    const base = test.questions.map((tq) => ({
      questionId: tq.questionId,
      sectionKey: tq.sectionId ?? null,
      marks: Number(tq.marks),
      negativeMarks: Number(tq.negativeMarks),
      isMandatory: tq.isMandatory,
      question: tq.question,
    }))
    if (test.shuffleQuestions) {
      const grouped = new Map<string, typeof base>()
      for (const s of test.sections) grouped.set(s.id, [])
      for (const item of base) {
        const key = item.sectionKey ?? '__none__'
        const bucket = grouped.get(key)
        if (bucket) bucket.push(item)
        else grouped.set(key, [item])
      }
      frozenItems = []
      for (const bucket of grouped.values()) {
        frozenItems.push(...shuffleArray(bucket))
      }
    } else {
      frozenItems = base
    }
  }

  const startedAt = new Date()
  const expiresAt = computeServerDeadline(startedAt, test.durationMinutes)
  const firstSection = test.sections[0] ?? null

  const created = await db.$transaction(async (tx) => {
    // Re-check inside transaction to avoid duplicate starts from parallel double-clicks
    const race = await tx.attempt.findFirst({ where: { userId, testId, status: 'IN_PROGRESS' } })
    if (race && !isDeadlineExpired(race.expiresAt, startedAt)) return race

    const attempt = await tx.attempt.create({
      data: {
        userId,
        testId,
        testVersionId: version?.id ?? null,
        enrollmentId: access.enrollmentId ?? null,
        language: chosenLang,
        status: 'IN_PROGRESS',
        startedAt,
        expiresAt,
        lastActivityAt: startedAt,
        currentSectionId: firstSection?.id ?? null,
        maxScore: test.totalMarks,
      },
    })

    if (test.sections.length > 0) {
      await tx.attemptSection.createMany({
        data: test.sections.map((s, idx) => ({
          attemptId: attempt.id,
          sectionKey: s.id,
          title: s.name,
          durationMinutes: s.durationMinutes,
          startedAt: idx === 0 ? startedAt : null,
          expiresAt: idx === 0 && s.durationMinutes ? computeServerDeadline(startedAt, s.durationMinutes) : null,
          sort: s.sort,
        })),
      })
    }

    if (frozenItems.length > 0) {
      await tx.attemptQuestion.createMany({
        data: frozenItems.map((it, idx) => {
          const { questionSnapshot, answerKeySnapshot } = buildFrozenSnapshots(it.question, test.shuffleOptions)
          return {
            attemptId: attempt.id,
            questionId: it.questionId,
            sectionKey: it.sectionKey,
            order: idx,
            marks: it.marks,
            negativeMarks: it.negativeMarks,
            isMandatory: it.isMandatory,
            questionSnapshot: toJson(questionSnapshot),
            answerKeySnapshot: toJson(answerKeySnapshot),
          }
        }),
      })

      await tx.attemptAnswer.createMany({
        data: frozenItems.map((it) => ({
          attemptId: attempt.id,
          questionId: it.questionId,
          visitState: 'NOT_VISITED',
          markedReview: false,
          timeSpentSec: 0,
          revision: 0,
        })),
      })
    }

    return attempt
  })

  return { ok: true as const, attemptId: created.id, resumed: false }
}

export async function getAttemptPayload(db: Db, userId: string, attemptId: string) {
  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    include: {
      test: {
        select: {
          id: true,
          title: true,
          kind: true,
          durationMinutes: true,
          totalMarks: true,
          language: true,
          allowLanguageSwitch: true,
          calculatorAllowed: true,
          roughWorkAllowed: true,
          sectionLocking: true,
          allowSectionSwitch: true,
          integrityConfig: true,
        },
      },
      sections: { orderBy: { sort: 'asc' } },
      questions: { orderBy: { order: 'asc' } },
      answers: true,
    },
  })

  if (!attempt || attempt.userId !== userId) return { status: 404 as const, message: 'Attempt not found' }

  const [now, violationCount] = await Promise.all([
    Promise.resolve(new Date()),
    db.attemptIntegrityEvent.count({
      where: { attemptId: attempt.id, eventType: { in: ['FULLSCREEN_EXIT', 'TAB_SWITCH', 'WINDOW_BLUR'] } },
    }),
  ])
  if (attempt.status === 'IN_PROGRESS' && !isDeadlineExpired(attempt.expiresAt, now)) {
    await db.attempt.update({ where: { id: attempt.id }, data: { lastActivityAt: now } })
  }

  return {
    status: 200 as const,
    data: {
      serverNow: now.toISOString(),
      attempt: {
        id: attempt.id,
        testId: attempt.testId,
        status: attempt.status,
        language: attempt.language,
        startedAt: attempt.startedAt.toISOString(),
        expiresAt: attempt.expiresAt?.toISOString() ?? null,
        submittedAt: attempt.submittedAt?.toISOString() ?? null,
        currentSectionId: attempt.currentSectionId,
        violationCount,
        expired: attempt.status === 'IN_PROGRESS' && isDeadlineExpired(attempt.expiresAt, now),
      },
      test: {
        ...attempt.test,
        languages: strings(attempt.test.language).length ? strings(attempt.test.language) : ['en'],
      },
      sections: attempt.sections.map((s) => ({
        id: s.id,
        sectionKey: s.sectionKey,
        title: s.title,
        durationMinutes: s.durationMinutes,
        startedAt: s.startedAt?.toISOString() ?? null,
        expiresAt: s.expiresAt?.toISOString() ?? null,
        submittedAt: s.submittedAt?.toISOString() ?? null,
        isLocked: s.isLocked,
      })),
      questions: attempt.questions.map(sanitizeAttemptQuestion),
      answers: attempt.answers.map((a) => ({
        questionId: a.questionId,
        selected: a.selected,
        visitState: computeVisitState({
          hasAnswer: a.selected != null && a.selected !== '' && (!Array.isArray(a.selected) || a.selected.length > 0),
          markedReview: a.markedReview,
          visited: a.visitState !== 'NOT_VISITED',
        }),
        markedReview: a.markedReview,
        timeSpentSec: a.timeSpentSec,
        revision: a.revision,
        updatedAt: a.updatedAt.toISOString(),
      })),
    },
  }
}
