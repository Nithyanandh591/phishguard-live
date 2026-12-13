import type { ReasonCode } from './messages'

/** Local copy of the contract's human-readable reason text, ready to swap for shared JSON. */
export const REASON_MESSAGES: Record<ReasonCode, string> = {
  KNOWN_PHISHING: 'This host is listed in the phishing blocklist.',
  URL_MODEL_HIGH: 'The URL risk score reached the warning threshold.',
  NEW_DOMAIN_LOOKALIKE: 'This domain looks similar to a known brand domain.',
  PUNYCODE_HOMOGLYPH: 'This domain uses punycode characters that may imitate a brand.',
  BRAND_DOMAIN_MISMATCH: 'The page claims a brand, but this is not one of its official domains.',
  SUSPICIOUS_TLD: 'This domain uses a top-level domain found on the suspicious list.',
  IP_HOST: 'This URL uses an IP address instead of a domain name.',
  AT_SYMBOL_TRICK: 'The @ symbol can hide the actual destination host in a URL.',
  PASSWORD_FIELD_CROSS_ORIGIN: 'A password form sends data to a different website.',
  HIDDEN_IFRAME: 'This page contains a hidden or zero-size iframe.',
  INSECURE_LOGIN: 'This login form is on a page that does not use HTTPS.',
}

export const UNKNOWN_REASON_MESSAGE = 'This page triggered a security warning.'

export function getReasonMessage(code: string): string {
  return Object.prototype.hasOwnProperty.call(REASON_MESSAGES, code)
    ? REASON_MESSAGES[code as ReasonCode]
    : UNKNOWN_REASON_MESSAGE
}
