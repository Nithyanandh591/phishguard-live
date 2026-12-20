import { afterEach, describe, expect, it } from 'vitest'
import { canonicalizeUrl } from './canonicalize'
import { extractFeatures } from './features'
import { runPipeline, type PipelineDependencies } from './pipeline'
import { isTopSite, setLoadedTopSites } from './topSites'

const legitimateUrls = [
  'https://google.com/', 'https://accounts.google.com/', 'https://mail.google.com/mail/u/0/', 'https://www.google.com/search?q=weather',
  'https://microsoft.com/', 'https://login.microsoft.com/', 'https://live.com/', 'https://outlook.live.com/mail/',
  'https://apple.com/', 'https://appleid.apple.com/', 'https://amazon.com/', 'https://www.amazon.com/ap/signin?openid.return_to=%2F',
  'https://amazon.in/', 'https://www.amazon.in/gp/css/homepage.html', 'https://github.com/', 'https://github.com/login',
  'https://gitlab.com/', 'https://gitlab.com/users/sign_in', 'https://stackoverflow.com/', 'https://stackoverflow.com/users/login',
  'https://wikipedia.org/', 'https://en.wikipedia.org/wiki/Main_Page', 'https://youtube.com/', 'https://accounts.youtube.com/',
  'https://linkedin.com/', 'https://www.linkedin.com/login', 'https://reddit.com/', 'https://www.reddit.com/login/',
  'https://netflix.com/', 'https://www.netflix.com/login', 'https://spotify.com/', 'https://accounts.spotify.com/login',
  'https://paypal.com/', 'https://www.paypal.com/signin', 'https://stripe.com/', 'https://dashboard.stripe.com/login',
  'https://dropbox.com/', 'https://www.dropbox.com/login', 'https://notion.so/', 'https://www.notion.so/login',
  'https://slack.com/', 'https://slack.com/signin', 'https://zoom.us/', 'https://zoom.us/signin',
  'https://openai.com/', 'https://chatgpt.com/', 'https://anthropic.com/', 'https://console.anthropic.com/login',
  'https://flipkart.com/', 'https://www.flipkart.com/account/login', 'https://paytm.com/', 'https://paytm.com/login',
  'https://phonepe.com/', 'https://www.phonepe.com/', 'https://sbi.co.in/', 'https://www.sbi.co.in/web/personal-banking',
  'https://onlinesbi.sbi/', 'https://retail.onlinesbi.sbi/retail/login.htm', 'https://hdfcbank.com/', 'https://netbanking.hdfcbank.com/netbanking/',
  'https://icicibank.com/', 'https://www.icicibank.com/login', 'https://axisbank.com/', 'https://www.axisbank.com/retail/login',
  'https://kotak.com/', 'https://netbanking.kotak.com/', 'https://irctc.co.in/', 'https://www.irctc.co.in/nget/train-search',
  'https://zomato.com/', 'https://www.zomato.com/india', 'https://swiggy.com/', 'https://www.swiggy.com/',
  'https://myntra.com/', 'https://www.myntra.com/login', 'https://nykaa.com/', 'https://www.nykaa.com/',
  'https://hotstar.com/', 'https://www.hotstar.com/in', 'https://makemytrip.com/', 'https://www.makemytrip.com/mytrip/',
  'https://ixigo.com/', 'https://www.ixigo.com/login', 'https://npci.org.in/', 'https://www.npci.org.in/what-we-do/upi/product-overview',
  'https://uidai.gov.in/', 'https://myaadhaar.uidai.gov.in/', 'https://incometax.gov.in/', 'https://www.incometax.gov.in/iec/foportal/',
  'https://digilocker.gov.in/', 'https://www.digilocker.gov.in/dashboard', 'https://www.bbc.com/news', 'https://www.nytimes.com/section/technology',
  'https://www.gov.in/', 'https://www.irctc.co.in/nget/train-search?from=NDLS&to=BCT', 'https://www.amazon.in/gp/cart/view.html?ref_=nav_cart',
  'https://accounts.google.com/signin/v2/identifier?continue=https%3A%2F%2Fmail.google.com', 'https://github.com/orgs/vitest/discussions',
] as const

const KNOWN_FALSE_POSITIVES: Array<{ url: string; reason: string }> = [
]

function dependencies(isTopSiteCheck: (host: string) => boolean): PipelineDependencies {
  return {
    canonicalize: canonicalizeUrl,
    features: extractFeatures,
    infer: async () => ({ ok: true, score: 0.02 }),
    getTemporaryBypass: async () => null,
    getTrustedHosts: async () => [],
    getBlockedHosts: async () => [],
    isTopSite: isTopSiteCheck,
    bloom: { has: () => false },
    getSensitivity: async () => 'balanced',
    appendHistory: async () => true,
    now: () => 1,
    logError: () => undefined,
  }
}

describe('legitimate URL false-positive regressions', () => {
  afterEach(() => setLoadedTopSites(new Set()))

  it.each(legitimateUrls)('allows legitimate URL %s with the rules enabled', async (url) => {
    const result = await runPipeline(url, dependencies(() => false))
    expect(result.signal, url).toMatchObject({ verdict: 'allow', reasons: [] })
    const vector = extractFeatures(url)
    expect(vector, url).toHaveLength(20)
    expect([...vector].every(Number.isFinite), url).toBe(true)
  })

  it.each(KNOWN_FALSE_POSITIVES)('keeps known false positive honest: $url ($reason)', async ({ url, reason }) => {
    const result = await runPipeline(url, dependencies(() => false))
    expect(result.signal?.verdict).not.toBe('allow')
    expect(result.signal?.reasons).toContain(reason)
  })

  it.each([
    ['https://192.0.2.10/login', 'IP_HOST'],
    ['https://paypal.com@attacker.test/login', 'AT_SYMBOL_TRICK'],
    ['https://xn--paypl-4ve.paypal-evil.test/login', 'PUNYCODE_HOMOGLYPH'],
    ['https://paypal-login.xyz/', 'SUSPICIOUS_TLD'],
  ] as const)('still catches rule trigger %s (%s)', async (url, reason) => {
    const result = await runPipeline(url, dependencies(() => false))
    expect(result.signal?.verdict).not.toBe('allow')
    expect(result.signal?.reasons).toContain(reason)
  })

  it('allows exact top sites despite Bloom hits and high inference scores', async () => {
    setLoadedTopSites(new Set(['example.com']))

    const deps = {
      ...dependencies(isTopSite),
      bloom: { has: () => true },
      infer: async () => ({ ok: true, score: 0.95 }),
    }

    expect(
      (await runPipeline('https://example.com/', deps)).signal,
    ).toMatchObject({ verdict: 'allow', reasons: [] })

    expect(
      (await runPipeline('https://other-site.test/', deps)).signal?.verdict,
    ).toBe('block')
  })
})
