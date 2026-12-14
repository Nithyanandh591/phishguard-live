import config from '@shared/config.json'
import { canonicalizeUrl } from './canonicalize'
import type { StoredPageVerdict, StoredUrlVerdict } from './messages'

export type Sensitivity = keyof typeof config.sensitivity
export type Verdict = 'allow' | 'warn' | 'block'

export interface LayerFlags {
  url: boolean
  page: boolean
  brand: boolean
  voice: boolean
}

export interface GuardSettings {
  sensitivity: Sensitivity
  layers: LayerFlags
}

export interface TemporaryBypass {
  host: string
  expiresAt: number
}

export interface HistoryEntry {
  timestamp: number
  url: string
  verdict: Verdict
  score: number
  reasons: string[]
}

function isVerdict(value: unknown): value is Verdict {
  return value === 'allow' || value === 'warn' || value === 'block'
}

type StorageArea = typeof chrome.storage.local
type AreaKind = 'local' | 'session'
type UnknownRecord = Record<string, unknown>

const KEYS = {
  trustedHosts: 'trustedHosts',
  blockedHosts: 'blockedHosts',
  settings: 'settings',
  temporaryBypasses: 'temporaryBypasses',
  history: 'history',
} as const

const DEFAULT_SETTINGS: GuardSettings = {
  sensitivity: config.default_sensitivity as Sensitivity,
  layers: {
    url: true,
    page: true,
    brand: true,
    voice: config.voice.enabled,
  },
}

function getArea(kind: AreaKind): StorageArea | null {
  try {
    if (typeof chrome === 'undefined' || !chrome.storage) return null
    return chrome.storage[kind]
  } catch {
    return null
  }
}

async function readValue<T>(
  area: StorageArea | null,
  key: string,
  fallback: T,
  normalize: (value: unknown) => T,
): Promise<{ value: T; ok: boolean }> {
  try {
    if (!area) return { value: fallback, ok: false }
    const values = await area.get<UnknownRecord>(key)
    return { value: normalize(values[key]), ok: true }
  } catch {
    return { value: fallback, ok: false }
  }
}

async function writeValue(area: StorageArea | null, key: string, value: unknown): Promise<boolean> {
  try {
    if (!area) return false
    await area.set({ [key]: value })
    return true
  } catch {
    return false
  }
}

function normalizeHost(value: unknown): string | null {
  if (typeof value !== 'string' || value.trim() === '') return null
  const input = value.trim()
  const networkUrl = /^[a-z][a-z\d+.-]*:\/\//i.test(input) || input.startsWith('//')
    ? input
    : `http://${input}`
  const parsed = canonicalizeUrl(networkUrl)
  if (!parsed.valid || !parsed.host || parsed.hasUserInfo) return null
  return parsed.host
}

function normalizeHostList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map(normalizeHost).filter((host): host is string => host !== null))].sort()
}

function normalizeSettings(value: unknown): GuardSettings {
  const stored = typeof value === 'object' && value !== null ? value as UnknownRecord : {}
  const rawLayers = typeof stored.layers === 'object' && stored.layers !== null
    ? stored.layers as UnknownRecord
    : {}
  const sensitivity = typeof stored.sensitivity === 'string' &&
    Object.prototype.hasOwnProperty.call(config.sensitivity, stored.sensitivity)
    ? stored.sensitivity as Sensitivity
    : DEFAULT_SETTINGS.sensitivity

  return {
    sensitivity,
    layers: {
      url: typeof rawLayers.url === 'boolean' ? rawLayers.url : DEFAULT_SETTINGS.layers.url,
      page: typeof rawLayers.page === 'boolean' ? rawLayers.page : DEFAULT_SETTINGS.layers.page,
      brand: typeof rawLayers.brand === 'boolean' ? rawLayers.brand : DEFAULT_SETTINGS.layers.brand,
      voice: typeof rawLayers.voice === 'boolean' ? rawLayers.voice : DEFAULT_SETTINGS.layers.voice,
    },
  }
}

function normalizeTemporaryBypasses(value: unknown): TemporaryBypass[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item): TemporaryBypass[] => {
    if (typeof item !== 'object' || item === null) return []
    const bypass = item as UnknownRecord
    const host = normalizeHost(bypass.host)
    if (!host || typeof bypass.expiresAt !== 'number' || !Number.isFinite(bypass.expiresAt)) return []
    return [{ host, expiresAt: bypass.expiresAt }]
  })
}

function normalizeHistory(value: unknown): HistoryEntry[] {
  if (!Array.isArray(value)) return []
  const entries = value.flatMap((item): HistoryEntry[] => {
    if (typeof item !== 'object' || item === null) return []
    const entry = item as UnknownRecord
    const { timestamp, url, verdict, score, reasons } = entry
    if (typeof timestamp !== 'number' || !Number.isFinite(timestamp) ||
        typeof url !== 'string' || !isVerdict(verdict) ||
        typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 1 ||
        !Array.isArray(reasons)) return []
    return [{
      timestamp,
      url,
      verdict,
      score,
      reasons: reasons.filter((reason): reason is string => typeof reason === 'string'),
    }]
  })
  return entries.slice(-200)
}

