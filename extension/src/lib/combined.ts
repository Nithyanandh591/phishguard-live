import type { ReasonCode, StoredPageVerdict, StoredUrlVerdict, Verdict } from './messages'

export interface CombinedVerdict {
  verdict: Verdict
  score: number
  reasons: ReasonCode[]
  escalated: boolean
}

export function combineVerdicts(
  url: StoredUrlVerdict | null,
  page: StoredPageVerdict | null,
): CombinedVerdict | null {
  if (url === null && page === null) return null

  const urlVerdict = url?.verdict ?? 'allow'
  const pageVerdict = page?.verdict ?? 'allow'
  const rank: Record<Verdict, number> = { allow: 0, warn: 1, block: 2 }
  const escalated = urlVerdict === 'warn' && pageVerdict === 'warn'
  const verdict: Verdict = escalated
    ? 'block'
    : rank[urlVerdict] >= rank[pageVerdict] ? urlVerdict : pageVerdict
  const urlScore = typeof url?.score === 'number' && Number.isFinite(url.score) ? url.score : 0
  const pageScore = typeof page?.score === 'number' && Number.isFinite(page.score) ? page.score : 0
  const reasons: ReasonCode[] = []
  for (const reason of [...(url?.reasons ?? []), ...(page?.reasons ?? [])]) {
    if (!reasons.includes(reason)) reasons.push(reason)
  }

  return { verdict, score: Math.min(1, Math.max(0, urlScore, pageScore)), reasons, escalated }
}
