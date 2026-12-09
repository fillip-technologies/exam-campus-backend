import { createHash } from 'node:crypto'
import type { AttemptLifecycleStatus, AttemptVisitState, ContentBlock, MultilingualContent } from './cbtSchemas.js'

/**
 * Valid attempt lifecycle transitions (Phase 1 Foundation).
 * Enforces monotonic progress from IN_PROGRESS -> submission -> evaluation -> publication.
 */
const ALLOWED_TRANSITIONS: Record<AttemptLifecycleStatus, readonly AttemptLifecycleStatus[]> = {
  NOT_STARTED: ['IN_PROGRESS', 'INVALIDATED'],
  IN_PROGRESS: ['SUBMITTED', 'AUTO_SUBMITTED', 'EXPIRED', 'INVALIDATED'],
  SUBMITTED: ['EVALUATING', 'EVALUATED', 'RESULT_PUBLISHED', 'INVALIDATED'],
  AUTO_SUBMITTED: ['EVALUATING', 'EVALUATED', 'RESULT_PUBLISHED', 'INVALIDATED'],
  EXPIRED: ['EVALUATING', 'EVALUATED', 'RESULT_PUBLISHED', 'INVALIDATED'],
  EVALUATING: ['EVALUATED', 'RESULT_PUBLISHED', 'INVALIDATED'],
  EVALUATED: ['RESULT_PUBLISHED', 'EVALUATING', 'INVALIDATED'],
  RESULT_PUBLISHED: ['EVALUATING', 'INVALIDATED'],
  INVALIDATED: [],
}

export function canTransitionAttemptStatus(from: AttemptLifecycleStatus, to: AttemptLifecycleStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to)
}

export function isTerminalAttemptStatus(status: AttemptLifecycleStatus): boolean {
  return status !== 'NOT_STARTED' && status !== 'IN_PROGRESS'
}

/** Derives canonical 5-state Question Palette status from selection + review flag. */
export function computeVisitState({
  hasAnswer,
  markedReview,
  visited = true,
}: {
  hasAnswer: boolean
  markedReview: boolean
  visited?: boolean
}): AttemptVisitState {
  if (!visited) return 'NOT_VISITED'
  if (hasAnswer && markedReview) return 'ANSWERED_MARKED'
  if (markedReview) return 'MARKED_REVIEW'
  if (hasAnswer) return 'ANSWERED'
  return 'NOT_ANSWERED'
}

/** Computes server-authoritative expiry timestamp and remaining milliseconds. */
export function computeServerDeadline(startedAt: Date, durationMinutes: number, extraSeconds = 0): Date {
  return new Date(startedAt.getTime() + durationMinutes * 60_000 + extraSeconds * 1000)
}

export function isDeadlineExpired(expiresAt: Date | null | undefined, now = new Date()): boolean {
  if (!expiresAt) return false
  return now.getTime() > expiresAt.getTime()
}

export function remainingSeconds(expiresAt: Date | null | undefined, now = new Date()): number {
  if (!expiresAt) return 0
  return Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000))
}

function blockText(b: ContentBlock): string {
  switch (b.type) {
    case 'text':
    case 'rich_text':
    case 'latex':
    case 'passage':
      return b.value
    case 'image':
    case 'diagram':
      return b.url
    case 'table':
      return [b.headers.join('|'), ...b.rows.map((r) => r.join('|'))].join('\n')
    case 'list':
      return b.items.join('|')
  }
}

/** Stable SHA-256 fingerprint of normalized multilingual blocks for duplicate question detection. */
export function computeQuestionContentHash(content: MultilingualContent): string {
  const parts: string[] = []
  for (const lang of Object.keys(content.translations).sort()) {
    const blocks = content.translations[lang] ?? []
    parts.push(`${lang}:${blocks.map(blockText).join(' ')}`)
  }
  if (content.commonBlocks.length > 0) {
    parts.push(`common:${content.commonBlocks.map(blockText).join(' ')}`)
  }
  const normalized = parts.join('\n').toLowerCase().replace(/\s+/g, ' ').trim()
  return createHash('sha256').update(normalized).digest('hex')
}
