import { canonicalizeUrl } from './canonicalize'
import { getLatestUrlVerdict } from './storage'
import type { StoredUrlVerdict } from './messages'

export type PageStatus =
  | { kind: 'ready'; tabId: number; signal: StoredUrlVerdict }
  | { kind: 'empty'; tabId?: number }
  | { kind: 'unavailable'; tabId?: number }

type ActiveTab = Pick<chrome.tabs.Tab, 'id' | 'url'>
type QueryActiveTab = () => Promise<ActiveTab[]>
type ReadVerdict = (tabId: number) => Promise<StoredUrlVerdict | null>

function verdictUrl(tabUrl: string): string | null {
  let destination = tabUrl
  try {
    const parsed = new URL(tabUrl)
    if (parsed.protocol === 'chrome-extension:' && parsed.pathname.endsWith('/warning.html')) {
      destination = parsed.searchParams.get('url') ?? ''
    }
  } catch {
    return null
  }
  const canonical = canonicalizeUrl(destination)
  return canonical.valid ? canonical.canonical : null
}

export async function loadActivePageStatus(
  queryActiveTab: QueryActiveTab = () => chrome.tabs.query({ active: true, currentWindow: true }),
  readVerdict: ReadVerdict = getLatestUrlVerdict,
): Promise<PageStatus> {
  let tabId: number | undefined
  try {
    const [tab] = await queryActiveTab()
    if (typeof tab?.id !== 'number') return { kind: 'empty' }
    tabId = tab.id
    if (typeof tab.url !== 'string') return { kind: 'empty', tabId }
    const activeUrl = verdictUrl(tab.url)
    if (!activeUrl) return { kind: 'empty', tabId }
    const signal = await readVerdict(tabId)
    if (!signal || typeof signal.url !== 'string') return { kind: 'empty', tabId }
    const storedUrl = canonicalizeUrl(signal.url)
    return storedUrl.valid && storedUrl.canonical === activeUrl
      ? { kind: 'ready', tabId, signal }
      : { kind: 'empty', tabId }
  } catch {
    return { kind: 'unavailable', ...(tabId === undefined ? {} : { tabId }) }
  }
}

export function subscribeToTabVerdictChanges(
  getTabId: () => number | undefined,
  refresh: () => void,
): () => void {
  const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, areaName) => {
    const tabId = getTabId()
    if (areaName === 'session' && tabId !== undefined && Object.hasOwn(changes, `urlVerdict:${tabId}`)) {
      refresh()
    }
  }
  chrome.storage.onChanged.addListener(listener)
  return () => chrome.storage.onChanged.removeListener(listener)
}
