import { useEffect, useState } from 'react'
import config from '@shared/config.json'
import {
  addBlockedHost,
  addTrustedHost,
  clearHistory,
  getBlockedHosts,
  getHistory,
  getSettings,
  getTrustedHosts,
  removeBlockedHost,
  removeTrustedHost,
  setSettings,
  type GuardSettings,
  type HistoryEntry,
  type Sensitivity,
} from '../lib/storage'
import { getReasonMessage } from '../lib/reasonMessages'
import { checkHostInput } from './validate'

const sensitivityLabels: Record<Sensitivity, string> = {
  relaxed: 'Relaxed',
  balanced: 'Balanced',
  strict: 'Strict',
}

function HostSection({
  title,
  description,
  hosts,
  otherHosts,
  onAdd,
  onRemove,
}: {
  title: string
  description: string
  hosts: string[]
  otherHosts: string[]
  onAdd: (host: string) => Promise<boolean>
  onRemove: (host: string) => Promise<boolean>
}) {
  const slug = title.toLowerCase().replace(/\s+/g, '-')
  const [hostInput, setHostInput] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const addHost = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    setNotice('')
    const result = checkHostInput(hostInput, hosts, otherHosts)
    if (!result.ok) {
      setError(result.message)
      return
    }
    setPending(true)
    try {
      if (!await onAdd(result.host)) throw new Error('Storage could not save this hostname.')
      setHostInput('')
      setNotice('Hostname added.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not add hostname.')
    } finally {
      setPending(false)
    }
  }

  const removeHost = async (host: string) => {
    setPending(true)
    setError('')
    setNotice('')
    try {
      if (!await onRemove(host)) throw new Error('Storage could not remove this hostname.')
      setNotice('Hostname removed.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not remove hostname.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="card" id={`${slug}-section`} aria-labelledby={slug}>
      <h2 id={slug}>{title}</h2>
      <p>{description}</p>
      <form className="host-form" onSubmit={(event) => { void addHost(event) }}>
        <label className="sr-only" htmlFor={`${slug}-host`}>Hostname</label>
        <input id={`${slug}-host`} value={hostInput} onChange={(event) => setHostInput(event.target.value)} placeholder="example.com" disabled={pending} />
        <button type="submit" disabled={pending}>{pending ? 'Working…' : 'Add host'}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="success" role="status">{notice}</p>}
      {hosts.length ? (
        <ul className="host-list">
          {hosts.map((host) => <li key={host}><span>{host}</span><button type="button" className="secondary" disabled={pending} onClick={() => { void removeHost(host) }}>Remove</button></li>)}
        </ul>
      ) : <p className="muted">No hosts added.</p>}
    </section>
  )
}

function HistorySection({ entries, onClear }: { entries: HistoryEntry[]; onClear: () => Promise<boolean> }) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [confirmingClear, setConfirmingClear] = useState(false)
  const clear = async () => {
    setPending(true)
    setError('')
    try {
      if (!await onClear()) throw new Error('Storage could not clear history.')
      setConfirmingClear(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not clear history.')
    } finally {
      setPending(false)
    }
  }

  return (
    <section className="card history" aria-labelledby="history-heading">
      <div className="section-heading"><div><h2 id="history-heading">History</h2><p>Recent warnings and blocks stored on this device.</p></div><button className="secondary" type="button" disabled={pending || entries.length === 0} onClick={() => { setError(''); setConfirmingClear(true) }}>Clear history</button></div>
      {confirmingClear && <div className="clear-confirmation" role="group" aria-label="Confirm clearing history"><p>Clear all PhishGuard history? This cannot be undone.</p><button className="secondary" type="button" disabled={pending} onClick={() => setConfirmingClear(false)}>Cancel</button><button type="button" disabled={pending} onClick={() => { void clear() }}>{pending ? 'Clearing…' : 'Confirm clear'}</button></div>}
      {error && <p className="error" role="alert">{error}</p>}
      {entries.length === 0 ? <p className="muted">No history yet.</p> : (
        <ol className="history-list">
          {entries.map((entry, index) => <li key={`${entry.timestamp}-${index}`}>
            <div className="entry-heading"><span className={`verdict verdict-${entry.verdict}`}>{entry.verdict}</span><time dateTime={new Date(entry.timestamp).toISOString()}>{new Date(entry.timestamp).toLocaleString()}</time></div>
            <p className="entry-url">{entry.url}</p>
            <p>Risk score: {entry.score.toFixed(3)}</p>
            {entry.reasons.length > 0 ? <ul className="reasons">{entry.reasons.map((reason, reasonIndex) => <li key={`${reason}-${reasonIndex}`}>{getReasonMessage(reason)}</li>)}</ul> : <p className="muted">No reasons reported.</p>}
          </li>)}
        </ol>
      )}
    </section>
  )
}

