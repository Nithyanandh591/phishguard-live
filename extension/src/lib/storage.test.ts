import { beforeEach, describe, expect, it, vi } from 'vitest'
import config from '@shared/config.json'
import {
  addBlockedHost,
  addTrustedHost,
  appendHistory,
  clearHistory,
  clearLatestUrlVerdict,
  clearTemporaryBypass,
  getBlockedHosts,
  getHistory,
  getLatestUrlVerdict,
  getSettings,
  getTemporaryBypass,
  getTrustedHosts,
  getLatestPageVerdict,
  removeBlockedHost,
  removeTrustedHost,
  setBlockedHosts,
  setLatestUrlVerdict,
  setLatestPageVerdict,
  setSettings,
  setTemporaryBypass,
  setTrustedHosts,
  type HistoryEntry,
} from './storage'
import type { StoredPageVerdict } from './messages'

interface MemoryArea {
  api: typeof chrome.storage.local
  values: Record<string, unknown>
  failGet: boolean
  failSet: boolean
}

function createMemoryArea(): MemoryArea {
  const state: MemoryArea = {
    api: {} as typeof chrome.storage.local,
    values: {},
    failGet: false,
    failSet: false,
  }
  const api = {
    get: vi.fn(async (key: string) => {
      if (state.failGet) throw new Error('storage read failed')
      return Object.prototype.hasOwnProperty.call(state.values, key)
        ? { [key]: structuredClone(state.values[key]) }
        : {}
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      if (state.failSet) throw new Error('storage write failed')
      Object.assign(state.values, structuredClone(items))
    }),
    remove: vi.fn(async (key: string) => { delete state.values[key] }),
  }
  state.api = api as unknown as typeof chrome.storage.local
  return state
}

let local: MemoryArea
let session: MemoryArea

function installChromeMock(): void {
  vi.stubGlobal('chrome', {
    storage: { local: local.api, session: session.api },
  } as unknown as typeof chrome)
}

beforeEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  local = createMemoryArea()
  session = createMemoryArea()
  installChromeMock()
})

