import type { Db } from '../../lib/db.js'
import { round2 } from './evaluation.js'

export interface RankCandidate {
  attemptId: string
  userId: string
  score: number
  accuracy: number
  totalTimeSec: number
  submittedAt: Date
}

/**
 * Deterministic ranking & percentile calculation.
 * Tie-breakers: higher score -> higher accuracy -> lower totalTimeSec -> earlier submittedAt.
 */
export function rankCandidates(candidates: RankCandidate[]) {
  const sorted = [...candidates].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy
    if (a.totalTimeSec !== b.totalTimeSec) return a.totalTimeSec - b.totalTimeSec
    return a.submittedAt.getTime() - b.submittedAt.getTime()
  })

  const total = sorted.length
  let currentRank = 0
  let prevScore: number | null = null
  let prevAcc: number | null = null
  let prevTime: number | null = null

  return sorted.map((c, idx) => {
    const tied = prevScore === c.score && prevAcc === c.accuracy && prevTime === c.totalTimeSec
    if (!tied) {
      currentRank = idx + 1
      prevScore = c.score
      prevAcc = c.accuracy
      prevTime = c.totalTimeSec
    }
    const percentile = total <= 1 ? 100 : round2(((total - currentRank) / (total - 1)) * 100)
    return { ...c, rank: currentRank, percentile }
  })
}

export const anonymizeName = (name: string) => {
  const parts = name.trim().split(/\s+/)
  if (parts.length <= 1) return parts[0] || 'Student'
  return `${parts[0]} ${parts[parts.length - 1]![0]?.toUpperCase() ?? ''}.`
}

export async function getTestLeaderboard(db: Db, testId: string, viewerUserId: string) {
  const test = await db.test.findUnique({
    where: { id: testId },
    select: { id: true, title: true, activeVersionId: true, rankingPolicy: true, totalMarks: true },
  })
  if (!test || test.rankingPolicy === 'NONE') {
    return { enabled: false, entries: [], viewerRank: null }
  }

  const attempts = await db.attempt.findMany({
    where: {
      testId,
      ...(test.activeVersionId ? { testVersionId: test.activeVersionId } : {}),
      status: { in: ['EVALUATED', 'RESULT_PUBLISHED'] },
      submittedAt: { not: null },
      score: { not: null },
    },
    orderBy: { startedAt: 'asc' },
    include: { user: { select: { id: true, name: true } } },
  })

  // Filter by FIRST_ATTEMPT or BEST_ATTEMPT per user
  const byUser = new Map<string, typeof attempts[number]>()
  for (const a of attempts) {
    const prev = byUser.get(a.userId)
    if (!prev) {
      byUser.set(a.userId, a)
    } else if (test.rankingPolicy === 'BEST_ATTEMPT' && Number(a.score) > Number(prev.score)) {
      byUser.set(a.userId, a)
    }
  }

  const ranked = rankCandidates(
    [...byUser.values()].map((a) => {
      const sum = (a.summary ?? {}) as { accuracy?: number; totalTimeSec?: number }
      return {
        attemptId: a.id,
        userId: a.userId,
        score: Number(a.score ?? 0),
        accuracy: Number(sum.accuracy ?? 0),
        totalTimeSec: Number(sum.totalTimeSec ?? 0),
        submittedAt: a.submittedAt!,
      }
    }),
  )

  const nameMap = new Map([...byUser.values()].map((a) => [a.userId, a.user.name]))

  return {
    enabled: true,
    totalCandidates: ranked.length,
    entries: ranked.slice(0, 100).map((r) => ({
      rank: r.rank,
      percentile: r.percentile,
      score: r.score,
      accuracy: r.accuracy,
      totalTimeSec: r.totalTimeSec,
      candidateName: r.userId === viewerUserId ? `${nameMap.get(r.userId)} (You)` : anonymizeName(nameMap.get(r.userId) ?? 'Student'),
      isMe: r.userId === viewerUserId,
    })),
    viewerRank: ranked.find((r) => r.userId === viewerUserId) ?? null,
  }
}
