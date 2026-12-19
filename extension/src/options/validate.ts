import { canonicalizeUrl } from '../lib/canonicalize'
import { parse } from 'tldts'

export const MAX_HOSTS = 200

export type HostInputResult = { ok: true; host: string } | { ok: false; message: string }

function isValidHostname(host: string): boolean {
  if (host.startsWith('[') || host.endsWith(']')) {
    return /^\[[\da-f:.]+\]$/i.test(host)
  }

  if (!host || host.length > 253) return false

  return host.split('.').every((label) =>
    label.length > 0 && label.length <= 63 && /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label),
  )
}

function normalizeHost(value: string): string | null {
  const canonical = canonicalizeUrl(value)
  if (!canonical.valid || !canonical.host || canonical.hasUserInfo) return null
  return canonical.host.toLowerCase().replace(/\.$/, '')
}

export function checkHostInput(
  input: string,
  existing: readonly string[],
  otherList: string[] = [],
): HostInputResult {
  if (!input.trim()) return { ok: false, message: 'Enter a hostname or URL.' }

  const canonical = canonicalizeUrl(input)
  if (!canonical.valid || !canonical.host) {
    return { ok: false, message: 'Enter a valid hostname or URL.' }
  }
  if (canonical.hasUserInfo) {
    return { ok: false, message: 'URLs containing a username or password are not allowed.' }
  }

  const host = canonical.host.toLowerCase().replace(/\.$/, '')
  if (!isValidHostname(host)) {
    return { ok: false, message: 'Enter a valid hostname or URL.' }
  }

  const domainInfo = parse(host.replace(/^\[|\]$/g, ''), { allowPrivateDomains: true })
  if (!domainInfo.isIp && host !== 'localhost' && domainInfo.domain === null) {
    return { ok: false, message: 'Enter a specific site, not a whole domain ending like .com.' }
  }

  const duplicate = existing.some((value) => {
    return normalizeHost(value) === host
  })
  if (duplicate) return { ok: false, message: 'That hostname is already listed.' }
  if (otherList.some((value) => normalizeHost(value) === host)) {
    return { ok: false, message: 'That site is in your other list. Remove it there first.' }
  }
  if (existing.length >= MAX_HOSTS) {
    return { ok: false, message: `You can add up to ${MAX_HOSTS} hosts.` }
  }

  return { ok: true, host }
}
