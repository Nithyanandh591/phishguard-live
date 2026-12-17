let loadedSites = new Set<string>()

/** Fetches the committed Tranco top sites list, failing open when unavailable. */
export async function loadTopSites(): Promise<Set<string>> {
  try {
    const response = await fetch('data/top-sites.txt')
    if (!response.ok) {
      console.warn(`PhishGuard top sites are unavailable (HTTP ${response.status}); continuing without them.`)
      return new Set()
    }

    const sites = new Set((await response.text()).split(/\r?\n/)
      .map((line) => line.trim().toLowerCase())
      .filter((line) => line.length > 0 && !line.startsWith('#')))
    setLoadedTopSites(sites)
    return sites
  } catch (error) {
    console.warn('PhishGuard top sites are unavailable; continuing without them.', error)
    return new Set()
  }
}

export function setLoadedTopSites(sites: ReadonlySet<string>): void {
  loadedSites = new Set([...sites].map((site) => site.toLowerCase()))
}

/** Matches only a listed host or its direct www alias. */
export function isTopSite(host: string): boolean {
  const normalizedHost = host.toLowerCase()
  return loadedSites.has(normalizedHost) ||
    (normalizedHost.startsWith('www.') && loadedSites.has(normalizedHost.slice(4)))
}
