import brands from '@shared/lists/brands.json'
import { PAGE_REASON_CODES, type PageReasonCode } from '../lib/messages'

export interface PageChecksResult {
  score: number
  reasons: PageReasonCode[]
}

const allowedReasons = new Set<PageReasonCode>(PAGE_REASON_CODES)
const RISK: Record<PageReasonCode, number> = {
  PASSWORD_FIELD_CROSS_ORIGIN: 0.65,
  HIDDEN_IFRAME: 0.55,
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

export function checkPage(doc: Document, location: Location): PageChecksResult {
  const reasons: PageReasonCode[] = []
  const addReason = (reason: PageReasonCode) => {
    if (allowedReasons.has(reason) && !reasons.includes(reason)) reasons.push(reason)
  }
  const passwords = [...doc.querySelectorAll<HTMLInputElement>('input[type="password"]')]
  const pageUrl = new URL(location.href)
  const isLocalhost = pageUrl.hostname === 'localhost' || pageUrl.hostname === '127.0.0.1' || pageUrl.hostname === '::1'

  for (const password of passwords) {
    const form = password.form
    if (!form) continue
    try {
      if (new URL(form.action || pageUrl.href, pageUrl.href).origin !== pageUrl.origin) {
        addReason('PASSWORD_FIELD_CROSS_ORIGIN')
      }
    } catch {
      // Invalid actions do not get treated as a trustworthy cross-origin match.
    }
  }
  if (passwords.length > 0 && pageUrl.protocol !== 'https:' && !isLocalhost) addReason('INSECURE_LOGIN')
  if ([...doc.querySelectorAll<HTMLIFrameElement>('iframe')].some((frame) => isHidden(frame, doc))) {
    addReason('HIDDEN_IFRAME')
  }

  const hostname = pageUrl.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '')
  const mismatchedBrand = mentionedBrands(doc).some((brand) => {
    const officialDomains = brands[brand as keyof typeof brands].map((domain) => domain.toLowerCase())
    return !officialDomains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))
  })
  if (mismatchedBrand) addReason('BRAND_DOMAIN_MISMATCH')

  const score = Math.min(1, reasons.reduce((total, reason) => total + RISK[reason], 0))
  return { score, reasons }
}
