import { getHttpUrlHost, isProceedAnywayMessage, type ProceedAnywayResponse } from './lib/messages'
import { setTemporaryBypass } from './lib/storage'
import { infer } from './lib/inferenceClient'
import { isExtensionSender } from './lib/sender'

console.log('PhishGuard Live service worker started')

const BYPASS_DURATION_MS = 5 * 60 * 1000

async function handleProceedAnyway(message: unknown): Promise<ProceedAnywayResponse> {
  if (!isProceedAnywayMessage(message)) return { ok: false }
  const host = getHttpUrlHost(message.url)
  if (!host || host !== message.host) return { ok: false }
  return { ok: await setTemporaryBypass(host, Date.now() + BYPASS_DURATION_MS) }
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (typeof message === 'object' && message !== null && 'type' in message && message.type === 'TEST_INFER') {
    if (!isExtensionSender(sender)) {
  sendResponse({ ok: false, error: 'unauthorized inference request' })
  return false
}
    void infer(new Float32Array(20).fill(1)).then(sendResponse)
    return true
  }
  if (!isProceedAnywayMessage(message)) return false
  if (!isExtensionSender(sender)) {
  sendResponse({ ok: false } satisfies ProceedAnywayResponse)
  return false
}
  void handleProceedAnyway(message)
    .then(sendResponse)
    .catch(() => sendResponse({ ok: false } satisfies ProceedAnywayResponse))
  return true
})
