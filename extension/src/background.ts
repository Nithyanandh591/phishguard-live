import { getHttpUrlHost, isProceedAnywayMessage, type ProceedAnywayResponse } from './lib/messages'
import { setTemporaryBypass } from './lib/storage'
import { infer } from './lib/inferenceClient'
import { isExtensionSender } from './lib/sender'
import { runPipeline, setPipelineBloom } from './lib/pipeline'
import { loadBlocklist } from './lib/bloom'
import { getAllTimingStats } from './lib/timing'
import { setLatestUrlVerdict } from './lib/storage'

console.log('PhishGuard Live service worker started')

const BYPASS_DURATION_MS = 5 * 60 * 1000

void loadBlocklist().then(setPipelineBloom).catch((error: unknown) => {
  console.warn('PhishGuard blocklist failed to load; continuing with an empty blocklist.', error)
})

async function handleProceedAnyway(message: unknown): Promise<ProceedAnywayResponse> {
  if (!isProceedAnywayMessage(message)) return { ok: false }
  const host = getHttpUrlHost(message.url)
  if (!host || host !== message.host) return { ok: false }
  return { ok: await setTemporaryBypass(host, Date.now() + BYPASS_DURATION_MS) }
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isExtensionSender(sender)) {
    sendResponse({ ok: false, error: 'unauthorized message' })
    return false
  }
  if (typeof message === 'object' && message !== null && 'type' in message && message.type === 'GET_TIMINGS') {
    sendResponse(getAllTimingStats())
    return false
  }
  if (typeof message === 'object' && message !== null && 'type' in message && message.type === 'TEST_INFER') {
    void infer(new Float32Array(20).fill(1)).then(sendResponse)
    return true
  }
  if (!isProceedAnywayMessage(message)) return false
  void handleProceedAnyway(message)
    .then(sendResponse)
    .catch(() => sendResponse({ ok: false } satisfies ProceedAnywayResponse))
  return true
})

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId !== 0) return
  void runPipeline(details.url).then(async ({ signal }) => {
    if (!signal) return
    await setLatestUrlVerdict(details.tabId, signal)
    if (signal.verdict === 'allow') return
    const params = new URLSearchParams({
      url: details.url,
      verdict: signal.verdict,
      score: String(signal.score),
      reasons: signal.reasons.join(','),
    })
    await chrome.tabs.update(details.tabId, { url: chrome.runtime.getURL(`warning.html?${params.toString()}`) })
  }).catch((error: unknown) => console.warn('PhishGuard navigation check failed open.', error))
})
