import { describe, expect, it } from 'vitest'
import { checkPage } from './checks'

interface FixtureOptions {
  title?: string
  headings?: string[]
  passwords?: ReadonlyArray<{ action: string }>
  frames?: ReadonlyArray<{ src?: string; hidden?: boolean }>
}

function evaluate(href: string, options: FixtureOptions = {}) {
  const frames = options.frames ?? []
  const doc = {
    baseURI: href,
    title: options.title ?? '',
    documentElement: { clientHeight: 800, clientWidth: 1200 },
    defaultView: {
      getComputedStyle: (element: { hidden?: boolean }) => ({
        display: element.hidden ? 'none' : 'block', visibility: 'visible', opacity: '1',
      }),
    },
    querySelectorAll: (selector: string) => {
      if (selector === 'input[type="password"]') {
        return (options.passwords ?? []).map(({ action }) => ({
          tagName: 'INPUT',
          form: {
            getAttribute: (name: string) => name === 'action' ? action : null,
            elements: [],
          },
        }))
      }
      if (selector === 'iframe') return frames.map((frame) => ({
        tagName: 'IFRAME',
        getAttribute: (name: string) => name === 'src' ? frame.src ?? null : null,
        hasAttribute: () => false,
        getBoundingClientRect: () => ({ width: 0, height: 0, top: 0, left: 0, right: 0, bottom: 0 }),
        hidden: frame.hidden ?? true,
      }))
      if (selector.startsWith('h1')) return (options.headings ?? []).map((textContent) => ({ tagName: 'H1', textContent }))
      return []
    },
  } as unknown as Document
  return checkPage(doc, new URL(href) as unknown as Location)
}

const benignFixtures = [
  { name: 'sign-in with same-site form and analytics iframe', href: 'https://login.sample.test/login', options: { passwords: [{ action: '/session' }], frames: [{ src: 'https://analytics.other.test/pixel' }] } },
  { name: 'Google sign-in text with same-site password form', href: 'https://accounts.google.com/', options: { title: 'Sign in with Google', passwords: [{ action: '/signin' }] } },
  { name: 'sibling-subdomain account form', href: 'https://www.example.com/login', options: { passwords: [{ action: 'https://accounts.example.com/session' }] } },
  { name: 'news article mentioning payment brands', href: 'https://news.example.test/story', options: { title: 'PayPal and Amazon announce new partnership' } },
  { name: 'official SBI bank page', href: 'https://sbi.co.in/web/personal-banking', options: { title: 'SBI Personal Banking', passwords: [{ action: '/login' }] } },
  { name: 'several same-site hidden iframes without password', href: 'https://shop.example.com/', options: { frames: [{ src: '/metrics' }, { src: 'https://cdn.example.com/frame' }, {}] } },
  { name: 'HTTPS checkout with same-origin password action', href: 'https://shop.example.test/checkout', options: { title: 'Secure checkout', passwords: [{ action: '/checkout/confirm' }] } },
  { name: 'hidden iframe without src', href: 'https://example.test/', options: { frames: [{}] } },
] as const

const riskyFixtures = [
  { name: 'cross-site password form', href: 'https://login.example.test/', options: { passwords: [{ action: 'https://collector.other.test/submit' }] } },
  { name: 'brand mismatch with password field', href: 'https://secure-example.test/', options: { title: 'PayPal sign in', passwords: [{ action: '/login' }] } },
] as const

describe('page false-positive regressions', () => {
  it.each(benignFixtures)('keeps benign fixture below 0.5: $name', ({ href, options }) => {
    expect(evaluate(href, options).score, href).toBeLessThan(0.5)
  })

  it.each(riskyFixtures)('retains high risk for fixture: $name', ({ href, options }) => {
    expect(evaluate(href, options).score, href).toBeGreaterThanOrEqual(0.5)
  })

  it('keeps hidden cross-site iframe plus password below the warning threshold', () => {
    const result = evaluate('https://login.example.test/', {
      passwords: [{ action: '/login' }],
      frames: [{ src: 'https://attacker.test/frame' }],
    })

    expect(result.reasons).toEqual(['HIDDEN_IFRAME'])
    expect(result.score).toBeCloseTo(0.45, 2)
  })
})
