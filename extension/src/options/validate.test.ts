import { describe, expect, it } from 'vitest'
import { checkHostInput, MAX_HOSTS } from './validate'

describe('checkHostInput', () => {
  it('normalizes a URL with a path to its canonical hostname', () => {
    expect(checkHostInput('https://WWW.Example.com/path', [])).toEqual({ ok: true, host: 'example.com' })
  })

  it('rejects empty input', () => {
    expect(checkHostInput('  ', [])).toEqual({ ok: false, message: 'Enter a hostname or URL.' })
  })

  it('rejects invalid URL input', () => {
    expect(checkHostInput('https://[invalid', [])).toEqual({ ok: false, message: 'Enter a valid hostname or URL.' })
  })

  it.each([
    'not%20a%20host!!',
    'bad!host.example',
    'bad_host.example',
    'empty..label.example',
    '-leading-hyphen.example',
  ])('rejects malformed hostname input: %s', (input) => {
    expect(checkHostInput(input, [])).toEqual({ ok: false, message: 'Enter a valid hostname or URL.' })
  })

  it('accepts a valid IP address', () => {
    expect(checkHostInput('192.0.2.1', [])).toEqual({ ok: true, host: '192.0.2.1' })
  })

  it.each(['com', 'co.uk', 'github.io'])('rejects public suffix %s', (host) => {
    expect(checkHostInput(host, [])).toEqual({
      ok: false,
      message: 'Enter a specific site, not a whole domain ending like .com.',
    })
  })

  it.each(['example.com', 'me.github.io', '192.168.1.5', 'localhost'])('accepts specific host %s', (host) => {
    expect(checkHostInput(host, [])).toEqual({ ok: true, host })
  })

  it('strips one trailing dot before returning the host', () => {
    expect(checkHostInput('example.com.', [])).toEqual({ ok: true, host: 'example.com' })
  })

  it('treats a host with a trailing dot as a duplicate', () => {
    expect(checkHostInput('example.com.', ['example.com'])).toEqual({
      ok: false,
      message: 'That hostname is already listed.',
    })
  })

  it('rejects a host present in the other list', () => {
    expect(checkHostInput('example.com', [], ['example.com.'])).toEqual({
      ok: false,
      message: 'That site is in your other list. Remove it there first.',
    })
  })

  it('accepts a host absent from the other list', () => {
    expect(checkHostInput('example.com', [], ['other.example'])).toEqual({ ok: true, host: 'example.com' })
  })

  it('allows encoded whitespace in the URL path while validating the hostname', () => {
    expect(checkHostInput('https://example.com/some%20path', [])).toEqual({ ok: true, host: 'example.com' })
  })

  it('rejects canonical URLs containing user-info', () => {
    // canonicalizeUrl reports this as structurally valid and sets hasUserInfo; the validator must reject it.
    expect(checkHostInput('http://google.com@evil.example/', [])).toEqual({
      ok: false,
      message: 'URLs containing a username or password are not allowed.',
    })
  })

  it('rejects a duplicate after canonicalization', () => {
    expect(checkHostInput('https://example.com/path', ['www.example.com'])).toEqual({
      ok: false,
      message: 'That hostname is already listed.',
    })
  })

  it('rejects additions when the existing list has reached MAX_HOSTS', () => {
    const existing = Array.from({ length: MAX_HOSTS }, (_, index) => `host${index}.example`)
    expect(checkHostInput('new.example', existing)).toEqual({
      ok: false,
      message: `You can add up to ${MAX_HOSTS} hosts.`,
    })
  })
})
