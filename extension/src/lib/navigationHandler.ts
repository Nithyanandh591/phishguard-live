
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

const latestNavigation = new Map<number, number>()

export function forgetNavigation(tabId: number): void {
  latestNavigation.delete(tabId)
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

  latestNavigation.set(details.tabId, details.timeStamp)
  const isCurrent = () => latestNavigation.get(details.tabId) === details.timeStamp

  // Preserve the verdict for the warning page opened by this worker.
  if (isWarningPage(details.url)) return

  try {
    await removeLatestPageVerdict(details.tabId)

    const result = await runPipeline(details.url)
    if (!isCurrent()) return

    if (result.skipped) {
      await clearLatestUrlVerdict(details.tabId, details.timeStamp)
      if (!isCurrent()) return
      await removeLatestPageVerdict(details.tabId)
      return
    }

    if (!result.signal || result.signal.type !== 'URL_VERDICT') return

    const signal: StoredUrlVerdict = {
      ...result.signal,
      type: 'URL_VERDICT',
      navStartedAt: details.timeStamp,
    }

    const stored = await setLatestUrlVerdict(details.tabId, signal)
    if (!stored || signal.verdict !== 'block' || !isCurrent()) return

    const params = new URLSearchParams({
      url: details.url,
      verdict: signal.verdict,
      score: String(signal.score),
      reasons: signal.reasons.join(','),
    })

    if (!isCurrent()) return

    await chrome.tabs.update(details.tabId, {
      url: chrome.runtime.getURL(`warning.html?${params.toString()}`),
    })
  } catch (error: unknown) {
    console.warn('PhishGuard navigation check failed open.', error)
  }
}
