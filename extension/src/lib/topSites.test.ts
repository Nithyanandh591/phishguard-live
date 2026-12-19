import { afterEach, describe, expect, it, vi } from 'vitest'
import { isTopSite, loadTopSites, setLoadedTopSites } from './topSites'

afterEach(() => {
  vi.unstubAllGlobals()
  setLoadedTopSites(new Set())
})

describe('top sites', () => {
  it('matches exact hosts and direct www aliases only', () => {
    setLoadedTopSites(new Set(['google.com', 'example.com']))
    expect(isTopSite('google.com')).toBe(true)
    expect(isTopSite('www.google.com')).toBe(false)
    expect(isTopSite('sites.google.com')).toBe(false)
    expect(isTopSite('tenant.github.io')).toBe(false)
    expect(isTopSite('evil.google.com')).toBe(false)
    expect(isTopSite('google.com.')).toBe(true)
  })

  it('returns an empty set and warns when the file is missing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })))
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await expect(loadTopSites()).resolves.toEqual(new Set())
    expect(warning).toHaveBeenCalled()
    expect(isTopSite('google.com')).toBe(false)
  })

  it('fails open without throwing when fetching fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    await expect(loadTopSites()).resolves.toEqual(new Set())
  })

  it('loads domains while ignoring comments and blank lines', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('# header\nGoogle.com\n\nexample.com\n')))
    await expect(loadTopSites()).resolves.toEqual(new Set(['google.com', 'example.com']))
    expect(isTopSite('www.google.com')).toBe(false)
    expect(isTopSite('google.com.')).toBe(true)
  })
})
