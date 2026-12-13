import { parse } from 'tldts'

export interface CanonicalUrl {
  original: string
  valid: boolean
  canonical: string
  scheme: string
  /** Host without a leading www.; IPv6 hosts retain their brackets. */
  host: string
  registrableDomain: string | null
  subdomainLabels: string[]
  tld: string | null
  /** URL.port is empty for absent and default ports. */
  port: string | null
  path: string
  /** Query without the leading question mark. */
  query: string
  hasUserInfo: boolean
  authority: string
}

const NETWORK_URL = /^[a-zA-Z][a-zA-Z\d+.-]*:\/\/([^/?#]*)/
const SCHEME = /^[a-zA-Z][a-zA-Z\d+.-]*:/

function invalidResult(original: string): CanonicalUrl {
  return {
    original,
    valid: false,
    canonical: '',
    scheme: '',
    host: '',
    registrableDomain: null,
    subdomainLabels: [],
    tld: null,
    port: null,
    path: '',
    query: '',
    hasUserInfo: false,
    authority: '',
  }
}

/** Applies the shared URL contract without allowing malformed input to escape. */
export function canonicalizeUrl(original: string): CanonicalUrl {
  const trimmed = original.trim()
  if (!trimmed) return invalidResult(original)

  // A scheme-less URL is treated as HTTP. Protocol-relative input is made an HTTP URL too.
  const prepared = SCHEME.test(trimmed)
    ? trimmed
    : `http:${trimmed.startsWith('//') ? '' : '//'}${trimmed}`

  try {
    const url = new URL(prepared)
    const match = prepared.match(NETWORK_URL)
    if (!match || !url.hostname) return invalidResult(original)

    const authority = match[1]
    const atIndex = authority.lastIndexOf('@')
    const userInfo = atIndex >= 0 ? authority.slice(0, atIndex + 1) : ''
    const hostWithDot = url.hostname.toLowerCase()
    const host = hostWithDot.replace(/^www\./i, '')
    const parsedDomain = parse(host.replace(/^\[|\]$/g, ''), { allowPrivateDomains: false })
    const registrableDomain = parsedDomain.domain?.toLowerCase() ?? null
    const subdomainLabels = parsedDomain.subdomain
      ? parsedDomain.subdomain.toLowerCase().split('.').filter(Boolean)
      : []
    const tld = hostWithDot.startsWith('[')
      ? null
      : hostWithDot.replace(/\.$/, '').split('.').at(-1) || null

    // Preserve the raw path and query spelling; URL is used for validation and host/port normalization.
    const authorityEnd = match[0].length
    const remainder = prepared.slice(authorityEnd).split('#', 1)[0] ?? ''
    const queryIndex = remainder.indexOf('?')
    const rawPath = queryIndex < 0 ? remainder : remainder.slice(0, queryIndex)
    const rawQuery = queryIndex < 0 ? '' : remainder.slice(queryIndex + 1)
    const path = rawPath || (url.pathname === '/' && !rawPath ? '' : url.pathname)
    const query = rawQuery

    // URL.port is normalized by the URL parser, including removal of default ports.
    const port = url.port || null
    const canonicalAuthority = `${userInfo}${hostWithDot}${port ? `:${port}` : ''}`
    const canonical = `${url.protocol.toLowerCase()}//${canonicalAuthority}${path}${queryIndex >= 0 ? `?${query}` : ''}`

    return {
      original,
      valid: true,
      canonical,
      scheme: url.protocol.slice(0, -1).toLowerCase(),
      host,
      registrableDomain,
      subdomainLabels,
      tld,
      port,
      path,
      query,
      hasUserInfo: atIndex >= 0,
      authority,
    }
  } catch {
    return invalidResult(original)
  }
}
