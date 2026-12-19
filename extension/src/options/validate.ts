import { canonicalizeUrl } from '../lib/canonicalize'

export const MAX_HOSTS = 200

export type HostInputResult = { ok: true; host: string } | { ok: false; message: string }

function isValidHostname(host: string): boolean {
  if (host.startsWith('[') || host.endsWith(']')) {
    return /^\[[\da-f:.]+\]$/i.test(host)
  }

  const withoutTrailingDot = host.endsWith('.') ? host.slice(0, -1) : host
  if (!withoutTrailingDot || withoutTrailingDot.length > 253) return false

  return withoutTrailingDot.split('.').every((label) =>
    label.length > 0 && label.length <= 63 && /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label),
  )
}

export function checkHostInput(input: string, existing: readonly string[]): HostInputResult {
  if (!input.trim()) return { ok: false, message: 'Enter a hostname or URL.' }

  const canonical = canonicalizeUrl(input)
  if (!canonical.valid || !canonical.host || !isValidHostname(canonical.host)) {
    return { ok: false, message: 'Enter a valid hostname or URL.' }
  }
  if (canonical.hasUserInfo) {
    return { ok: false, message: 'URLs containing a username or password are not allowed.' }
  }

  const host = canonical.host.toLowerCase()
  const duplicate = existing.some((value) => {
    const current = canonicalizeUrl(value)
    return current.valid && !current.hasUserInfo && current.host.toLowerCase() === host
  })
  if (duplicate) return { ok: false, message: 'That hostname is already listed.' }
  if (existing.length >= MAX_HOSTS) {
    return { ok: false, message: `You can add up to ${MAX_HOSTS} hosts.` }
  }

  return { ok: true, host }
}
