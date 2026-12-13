import * as ort from 'onnxruntime-web/wasm'

const MODEL_PATH = 'models/dummy_url_model.onnx'
const FEATURE_COUNT = 20

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = chrome.runtime.getURL('ort/')

interface InferMessage {
  type: 'INFER'
  features: number[]
}

interface InferResponse {
  ok: boolean
  score?: number
  latencyMs?: number
  error?: string
}

let sessionPromise: Promise<ort.InferenceSession> | undefined

function isInferMessage(value: unknown): value is InferMessage {
  if (typeof value !== 'object' || value === null) return false
  const candidate = value as { type?: unknown; features?: unknown }
  return candidate.type === 'INFER' && Array.isArray(candidate.features)
}

async function infer(features: number[]): Promise<InferResponse> {
  if (features.length !== FEATURE_COUNT || !features.every(Number.isFinite)) {
    return { ok: false, error: 'features must contain exactly 20 finite numbers' }
  }

  try {
    sessionPromise ??= ort.InferenceSession.create(chrome.runtime.getURL(MODEL_PATH))
    const session = await sessionPromise
    const input = new ort.Tensor('float32', Float32Array.from(features), [1, FEATURE_COUNT])
    const startedAt = performance.now()
    const output = await session.run({ features: input })
    const score = output.score.data[0]
    if (typeof score !== 'number' || !Number.isFinite(score)) {
      return { ok: false, error: 'model returned an invalid score' }
    }
    return { ok: true, score, latencyMs: performance.now() - startedAt }
  } catch (error) {
    sessionPromise = undefined
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (!isInferMessage(message)) return false
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL('offscreen.html')) {
    sendResponse({ ok: false, error: 'unauthorized inference request' } satisfies InferResponse)
    return false
  }
  void infer(message.features).then(sendResponse)
  return true
})
