/**
 * Centralized decimal-safe objective evaluation engine (Phase 5).
 * Uses integer scaling (x100) for exact rupee/mark sums and supports partial marking on MCQ_MULTI.
 */

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100
export const sumMarks = (values: number[]) => values.reduce((acc, v) => acc + Math.round(v * 100), 0) / 100

export interface AnswerKeyPayload {
  correctOptionIds?: string[]
  numericAnswer?: number | null
  numericMin?: number | null
  numericMax?: number | null
  numericTolerance?: number
  acceptedAnswers?: { acceptedAnswers?: string[]; caseSensitive?: boolean; trimWhitespace?: boolean } | null
  answerKey?: { leftId: string; rightId: string }[] | null
  partialMarking?: boolean
}

export interface EvaluationOutcome {
  status: 'UNATTEMPTED' | 'CORRECT' | 'INCORRECT' | 'PARTIAL' | 'PENDING_MANUAL'
  awarded: number
  isCorrect: boolean | null
}

export function evaluateAnswer({
  type,
  marks,
  negativeMarks,
  isCancelled = false,
  graceMarks = 0,
  partialMarking = false,
  selected,
  answerKey,
}: {
  type: string
  marks: number
  negativeMarks: number
  isCancelled?: boolean
  graceMarks?: number
  partialMarking?: boolean
  selected: unknown
  answerKey: AnswerKeyPayload
}): EvaluationOutcome {
  if (isCancelled) {
    return { status: 'CORRECT', awarded: round2(graceMarks > 0 ? graceMarks : marks), isCorrect: true }
  }

  const isEmpty =
    selected == null ||
    selected === '' ||
    (Array.isArray(selected) && selected.length === 0) ||
    (typeof selected === 'object' &&
      !Array.isArray(selected) &&
      ('text' in (selected as Record<string, unknown>)
        ? !String((selected as { text?: unknown }).text ?? '').trim()
        : Object.keys(selected as object).length === 0))

  if (isEmpty) return { status: 'UNATTEMPTED', awarded: 0, isCorrect: null }
  if (type === 'DESCRIPTIVE') return { status: 'PENDING_MANUAL', awarded: 0, isCorrect: null }

  if (type === 'MCQ_SINGLE' || type === 'TRUE_FALSE' || type === 'ASSERTION_REASON') {
    const correctId = answerKey.correctOptionIds?.[0]
    const ok = Boolean(correctId && String(selected) === correctId)
    return ok ? { status: 'CORRECT', awarded: round2(marks), isCorrect: true } : { status: 'INCORRECT', awarded: round2(-negativeMarks), isCorrect: false }
  }

  if (type === 'MCQ_MULTI') {
    const picked = [...new Set((Array.isArray(selected) ? selected : []).map(String))]
    const correctIds = answerKey.correctOptionIds ?? []
    const correctSet = new Set(correctIds)
    if (picked.length === 0) return { status: 'UNATTEMPTED', awarded: 0, isCorrect: null }

    const hasWrong = picked.some((id) => !correctSet.has(id))
    const allMatch = !hasWrong && picked.length === correctSet.size

    if (allMatch) return { status: 'CORRECT', awarded: round2(marks), isCorrect: true }

    if ((partialMarking || answerKey.partialMarking) && !hasWrong && correctSet.size > 0) {
      const partial = round2((marks * picked.length) / correctSet.size)
      return { status: 'PARTIAL', awarded: partial, isCorrect: false }
    }
    return { status: 'INCORRECT', awarded: round2(-negativeMarks), isCorrect: false }
  }

  if (type === 'NUMERIC') {
    const num = typeof selected === 'number' ? selected : Number(String(selected).trim())
    if (Number.isNaN(num)) return { status: 'INCORRECT', awarded: round2(-negativeMarks), isCorrect: false }
    const tol = Number(answerKey.numericTolerance ?? 0)
    let ok = false
    if (answerKey.numericMin != null && answerKey.numericMax != null) {
      ok = num >= answerKey.numericMin - tol && num <= answerKey.numericMax + tol
    } else if (answerKey.numericAnswer != null) {
      ok = Math.abs(num - answerKey.numericAnswer) <= tol + 1e-9
    }
    return ok ? { status: 'CORRECT', awarded: round2(marks), isCorrect: true } : { status: 'INCORRECT', awarded: round2(-negativeMarks), isCorrect: false }
  }

  if (type === 'FILL_BLANK') {
    const cfg = answerKey.acceptedAnswers
    const accepted = cfg?.acceptedAnswers ?? []
    const norm = (s: string) => {
      const t = cfg?.trimWhitespace !== false ? s.trim() : s
      return cfg?.caseSensitive ? t : t.toLowerCase()
    }
    const candidate = norm(String(selected))
    const ok = accepted.some((a) => norm(a) === candidate)
    return ok ? { status: 'CORRECT', awarded: round2(marks), isCorrect: true } : { status: 'INCORRECT', awarded: round2(-negativeMarks), isCorrect: false }
  }

  if (type === 'MATCHING') {
    const expected = answerKey.answerKey ?? []
    const actual = (typeof selected === 'object' && selected ? selected : {}) as Record<string, string>
    const ok = expected.length > 0 && expected.every((p) => actual[p.leftId] === p.rightId)
    return ok ? { status: 'CORRECT', awarded: round2(marks), isCorrect: true } : { status: 'INCORRECT', awarded: round2(-negativeMarks), isCorrect: false }
  }

  return { status: 'UNATTEMPTED', awarded: 0, isCorrect: null }
}

