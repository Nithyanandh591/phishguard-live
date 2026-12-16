import config from '@shared/config.json'
import { checkPage } from './checks'
import { getReasonMessage } from '../lib/reasonMessages'
import { getSettings, getTrustedHosts } from '../lib/storage'

const MIN_SCAN_INTERVAL_MS = 2_000
const bannerId = 'phishguard-page-check-banner'
let bannerHost: HTMLElement | null = null
let bannerDismissed = false

function isTrustedHost(hostname: string, trustedHosts: readonly string[]): boolean {
  const host = hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '')
  return trustedHosts.some((trusted) => host === trusted || host.endsWith(`.${trusted}`))
}

function removeBanner(resetDismissed = true): void {
  bannerHost?.remove()
  bannerHost = null
  if (resetDismissed) bannerDismissed = false
}

function updateBanner(score: number, reasons: readonly string[], warnThreshold: number): void {
  if (score < warnThreshold || reasons.length === 0) {
    removeBanner()
    return
  }
  if (bannerDismissed) return

  if (bannerHost?.isConnected) {
    const list = bannerHost.shadowRoot?.querySelector('ul')
    if (list) {
      list.textContent = ''
      for (const reason of reasons) {
        const item = document.createElement('li')
        item.textContent = getReasonMessage(reason)
        list.append(item)
      }
      return
    }
  }
  bannerHost = null

  const host = document.createElement('div')
  host.id = bannerId
  host.style.cssText = 'all:initial; position:fixed; inset:12px 12px auto auto; z-index:2147483647;'
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = ':host{all:initial} section{font:14px/1.4 system-ui,sans-serif;background:#fff8e8;color:#382600;border:1px solid #c58a13;border-radius:8px;box-shadow:0 4px 18px #0003;padding:14px 16px;max-width:360px}header{display:flex;gap:16px;align-items:center;justify-content:space-between;font-weight:700}button{font:inherit;border:0;background:transparent;color:inherit;cursor:pointer;font-size:20px}ul{margin:8px 0 0;padding-left:20px}'
  const section = document.createElement('section')
  section.setAttribute('role', 'status')
  const header = document.createElement('header')
  const heading = document.createElement('span')
  heading.textContent = 'PhishGuard detected page risks'
  const dismiss = document.createElement('button')
  dismiss.type = 'button'
  dismiss.setAttribute('aria-label', 'Dismiss page risk banner')
  dismiss.textContent = '×'
  dismiss.addEventListener('click', () => {
    bannerDismissed = true
    removeBanner(false)
  })
  header.append(heading, dismiss)
  const list = document.createElement('ul')
  for (const reason of reasons) {
    const item = document.createElement('li')
    item.textContent = getReasonMessage(reason)
    list.append(item)
  }
  section.append(header, list)
  shadow.append(style, section)
  document.documentElement.append(host)
  bannerHost = host
}

async function scan(): Promise<void> {
  const [settings, trustedHosts] = await Promise.all([getSettings(), getTrustedHosts()])
  if (!settings.layers.page || isTrustedHost(location.hostname, trustedHosts)) {
    removeBanner()
    void chrome.runtime.sendMessage({
      type: 'PAGE_VERDICT',
      version: 1,
      score: 0,
      reasons: [],
    }).catch(() => undefined)
    return
  }
  const result = checkPage(document, location)
  const warnThreshold = config.sensitivity[settings.sensitivity].warn
  updateBanner(result.score, result.reasons, warnThreshold)
  const message = {
    type: 'PAGE_VERDICT',
    version: 1,
    score: result.score,
    reasons: result.reasons,
  } as const
  void chrome.runtime.sendMessage(message).catch(() => undefined)
}

function startPageChecks(): void {
  let lastScanAt = Number.NEGATIVE_INFINITY
  let scanTimer: number | undefined
  let scanning = false
  let pending = false
  const run = async () => {
    if (scanning) {
      pending = true
      return
    }
    scanning = true
    lastScanAt = Date.now()
    try {
      await scan()
    } catch {
      // A failed scan should not interrupt observation of later page changes.
    } finally {
      scanning = false
      if (pending) {
        pending = false
        requestScan()
      }
    }
  }
  const requestScan = () => {
    if (scanTimer !== undefined) return
    const delay = Math.max(0, MIN_SCAN_INTERVAL_MS - (Date.now() - lastScanAt))
    scanTimer = window.setTimeout(() => {
      scanTimer = undefined
      void run()
    }, delay)
  }
  const observer = new MutationObserver(() => {
    requestScan()
  })
  requestScan()
  observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true })
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && (changes.settings || changes.trustedHosts)) requestScan()
  })
}

if (window.top === window) startPageChecks()
