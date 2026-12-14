import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadActivePageStatus, subscribeToTabVerdictChanges } from './pageStatus'
import type { StoredPageVerdict, StoredUrlVerdict } from './messages'

const signal: StoredUrlVerdict = {
  type: 'URL_VERDICT',
  version: 1,
  verdict: 'warn',
  score: 0.63,
  reasons: ['URL_MODEL_HIGH'],
  url: 'https://example.com/path',
  timestamp: 10,
  navStartedAt: 8,
}
const pageSignal: StoredPageVerdict = {
  type: 'PAGE_VERDICT', version: 1, verdict: 'block', score: 0.91,
  reasons: ['HIDDEN_IFRAME'], url: 'https://example.com/path', timestamp: 11,
}

afterEach(() => vi.unstubAllGlobals())

describe('active page verdict status', () => {
  it('hides a verdict whose URL does not match the active tab', async () => {
    const status = await loadActivePageStatus(
      async () => [{ id: 4, url: 'https://example.com/other' }],
      async () => signal,
    )
    expect(status).toEqual({ kind: 'empty', tabId: 4 })
  })

  it('matches a warning page using its destination URL parameter', async () => {
    const warningUrl = 'chrome-extension://extension-id/warning.html?url=https%3A%2F%2FEXAMPLE.COM%3A443%2Fpath'
    const status = await loadActivePageStatus(
      async () => [{ id: 5, url: warningUrl }],
      async () => signal,
      async () => null,
    )
    expect(status).toEqual({ kind: 'ready', tabId: 5, signal, pageSignal: null })
  })

  it('shows a page verdict only when its URL matches the active tab', async () => {
    const matching = await loadActivePageStatus(
      async () => [{ id: 8, url: 'https://example.com/path' }],
      async () => signal,
      async () => pageSignal,
    )
    expect(matching).toEqual({ kind: 'ready', tabId: 8, signal, pageSignal })

    const stale = await loadActivePageStatus(
      async () => [{ id: 8, url: 'https://example.com/path' }],
      async () => signal,
      async () => ({ ...pageSignal, url: 'https://other.example/path' }),
    )
    expect(stale).toEqual({ kind: 'ready', tabId: 8, signal, pageSignal: null })
  })

  it('reports a rejected active-tab query as unavailable', async () => {
    const status = await loadActivePageStatus(async () => { throw new Error('query failed') })
    expect(status).toEqual({ kind: 'unavailable' })
  })

  it('reports a rejected session read as unavailable', async () => {
    const status = await loadActivePageStatus(
      async () => [{ id: 6, url: signal.url }],
      async () => { throw new Error('storage failed') },
    )
    expect(status).toEqual({ kind: 'unavailable', tabId: 6 })
  })

  it('refreshes on a matching session change and removes the listener on cleanup', () => {
    let changedListener: Parameters<typeof chrome.storage.onChanged.addListener>[0] | undefined
    const addListener = vi.fn((listener: Parameters<typeof chrome.storage.onChanged.addListener>[0]) => {
      changedListener = listener
    })
    const removeListener = vi.fn()
    vi.stubGlobal('chrome', {
      storage: { onChanged: { addListener, removeListener } },
    } as unknown as typeof chrome)
    const refresh = vi.fn()
    const unsubscribe = subscribeToTabVerdictChanges(() => 12, refresh)

    changedListener?.({ 'urlVerdict:12': { newValue: signal } }, 'session')
    changedListener?.({ 'pageVerdict:12': { newValue: pageSignal } }, 'session')
    changedListener?.({ 'urlVerdict:13': { newValue: signal } }, 'session')
    changedListener?.({ 'urlVerdict:12': { newValue: signal } }, 'local')
    expect(refresh).toHaveBeenCalledTimes(2)

    unsubscribe()
    expect(removeListener).toHaveBeenCalledWith(changedListener)
  })
})
