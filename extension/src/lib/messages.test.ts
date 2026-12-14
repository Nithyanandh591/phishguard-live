import { describe, expect, it } from 'vitest'
import { getHttpUrlHost, parsePageVerdict } from './messages'

describe('PROCEED_ANYWAY destination validation', () => {
  it('returns a host for HTTP and HTTPS URLs', () => {
    expect(getHttpUrlHost('http://www.example.com/path')).toBe('example.com')
    expect(getHttpUrlHost('https://example.com/path')).toBe('example.com')
  })

  it.each([
    'javascript:alert(1)',
    'data:text/html,hello',
    'chrome-extension://abcdef/index.html',
  ])('rejects non-web URL %s', (url) => {
    expect(getHttpUrlHost(url)).toBeNull()
  })
})


describe('parsePageVerdict', () => {
  const ok = {
    type: 'PAGE_VERDICT',
    version: 1,
    score: 0.6,
    reasons: ['HIDDEN_IFRAME'],
  }

  it('accepts a valid message and ignores extra fields', () => {
    expect(
      parsePageVerdict({
        ...ok,
        url: 'https://evil.example',
        verdict: 'allow',
      }),
    ).toEqual({
      score: 0.6,
      reasons: ['HIDDEN_IFRAME'],
    })
  })

  it('deduplicates reasons', () => {
    expect(
      parsePageVerdict({
        ...ok,
        reasons: ['HIDDEN_IFRAME', 'HIDDEN_IFRAME'],
      })?.reasons,
    ).toEqual(['HIDDEN_IFRAME'])
  })

  it.each([
    ['null', null],
    ['string', 'PAGE_VERDICT'],
    ['wrong type', { ...ok, type: 'URL_VERDICT' }],
    ['wrong version', { ...ok, version: 2 }],
    ['negative score', { ...ok, score: -0.1 }],
    ['score above 1', { ...ok, score: 1.1 }],
    ['NaN score', { ...ok, score: Number.NaN }],
    ['string score', { ...ok, score: '0.5' }],
    ['reasons not an array', { ...ok, reasons: 'HIDDEN_IFRAME' }],
    ['unknown reason', { ...ok, reasons: ['EVIL_CODE'] }],
    [
      'too many reasons',
      {
        ...ok,
        reasons: [
          'HIDDEN_IFRAME',
          'HIDDEN_IFRAME',
          'HIDDEN_IFRAME',
          'HIDDEN_IFRAME',
          'HIDDEN_IFRAME',
        ],
      },
    ],
  ])('rejects %s', (_name, input) => {
    expect(parsePageVerdict(input)).toBeNull()
  })
})