export default function Options() {
  const [settings, setSettingsState] = useState<GuardSettings | null>(null)
  const [trustedHosts, setTrustedHosts] = useState<string[]>([])
  const [blockedHosts, setBlockedHosts] = useState<string[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadPage = async () => {
    try {
      const [loadedSettings, trusted, blocked, entries] = await Promise.all([getSettings(), getTrustedHosts(), getBlockedHosts(), getHistory()])
      setError('')
      setSettingsState(loadedSettings)
      setTrustedHosts(trusted)
      setBlockedHosts(blocked)
      setHistory([...entries].sort((a, b) => b.timestamp - a.timestamp))
    } catch {
      setError('Could not load settings or stored data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadPage() }, 0)
    return () => window.clearTimeout(timer)
  }, [])

  const saveSettings = async () => {
    if (!settings) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      if (!await setSettings(settings)) throw new Error('Storage could not save your settings.')
      setNotice('Settings saved.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save settings.')
    } finally {
      setSaving(false)
    }
  }

  const updateHosts = async (kind: 'trusted' | 'blocked', host: string, remove: boolean) => {
    const succeeded = kind === 'trusted'
      ? await (remove ? removeTrustedHost(host) : addTrustedHost(host))
      : await (remove ? removeBlockedHost(host) : addBlockedHost(host))
    if (succeeded) {
      const hosts = kind === 'trusted' ? await getTrustedHosts() : await getBlockedHosts()
      if (kind === 'trusted') setTrustedHosts(hosts)
      else setBlockedHosts(hosts)
    }
    return succeeded
  }

  const clearStoredHistory = async () => {
    const succeeded = await clearHistory()
    if (succeeded) setHistory([])
    return succeeded
  }

  if (loading) return <main className="page"><p role="status">Loading settings…</p></main>

  return (
    <main className="page">
      <header className="page-header"><div><p className="eyebrow">PHISHGUARD LIVE</p><h1>Settings and history</h1><p>Choose how PhishGuard responds and manage site lists.</p></div><button className="secondary refresh" type="button" onClick={() => { setLoading(true); void loadPage() }}>Refresh data</button></header>
      {error && <p className="banner error" role="alert">{error}</p>}
      {notice && <p className="banner success" role="status">{notice}</p>}
      <section className="card" aria-labelledby="sensitivity-heading">
        <h2 id="sensitivity-heading">Sensitivity</h2>
        <p>Higher sensitivity warns and blocks at lower risk scores.</p>
        <label htmlFor="sensitivity">Detection sensitivity</label>
        <div className="settings-row"><select id="sensitivity" value={settings?.sensitivity ?? config.default_sensitivity} disabled={!settings || saving} onChange={(event) => { if (settings) setSettingsState({ ...settings, sensitivity: event.target.value as Sensitivity }) }}>
          {(Object.keys(config.sensitivity) as Sensitivity[]).map((level) => <option key={level} value={level}>{sensitivityLabels[level]}</option>)}
        </select><button type="button" onClick={() => { void saveSettings() }} disabled={!settings || saving}>{saving ? 'Saving…' : 'Save settings'}</button></div>
        <div className="thresholds" aria-label="Sensitivity thresholds">
          {(Object.keys(config.sensitivity) as Sensitivity[]).map((level) => <div key={level} className={settings?.sensitivity === level ? 'threshold active' : 'threshold'}><strong>{sensitivityLabels[level]}</strong><span>Warn at {config.sensitivity[level].warn.toFixed(2)}</span><span>Block at {config.sensitivity[level].block.toFixed(2)}</span></div>)}
        </div>
      </section>
      <div className="columns">
        <HostSection title="Trusted sites" description="Trusted hosts are allowed without phishing warnings." hosts={trustedHosts} otherHosts={blockedHosts} onAdd={(host) => updateHosts('trusted', host, false)} onRemove={(host) => updateHosts('trusted', host, true)} />
        <HostSection title="Blocked sites" description="Blocked hosts are treated as unsafe." hosts={blockedHosts} otherHosts={trustedHosts} onAdd={(host) => updateHosts('blocked', host, false)} onRemove={(host) => updateHosts('blocked', host, true)} />
      </div>
      <HistorySection entries={history} onClear={clearStoredHistory} />
    </main>
  )
}
