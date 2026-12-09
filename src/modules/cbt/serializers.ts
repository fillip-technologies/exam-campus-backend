/**
 * Strict student CBT payload serializers.
 * NEVER exposes isCorrect, numericAnswer, numericMin, numericMax, acceptedAnswers,
 * answerKey, or unreleased explanations in examination API responses.
 */

export interface FrozenQuestionSnapshot {
  questionId: string
  type: string
  body: unknown
  passage: { id: string; title: string | null; content: unknown } | null
  subjectName: string | null
  topicName: string | null
  options: { id: string; code: string | null; body: unknown; sort: number }[]
  rubric: unknown | null
}

export function sanitizeAttemptQuestion(aq: {
  id: string
  questionId: string
  sectionKey: string | null
  order: number
  marks: unknown
  negativeMarks: unknown
  isMandatory: boolean
  questionSnapshot: unknown
}) {
  const snap = (aq.questionSnapshot ?? {}) as FrozenQuestionSnapshot
  return {
    id: aq.id,
    questionId: aq.questionId,
    sectionKey: aq.sectionKey,
    order: aq.order,
    marks: Number(aq.marks),
    negativeMarks: Number(aq.negativeMarks),
    isMandatory: aq.isMandatory,
    type: snap.type,
    body: snap.body,
    passage: snap.passage ?? null,
    subjectName: snap.subjectName ?? null,
    topicName: snap.topicName ?? null,
    rubric: snap.rubric ?? null,
    options: (snap.options ?? []).map((o) => ({
      id: o.id,
      code: o.code ?? null,
      body: o.body,
      sort: o.sort,
    })),
  }
}
