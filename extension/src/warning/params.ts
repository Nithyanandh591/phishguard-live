import { canonicalizeUrl } from '../lib/canonicalize'

export type WarningVerdict = 'warn' | 'block'

export interface WarningParams {
  url: string
  host: string
  score: number
  reasons: string[]
  verdict: WarningVerdict
}

// Reject control and bidi override characters before rendering a user-controlled URL.
// eslint-disable-next-line no-control-regex
const CONTROL_OR_BIDI = /[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/
const SAFE_REASON_CODE = /^[A-Z][A-Z0-9_]{0,63}$/

/** Validates extension warning-page query data before it is displayed or used for navigation. */
export function parseWarningParams(search: string): WarningParams | null {
  try {
    const params = new URLSearchParams(search)
    const rawUrl = params.get('url')
    const rawScore = params.get('score')
    const rawReasons = params.get('reasons')
    const verdict = params.get('verdict')
    if (!rawUrl || rawUrl.length > 4096 || CONTROL_OR_BIDI.test(rawUrl)) return null
    if (verdict !== 'warn' && verdict !== 'block') return null
    if (rawScore === null || rawScore.trim() === '' || rawReasons === null) return null

    const url = rawUrl.trim()
    const parsed = canonicalizeUrl(url)
    if (!parsed.valid || !parsed.host || (parsed.scheme !== 'http' && parsed.scheme !== 'https')) return null
    const score = Number(rawScore)
    if (!Number.isFinite(score) || score < 0 || score > 1) return null

    const reasons = [...new Set(rawReasons
      .split(',')
      .map((reason) => reason.trim())
      .filter((reason) => SAFE_REASON_CODE.test(reason)))].slice(0, 20)

    return { url, host: parsed.host, score, reasons, verdict }
  } catch {
    return null
  }
}
