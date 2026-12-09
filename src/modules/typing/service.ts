import type { Db } from '../../lib/db.js'
import { checkTestAccess } from '../enrollment/entitlements.js'
import { round2 } from '../results/evaluation.js'

const tokenizeWords = (text: string) => text.trim().split(/\s+/).filter(Boolean)

/** Computes length of Longest Common Subsequence on tokenized words using O(min(N,M)) rolling DP. */
function wordLcsLength(refWords: string[], typedWords: string[]): number {
  if (refWords.length === 0 || typedWords.length === 0) return 0
  // Guard pathological huge strings cleanly
  const a = refWords.slice(0, 2500)
  const b = typedWords.slice(0, 2500)
  let prev = new Array<number>(b.length + 1).fill(0)
  let curr = new Array<number>(b.length + 1).fill(0)

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        curr[j] = prev[j - 1]! + 1
      } else {
        curr[j] = Math.max(prev[j]!, curr[j - 1]!)
      }
    }
    const tmp = prev
    prev = curr
    curr = tmp
    curr.fill(0)
  }
  return prev[b.length]!
}

export interface TypingEvalInput {
  passageText: string
  typedText: string
  durationSeconds: number
  minWordCount?: number
  qualifyingNetWpm?: number
}

export function evaluateTypingSubmission({
  passageText,
  typedText,
  durationSeconds,
  minWordCount = 0,
  qualifyingNetWpm = 0,
}: TypingEvalInput) {
  const refWords = tokenizeWords(passageText)
  const typedWords = tokenizeWords(typedText)
  const keystrokes = typedText.length

  const correctWords = wordLcsLength(refWords, typedWords)
  const refRemaining = Math.max(0, refWords.length - correctWords)
  const typedRemaining = Math.max(0, typedWords.length - correctWords)

  const incorrectWords = Math.min(refRemaining, typedRemaining)
  const missingWords = Math.max(0, refRemaining - incorrectWords)
  const extraWords = Math.max(0, typedRemaining - incorrectWords)

  const clampedSeconds = Math.max(1, durationSeconds)
  const minutes = clampedSeconds / 60

  const grossWpm = round2(keystrokes / 5 / minutes)
  const errorWords = incorrectWords + missingWords + extraWords
  const netWpm = round2(Math.max(0, grossWpm - errorWords / minutes))

  const denom = Math.max(refWords.length, typedWords.length, 1)
  const accuracy = typedWords.length === 0 ? 0 : round2((correctWords / denom) * 100)
  const errorPercent = typedWords.length === 0 ? 100 : round2(Math.max(0, 100 - accuracy))
  const qualified = netWpm >= qualifyingNetWpm && typedWords.length >= minWordCount

  return {
    keystrokes,
    typedWordCount: typedWords.length,
    referenceWordCount: refWords.length,
    correctWords,
    incorrectWords,
    missingWords,
    extraWords,
    grossWpm,
    netWpm,
    accuracy,
    errorPercent,
    qualified,
  }
}

export async function listStudentTypingPassages(db: Db, userId: string, { language }: { language?: string } = {}) {
  const passages = await db.typingPassage.findMany({
    where: { active: true, ...(language ? { language } : {}) },
    orderBy: [{ createdAt: 'desc' }],
    include: {
      test: { select: { id: true, title: true, seriesId: true, exam: { select: { name: true } }, series: { select: { slug: true, title: true } } } },
    },
  })

  const myAttempts = await db.typingAttempt.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
  const latestByPassage = new Map<string, (typeof myAttempts)[number]>()
  for (const a of myAttempts) {
    if (!latestByPassage.has(a.passageId)) latestByPassage.set(a.passageId, a)
  }

  const items = []
  for (const p of passages) {
    let unlocked = true
    let lockReason: string | null = null
    if (p.testId) {
      const access = await checkTestAccess(db, userId, p.testId)
      unlocked = access.allowed
      lockReason = access.reason ?? null
    }
    const last = latestByPassage.get(p.id)
    items.push({
      id: p.id,
      title: p.title,
      language: p.language,
      keyboardLayout: p.keyboardLayout,
      durationSeconds: p.durationSeconds,
      minWordCount: p.minWordCount,
      qualifyingNetWpm: Number(p.qualifyingNetWpm),
      allowBackspace: p.allowBackspace,
      wordCount: tokenizeWords(p.passageText).length,
      test: p.test,
      unlocked,
      lockReason,
      enrollHref: p.test?.series?.slug ? `/enroll/${p.test.series.slug}` : '/test-series',
      lastAttempt: last
        ? {
            id: last.id,
            netWpm: Number(last.netWpm),
            grossWpm: Number(last.grossWpm),
            accuracy: Number(last.accuracy),
            qualified: last.qualified,
            createdAt: last.createdAt.toISOString(),
          }
        : null,
    })
  }

  return { items, history: myAttempts }
}

