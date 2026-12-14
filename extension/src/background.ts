import { getHttpUrlHost, isProceedAnywayMessage, type ProceedAnywayResponse } from './lib/messages'
import { removeLatestPageVerdict, removeLatestUrlVerdict, setLatestPageVerdict, setTemporaryBypass } from './lib/storage'
import { infer } from './lib/inferenceClient'
import { isContentScriptSender, isExtensionSender } from './lib/sender'
import { setPipelineBloom } from './lib/pipeline'
import { loadBlocklist } from './lib/bloom'
import { getAllTimingStats } from './lib/timing'
import { handleNavigation } from './lib/navigationHandler'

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
  if (typeof message === 'object' && message !== null && 'type' in message && message.type === 'PAGE_VERDICT') {
    if (!isContentScriptSender(sender)) {
      sendResponse({ ok: false, error: 'unauthorized message' })
      return false
    }
    const tabId = sender.tab?.id
    const signal = message as import('./lib/messages').StoredPageVerdict
    if (typeof tabId !== 'number') {
      sendResponse({ ok: false })
      return false
    }
    void setLatestPageVerdict(tabId, signal).then((ok) => sendResponse({ ok }))
    return true
  }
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
  void handleNavigation(details)
})

chrome.tabs.onRemoved.addListener((tabId) => {
  void removeLatestUrlVerdict(tabId)
  void removeLatestPageVerdict(tabId)
})
