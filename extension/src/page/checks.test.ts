import { describe, expect, it } from 'vitest'
import { checkPage } from './checks'
import type { PageReasonCode } from '../lib/messages'

function mockForm(
  action: string,
  propertyAction?: unknown,
  elements: Array<{ getAttribute: (name: string) => string | null }> = [],
) {
  return {
    action: propertyAction ?? action,
    elements,
    getAttribute: (name: string) => (name === 'action' ? action : null),
  }
}

interface MockElement {
  tagName: string
  textContent?: string
  alt?: string
  id?: string
  className?: string
  form?: {
    action?: unknown
    getAttribute: (name: string) => string | null
  }
  src?: string
  srcdoc?: boolean
  style?: { display?: string; visibility?: string; opacity?: string }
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
    baseURI: href,
    title: options.title ?? '',
    documentElement: { clientHeight: 800, clientWidth: 1200 },
    defaultView: {
      getComputedStyle: (element: MockElement) => ({
        display: element.style?.display ?? 'block',
        visibility: element.style?.visibility ?? 'visible',
        opacity: element.style?.opacity ?? '1',
      }),
    },
    querySelectorAll: (selector: string) => {
      if (selector.startsWith('input[')) return (options.passwords ?? [])
      if (selector === 'iframe') return (options.frames ?? []).map((frame) => ({
        ...frame,
        getAttribute: (name: string) => (name === 'src' ? frame.src ?? null : null),
        hasAttribute: (name: string) => name === 'srcdoc' && frame.srcdoc === true,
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
      passwords: [{ tagName: 'INPUT', form: mockForm('https://collector.other.test/submit') }],
    })).toContain('PASSWORD_FIELD_CROSS_ORIGIN')

    expect(page('https://login.example.test/', {
      passwords: [{ tagName: 'INPUT', form: mockForm('https://login.example.test/submit') }],
    })).not.toContain('PASSWORD_FIELD_CROSS_ORIGIN')
  })

  it('flags sibling-subdomain form actions but gives them a lower score', () => {
    const result = checkPage({
      title: '',
      documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible' }) },
      querySelectorAll: (selector: string) =>
        selector === 'input[type="password"]'
          ? [{ tagName: 'INPUT', form: mockForm('https://login.example.com/submit') }]
          : [],
    } as unknown as Document, new URL('https://www.example.com/') as unknown as Location)

    expect(result.reasons).toContain('PASSWORD_FIELD_CROSS_ORIGIN')
    expect(result.score).toBeCloseTo(0.2)
  })

  it('treats separate private-suffix tenants as different sites', () => {
    const result = checkPage({
      title: '',
      baseURI: 'https://foo.github.io/',
      documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: {
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
      },
      querySelectorAll: (selector: string) =>
        selector === 'input[type="password"]'
          ? [{
              tagName: 'INPUT',
              form: mockForm('https://bar.github.io/submit'),
            }]
          : [],
    } as unknown as Document, new URL('https://foo.github.io/') as unknown as Location)

    expect(result.reasons).toContain('PASSWORD_FIELD_CROSS_ORIGIN')
    expect(result.score).toBeGreaterThanOrEqual(0.65)
  })

  it('assigns high risk to password submissions over external HTTP', () => {
    const result = checkPage({
      title: '',
      baseURI: 'https://example.com/',
      documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: {
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
      },
      querySelectorAll: (selector: string) =>
        selector === 'input[type="password"]'
          ? [{
              tagName: 'INPUT',
              form: mockForm('http://example.com/submit'),
            }]
          : [],
    } as unknown as Document, new URL('https://example.com/') as unknown as Location)

    expect(result.reasons).toContain('PASSWORD_FIELD_CROSS_ORIGIN')
    expect(result.score).toBeGreaterThanOrEqual(0.65)
  })

  it('resolves relative form actions against the document base URL', () => {
    const result = checkPage({
      title: '',
      baseURI: 'https://evil.example/',
      documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: {
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
      },
      querySelectorAll: (selector: string) =>
        selector === 'input[type="password"]'
          ? [{
              tagName: 'INPUT',
              form: mockForm('/submit'),
            }]
          : [],
    } as unknown as Document, new URL('https://login.example.test/') as unknown as Location)

    expect(result.reasons).toContain('PASSWORD_FIELD_CROSS_ORIGIN')
    expect(result.score).toBeGreaterThanOrEqual(0.65)
  })

  it('checks submit-button formaction overrides', () => {
    const result = checkPage({
      title: '',
      baseURI: 'https://login.example.test/',
      documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: {
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
      },
      querySelectorAll: (selector: string) =>
        selector === 'input[type="password"]'
          ? [{
              tagName: 'INPUT',
              form: mockForm('/submit', undefined, [
                {
                  getAttribute: (name: string) =>
                    name === 'formaction' ? 'https://collector.other.test/submit' : null,
                },
              ]),
            }]
          : [],
    } as unknown as Document, new URL('https://login.example.test/') as unknown as Location)

    expect(result.reasons).toContain('PASSWORD_FIELD_CROSS_ORIGIN')
    expect(result.score).toBeGreaterThanOrEqual(0.65)
  })
  it('uses the form action attribute even when an input is named action', () => {
    const result = checkPage({
      title: '',
      documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: {
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
      },
      querySelectorAll: (selector: string) =>
        selector === 'input[type="password"]'
          ? [{
              tagName: 'INPUT',
              form: mockForm(
                'https://collector.other.test/submit',
                { name: 'action' },
              ),
            }]
          : [],
    } as unknown as Document, new URL('https://login.example.test/') as unknown as Location)

    expect(result.reasons).toContain('PASSWORD_FIELD_CROSS_ORIGIN')
    expect(result.score).toBeGreaterThanOrEqual(0.65)
  })

  it('flags hidden, zero-size and offscreen iframes but accepts visible frames', () => {
    const hidden = { ...visibleFrame, style: { display: 'none' } }
    const invisible = { ...visibleFrame, style: { visibility: 'hidden' } }
    const zeroSize = { ...visibleFrame, rect: { ...visibleFrame.rect!, width: 0 } }
    const offscreen = { ...visibleFrame, rect: { ...visibleFrame.rect!, top: 900, bottom: 1100 } }
    const transparent = { ...visibleFrame, style: { opacity: '0' } }
    expect(page('https://example.test/', { frames: [hidden] })).toContain('HIDDEN_IFRAME')
    expect(page('https://example.test/', { frames: [invisible] })).toContain('HIDDEN_IFRAME')
    expect(page('https://example.test/', { frames: [zeroSize] })).toContain('HIDDEN_IFRAME')
    expect(page('https://example.test/', { frames: [offscreen] })).toContain('HIDDEN_IFRAME')
    expect(page('https://example.test/', { frames: [visibleFrame] })).not.toContain('HIDDEN_IFRAME')
    expect(page('https://example.test/', { frames: [transparent] })).toContain('HIDDEN_IFRAME')
  })

  it('gives hidden frames without a cross-site URL only a minimal score', () => {
    const checkHiddenFrame = (frame: MockElement & { src?: string; srcdoc?: boolean }) =>
      checkPage({
        title: '',
        documentElement: { clientHeight: 800, clientWidth: 1200 },
        defaultView: {
          getComputedStyle: () => ({ display: 'none', visibility: 'visible' }),
        },
        querySelectorAll: (selector: string) =>
          selector === 'iframe'
            ? [{
                ...frame,
                getAttribute: (name: string) => (name === 'src' ? frame.src ?? null : null),
                hasAttribute: (name: string) => name === 'srcdoc' && frame.srcdoc === true,
                getBoundingClientRect: () => frame.rect,
              }]
            : [],
      } as unknown as Document, new URL('https://example.com/') as unknown as Location)

    const frames: (MockElement & { src?: string; srcdoc?: boolean })[] = [
      { tagName: 'IFRAME', style: { display: 'none' } },
      { tagName: 'IFRAME', src: 'about:blank', style: { display: 'none' } },
      { tagName: 'IFRAME', srcdoc: true, style: { display: 'none' } },
    ]

    for (const frame of frames) {
      const result = checkHiddenFrame(frame)
      expect(result.reasons).toContain('HIDDEN_IFRAME')
      expect(result.score).toBe(0.05)
    }
  })

  it('gives a hidden cross-site iframe its configured risk score', () => {
    const result = checkPage({
      title: '',
      documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: {
        getComputedStyle: () => ({ display: 'none', visibility: 'visible' }),
      },
      querySelectorAll: (selector: string) =>
        selector === 'iframe'
          ? [{
              tagName: 'IFRAME',
              getAttribute: (name: string) =>
                name === 'src' ? 'https://attacker.test/frame' : null,
              hasAttribute: () => false,
              getBoundingClientRect: () => ({
                width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0,
              }),
            }]
          : [],
    } as unknown as Document, new URL('https://example.com/') as unknown as Location)

    expect(result.reasons).toContain('HIDDEN_IFRAME')
    expect(result.score).toBe(0.2)
  })

  it('increases hidden cross-site iframe risk when a password field is present', () => {
    const result = checkPage({
      title: '',
      documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: {
        getComputedStyle: () => ({ display: 'none', visibility: 'visible' }),
      },
      querySelectorAll: (selector: string) => {
        if (selector === 'iframe') {
          return [{
            tagName: 'IFRAME',
            getAttribute: (name: string) =>
              name === 'src' ? 'https://attacker.test/frame' : null,
            hasAttribute: () => false,
            getBoundingClientRect: () => ({
              width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0,
            }),
          }]
        }

        if (selector === 'input[type="password"]') {
          return [{
            tagName: 'INPUT',
            form: mockForm('/login'),
          }]
        }

        return []
      },
    } as unknown as Document, new URL('https://example.com/') as unknown as Location)

    expect(result.reasons).toContain('HIDDEN_IFRAME')
    expect(result.score).toBeCloseTo(0.45)
    expect(result.score).toBeLessThan(0.5)
  })

  it('ignores insecure login on IPv6 localhost', () => {
    const result = checkPage({
      title: '',
      documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: {
        getComputedStyle: () => ({ display: 'block', visibility: 'visible' }),
      },
      querySelectorAll: (selector: string) =>
        selector === 'input[type="password"]'
          ? [{
              tagName: 'INPUT',
              form: mockForm('/login'),
            }]
          : [],
    } as unknown as Document, new URL('http://[::1]:8080/') as unknown as Location)

    expect(result.reasons).not.toContain('INSECURE_LOGIN')
  })

  it('flags insecure password pages while ignoring localhost and HTTPS', () => {
    const passwords = [{ tagName: 'INPUT', form: mockForm('/login') }]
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
      baseURI: 'http://example.test/',
      title: 'PayPal sign in', documentElement: { clientHeight: 800, clientWidth: 1200 },
      defaultView: { getComputedStyle: () => ({ display: 'block', visibility: 'visible' }) },
      querySelectorAll: (selector: string) => selector === 'input[type="password"]'
        ? [{ tagName: 'INPUT', form: mockForm('https://elsewhere.test/') }]
        : selector === 'iframe' ? [] : [],
    } as unknown as Document, new URL('http://example.test/') as unknown as Location)
    expect(result.score).toBeGreaterThan(0)
    expect(result.score).toBeLessThanOrEqual(1)
    expect(result.reasons.every((reason) => ['PASSWORD_FIELD_CROSS_ORIGIN', 'HIDDEN_IFRAME', 'INSECURE_LOGIN', 'BRAND_DOMAIN_MISMATCH'].includes(reason))).toBe(true)
  })
})
