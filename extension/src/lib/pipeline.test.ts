import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CanonicalUrl } from './canonicalize'
import type { PipelineDependencies } from './pipeline'
import type { Sensitivity } from './storage'
import { runPipeline, setStartupReady } from './pipeline'

const parsed: CanonicalUrl = {
  original: 'https://example.com/', valid: true, canonical: 'https://example.com/', scheme: 'https',
  host: 'example.com', registrableDomain: 'example.com', subdomainLabels: [], tld: 'com', port: null,
  path: '/', query: '', hasUserInfo: false, authority: 'example.com',
}
let deps: PipelineDependencies
let vector: Float32Array

beforeEach(() => {
  vector = new Float32Array(20)
  deps = {
    canonicalize: vi.fn((url) => ({ ...parsed, original: url })),
    features: vi.fn(() => vector),
    infer: vi.fn(async () => ({ ok: true, score: 0.1 })),
    getTemporaryBypass: vi.fn(async () => null),
    getTrustedHosts: vi.fn(async () => []),
    getBlockedHosts: vi.fn(async () => []),
    isTopSite: vi.fn(() => false),
    bloom: { has: vi.fn(() => false) },
    getSensitivity: vi.fn(async (): Promise<Sensitivity> => 'balanced'),
    appendHistory: vi.fn(async () => true),
    now: () => 123,
    logError: vi.fn(),
  }
})

