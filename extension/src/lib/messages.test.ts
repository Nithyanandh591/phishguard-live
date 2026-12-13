import { describe, expect, it } from 'vitest'
import { getHttpUrlHost } from './messages'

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
