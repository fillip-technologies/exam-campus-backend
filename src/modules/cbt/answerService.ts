import type { Prisma } from '../../generated/prisma/client.js'
import type { Db } from '../../lib/db.js'
import { computeServerDeadline, computeVisitState, isDeadlineExpired } from '../../shared/cbtLifecycle.js'

const hasSelection = (selected: unknown) => {
  if (selected == null || selected === '') return false
  if (Array.isArray(selected)) return selected.length > 0
  if (typeof selected === 'object') return Object.keys(selected as Record<string, unknown>).length > 0
  return true
}

export async function saveAttemptAnswer(
  db: Db,
  userId: string,
  attemptId: string,
  questionId: string,
  input: {
    selected?: unknown
    visitState: 'NOT_VISITED' | 'NOT_ANSWERED' | 'ANSWERED' | 'MARKED_REVIEW' | 'ANSWERED_MARKED'
    markedReview: boolean
    timeSpentDeltaSec: number
    revision: number
    language?: string
  },
) {
  const now = new Date()
  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    include: { sections: true },
  })
  if (!attempt || attempt.userId !== userId) {
    return { ok: false as const, status: 404 as const, message: 'Attempt not found' }
  }
  if (attempt.status !== 'IN_PROGRESS') {
    return { ok: false as const, status: 409 as const, message: 'Attempt is already submitted.' }
  }
  if (isDeadlineExpired(attempt.expiresAt, now)) {
    return { ok: false as const, status: 409 as const, code: 'ATTEMPT_EXPIRED', message: 'Examination time has expired.' }
  }

  const aq = await db.attemptQuestion.findUnique({
    where: { attemptId_questionId: { attemptId, questionId } },
    select: { sectionKey: true },
  })
  if (!aq) return { ok: false as const, status: 404 as const, message: 'Question not in this attempt' }

  if (aq.sectionKey) {
    const sec = attempt.sections.find((s) => s.sectionKey === aq.sectionKey)
    if (sec?.isLocked || (sec?.expiresAt && isDeadlineExpired(sec.expiresAt, now))) {
      return { ok: false as const, status: 409 as const, message: 'This section is locked or its time has expired.' }
    }
  }

  const existing = await db.attemptAnswer.findUnique({
    where: { attemptId_questionId: { attemptId, questionId } },
  })
  if (existing && existing.revision >= input.revision) {
    return { ok: true as const, stale: true, answer: existing }
  }

  const normalizedVisit = computeVisitState({
    hasAnswer: hasSelection(input.selected),
    markedReview: input.markedReview,
    visited: input.visitState !== 'NOT_VISITED',
  })

  const updated = await db.$transaction(async (tx) => {
    const ans = await tx.attemptAnswer.upsert({
      where: { attemptId_questionId: { attemptId, questionId } },
      create: {
        attemptId,
        questionId,
        selected: input.selected == null ? undefined : (input.selected as Prisma.InputJsonValue),
        visitState: normalizedVisit,
        markedReview: input.markedReview,
        timeSpentSec: input.timeSpentDeltaSec,
        revision: input.revision,
      },
      update: {
        selected: input.selected == null ? (null as unknown as Prisma.InputJsonValue) : (input.selected as Prisma.InputJsonValue),
        visitState: normalizedVisit,
        markedReview: input.markedReview,
        timeSpentSec: { increment: input.timeSpentDeltaSec },
        revision: input.revision,
      },
    })

    await tx.attempt.update({
      where: { id: attemptId },
      data: {
        lastActivityAt: now,
        ...(input.language ? { language: input.language } : {}),
      },
    })

    return ans
  })

  return { ok: true as const, stale: false, answer: updated }
}

export async function submitAttemptSection(db: Db, userId: string, attemptId: string, sectionKey: string) {
  const now = new Date()
  const attempt = await db.attempt.findUnique({
    where: { id: attemptId },
    include: { sections: { orderBy: { sort: 'asc' } } },
  })
  if (!attempt || attempt.userId !== userId) return { ok: false as const, status: 404 as const, message: 'Attempt not found' }
  if (attempt.status !== 'IN_PROGRESS') return { ok: false as const, status: 409 as const, message: 'Attempt is not in progress' }

  const idx = attempt.sections.findIndex((s) => s.sectionKey === sectionKey)
  if (idx === -1) return { ok: false as const, status: 404 as const, message: 'Section not found' }

  const nextSec = attempt.sections[idx + 1] ?? null

  await db.$transaction(async (tx) => {
    await tx.attemptSection.update({
      where: { attemptId_sectionKey: { attemptId, sectionKey } },
      data: { submittedAt: now, isLocked: true },
    })

    if (nextSec && !nextSec.startedAt) {
      await tx.attemptSection.update({
        where: { id: nextSec.id },
        data: {
          startedAt: now,
          expiresAt: nextSec.durationMinutes ? computeServerDeadline(now, nextSec.durationMinutes) : null,
        },
      })
    }

    await tx.attempt.update({
      where: { id: attemptId },
      data: { currentSectionId: nextSec?.sectionKey ?? null, lastActivityAt: now },
    })
  })

  return { ok: true as const, nextSectionKey: nextSec?.sectionKey ?? null }
}
