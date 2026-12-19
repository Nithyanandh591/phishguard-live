import { afterEach, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isTopSite, loadTopSites, setLoadedTopSites } from './topSites'

const repoRoot = join(__dirname, '../../..')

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
    setLoadedTopSites(new Set(['www.example.com']))
    expect(isTopSite('example.com')).toBe(true)
    expect(isTopSite('www.example.com')).toBe(false)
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

  it('keeps excluded hosts and www-prefixed hosts out of the committed list', () => {
    const exclusions = readFileSync(join(repoRoot, 'tools/top-sites-exclusions.json'), 'utf8') as string
    const excludedHosts = JSON.parse(exclusions) as string[]
    const list = readFileSync(join(repoRoot, 'extension/public/data/top-sites.txt'), 'utf8') as string
    const hosts = list.split(/\r?\n/).filter((line) => line.length > 0 && !line.startsWith('#'))
    expect(hosts.some((host) => excludedHosts.includes(host))).toBe(false)
    expect(hosts.some((host) => host.startsWith('www.'))).toBe(false)
  })
})
