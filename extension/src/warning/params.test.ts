import { describe, expect, it } from 'vitest'
import { parseWarningParams } from './params'

function query(values: Record<string, string>): string {
  return `?${new URLSearchParams(values).toString()}`
}

describe('warning query parsing', () => {
  it('parses and sanitizes a valid warning URL and reason list', () => {
    expect(parseWarningParams(query({
      url: 'https://www.example.com/login?next=%2Fhome',
      score: '0.85',
      reasons: 'KNOWN_PHISHING,UNKNOWN_CODE,KNOWN_PHISHING,<b>bad</b>',
      verdict: 'block',
    }))).toEqual({
      url: 'https://www.example.com/login?next=%2Fhome',
      host: 'example.com',
      score: 0.85,
      reasons: ['KNOWN_PHISHING', 'UNKNOWN_CODE'],
      verdict: 'block',
    })
  })

  it('accepts a warning verdict and empty reason list', () => {
    expect(parseWarningParams(query({
      url: 'http://secure-demobank-login.xyz/', score: '0.4', reasons: '', verdict: 'warn',
    }))).toMatchObject({ host: 'secure-demobank-login.xyz', score: 0.4, reasons: [], verdict: 'warn' })
  })

  it.each([
    '',
    '?url=https%3A%2F%2Fexample.com&score=0.5&verdict=warn',
    '?url=javascript%3Aalert(1)&score=0.5&verdict=warn',
    '?url=https%3A%2F%2Fexample.com&score=NaN&verdict=warn',
    '?url=https%3A%2F%2Fexample.com&score=1.1&verdict=warn',
    '?url=https%3A%2F%2Fexample.com&score=0.5&verdict=allow',
    '?url=https%3A%2F%2Fexample.com%0Atext&score=0.5&verdict=warn',
    '?url=javascript%3Aalert(1)&score=0.5&reasons=&verdict=warn',
    '?url=data%3Atext%2Fhtml%2Chello&score=0.5&reasons=&verdict=warn',
    '?url=chrome-extension%3A%2F%2Fabcdef%2Findex.html&score=0.5&reasons=&verdict=warn',
  ])('rejects invalid query: %s', (search) => {
    expect(parseWarningParams(search)).toBeNull()
  })

  it('rejects control and bidirectional override characters in the displayed URL', () => {
    expect(parseWarningParams(query({
      url: 'https://example.com/\u202eexe', score: '0.2', reasons: '', verdict: 'warn',
    }))).toBeNull()
  })
})