export interface SnapshotQuestionLike {
  questionId: string
  marks: unknown
  negativeMarks: unknown
  questionSnapshot: unknown
  answerKeySnapshot: unknown
}

export interface SnapshotAnswerLike {
  questionId: string
  selected: unknown
  timeSpentSec: number | null
}

/** Evaluates a list of AttemptQuestions against frozen answer keys (shared by submit & re-evaluation). */
export function scoreAttemptQuestions(questions: SnapshotQuestionLike[], answers: SnapshotAnswerLike[], fallbackMaxScore: number) {
  const answerByQ = new Map(answers.map((a) => [a.questionId, a]))
  const positiveAwards: number[] = []
  const negativeDeductions: number[] = []
  const allAwards: number[] = []
  let correctCount = 0
  let partialCount = 0
  let incorrectCount = 0
  let unattemptedCount = 0
  let pendingManualCount = 0
  let totalTimeSec = 0

  const perQuestionResults: { questionId: string; awarded: number; isCorrect: boolean | null }[] = []
  const typingStats: { questionId: string; wordCount: number; wpm: number; charWpm: number; keystrokes: number; typingSeconds: number }[] = []

  for (const aq of questions) {
    const ans = answerByQ.get(aq.questionId)
    const snap = (aq.questionSnapshot ?? {}) as { type?: string }
    const keySnap = (aq.answerKeySnapshot ?? {}) as AnswerKeyPayload & { type?: string; isCancelled?: boolean; graceMarks?: number }
    const qType = snap.type ?? keySnap.type ?? 'MCQ_SINGLE'

    if (qType === 'DESCRIPTIVE' && ans?.selected && typeof ans.selected === 'object' && 'text' in (ans.selected as Record<string, unknown>)) {
      const sel = ans.selected as { text?: string; wordCount?: number; wpm?: number; charWpm?: number; keystrokes?: number; typingSeconds?: number }
      if (String(sel.text ?? '').trim()) {
        typingStats.push({
          questionId: aq.questionId,
          wordCount: Number(sel.wordCount ?? 0),
          wpm: Number(sel.wpm ?? 0),
          charWpm: Number(sel.charWpm ?? 0),
          keystrokes: Number(sel.keystrokes ?? 0),
          typingSeconds: Number(sel.typingSeconds ?? ans.timeSpentSec ?? 0),
        })
      }
    }

    const res = evaluateAnswer({
      type: qType,
      marks: Number(aq.marks),
      negativeMarks: Number(aq.negativeMarks),
      isCancelled: Boolean(keySnap.isCancelled),
      graceMarks: Number(keySnap.graceMarks ?? 0),
      partialMarking: Boolean(keySnap.partialMarking),
      selected: ans?.selected ?? null,
      answerKey: keySnap,
    })

    totalTimeSec += ans?.timeSpentSec ?? 0
    if (res.status === 'CORRECT') {
      correctCount++
      positiveAwards.push(res.awarded)
    } else if (res.status === 'PARTIAL') {
      partialCount++
      positiveAwards.push(res.awarded)
    } else if (res.status === 'INCORRECT') {
      incorrectCount++
      negativeDeductions.push(Math.abs(res.awarded))
    } else if (res.status === 'PENDING_MANUAL') {
      pendingManualCount++
    } else {
      unattemptedCount++
    }
    allAwards.push(res.awarded)
    perQuestionResults.push({ questionId: aq.questionId, awarded: res.awarded, isCorrect: res.isCorrect })
  }

  const positiveMarks = sumMarks(positiveAwards)
  const negativeMarks = sumMarks(negativeDeductions)
  const totalScore = sumMarks(allAwards)
  const attemptedCount = correctCount + partialCount + incorrectCount + pendingManualCount
  const accuracy = attemptedCount > 0 ? round2((correctCount / (correctCount + partialCount + incorrectCount || 1)) * 100) : 0
  const percentage = fallbackMaxScore > 0 ? round2((totalScore / fallbackMaxScore) * 100) : 0

  const avgTypingWpm =
    typingStats.length > 0 ? round2(typingStats.reduce((sum, x) => sum + x.wpm, 0) / typingStats.length) : null

  return {
    totalScore,
    positiveMarks,
    negativeMarks,
    correctCount,
    partialCount,
    incorrectCount,
    unattemptedCount,
    pendingManualCount,
    attemptedCount,
    totalTimeSec,
    accuracy,
    percentage,
    typingStats,
    avgTypingWpm,
    perQuestionResults,
  }
}
