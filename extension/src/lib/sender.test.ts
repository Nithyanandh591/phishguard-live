import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isExtensionSender } from './sender'

beforeEach(() => {
  vi.stubGlobal('chrome', {
    runtime: { id: 'abc', getURL: (p: string) => `chrome-extension://abc/${p}` },
  })
})

const s = (o: object) => o as chrome.runtime.MessageSender

describe('isExtensionSender', () => {
  it('accepts the popup', () => {
    expect(isExtensionSender(s({ id: 'abc', origin: 'chrome-extension://abc' }))).toBe(true)
  })
  it('accepts the service worker', () => {
    expect(isExtensionSender(s({ id: 'abc', url: 'chrome-extension://abc/service-worker-loader.js' }))).toBe(true)
  })
  it('accepts an extension page in a tab (warning page)', () => {
    expect(isExtensionSender(s({ id: 'abc', origin: 'chrome-extension://abc', tab: { id: 1 } }))).toBe(true)
  })
  it('rejects a content script (web origin)', () => {
    expect(isExtensionSender(s({ id: 'abc', origin: 'https://evil.example', url: 'https://evil.example/', tab: { id: 1 } }))).toBe(false)
  })
  it('rejects another extension', () => {
    expect(isExtensionSender(s({ id: 'other', origin: 'chrome-extension://other' }))).toBe(false)
  })
  it('rejects an empty sender', () => {
    expect(isExtensionSender(s({}))).toBe(false)
  })
})