import { describe, expect, it } from 'vitest'
import { checkPage } from './checks'
import type { PageReasonCode } from '../lib/messages'

interface MockElement {
  tagName: string
  textContent?: string
  alt?: string
  id?: string
  className?: string
  form?: { action: string }
  style?: { display?: string; visibility?: string }
  rect?: { width: number; height: number; top: number; left: number; right: number; bottom: number }
}

function page(
  href: string,
  options: { title?: string; headings?: string[]; images?: MockElement[]; passwords?: MockElement[]; frames?: MockElement[] } = {},
): PageReasonCode[] {
  const elements: MockElement[] = [
    ...(options.headings ?? []).map((textContent) => ({ tagName: 'H1', textContent })),
    ...(options.images ?? []),
  ]
  const doc = {
    title: options.title ?? '',
    documentElement: { clientHeight: 800, clientWidth: 1200 },
    defaultView: {
      getComputedStyle: (element: MockElement) => ({
        display: element.style?.display ?? 'block',
        visibility: element.style?.visibility ?? 'visible',
      }),
    },
    querySelectorAll: (selector: string) => {
      if (selector.startsWith('input[')) return (options.passwords ?? [])
      if (selector === 'iframe') return (options.frames ?? []).map((frame) => ({
        ...frame,
        getBoundingClientRect: () => frame.rect,
      }))
      return elements
    },
  } as unknown as Document
  const result = checkPage(doc, new URL(href) as unknown as Location)
  return result.reasons
}

const visibleFrame: MockElement = {
  tagName: 'IFRAME',
  rect: { width: 300, height: 200, top: 10, left: 10, right: 310, bottom: 210 },
}

describe('page checks', () => {
  it('flags password forms with a different action origin and accepts same-origin forms', () => {
    expect(page('https://login.example.test/', {
      passwords: [{ tagName: 'INPUT', form: { action: 'https://collector.example.test/submit' } }],
    })).toContain('PASSWORD_FIELD_CROSS_ORIGIN')
    expect(page('https://login.example.test/', {
      passwords: [{ tagName: 'INPUT', form: { action: 'https://login.example.test/submit' } }],
    })).not.toContain('PASSWORD_FIELD_CROSS_ORIGIN')
  })

  it('flags hidden, zero-size and offscreen iframes but accepts visible frames', () => {
    const hidden = { ...visibleFrame, style: { display: 'none' } }
    const invisible = { ...visibleFrame, style: { visibility: 'hidden' } }
    const zeroSize = { ...visibleFrame, rect: { ...visibleFrame.rect!, width: 0 } }
    const offscreen = { ...visibleFrame, rect: { ...visibleFrame.rect!, top: 900, bottom: 1100 } }
    expect(page('https://example.test/', { frames: [hidden] })).toContain('HIDDEN_IFRAME')
    expect(page('https://example.test/', { frames: [invisible] })).toContain('HIDDEN_IFRAME')
    expect(page('https://example.test/', { frames: [zeroSize] })).toContain('HIDDEN_IFRAME')
    expect(page('https://example.test/', { frames: [offscreen] })).toContain('HIDDEN_IFRAME')
    expect(page('https://example.test/', { frames: [visibleFrame] })).not.toContain('HIDDEN_IFRAME')
  })

  it('flags insecure password pages while ignoring localhost and HTTPS', () => {
    const passwords = [{ tagName: 'INPUT', form: { action: '/login' } }]
    expect(page('http://example.test/', { passwords })).toContain('INSECURE_LOGIN')
    expect(page('https://example.test/', { passwords })).not.toContain('INSECURE_LOGIN')
    expect(page('http://localhost:8080/', { passwords })).not.toContain('INSECURE_LOGIN')
  })

  it('flags brand claims off official domains but ignores ordinary body text and official sites', () => {
    expect(page('https://example.test/', { title: 'Paytm sign in' })).toContain('BRAND_DOMAIN_MISMATCH')
    expect(page('https://paytm.com/', { title: 'Paytm sign in' })).not.toContain('BRAND_DOMAIN_MISMATCH')
    expect(page('https://example.test/', { headings: ['A bank account of your own'] })).not.toContain('BRAND_DOMAIN_MISMATCH')
    expect(page('https://example.test/', { images: [{ tagName: 'IMG', alt: 'SBI', className: 'company-logo' }] })).toContain('BRAND_DOMAIN_MISMATCH')
    expect(page('https://example.test/', { images: [{ tagName: 'IMG', alt: 'SBI', className: 'article-photo' }] })).not.toContain('BRAND_DOMAIN_MISMATCH')
  })

  it('returns a bounded score and only page reason codes', () => {
    const result = checkPage({
      title: 'PayPal sign in', documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible' }) },
      querySelectorAll: (selector: string) => selector === 'input[type="password"]'
        ? [{ tagName: 'INPUT', form: { action: 'https://elsewhere.test/' } }]
        : selector === 'iframe' ? [] : [],
    } as unknown as Document, new URL('http://example.test/') as unknown as Location)
    expect(result.score).toBeGreaterThan(0)
    expect(result.score).toBeLessThanOrEqual(1)
    expect(result.reasons.every((reason) => ['PASSWORD_FIELD_CROSS_ORIGIN', 'HIDDEN_IFRAME', 'INSECURE_LOGIN', 'BRAND_DOMAIN_MISMATCH'].includes(reason))).toBe(true)
  })
})