describe('chrome.storage wrappers', () => {
  it('keeps the newest per-tab verdict and clears only for a newer navigation', async () => {
    const newer = {
      type: 'URL_VERDICT' as const,
      version: 1 as const,
      score: 0.2,
      verdict: 'allow' as const,
      reasons: [],
      url: 'https://example.com/new',
      timestamp: 2,
      navStartedAt: 200,
    }
    const older = { ...newer, url: 'https://example.com/old', timestamp: 1, navStartedAt: 100 }

    expect(await setLatestUrlVerdict(7, newer)).toBe(true)
    expect(await setLatestUrlVerdict(7, older)).toBe(false)
    await expect(getLatestUrlVerdict(7)).resolves.toEqual(newer)
    expect(await clearLatestUrlVerdict(7, 150)).toBe(false)
    await expect(getLatestUrlVerdict(7)).resolves.toEqual(newer)
    expect(await clearLatestUrlVerdict(7, 250)).toBe(true)
    await expect(getLatestUrlVerdict(7)).resolves.toBeNull()
  })


  it('rejects an older page verdict for the same URL', async () => {
    const newer: StoredPageVerdict = {
      type: 'PAGE_VERDICT' as const,
      version: 1 as const,
      score: 0.9,
      verdict: 'block' as const,
      reasons: ['HIDDEN_IFRAME'],
      url: 'https://example.com/login',
      timestamp: 200,
    }

    const older: StoredPageVerdict = {
      ...newer,
      score: 0.3,
      verdict: 'allow' as const,
      timestamp: 100,
    }

    expect(await setLatestPageVerdict(7, newer)).toBe(true)
    expect(await setLatestPageVerdict(7, older)).toBe(false)

    await expect(getLatestPageVerdict(7)).resolves.toEqual(newer)
  })

  it('replaces a page verdict with a newer timestamp for the same URL', async () => {
    const older: StoredPageVerdict = {
      type: 'PAGE_VERDICT' as const,
      version: 1 as const,
      score: 0.3,
      verdict: 'allow' as const,
      reasons: [],
      url: 'https://example.com/login',
      timestamp: 100,
    }

    const newer: StoredPageVerdict = {
      ...older,
      score: 0.9,
      verdict: 'block' as const,
      reasons: ['HIDDEN_IFRAME'],
      timestamp: 200,
    }

    expect(await setLatestPageVerdict(7, older)).toBe(true)
    expect(await setLatestPageVerdict(7, newer)).toBe(true)

    await expect(getLatestPageVerdict(7)).resolves.toEqual(newer)
  })

  it('normalizes, deduplicates, and separates trusted and blocked hosts', async () => {
    expect(await setTrustedHosts(['HTTPS://WWW.Example.COM/path', 'example.com', 'bad url'])).toBe(true)
    expect(await getTrustedHosts()).toEqual(['example.com'])
    expect(await addTrustedHost('WWW.PayPal.com')).toBe(true)
    expect(await getTrustedHosts()).toEqual(['example.com', 'paypal.com'])
    expect(await removeTrustedHost('https://www.example.com/login')).toBe(true)
    expect(await getTrustedHosts()).toEqual(['paypal.com'])

    expect(await setBlockedHosts(['WWW.evil.test', 'http://evil.test/path'])).toBe(true)
    expect(await getBlockedHosts()).toEqual(['evil.test'])
    expect(await addBlockedHost('phish.example')).toBe(true)
    expect(await removeBlockedHost('www.evil.test')).toBe(true)
    expect(await getBlockedHosts()).toEqual(['phish.example'])
    expect(local.values).not.toHaveProperty('temporaryBypasses')
  })

  it('uses shared sensitivity defaults and typed per-layer flags', async () => {
    expect(await getSettings()).toEqual({
      sensitivity: config.default_sensitivity,
      layers: { url: true, page: true, brand: true, voice: config.voice.enabled },
    })
    expect(await setSettings({ sensitivity: 'strict', layers: { url: false, page: true, brand: false, voice: true } })).toBe(true)
    expect(await getSettings()).toEqual({
      sensitivity: 'strict',
      layers: { url: false, page: true, brand: false, voice: true },
    })

    local.values.settings = { sensitivity: 'unknown', layers: { url: 'yes' } }
    expect(await getSettings()).toEqual({
      sensitivity: config.default_sensitivity,
      layers: { url: true, page: true, brand: true, voice: config.voice.enabled },
    })
  })

  it('stores host and expiry bypasses in session storage and ignores expired entries', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_000)
    expect(await setTemporaryBypass('https://WWW.Example.COM/login', 2_000)).toBe(true)
    expect(session.values.temporaryBypasses).toEqual([{ host: 'example.com', expiresAt: 2_000 }])
    expect(local.values).not.toHaveProperty('temporaryBypasses')
    expect(await getTemporaryBypass('example.com')).toEqual({ host: 'example.com', expiresAt: 2_000 })

    clock.mockReturnValue(2_000)
    expect(await getTemporaryBypass('www.example.com')).toBeNull()
    expect(session.values.temporaryBypasses).toEqual([])
    expect(await setTemporaryBypass('example.com', 2_000)).toBe(false)
  })

  it('clears a session bypass by normalized host', async () => {
    await setTemporaryBypass('example.com', Date.now() + 10_000)
    expect(await clearTemporaryBypass('https://www.example.com/path')).toBe(true)
    expect(await getTemporaryBypass('example.com')).toBeNull()
  })

  it('caps history at 200 valid entries and supports clearing it', async () => {
    for (let index = 0; index < 205; index += 1) {
      const entry: HistoryEntry = {
        timestamp: index,
        url: `https://example.com/${index}`,
        verdict: index % 2 === 0 ? 'allow' : 'warn',
        score: (index % 100) / 100,
        reasons: ['URL_MODEL_HIGH'],
      }
      expect(await appendHistory(entry)).toBe(true)
    }
    const history = await getHistory()
    expect(history).toHaveLength(200)
    expect(history[0]?.timestamp).toBe(5)
    expect(history.at(-1)?.timestamp).toBe(204)
    expect(await clearHistory()).toBe(true)
    expect(await getHistory()).toEqual([])
  })

  it('returns safe defaults and false results when storage is missing or rejects', async () => {
    local.failGet = true
    expect(await getTrustedHosts()).toEqual([])
    expect(await getHistory()).toEqual([])
    expect(await addTrustedHost('example.com')).toBe(false)

    local.failGet = false
    local.failSet = true
    expect(await setBlockedHosts(['example.com'])).toBe(false)
    expect(await setSettings({ sensitivity: 'balanced', layers: { url: true, page: true, brand: true, voice: false } })).toBe(false)

    vi.stubGlobal('chrome', undefined)
    await expect(getTrustedHosts()).resolves.toEqual([])
    await expect(getBlockedHosts()).resolves.toEqual([])
    await expect(getSettings()).resolves.toMatchObject({ sensitivity: config.default_sensitivity })
    await expect(setTrustedHosts(['example.com'])).resolves.toBe(false)
  })
})