describe('navigation pipeline', () => {
  it('waits for startup readiness before running pipeline checks', async () => {
    let resolveReadiness!: () => void
    setStartupReady(new Promise<void>((resolve) => { resolveReadiness = resolve }))
    try {
      let finished = false
      const resultPromise = runPipeline(parsed.original, deps).then((result) => {
        finished = true
        return result
      })

      await Promise.resolve()
      expect(finished).toBe(false)
      expect(deps.canonicalize).not.toHaveBeenCalled()

      resolveReadiness()
      const result = await resultPromise
      expect(result.skipped).toBe(false)
      expect(deps.canonicalize).toHaveBeenCalledOnce()
    } finally {
      setStartupReady(Promise.resolve())
    }
  })

  it('skips internal and non-web schemes without looking up state', async () => {
    for (const url of ['chrome://settings', 'chrome-extension://id/page', 'about:blank', 'file:///tmp/a', 'data:text/plain,x', 'blob:https://a/id', 'warning.html']) {
      expect(await runPipeline(url, deps)).toEqual({ skipped: true })
    }
    expect(deps.getTemporaryBypass).not.toHaveBeenCalled()
  })

  it('fails invalid canonical URLs open, skips inference, and logs the allow', async () => {
    vi.mocked(deps.canonicalize).mockReturnValue({ ...parsed, valid: false })
    expect((await runPipeline('not a URL', deps)).skipped).toBe(true)
    expect(deps.infer).not.toHaveBeenCalled()
    expect(deps.appendHistory).toHaveBeenCalledWith(expect.objectContaining({ verdict: 'allow', reasons: [] }))
  })

  it('gives temporary bypass priority over allowlists and blocklists', async () => {
    vi.mocked(deps.getTemporaryBypass).mockResolvedValue({ host: parsed.host })
    vi.mocked(deps.getTrustedHosts).mockResolvedValue([])
    vi.mocked(deps.getBlockedHosts).mockResolvedValue(['example.com'])

    expect((await runPipeline(parsed.original, deps)).signal?.verdict).toBe('allow')
    expect(deps.getTemporaryBypass).toHaveBeenCalledOnce()
    expect(deps.getTrustedHosts).toHaveBeenCalledOnce()
    expect(deps.getBlockedHosts).toHaveBeenCalledOnce()
    expect(deps.infer).not.toHaveBeenCalled()
    expect(deps.appendHistory).not.toHaveBeenCalled()
  })

  it('applies user allowlist before blocklist when both contain the host', async () => {
    vi.mocked(deps.getTemporaryBypass).mockResolvedValue(null)
    vi.mocked(deps.getTrustedHosts).mockResolvedValue(['example.com'])
    vi.mocked(deps.getBlockedHosts).mockResolvedValue(['example.com'])

    expect((await runPipeline(parsed.original, deps)).signal?.verdict).toBe('allow')
    expect(deps.getTemporaryBypass).toHaveBeenCalledOnce()
    expect(deps.getTrustedHosts).toHaveBeenCalledOnce()
    expect(deps.getBlockedHosts).toHaveBeenCalledOnce()
    expect(deps.infer).not.toHaveBeenCalled()
  })

  it('blocks user blocklist and Bloom hits as known phishing', async () => {
    vi.mocked(deps.getBlockedHosts).mockResolvedValue(['example.com'])
    let signal = (await runPipeline(parsed.original, deps)).signal
    expect(signal).toMatchObject({ verdict: 'block', reasons: ['KNOWN_PHISHING'] })
    vi.mocked(deps.getBlockedHosts).mockResolvedValue([])
    vi.mocked(deps.bloom.has).mockReturnValue(true)
    signal = (await runPipeline(parsed.original, deps)).signal
    expect(signal?.reasons).toEqual(['KNOWN_PHISHING'])
    expect(deps.appendHistory).toHaveBeenCalled()
  })

  it('allows top sites after the user blocklist and before Bloom and inference', async () => {
    vi.mocked(deps.isTopSite).mockReturnValue(true)
    const result = await runPipeline(parsed.original, deps)
    expect(result.signal).toMatchObject({ verdict: 'allow', score: 0, reasons: [] })
    expect(deps.bloom.has).not.toHaveBeenCalled()
    expect(deps.infer).not.toHaveBeenCalled()
  })

  it('keeps a host in the user blocklist blocked when it is also a top site', async () => {
    vi.mocked(deps.isTopSite).mockReturnValue(true)
    vi.mocked(deps.getBlockedHosts).mockResolvedValue(['example.com'])
    const result = await runPipeline(parsed.original, deps)
    expect(result.signal).toMatchObject({ verdict: 'block', reasons: ['KNOWN_PHISHING'] })
    expect(deps.isTopSite).not.toHaveBeenCalled()
  })

  it('overrides Bloom hits for top sites and preserves stage order', async () => {
    const stages: string[] = []
    vi.mocked(deps.getTemporaryBypass).mockImplementation(async () => { stages.push('bypass'); return null })
    vi.mocked(deps.getTrustedHosts).mockImplementation(async () => { stages.push('allowlist'); return [] })
    vi.mocked(deps.getBlockedHosts).mockImplementation(async () => { stages.push('blocklist'); return [] })
    vi.mocked(deps.isTopSite).mockImplementation(() => { stages.push('topsites'); return true })
    vi.mocked(deps.bloom.has).mockImplementation(() => { stages.push('bloom'); return true })
    const result = await runPipeline(parsed.original, deps)
    expect(result.signal).toMatchObject({ verdict: 'allow', reasons: [] })
    expect(stages).toEqual(['bypass', 'allowlist', 'blocklist', 'topsites'])
  })

  it('blocks a Bloom hit when the host is not a top site', async () => {
    vi.mocked(deps.isTopSite).mockReturnValue(false)
    vi.mocked(deps.bloom.has).mockReturnValue(true)
    const result = await runPipeline(parsed.original, deps)
    expect(result.signal?.verdict).toBe('block')
    expect(result.signal?.reasons).toContain('KNOWN_PHISHING')
    expect(deps.infer).not.toHaveBeenCalled()
  })

  it('blocks a high model score when the host is not a top site', async () => {
    vi.mocked(deps.isTopSite).mockReturnValue(false)
    vi.mocked(deps.infer).mockResolvedValue({ ok: true, score: 0.95 })
    const result = await runPipeline(parsed.original, deps)
    expect(result.signal?.verdict).toBe('block')
    expect(result.signal?.reasons).toContain('URL_MODEL_HIGH')
  })

  it('uses all configured sensitivity thresholds', async () => {
    for (const [sensitivity, score, verdict] of [
      ['relaxed', 0.6, 'warn'], ['relaxed', 0.9, 'block'],
      ['balanced', 0.5, 'warn'], ['balanced', 0.85, 'block'],
      ['strict', 0.4, 'warn'], ['strict', 0.75, 'block'],
    ] as const) {
      vi.mocked(deps.getSensitivity).mockResolvedValue(sensitivity)
      vi.mocked(deps.infer).mockResolvedValue({ ok: true, score })
      expect((await runPipeline(parsed.original, deps)).signal?.verdict).toBe(verdict)
    }
  })

  it('adds every cheap reason and fails open from inference while retaining cheap warnings', async () => {
    vector[8] = 1; vector[9] = 1; vector[11] = 1; vector[13] = 1; vector[14] = 1
    vi.mocked(deps.infer).mockRejectedValue(new Error('offline'))
    const result = await runPipeline(parsed.original, deps)
    expect(result.signal).toMatchObject({ verdict: 'warn', score: 0, reasons: [
      'SUSPICIOUS_TLD', 'IP_HOST', 'AT_SYMBOL_TRICK', 'PUNYCODE_HOMOGLYPH', 'BRAND_DOMAIN_MISMATCH',
    ] })
    expect(deps.logError).toHaveBeenCalled()
    expect(deps.appendHistory).toHaveBeenCalled()
  })
})
