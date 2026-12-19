import config from '@shared/config.json'
import { canonicalizeUrl, type CanonicalUrl } from './canonicalize'
import { extractFeatures } from './features'
import { getBlockedHosts, getSettings, getTemporaryBypass, getTrustedHosts, appendHistory, type Sensitivity, type HistoryEntry } from './storage'
import { startTimer } from './timing'
import type { ReasonCode, SignalMessage, Verdict } from './messages'
import type { InferenceResponse } from './inferenceClient'
import type { BloomFilter } from './bloom'
import { infer as inferClient } from './inferenceClient'
import { isTopSite } from './topSites'

let startupReady: Promise<unknown> = Promise.resolve()

export function setStartupReady(p: Promise<unknown>): void {
  startupReady = p
}

export interface PipelineDependencies {
  canonicalize: (url: string) => CanonicalUrl
  features: (url: string) => Float32Array
  infer: (features: Float32Array) => Promise<InferenceResponse>
  getTemporaryBypass: (host: string) => Promise<unknown>
  getTrustedHosts: () => Promise<string[]>
  getBlockedHosts: () => Promise<string[]>
  isTopSite: (host: string) => boolean
  bloom: Pick<BloomFilter, 'has'>
  getSensitivity: () => Promise<Sensitivity>
  appendHistory: (entry: HistoryEntry) => Promise<boolean>
  now: () => number
  logError: (message: string, error: unknown) => void
}

export interface PipelineResult { skipped: boolean; signal?: SignalMessage }

const skippedScheme = /^(?:chrome|chrome-extension|about|file|data|blob):/i

export const defaultPipelineDependencies: PipelineDependencies = {
  canonicalize: canonicalizeUrl,
  features: extractFeatures,
  infer: (features) => inferClient(features),
  getTemporaryBypass,
  getTrustedHosts,
  getBlockedHosts,
  isTopSite,
  bloom: { has: (host) => defaultBloom.has(host) },
  getSensitivity: async () => (await getSettings()).sensitivity,
  appendHistory,
  now: Date.now,
  logError: (message, error) => console.warn(message, error),
}

let defaultBloom: Pick<BloomFilter, 'has'> = { has: () => false }
export function setPipelineBloom(filter: BloomFilter): void { defaultBloom = filter }

export async function runPipeline(url: string, deps: PipelineDependencies = defaultPipelineDependencies): Promise<PipelineResult> {
  await startupReady
  if (url === 'warning.html' || skippedScheme.test(url)) return { skipped: true }
  const canonicalTimer = startTimer('pipeline.canonicalize')
  const parsed = deps.canonicalize(url)
  canonicalTimer()
  if (!parsed.valid || (parsed.scheme !== 'http' && parsed.scheme !== 'https')) {
    if (!parsed.valid) await save({ type: 'URL_VERDICT', version: 1, timestamp: deps.now(), url, verdict: 'allow', score: 0, reasons: [] }, deps, true)
    return { skipped: true }
  }
  const host = parsed.host
  const simple = async (verdict: Verdict, reasons: ReasonCode[], score = 0): Promise<PipelineResult> => {
    const signal = makeSignal(url, verdict, score, reasons, deps.now())
    await save(signal, deps)
    return { skipped: false, signal }
  }
  const bypassTimer = startTimer('pipeline.bypass')
  const bypass = await deps.getTemporaryBypass(host)
  bypassTimer()
  if (bypass) return simple('allow', [])
  const allowTimer = startTimer('pipeline.allowlist')
  const trusted = await deps.getTrustedHosts()
  allowTimer()
  if (trusted.some((entry) => host === entry || host.endsWith(`.${entry}`))) return simple('allow', [])
  const blockTimer = startTimer('pipeline.blocklist')
  const blocked = await deps.getBlockedHosts()
  blockTimer()
  if (blocked.some((entry) => host === entry || host.endsWith(`.${entry}`))) return simple('block', ['KNOWN_PHISHING'], 1)
  const topSitesTimer = startTimer('pipeline.topsites')
  const topSite = deps.isTopSite(host)
  topSitesTimer()
  if (topSite) return simple('allow', [])
  const bloom = deps.bloom.has(host) || (parsed.registrableDomain !== null && deps.bloom.has(parsed.registrableDomain))
  if (bloom) return simple('block', ['KNOWN_PHISHING'], 1)

  const featureTimer = startTimer('pipeline.features')
  let vector: Float32Array
  try { vector = deps.features(url) } catch (error) {
    featureTimer()
    deps.logError('URL feature extraction failed; allowing navigation.', error)
    const signal = makeSignal(url, 'allow', 0, [], deps.now())
    await save(signal, deps, true)
    return { skipped: false, signal }
  }
  featureTimer()
  const reasons: ReasonCode[] = []
  if (vector[13] === 1) reasons.push('SUSPICIOUS_TLD')
  if (vector[8] === 1) reasons.push('IP_HOST')
  if (vector[9] === 1) reasons.push('AT_SYMBOL_TRICK')
  if (vector[11] === 1 && vector[14] === 1) reasons.push('PUNYCODE_HOMOGLYPH')
  if (vector[14] === 1) reasons.push('BRAND_DOMAIN_MISMATCH')
  let score = 0
  const inferTimer = startTimer('pipeline.infer')
  try {
    const result = await deps.infer(vector)
    if (!result.ok || result.score === undefined || !Number.isFinite(result.score)) throw new Error(result.error ?? 'Inference returned an invalid score')
    score = Math.min(1, Math.max(0, result.score))
  } catch (error) { deps.logError('URL inference failed; applying cheap rules and failing open.', error) }
  finally { inferTimer() }
  const settingsTimer = startTimer('pipeline.sensitivity')
  const sensitivity = await deps.getSensitivity()
  settingsTimer()
  const threshold = config.sensitivity[sensitivity]
  if (score >= threshold.warn) reasons.push('URL_MODEL_HIGH')
  const verdict: Verdict = score >= threshold.block ? 'block' : reasons.length ? 'warn' : 'allow'
  return simple(verdict, reasons, score)
}

function makeSignal(url: string, verdict: Verdict, score: number, reasons: ReasonCode[], timestamp: number): SignalMessage {
  return { type: 'URL_VERDICT', version: 1, score, verdict, reasons, url, timestamp }
}
async function save(signal: SignalMessage, deps: PipelineDependencies, force = false): Promise<void> {
  if (force || signal.verdict !== 'allow' || signal.reasons.length) {
    const timer = startTimer('pipeline.history')
    await deps.appendHistory({ timestamp: signal.timestamp, url: signal.url ?? '', verdict: signal.verdict, score: signal.score, reasons: signal.reasons })
    timer()
  }
}
