import { runPipeline } from './pipeline'
import {
  clearLatestUrlVerdict,
  removeLatestPageVerdict,
  setLatestUrlVerdict,
} from './storage'
import type { StoredUrlVerdict } from './messages'

export interface NavigationDetails {
  tabId: number
  frameId: number
  url: string
  timeStamp: number
}

function isWarningPage(url: string): boolean {
  try {
    const target = new URL(url)
    return target.protocol === 'chrome-extension:' && target.pathname.endsWith('/warning.html')
  } catch {
    return false
  }
}

export async function handleNavigation(details: NavigationDetails): Promise<void> {
  if (details.frameId !== 0) return
  // Keep the verdict for the warning page that this worker just opened; its `url` parameter
  // is how the popup relates that extension page back to the checked destination.
  if (isWarningPage(details.url)) return

  try {
    await removeLatestPageVerdict(details.tabId)
    const result = await runPipeline(details.url)
    if (result.skipped) {
      await clearLatestUrlVerdict(details.tabId, details.timeStamp)
      await removeLatestPageVerdict(details.tabId)
      return
    }
    if (!result.signal || result.signal.type !== 'URL_VERDICT') return
    const signal: StoredUrlVerdict = { ...result.signal, type: 'URL_VERDICT', navStartedAt: details.timeStamp }
    const stored = await setLatestUrlVerdict(details.tabId, signal)
    if (!stored || signal.verdict !== 'block') return

    const params = new URLSearchParams({
      url: details.url,
      verdict: signal.verdict,
      score: String(signal.score),
      reasons: signal.reasons.join(','),
    })
    await chrome.tabs.update(details.tabId, { url: chrome.runtime.getURL(`warning.html?${params.toString()}`) })
  } catch (error: unknown) {
    console.warn('PhishGuard navigation check failed open.', error)
  }
}
