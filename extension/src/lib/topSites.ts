let loadedSites = new Set<string>()

const normalizeEntry = (host: string): string =>
  host.trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '')

const normalizeLookup = (host: string): string =>
  host.toLowerCase().replace(/\.$/, '')

/** Fetches the committed Tranco top sites list, failing open when unavailable. */
export async function loadTopSites(): Promise<Set<string>> {
  try {
    const response = await fetch('data/top-sites.txt')
    if (!response.ok) {
      console.warn(`PhishGuard top sites are unavailable (HTTP ${response.status}); continuing without them.`)
      return new Set()
    }

    const sites = new Set(
      (await response.text())
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.startsWith('#'))
        .map(normalizeEntry),
    )
    setLoadedTopSites(sites)
    return sites
  } catch (error) {
    console.warn('PhishGuard top sites are unavailable; continuing without them.', error)
    return new Set()
  }
}

export function setLoadedTopSites(sites: ReadonlySet<string>): void {
  loadedSites = new Set([...sites].map(normalizeEntry))
}

/** Matches only an exact listed host after removing a single terminal dot. */
export function isTopSite(host: string): boolean {
  return loadedSites.has(normalizeLookup(host))
}
