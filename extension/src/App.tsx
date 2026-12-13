import { useEffect, useState } from 'react'
import config from '@shared/config.json'
import { getLatestUrlVerdict } from './lib/storage'
import { getReasonMessage } from './lib/reasonMessages'
import type { SignalMessage } from './lib/messages'

interface TestInferenceResponse {
  ok: boolean
  score?: number
  latencyMs?: number
  error?: string
}

function PageStatusPanel() {
  const [signal, setSignal] = useState<SignalMessage | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let mounted = true
    const load = async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
        const latest = typeof tab.id === 'number' ? await getLatestUrlVerdict(tab.id) : null
        if (mounted) setSignal(latest)
      } finally {
        if (mounted) setLoaded(true)
      }
    }
    void load()
    return () => { mounted = false }
  }, [])

  if (!loaded) return <section aria-labelledby="status-heading"><h2 id="status-heading">Page status</h2><p>Loading…</p></section>
  if (!signal) return <section aria-labelledby="status-heading"><h2 id="status-heading">Page status</h2><p>No data yet</p></section>
  return (
    <section aria-labelledby="status-heading">
      <h2 id="status-heading">Page status</h2>
      <p className={`verdict verdict-${signal.verdict}`}>{signal.verdict}</p>
      <p>Risk score: {signal.score.toFixed(3)}</p>
      {signal.reasons.length > 0
        ? <ul>{signal.reasons.map((reason) => <li key={reason}>{getReasonMessage(reason)}</li>)}</ul>
        : <p>No risk reasons were reported.</p>}
    </section>
  )
}

function VoicePanel() {
  if (!config.voice.enabled) return null
  return <section aria-labelledby="voice-heading"><h2 id="voice-heading">Voice protection</h2><p>Voice detection is not available yet.</p></section>
}

function SettingsLink() {
  return <a href={`chrome://extensions/?id=${chrome.runtime.id}`} target="_blank" rel="noreferrer">Extension settings</a>
}

function Diagnostics() {
  const [score, setScore] = useState<number | null>(null)
  const [ms, setMs] = useState<number | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    void chrome.runtime.sendMessage<{ type: 'TEST_INFER' }, TestInferenceResponse>({ type: 'TEST_INFER' })
      .then((result) => {
        if (!result?.ok || typeof result.score !== 'number' || typeof result.latencyMs !== 'number') {
          throw new Error(result?.error ?? 'Inference failed')
        }
        setMs(result.latencyMs)
        setScore(result.score)
      })
      .catch((reason: unknown) => setError(String(reason)))
  }, [])

  return (
    <details>
      <summary>Diagnostics</summary>
      <p>Dummy model score: {score === null ? '…' : score.toFixed(3)}</p>
      <p>Inference time: {ms === null ? '…' : `${ms.toFixed(1)} ms`}</p>
      {error && <p role="status">{error}</p>}
    </details>
  )
}

export default function App() {
  return (
    <main className="popup">
      <h1>PhishGuard Live</h1>
      <PageStatusPanel />
      <VoicePanel />
      <SettingsLink />
      <Diagnostics />
    </main>
  )
}
