import { afterEach, describe, expect, it, vi } from 'vitest'

const contexts = vi.fn()
const createDocument = vi.fn()
const closeDocument = vi.fn()
const sendMessage = vi.fn()
const getURL = vi.fn((path: string) => `chrome-extension://test/${path}`)

vi.stubGlobal('chrome', {
  runtime: { getContexts: contexts, getURL, sendMessage, get lastError() { return undefined } },
  offscreen: { createDocument, closeDocument },
})

async function loadClient() {
  vi.resetModules()
  return await import('./inferenceClient')
}

afterEach(() => {
  contexts.mockReset()
  createDocument.mockReset()
  closeDocument.mockReset()
  sendMessage.mockReset()
})

describe('inference client', () => {
  it('creates one offscreen document for concurrent requests and forwards features', async () => {
    contexts.mockResolvedValue([])
    createDocument.mockResolvedValue(undefined)
    sendMessage.mockImplementation((_message, callback) => callback({ ok: true, score: 0.018, latencyMs: 4.2 }))
    const client = await loadClient()

    const [one, two] = await Promise.all([
      client.infer(new Float32Array(20).fill(1)),
      client.infer(new Float32Array(20).fill(1)),
    ])

    expect(one).toEqual({ ok: true, score: 0.018, latencyMs: 4.2 })
    expect(two).toEqual(one)
    expect(createDocument).toHaveBeenCalledTimes(1)
    expect(sendMessage).toHaveBeenCalledWith(
      { type: 'INFER', features: new Array(20).fill(1) },
      expect.any(Function),
    )
  })

  it('rejects invalid feature vectors without opening a document', async () => {
    const client = await loadClient()
    const result = await client.infer(new Float32Array(19))

    expect(result).toEqual({ ok: false, error: 'features must contain exactly 20 finite numbers' })
    expect(createDocument).not.toHaveBeenCalled()
  })
})
