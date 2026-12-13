import { describe, expect, it } from 'vitest'
import { getReasonMessage, REASON_MESSAGES, UNKNOWN_REASON_MESSAGE } from './reasonMessages'

describe('reason messages', () => {
  it('provides a message for every reason code in the contract', () => {
    expect(Object.keys(REASON_MESSAGES).sort()).toEqual([
      'AT_SYMBOL_TRICK', 'BRAND_DOMAIN_MISMATCH', 'HIDDEN_IFRAME', 'INSECURE_LOGIN',
      'IP_HOST', 'KNOWN_PHISHING', 'NEW_DOMAIN_LOOKALIKE',
      'PASSWORD_FIELD_CROSS_ORIGIN', 'PUNYCODE_HOMOGLYPH', 'SUSPICIOUS_TLD', 'URL_MODEL_HIGH',
    ].sort())
    expect(Object.values(REASON_MESSAGES).every((message) => message.trim().length > 0)).toBe(true)
  })

  it('uses generic text for unknown codes', () => {
    expect(getReasonMessage('UNRECOGNIZED_CODE')).toBe(UNKNOWN_REASON_MESSAGE)
  })
})
