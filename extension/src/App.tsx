import { useEffect, useState } from 'react'

interface TestInferenceResponse {
  ok: boolean
  score?: number
  latencyMs?: number
  error?: string
}

export default function App() {
  const [score, setScore] = useState<number | null>(null)
  const [ms, setMs] = useState<number | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    ;(async () => {
      try {
        const result = await chrome.runtime.sendMessage<
          { type: 'TEST_INFER' }, TestInferenceResponse
        >({ type: 'TEST_INFER' })
        if (!result?.ok || typeof result.score !== 'number' || typeof result.latencyMs !== 'number') {
          throw new Error(result?.error ?? 'Inference failed')
        }
        setMs(result.latencyMs)
        setScore(result.score)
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
