const OFFSCREEN_DOCUMENT = 'offscreen.html'
const REQUEST_TIMEOUT_MS = 3_000
const FEATURE_COUNT = 20

export interface InferenceResponse {
  ok: boolean
  score?: number
  latencyMs?: number
  error?: string
}

type OffscreenResponse = InferenceResponse

let ensuringDocument: Promise<void> | undefined

async function hasOffscreenDocument(): Promise<boolean> {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_DOCUMENT)],
  })
  return contexts.length > 0
}

export async function ensureOffscreen(): Promise<void> {
  if (!ensuringDocument) {
    ensuringDocument = (async () => {
      if (await hasOffscreenDocument()) return
      await chrome.offscreen.createDocument({
        url: OFFSCREEN_DOCUMENT,
        reasons: ['WORKERS'],
        justification: 'Run ONNX model inference outside the service worker.',
      })
    })().finally(() => {
      ensuringDocument = undefined
    })
  }
  await ensuringDocument
}

function requestInference(features: number[]): Promise<OffscreenResponse> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Inference request timed out')), REQUEST_TIMEOUT_MS)
    chrome.runtime.sendMessage<
      { type: 'INFER'; features: number[] }, OffscreenResponse
    >({ type: 'INFER', features }, (response) => {
      clearTimeout(timeout)
      const runtimeError = chrome.runtime.lastError
      if (runtimeError) reject(new Error(runtimeError.message ?? 'Inference request failed'))
      else if (!response) reject(new Error('Inference returned no response'))
      else resolve(response)
    })
  })
}

async function recreateOffscreen(): Promise<void> {
  ensuringDocument = undefined
  try {
    if (await hasOffscreenDocument()) await chrome.offscreen.closeDocument()
  } catch {
    // The document may have closed between the context check and close request.
  }
  await ensureOffscreen()
}

export async function infer(features: Float32Array): Promise<InferenceResponse> {
  if (features.length !== FEATURE_COUNT || !Array.from(features).every(Number.isFinite)) {
    return { ok: false, error: 'features must contain exactly 20 finite numbers' }
  }

  const values = Array.from(features)
  try {
    await ensureOffscreen()
    const response = await requestInference(values)
    if (response.ok) return response
  } catch {
    // Recreate the offscreen document once below, then retry the request.
  }
  try {
    await recreateOffscreen()
    return await requestInference(values)
  } catch (retryError) {
    return { ok: false, error: retryError instanceof Error ? retryError.message : String(retryError) }
  }
}
