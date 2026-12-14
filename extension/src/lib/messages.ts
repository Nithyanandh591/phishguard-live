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
