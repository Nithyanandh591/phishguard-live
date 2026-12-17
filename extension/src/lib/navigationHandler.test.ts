import { beforeEach, describe, expect, it, vi } from 'vitest'
import { handleNavigation } from './navigationHandler'
import { runPipeline } from './pipeline'
import { clearLatestUrlVerdict, removeLatestPageVerdict, setLatestUrlVerdict } from './storage'

vi.mock('./pipeline', () => ({ runPipeline: vi.fn() }))
vi.mock('./storage', () => ({
  clearLatestUrlVerdict: vi.fn(),
  setLatestUrlVerdict: vi.fn(),
  removeLatestPageVerdict: vi.fn(),
}))

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('chrome', {
    runtime: { getURL: (path: string) => `chrome-extension://extension-id/${path}` },
    tabs: { update: vi.fn() },
  } as unknown as typeof chrome)
})

describe('navigation verdict handling', () => {
  it('clears stored status for a skipped navigation', async () => {
    vi.mocked(runPipeline).mockResolvedValue({ skipped: true })

    await handleNavigation({ tabId: 3, frameId: 0, url: 'chrome://settings', timeStamp: 42 })

    expect(clearLatestUrlVerdict).toHaveBeenCalledWith(3, 42)
    expect(removeLatestPageVerdict).toHaveBeenCalledWith(3)
    expect(setLatestUrlVerdict).not.toHaveBeenCalled()
  })

  it('stores warn verdicts without redirecting', async () => {
    vi.mocked(runPipeline).mockResolvedValue({
      skipped: false,
      signal: {
        type: 'URL_VERDICT', version: 1, verdict: 'warn', score: 0.7,
        reasons: ['URL_MODEL_HIGH'], url: 'https://example.test/path', timestamp: 100,
      },
    })
    vi.mocked(setLatestUrlVerdict).mockResolvedValue(true)

    await handleNavigation({ tabId: 3, frameId: 0, url: 'https://example.test/path', timeStamp: 75 })

    expect(setLatestUrlVerdict).toHaveBeenCalledWith(
      3,
      expect.objectContaining({ verdict: 'warn', navStartedAt: 75 }),
    )
    expect(chrome.tabs.update).not.toHaveBeenCalled()
  })

  it('redirects when the stored verdict is block', async () => {
    vi.mocked(runPipeline).mockResolvedValue({
      skipped: false,
      signal: {
        type: 'URL_VERDICT', version: 1, verdict: 'block', score: 0.9,
        reasons: ['URL_MODEL_HIGH'], url: 'https://example.test/path', timestamp: 100,
      },
    })
    vi.mocked(setLatestUrlVerdict).mockResolvedValue(true)

    await handleNavigation({ tabId: 3, frameId: 0, url: 'https://example.test/path', timeStamp: 75 })

    expect(chrome.tabs.update).toHaveBeenCalledOnce()
    expect(chrome.tabs.update).toHaveBeenCalledWith(3, {
      url: expect.stringMatching(
        /warning\.html\?url=https%3A%2F%2Fexample\.test%2Fpath&verdict=block/,
      ),
    })
  })
  it('does not redirect when the verdict loses its freshness comparison', async () => {
    vi.mocked(runPipeline).mockResolvedValue({
      skipped: false,
      signal: {
        type: 'URL_VERDICT', version: 1, verdict: 'block', score: 0.9,
        reasons: ['URL_MODEL_HIGH'], url: 'https://example.test/path', timestamp: 100,
      },
    })
    vi.mocked(setLatestUrlVerdict).mockResolvedValue(false)

    await handleNavigation({ tabId: 3, frameId: 0, url: 'https://example.test/path', timeStamp: 75 })

    expect(chrome.tabs.update).not.toHaveBeenCalled()
  })

  it('preserves status when the worker opens its warning page', async () => {
    await handleNavigation({
      tabId: 3,
      frameId: 0,
      url: 'chrome-extension://extension-id/warning.html?url=https%3A%2F%2Fexample.test',
      timeStamp: 75,
    })

    expect(runPipeline).not.toHaveBeenCalled()
    expect(clearLatestUrlVerdict).not.toHaveBeenCalled()
  })
})