async function getHostList(key: typeof KEYS.trustedHosts | typeof KEYS.blockedHosts): Promise<string[]> {
  const result = await readValue(getArea('local'), key, [], normalizeHostList)
  return result.value
}

async function updateHostList(
  key: typeof KEYS.trustedHosts | typeof KEYS.blockedHosts,
  hostInput: string,
  remove: boolean,
): Promise<boolean> {
  const host = normalizeHost(hostInput)
  if (!host) return false
  const area = getArea('local')
  const stored = await readValue(area, key, [], normalizeHostList)
  if (!stored.ok) return false
  const hosts = remove
    ? stored.value.filter((entry) => entry !== host)
    : [...new Set([...stored.value, host])].sort()
  return writeValue(area, key, hosts)
}

export async function getTrustedHosts(): Promise<string[]> {
  return getHostList(KEYS.trustedHosts)
}

export async function setTrustedHosts(hosts: readonly string[]): Promise<boolean> {
  return writeValue(getArea('local'), KEYS.trustedHosts, normalizeHostList(hosts))
}

export async function addTrustedHost(host: string): Promise<boolean> {
  return updateHostList(KEYS.trustedHosts, host, false)
}

export async function removeTrustedHost(host: string): Promise<boolean> {
  return updateHostList(KEYS.trustedHosts, host, true)
}

export async function getBlockedHosts(): Promise<string[]> {
  return getHostList(KEYS.blockedHosts)
}

export async function setBlockedHosts(hosts: readonly string[]): Promise<boolean> {
  return writeValue(getArea('local'), KEYS.blockedHosts, normalizeHostList(hosts))
}

export async function addBlockedHost(host: string): Promise<boolean> {
  return updateHostList(KEYS.blockedHosts, host, false)
}

export async function removeBlockedHost(host: string): Promise<boolean> {
  return updateHostList(KEYS.blockedHosts, host, true)
}

export async function getSettings(): Promise<GuardSettings> {
  const fallback = normalizeSettings(DEFAULT_SETTINGS)
  const result = await readValue(getArea('local'), KEYS.settings, fallback, normalizeSettings)
  return result.value
}

export async function setSettings(settings: GuardSettings): Promise<boolean> {
  return writeValue(getArea('local'), KEYS.settings, normalizeSettings(settings))
}

export async function getTemporaryBypass(hostInput: string): Promise<TemporaryBypass | null> {
  const host = normalizeHost(hostInput)
  if (!host) return null
  const area = getArea('session')
  const stored = await readValue(area, KEYS.temporaryBypasses, [], normalizeTemporaryBypasses)
  const now = Date.now()
  const active = stored.value.filter((bypass) => bypass.expiresAt > now)
  if (stored.ok && active.length !== stored.value.length) {
    await writeValue(area, KEYS.temporaryBypasses, active)
  }
  return active.find((bypass) => bypass.host === host) ?? null
}

export async function setTemporaryBypass(hostInput: string, expiresAt: number): Promise<boolean> {
  const host = normalizeHost(hostInput)
  if (!host || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) return false
  const area = getArea('session')
  const stored = await readValue(area, KEYS.temporaryBypasses, [], normalizeTemporaryBypasses)
  if (!stored.ok) return false
  const active = stored.value.filter((bypass) => bypass.expiresAt > Date.now() && bypass.host !== host)
  active.push({ host, expiresAt })
  return writeValue(area, KEYS.temporaryBypasses, active)
}

export async function clearTemporaryBypass(hostInput: string): Promise<boolean> {
  const host = normalizeHost(hostInput)
  if (!host) return false
  const area = getArea('session')
  const stored = await readValue(area, KEYS.temporaryBypasses, [], normalizeTemporaryBypasses)
  if (!stored.ok) return false
  return writeValue(area, KEYS.temporaryBypasses, stored.value.filter((bypass) => bypass.host !== host))
}

export async function getHistory(): Promise<HistoryEntry[]> {
  const result = await readValue(getArea('local'), KEYS.history, [], normalizeHistory)
  return result.value
}

export async function appendHistory(entry: HistoryEntry): Promise<boolean> {
  const normalizedEntry = normalizeHistory([entry])[0]
  if (!normalizedEntry) return false
  const area = getArea('local')
  const stored = await readValue(area, KEYS.history, [], normalizeHistory)
  if (!stored.ok) return false
  return writeValue(area, KEYS.history, [...stored.value, normalizedEntry].slice(-200))
}

export async function clearHistory(): Promise<boolean> {
  return writeValue(getArea('local'), KEYS.history, [])
}

const verdictWriteQueues = new Map<number, Promise<void>>()

