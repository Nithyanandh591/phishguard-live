import { useEffect, useState } from 'react'
import config from '@shared/config.json'
import { loadActivePageStatus, subscribeToTabVerdictChanges, type PageStatus } from './lib/pageStatus'
import { getReasonMessage } from './lib/reasonMessages'
import { combineVerdicts } from './lib/combined'

interface TestInferenceResponse {
  ok: boolean
  score?: number
  latencyMs?: number
  error?: string
}

function PageStatusPanel() {
  const [status, setStatus] = useState<PageStatus>({ kind: 'empty' })
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let mounted = true
    let activeTabId: number | undefined
    let generation = 0
    const refresh = async () => {
      const currentGeneration = ++generation
      const next = await loadActivePageStatus()
      activeTabId = 'tabId' in next ? next.tabId : undefined
      if (!mounted || currentGeneration !== generation) return
      setStatus(next)
      setLoaded(true)
    }
    const unsubscribe = subscribeToTabVerdictChanges(() => activeTabId, () => { void refresh() })
    void refresh()
    return () => {
      mounted = false
      unsubscribe()
    }
  }, [])

  if (!loaded) return <section aria-labelledby="status-heading"><h2 id="status-heading">Page status</h2><p>Loading…</p></section>
  if (status.kind === 'unavailable') return <section aria-labelledby="status-heading"><h2 id="status-heading">Page status</h2><p>Status unavailable</p></section>
  if (status.kind === 'empty') return <section aria-labelledby="status-heading"><h2 id="status-heading">Page status</h2><p>No data yet</p></section>
  const { signal } = status
  const combined = combineVerdicts(signal, status.pageSignal)
  return (
    <section aria-labelledby="status-heading">
      <h2 id="status-heading">Page status</h2>
      {combined && <>
        <h3>Combined verdict</h3>
        <p className={`verdict verdict-${combined.verdict}`}>{combined.verdict}</p>
        <p>Risk score: {combined.score.toFixed(3)}</p>
        {combined.escalated && <p>Two checks flagged this page</p>}
        {combined.reasons.length > 0
          ? <ul>{combined.reasons.map((reason) => <li key={reason}>{getReasonMessage(reason)}</li>)}</ul>
          : <p>No risk reasons were reported.</p>}
      </>}
      <h3>URL verdict</h3>
      <p className={`verdict verdict-${signal.verdict}`}>{signal.verdict}</p>
      <p>Risk score: {signal.score.toFixed(3)}</p>
      {signal.reasons.length > 0
        ? <ul>{signal.reasons.map((reason) => <li key={reason}>{getReasonMessage(reason)}</li>)}</ul>
        : <p>No risk reasons were reported.</p>}
      <h3>Page verdict</h3>
      {status.pageSignal
        ? <><p className={`verdict verdict-${status.pageSignal.verdict}`}>{status.pageSignal.verdict}</p>
          <p>Risk score: {status.pageSignal.score.toFixed(3)}</p>
          {status.pageSignal.reasons.length > 0
            ? <ul>{status.pageSignal.reasons.map((reason) => <li key={reason}>{getReasonMessage(reason)}</li>)}</ul>
            : <p>No risk reasons were reported.</p>}</>
        : <p>No page verdict yet.</p>}
    </section>
  )
}

function VoicePanel() {
  if (!config.voice.enabled) return null
  return <section aria-labelledby="voice-heading"><h2 id="voice-heading">Voice protection</h2><p>Voice detection is not available yet.</p></section>
}

function SettingsLink() {
  return <a href="#settings" onClick={(event) => { event.preventDefault(); void chrome.runtime.openOptionsPage() }}>Settings and history</a>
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