export async function getTypingPassageSession(db: Db, userId: string, passageId: string) {
  const passage = await db.typingPassage.findUnique({
    where: { id: passageId },
    include: {
      test: { select: { id: true, title: true, exam: { select: { name: true } }, series: { select: { slug: true, title: true } } } },
    },
  })
  if (!passage || !passage.active) return { status: 404 as const, message: 'Typing passage not found' }

  if (passage.testId) {
    const access = await checkTestAccess(db, userId, passage.testId)
    if (!access.allowed) return { status: 403 as const, message: access.reason ?? 'Purchase required to access this typing test' }
  }

  return {
    status: 200 as const,
    data: {
      id: passage.id,
      testId: passage.testId,
      title: passage.title,
      language: passage.language,
      keyboardLayout: passage.keyboardLayout,
      passageText: passage.passageText,
      durationSeconds: passage.durationSeconds,
      minWordCount: passage.minWordCount,
      qualifyingNetWpm: Number(passage.qualifyingNetWpm),
      allowBackspace: passage.allowBackspace,
      allowCopyPaste: passage.allowCopyPaste,
      allowAutocomplete: passage.allowAutocomplete,
      test: passage.test,
    },
  }
}

export async function submitTypingAttempt(
  db: Db,
  userId: string,
  passageId: string,
  input: { typedText: string; elapsedSeconds: number },
) {
  const passage = await db.typingPassage.findUnique({ where: { id: passageId } })
  if (!passage || !passage.active) return { status: 404 as const, message: 'Typing passage not found' }

  if (passage.testId) {
    const access = await checkTestAccess(db, userId, passage.testId)
    if (!access.allowed) return { status: 403 as const, message: access.reason ?? 'Unauthorized typing attempt' }
  }

  const effectiveDuration = Math.min(Math.max(1, input.elapsedSeconds), passage.durationSeconds)
  const metrics = evaluateTypingSubmission({
    passageText: passage.passageText,
    typedText: input.typedText,
    durationSeconds: effectiveDuration,
    minWordCount: passage.minWordCount,
    qualifyingNetWpm: Number(passage.qualifyingNetWpm),
  })

  const created = await db.typingAttempt.create({
    data: {
      userId,
      testId: passage.testId,
      passageId: passage.id,
      typedText: input.typedText,
      durationSeconds: effectiveDuration,
      keystrokes: metrics.keystrokes,
      correctWords: metrics.correctWords,
      incorrectWords: metrics.incorrectWords,
      missingWords: metrics.missingWords,
      extraWords: metrics.extraWords,
      grossWpm: metrics.grossWpm,
      netWpm: metrics.netWpm,
      accuracy: metrics.accuracy,
      errorPercent: metrics.errorPercent,
      qualified: metrics.qualified,
    },
  })

  return {
    status: 201 as const,
    data: {
      id: created.id,
      passageTitle: passage.title,
      language: passage.language,
      keyboardLayout: passage.keyboardLayout,
      qualifyingNetWpm: Number(passage.qualifyingNetWpm),
      minWordCount: passage.minWordCount,
      durationSeconds: effectiveDuration,
      ...metrics,
    },
  }
}
