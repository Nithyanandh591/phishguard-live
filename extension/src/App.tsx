import { useEffect, useState } from 'react'
import * as ort from 'onnxruntime-web/wasm'

ort.env.wasm.numThreads = 1
ort.env.wasm.wasmPaths = chrome.runtime.getURL('ort/')

const N_FEATURES = 20

export default function App() {
  const [score, setScore] = useState<number | null>(null)
  const [ms, setMs] = useState<number | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    ;(async () => {
      try {
        const session = await ort.InferenceSession.create(
          chrome.runtime.getURL('models/dummy_url_model.onnx'),
        )
        const input = new ort.Tensor(
          'float32',
          new Float32Array(N_FEATURES).fill(1),
          [1, N_FEATURES],
        )
        const t0 = performance.now()
        const out = await session.run({ features: input })
        setMs(performance.now() - t0)
        setScore(out.score.data[0] as number)
      } catch (e) {
        setError(String(e))
      }
    })()
  }, [])

  return (
    <div className="popup">
      <h1>PhishGuard Live</h1>
      <p>Dummy model score: {score === null ? '...' : score.toFixed(3)}</p>
      <p>Inference time: {ms === null ? '...' : `${ms.toFixed(1)} ms`}</p>
      {error && <p style={{ color: 'red' }}>{error}</p>}
    </div>
  )
}