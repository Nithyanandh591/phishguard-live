import featureList from '@shared/feature_list.json'
import brands from '@shared/lists/brands.json'
import keywords from '@shared/lists/keywords.json'
import suspiciousTlds from '@shared/lists/suspicious_tlds.json'
import { canonicalizeUrl } from './canonicalize'

export const FEATURE_NAMES = featureList.features

const IMPLEMENTED_FEATURE_NAMES = [
  'url_length', 'host_length', 'path_length', 'query_length',
  'num_dots_host', 'num_hyphens_host', 'digit_ratio_host', 'subdomain_depth',
  'has_ip_host', 'has_at_symbol', 'is_https', 'has_punycode',
  'host_entropy', 'suspicious_tld', 'brand_in_nonbrand_domain',
  'suspicious_keyword_count', 'path_depth', 'num_query_params',
  'has_nonstandard_port', 'num_percent_encodings',
] as const

if (FEATURE_NAMES.length !== IMPLEMENTED_FEATURE_NAMES.length ||
    FEATURE_NAMES.some((name, index) => name !== IMPLEMENTED_FEATURE_NAMES[index])) {
  throw new Error('Implemented URL feature order does not match @shared/feature_list.json')
}

const suspiciousTldSet = new Set<string>(suspiciousTlds)
const keywordList: string[] = keywords
const brandEntries = Object.entries(brands) as [string, string[]][]

function entropy(value: string): number {
  if (!value) return 0
  const frequencies = new Map<string, number>()
  for (const character of value) frequencies.set(character, (frequencies.get(character) ?? 0) + 1)
  let result = 0
  for (const count of frequencies.values()) {
    const probability = count / value.length
    result -= probability * Math.log2(probability)
  }
  return result
}

function isIpHost(host: string): boolean {
  // URL already validates bracketed IPv6 literals, including IPv4-mapped IPv6 forms.
  if (/^\[[^\]]*:[^\]]*\]$/.test(host)) return true
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)
}

function brandMismatch(host: string, registrableDomain: string | null): boolean {
  return brandEntries.some(([brand, officialDomains]) => {
    if (!host.includes(brand.toLowerCase())) return false
    // A brand in any subdomain is considered official when the registrable domain is official.
    return !officialDomains.some((domain) => {
      const normalizedDomain = domain.toLowerCase()
      return registrableDomain === normalizedDomain ||
        (!registrableDomain && host === normalizedDomain)
    })
  })
}

/** Returns the contract's 20 features as float32 values in the shared order. */
export function extractFeatures(input: string): Float32Array {
  const parsed = canonicalizeUrl(input)
  if (!parsed.valid) return new Float32Array(FEATURE_NAMES.length)

  const { canonical, host, path, query, registrableDomain, tld } = parsed
  const labels = host.replace(/^\[|\]$/g, '').split('.').filter(Boolean)
  const hasPunycode = labels.some((label) => label.startsWith('xn--'))
  const queryParams = query ? query.split('&').filter((part) => part.includes('=')) : []
  const pathDepth = path.split('/').filter(Boolean).length
  const suspiciousKeywordCount = keywordList.reduce(
    (count, keyword) => count + (host.includes(keyword) || path.toLowerCase().includes(keyword) ? 1 : 0),
    0,
  )

  // URL parser brackets IPv6 hosts; a valid bracketed literal is an IP, as is canonical IPv4.
  const hasIp = isIpHost(host)
  // Authority retains the original @ placement because URL.username would hide the delimiter.
  const hasAtSymbol = parsed.authority.includes('@')
  // A zero-length host has a zero ratio instead of a division by zero.
  const digitRatio = host.length === 0 ? 0 : (host.match(/\d/g)?.length ?? 0) / host.length
  // tldts supplies the public-suffix-aware registrable domain; extra labels are subdomains.
  const subdomainDepth = parsed.subdomainLabels.length
  // Entropy uses the host after www stripping, matching the feature host above.
  const hostEntropy = entropy(host)
  // Port is already normalized by URL, so default ports never count as nonstandard.
  const hasNonstandardPort = parsed.port !== null
  // Percent escapes are counted in the untouched input, not canonical URL serialization.
  const percentEncodingCount = input.match(/%[\da-f]{2}/gi)?.length ?? 0

  const values = [
    canonical.length,
    host.length,
    path.length,
    query.length,
    (host.match(/\./g)?.length ?? 0),
    (host.match(/-/g)?.length ?? 0),
    digitRatio,
    subdomainDepth,
    hasIp ? 1 : 0,
    hasAtSymbol ? 1 : 0,
    parsed.scheme === 'https' ? 1 : 0,
    hasPunycode ? 1 : 0,
    hostEntropy,
    tld && suspiciousTldSet.has(tld) ? 1 : 0,
    brandMismatch(host, registrableDomain) ? 1 : 0,
    suspiciousKeywordCount,
    pathDepth,
    queryParams.length,
    hasNonstandardPort ? 1 : 0,
    percentEncodingCount,
  ]

  return Float32Array.from(values)
}
