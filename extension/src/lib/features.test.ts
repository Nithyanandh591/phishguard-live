import { describe, expect, it } from 'vitest'
import { FEATURE_NAMES, extractFeatures } from './features'

describe('extractFeatures', () => {
  it('matches the fixed shared feature order', () => {
    expect(FEATURE_NAMES).toEqual([
      'url_length', 'host_length', 'path_length', 'query_length',
      'num_dots_host', 'num_hyphens_host', 'digit_ratio_host', 'subdomain_depth',
      'has_ip_host', 'has_at_symbol', 'is_https', 'has_punycode', 'host_entropy',
      'suspicious_tld', 'brand_in_nonbrand_domain', 'suspicious_keyword_count',
      'path_depth', 'num_query_params', 'has_nonstandard_port', 'num_percent_encodings',
    ])
  })

  it('returns hand-checked features for shared benign and phishing examples', () => {
    const google = extractFeatures('https://www.google.com/')
    expect(google).toHaveLength(20)
    expect(Array.from(google).filter((_, index) => index !== 12)).toEqual([
      23, 10, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0,
    ])
    expect(google[12]).toBeCloseTo(2.646439, 5)

    const github = extractFeatures('https://github.com/login')
    expect(Array.from(github).filter((_, index) => index !== 12)).toEqual([
      24, 10, 6, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 0, 0, 0,
    ])
    expect(github[12]).toBeCloseTo(3.321928, 5)

    const ip = extractFeatures('http://192.168.10.25/login/verify.php')
    expect(ip[0]).toBe(37)
    expect(ip[1]).toBe(13)
    expect(ip[4]).toBe(3)
    expect(ip[8]).toBe(1)
    expect(ip[15]).toBe(2)
    expect(ip[16]).toBe(2)

    const atTrick = extractFeatures('http://sbi-netbanking.com@203.0.113.7/login')
    expect(atTrick[9]).toBe(1)
    expect(atTrick[8]).toBe(1)

    const punycode = extractFeatures('https://xn--80ak6aa92e.com/')
    expect(punycode[11]).toBe(1)

    const brandLookalike = extractFeatures('http://paypal.com.account-update.example-secure.top/webscr?cmd=_login')
    expect(brandLookalike[14]).toBe(1)
    expect(brandLookalike[13]).toBe(1)

    const localhost = extractFeatures('http://localhost:5173/')
    expect(localhost[18]).toBe(1)
    expect(localhost[16]).toBe(0)

    const fragment = extractFeatures('https://mail.google.com/mail/u/0/#inbox')
    expect(fragment[0]).toBe('https://mail.google.com/mail/u/0/'.length)
    expect(fragment[16]).toBe(3)

    const encoded = extractFeatures('https://hdfc-bank-rewards.click/redeem/points/claim/now?user=abc&token=xyz&r=%2Flogin')
    expect(encoded[19]).toBe(1)
    expect(encoded[17]).toBe(3)
    expect(encoded[13]).toBe(1)
  })

  it('uses zero for digit ratio on an empty host and finite numbers for every URL', () => {
    expect(extractFeatures('http://[bad-host').every(Number.isFinite)).toBe(true)
    expect(extractFeatures('http://[bad-host')[6]).toBe(0)
    expect(extractFeatures('http://[::ffff:192.0.2.1]/')[8]).toBe(1)
    for (const url of [
      '', 'Example.COM/path', 'https://www.google.com/',
      'http://[2001:db8::1]:8080/path', `https://example.com/${'x'.repeat(50_000)}`,
    ]) {
      expect(Array.from(extractFeatures(url)).every(Number.isFinite), url).toBe(true)
    }
  })
})
