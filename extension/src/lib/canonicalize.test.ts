import { describe, expect, it } from 'vitest'
import { canonicalizeUrl } from './canonicalize'

describe('canonicalizeUrl', () => {
  it('canonicalizes the contract IP host URL', () => {
    const result = canonicalizeUrl('http://192.168.10.25/login/verify.php')
    expect(result).toMatchObject({
      valid: true,
      canonical: 'http://192.168.10.25/login/verify.php',
      host: '192.168.10.25',
      registrableDomain: null,
      path: '/login/verify.php',
      query: '',
      port: null,
    })
  })

  it('detects the authority @ trick and retains the original authority', () => {
    const result = canonicalizeUrl('http://sbi-netbanking.com@203.0.113.7/login')
    expect(result).toMatchObject({
      valid: true,
      canonical: 'http://sbi-netbanking.com@203.0.113.7/login',
      host: '203.0.113.7',
      hasUserInfo: true,
      authority: 'sbi-netbanking.com@203.0.113.7',
    })
  })

  it('keeps punycode host labels in ASCII form', () => {
    expect(canonicalizeUrl('https://xn--80ak6aa92e.com/')).toMatchObject({
      valid: true,
      canonical: 'https://xn--80ak6aa92e.com/',
      host: 'xn--80ak6aa92e.com',
      registrableDomain: 'xn--80ak6aa92e.com',
    })
  })

  it('retains the nonstandard localhost port', () => {
    expect(canonicalizeUrl('http://localhost:5173/')).toMatchObject({
      valid: true,
      canonical: 'http://localhost:5173/',
      host: 'localhost',
      port: '5173',
      path: '/',
    })
  })

  it('drops fragments while preserving the URL path and query', () => {
    expect(canonicalizeUrl('https://mail.google.com/mail/u/0/#inbox')).toMatchObject({
      valid: true,
      canonical: 'https://mail.google.com/mail/u/0/',
      host: 'mail.google.com',
      path: '/mail/u/0/',
      query: '',
    })
  })

  it('preserves percent encoding spelling in the canonical URL', () => {
    const source = 'https://hdfc-bank-rewards.click/redeem/points/claim/now?user=abc&token=xyz&r=%2Flogin'
    expect(canonicalizeUrl(source)).toMatchObject({ valid: true, canonical: source, query: 'user=abc&token=xyz&r=%2Flogin' })
  })

  it('handles benign URLs and strips www only from the feature host', () => {
    expect(canonicalizeUrl('https://www.google.com/')).toMatchObject({
      valid: true,
      canonical: 'https://www.google.com/',
      host: 'google.com',
      registrableDomain: 'google.com',
      subdomainLabels: [],
      tld: 'com',
    })
    expect(canonicalizeUrl('https://github.com/login')).toMatchObject({
      valid: true,
      canonical: 'https://github.com/login',
      host: 'github.com',
      registrableDomain: 'github.com',
    })
  })

  it('handles empty and invalid input without throwing', () => {
    expect(canonicalizeUrl('')).toMatchObject({ valid: false, canonical: '', original: '' })
    expect(canonicalizeUrl('http://[not-an-ipv6-host')).toMatchObject({ valid: false })
    expect(canonicalizeUrl('http://example.com:99999/')).toMatchObject({ valid: false })
  })

  it('adds HTTP to scheme-less URLs and lowercases scheme and host', () => {
    expect(canonicalizeUrl('Example.COM/path')).toMatchObject({
      valid: true,
      canonical: 'http://example.com/path',
      scheme: 'http',
      host: 'example.com',
    })
    expect(canonicalizeUrl('HTTPS://WWW.Example.COM/path')).toMatchObject({
      valid: true,
      canonical: 'https://www.example.com/path',
      host: 'example.com',
    })
  })

  it('preserves a trailing host dot and removes default ports', () => {
    expect(canonicalizeUrl('http://example.com.:80/')).toMatchObject({
      valid: true,
      canonical: 'http://example.com./',
      host: 'example.com.',
      port: null,
    })
    expect(canonicalizeUrl('https://example.com:443/path').port).toBeNull()
  })

  it('supports bracketed IPv6 and long URLs', () => {
    expect(canonicalizeUrl('http://[2001:db8::1]:8080/path')).toMatchObject({
      valid: true,
      host: '[2001:db8::1]',
      port: '8080',
    })
    const longUrl = `https://example.com/${'a'.repeat(10_000)}`
    expect(canonicalizeUrl(longUrl)).toMatchObject({ valid: true, canonical: longUrl })
  })
})