function queueVerdictWrite(tabId: number, write: () => Promise<boolean>): Promise<boolean> {
  const previous = verdictWriteQueues.get(tabId) ?? Promise.resolve()
  let result = false
  const next = previous.catch(() => undefined).then(async () => { result = await write() })
  verdictWriteQueues.set(tabId, next)
  return next.then(() => {
    if (verdictWriteQueues.get(tabId) === next) verdictWriteQueues.delete(tabId)
    return result
  })
}

async function getStoredVerdict(area: StorageArea, key: string): Promise<StoredUrlVerdict | null> {
  const result = await area.get<Record<string, unknown>>(key)
  const value = result[key]
  if (typeof value !== 'object' || value === null) return null
  const signal = value as Partial<StoredUrlVerdict>
  if (signal.type !== 'URL_VERDICT' || signal.version !== 1 ||
      (signal.verdict !== 'allow' && signal.verdict !== 'warn' && signal.verdict !== 'block') ||
      typeof signal.score !== 'number' || !Number.isFinite(signal.score) ||
      !Array.isArray(signal.reasons) || typeof signal.timestamp !== 'number' ||
      typeof signal.navStartedAt !== 'number' || !Number.isFinite(signal.navStartedAt)) return null
  return signal as StoredUrlVerdict
}

export async function setLatestUrlVerdict(tabId: number, signal: StoredUrlVerdict): Promise<boolean> {
  if (!Number.isInteger(tabId) || tabId < 0 || !Number.isFinite(signal.navStartedAt)) return false
  return queueVerdictWrite(tabId, async () => {
    const area = getArea('session')
    if (!area) return false
    const key = `urlVerdict:${tabId}`
    const current = await getStoredVerdict(area, key)
    if (current && current.navStartedAt > signal.navStartedAt) return false
    return writeValue(area, key, signal)
  })
}

export async function clearLatestUrlVerdict(tabId: number, navStartedAt: number): Promise<boolean> {
  if (!Number.isInteger(tabId) || tabId < 0 || !Number.isFinite(navStartedAt)) return false
  return queueVerdictWrite(tabId, async () => {
    const area = getArea('session')
    if (!area) return false
    const key = `urlVerdict:${tabId}`
    const current = await getStoredVerdict(area, key)
    if (current && current.navStartedAt > navStartedAt) return false
    try {
      await area.remove(key)
      return true
    } catch {
      return false
    }
  })
}

export async function removeLatestUrlVerdict(tabId: number): Promise<boolean> {
  if (!Number.isInteger(tabId) || tabId < 0) return false
  return queueVerdictWrite(tabId, async () => {
    const area = getArea('session')
    if (!area) return false
    try {
      await area.remove(`urlVerdict:${tabId}`)
      return true
    } catch {
      return false
    }
  })
}

export async function getLatestUrlVerdict(tabId: number): Promise<StoredUrlVerdict | null> {
  if (!Number.isInteger(tabId) || tabId < 0) return null
  const area = getArea('session')
  if (!area) throw new Error('Session storage is unavailable')
  return getStoredVerdict(area, `urlVerdict:${tabId}`)
}

export async function setLatestPageVerdict(tabId: number, signal: StoredPageVerdict): Promise<boolean> {
  if (!Number.isInteger(tabId) || tabId < 0 || signal.type !== 'PAGE_VERDICT' ||
      signal.version !== 1 || !Number.isFinite(signal.score) || signal.score < 0 || signal.score > 1 ||
      !isVerdict(signal.verdict) || !Array.isArray(signal.reasons) ||
      !Number.isFinite(signal.timestamp) || typeof signal.url !== 'string') return false

  return queueVerdictWrite(tabId, async () => {
    const existing = await getLatestPageVerdict(tabId).catch(() => null)
    if (existing && existing.url === signal.url && existing.timestamp > signal.timestamp) return false
    return writeValue(getArea('session'), `pageVerdict:${tabId}`, signal)
  })
}

export async function getLatestPageVerdict(tabId: number): Promise<StoredPageVerdict | null> {
  if (!Number.isInteger(tabId) || tabId < 0) return null
  const area = getArea('session')
  if (!area) throw new Error('Session storage is unavailable')
  const key = `pageVerdict:${tabId}`
  const result = await area.get<Record<string, unknown>>(key)
  const value = result[key]
  if (typeof value !== 'object' || value === null) return null
  const signal = value as Partial<StoredPageVerdict>
  return signal.type === 'PAGE_VERDICT' && signal.version === 1 && isVerdict(signal.verdict) &&
    typeof signal.score === 'number' && Number.isFinite(signal.score) && Array.isArray(signal.reasons) &&
    typeof signal.timestamp === 'number' && Number.isFinite(signal.timestamp) && typeof signal.url === 'string'
    ? signal as StoredPageVerdict : null
}

export async function removeLatestPageVerdict(tabId: number): Promise<boolean> {
  if (!Number.isInteger(tabId) || tabId < 0) return false

  return queueVerdictWrite(tabId, async () => {
    const area = getArea('session')
    if (!area) return false

    try {
      await area.remove(`pageVerdict:${tabId}`)
      return true
    } catch {
      return false
    }
  })
}
