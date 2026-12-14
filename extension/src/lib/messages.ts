import { canonicalizeUrl } from './canonicalize'

export type ReasonCode =
  | 'KNOWN_PHISHING'
  | 'URL_MODEL_HIGH'
  | 'NEW_DOMAIN_LOOKALIKE'
  | 'PUNYCODE_HOMOGLYPH'
  | 'BRAND_DOMAIN_MISMATCH'
  | 'SUSPICIOUS_TLD'
  | 'IP_HOST'
  | 'AT_SYMBOL_TRICK'
  | 'PASSWORD_FIELD_CROSS_ORIGIN'
  | 'HIDDEN_IFRAME'
  | 'INSECURE_LOGIN'

export type Verdict = 'allow' | 'warn' | 'block'

export type SignalType =
  | 'URL_VERDICT'
  | 'PAGE_VERDICT'
  | 'BRAND_VERDICT'
  | 'COMBINED_VERDICT'
  | 'VOICE_VERDICT'

/** Cross-layer message contract from docs/contracts.md section 6. */
export interface SignalMessage {
  type: SignalType
  version: 1
  score: number
  verdict: Verdict
  reasons: ReasonCode[]
  url?: string
  latencyMs?: number
  timestamp: number
}

export type StoredUrlVerdict = Omit<SignalMessage, 'type'> & { type: 'URL_VERDICT'; navStartedAt: number }
export type StoredPageVerdict = Omit<SignalMessage, 'type'> & { type: 'PAGE_VERDICT' }

export const PAGE_REASON_CODES = [
  'PASSWORD_FIELD_CROSS_ORIGIN',
  'HIDDEN_IFRAME',
  'INSECURE_LOGIN',
  'BRAND_DOMAIN_MISMATCH',
] as const
export type PageReasonCode = (typeof PAGE_REASON_CODES)[number]

export interface ParsedPageVerdict {
  score: number
  reasons: PageReasonCode[]
}

// Content scripts run beside untrusted page code, so treat the message as hostile.
export function parsePageVerdict(message: unknown): ParsedPageVerdict | null {
  if (typeof message !== 'object' || message === null) return null
  const m = message as Record<string, unknown>
  if (m.type !== 'PAGE_VERDICT' || m.version !== 1) return null

  const { score, reasons } = m
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1) return null
  if (!Array.isArray(reasons) || reasons.length > PAGE_REASON_CODES.length) return null

  const allowed = new Set<string>(PAGE_REASON_CODES)
  const clean: PageReasonCode[] = []
  for (const r of reasons) {
    if (typeof r !== 'string' || !allowed.has(r)) return null
    if (!clean.includes(r as PageReasonCode)) clean.push(r as PageReasonCode)
  }
  return { score, reasons: clean }
}

export interface ProceedAnywayMessage {
  type: 'PROCEED_ANYWAY'
  host: string
  url: string
}

export interface ProceedAnywayResponse {
  ok: boolean
}

export function isProceedAnywayMessage(value: unknown): value is ProceedAnywayMessage {
  if (typeof value !== 'object' || value === null) return false
  const message = value as Record<string, unknown>
  return message.type === 'PROCEED_ANYWAY' &&
    typeof message.host === 'string' &&
    typeof message.url === 'string'
}
/** Returns a canonical host only for HTTP(S) destinations suitable for a bypass. */
export function getHttpUrlHost(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096) return null
  const parsed = canonicalizeUrl(value)
  if (!parsed.valid || !parsed.host || (parsed.scheme !== 'http' && parsed.scheme !== 'https')) return null
  return parsed.host
}
