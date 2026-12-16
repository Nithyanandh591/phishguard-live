import brands from '@shared/lists/brands.json'
import { PAGE_REASON_CODES, type PageReasonCode } from '../lib/messages'
import { getDomain } from 'tldts'

export interface PageChecksResult {
  score: number
  reasons: PageReasonCode[]
}

const allowedReasons = new Set<PageReasonCode>(PAGE_REASON_CODES)
const RISK: Record<PageReasonCode, number> = {
  PASSWORD_FIELD_CROSS_ORIGIN: 0.65,
  HIDDEN_IFRAME: 0.2,
  INSECURE_LOGIN: 0.4,
  BRAND_DOMAIN_MISMATCH: 0.55,
}

function isHidden(frame: HTMLIFrameElement, doc: Document): boolean {
  const style = doc.defaultView?.getComputedStyle(frame)
  if (style?.display === 'none' || style?.visibility === 'hidden') return true
  const rect = frame.getBoundingClientRect()
  return rect.width <= 0 || rect.height <= 0 || rect.bottom <= 0 || rect.right <= 0 ||
    rect.top >= doc.documentElement.clientHeight || rect.left >= doc.documentElement.clientWidth
}

function mentionedBrands(doc: Document): string[] {
  const textParts = [doc.title]
  for (const element of doc.querySelectorAll('h1, h2, h3, h4, h5, h6, img[alt]')) {
    const isImage = element.tagName.toLowerCase() === 'img'
    const image = element as HTMLImageElement
    const isLogo = isImage && /logo/i.test(`${image.alt} ${image.id} ${image.className}`)
    const text = isImage ? (isLogo ? image.alt : '') : element.textContent ?? ''
    if (text) textParts.push(text)
  }
  const text = textParts.join(' ').toLowerCase()
  return Object.keys(brands).filter((key) =>
    new RegExp(`(^|[^a-z0-9])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(text),
  )
}

function sameSite(a: URL, b: URL): boolean {
  const da = getDomain(a.hostname)
  const db = getDomain(b.hostname)

  if (da && db) return da === db

  return a.origin === b.origin
}

function isCrossSiteWebFrame(
  frame: HTMLIFrameElement,
  pageUrl: URL,
): boolean {
  const src = frame.getAttribute('src')

  if (!src || frame.hasAttribute('srcdoc')) return false

  try {
    const target = new URL(src, pageUrl.href)

    return (
      (target.protocol === 'http:' || target.protocol === 'https:') &&
      !sameSite(target, pageUrl)
    )
  } catch {
    return false
  }
}

export function checkPage(doc: Document, location: Location): PageChecksResult {
  const reasons: PageReasonCode[] = []

  const addReason = (reason: PageReasonCode) => {
    if (allowedReasons.has(reason) && !reasons.includes(reason)) {
      reasons.push(reason)
    }
  }

  const passwords = [...doc.querySelectorAll<HTMLInputElement>('input[type="password"]')]
  const hasPasswordField = passwords.length > 0

  const pageUrl = new URL(location.href)
  const isLocalhost =
    pageUrl.hostname === 'localhost' ||
    pageUrl.hostname === '127.0.0.1' ||
    pageUrl.hostname === '[::1]'

  let crossSiteForm = false
  for (const password of passwords) {
    const form = password.form
    if (!form) continue
    try {
      const target = new URL(form.getAttribute('action') ?? '', pageUrl.href)
      if ((target.protocol === 'http:' || target.protocol === 'https:') && target.origin !== pageUrl.origin) {
        addReason('PASSWORD_FIELD_CROSS_ORIGIN')
        if (!sameSite(target, pageUrl)) crossSiteForm = true
      }
    } catch {
      // An unparseable action is not treated as cross-origin.
    }
  }

  if (hasPasswordField && pageUrl.protocol !== 'https:' && !isLocalhost) {
    addReason('INSECURE_LOGIN')
  }

  const hiddenFrames = [...doc.querySelectorAll<HTMLIFrameElement>('iframe')].filter((f) => isHidden(f, doc))

  if (hiddenFrames.length > 0) {
    addReason('HIDDEN_IFRAME')
  }

  const crossSiteHiddenFrame = hiddenFrames.some((f) => isCrossSiteWebFrame(f, pageUrl))

  const hostname = pageUrl.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '')

  const mismatchedBrand = mentionedBrands(doc).some((brand) => {
    const officialDomains = brands[brand as keyof typeof brands].map((domain) =>
      domain.toLowerCase(),
    )

    return !officialDomains.some(
      (domain) => hostname === domain || hostname.endsWith(`.${domain}`),
    )
  })

  if (mismatchedBrand) addReason('BRAND_DOMAIN_MISMATCH')

  const weight = (reason: PageReasonCode): number => {
    switch (reason) {
      case 'PASSWORD_FIELD_CROSS_ORIGIN':
        return crossSiteForm ? RISK.PASSWORD_FIELD_CROSS_ORIGIN : 0.2

      case 'HIDDEN_IFRAME':
        return crossSiteHiddenFrame ? RISK.HIDDEN_IFRAME : 0.05

      case 'BRAND_DOMAIN_MISMATCH':
        return hasPasswordField ? RISK.BRAND_DOMAIN_MISMATCH : 0.15

      default:
        return RISK[reason]
    }
  }

  let score = reasons.reduce((sum, r) => sum + weight(r), 0)

  if (crossSiteHiddenFrame && hasPasswordField) {
    score += 0.35
  }

  score = Math.min(1, score)

  return { score, reasons }
}