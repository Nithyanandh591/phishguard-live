import { useState } from 'react'
import { getReasonMessage } from '../lib/reasonMessages'
import { getHttpUrlHost, type ProceedAnywayMessage, type ProceedAnywayResponse } from '../lib/messages'
import { parseWarningParams } from './params'

export default function WarningPage() {
  const [isProceeding, setIsProceeding] = useState(false)
  const [error, setError] = useState('')
  const params = parseWarningParams(window.location.search)

  function goBack(): void {
    if (window.history.length > 1) window.history.back()
    else window.close()
  }

  async function proceedAnyway(): Promise<void> {
    if (!params || isProceeding) return
    const host = getHttpUrlHost(params.url)
    if (!host || host !== params.host) {
      setError('Only valid HTTP or HTTPS destinations can be opened from this warning.')
      return
    }
    setIsProceeding(true)
    setError('')
    try {
      const message: ProceedAnywayMessage = {
        type: 'PROCEED_ANYWAY',
        host,
        url: params.url,
      }
      const response = await chrome.runtime.sendMessage<ProceedAnywayMessage, ProceedAnywayResponse>(message)
      if (response?.ok) {
        window.location.assign(params.url)
        return
      }
      setError('The temporary bypass could not be saved. Please try again or go back to safety.')
    } catch {
      setError('PhishGuard could not save the temporary bypass. Please try again or go back to safety.')
    } finally {
      setIsProceeding(false)
    }
  }

  if (!params) {
    return (
      <main className="warning-shell">
        <section className="warning-card" aria-labelledby="warning-title">
          <p className="warning-brand">PhishGuard Live</p>
          <h1 id="warning-title">This warning page could not be verified</h1>
          <p>The link information is missing or invalid. Return to the previous page for safety.</p>
          <button className="button button-primary" onClick={goBack} type="button">Go back to safety</button>
        </section>
      </main>
    )
  }

  const isBlocked = params.verdict === 'block'
  const heading = isBlocked ? 'This site was blocked' : 'Caution: this site may be unsafe'

  return (
    <main className="warning-shell">
      <section className={`warning-card ${isBlocked ? 'warning-card-block' : 'warning-card-warn'}`} aria-labelledby="warning-title">
        <p className="warning-brand">PhishGuard Live</p>
        <div className="warning-icon" aria-hidden="true">!</div>
        <h1 id="warning-title">{heading}</h1>
        <p className="warning-intro">
          {isBlocked
            ? 'PhishGuard found strong signs that this destination may be dangerous.'
            : 'PhishGuard found signs that this destination may not be safe.'}
        </p>

        <section className="destination" aria-labelledby="destination-title">
          <h2 id="destination-title">Destination</h2>
          <p className="destination-host">{params.host}</p>
          <p className="destination-url">{params.url}</p>
        </section>

        <section className="risk-section" aria-labelledby="risk-title">
          <div className="risk-heading">
            <h2 id="risk-title">Risk level</h2>
            <span>{Math.round(params.score * 100)}%</span>
          </div>
          <meter
            aria-label={`Risk score ${Math.round(params.score * 100)} percent`}
            className="risk-meter"
            max={1}
            min={0}
            value={params.score}
          />
        </section>

        <section className="reasons-section" aria-labelledby="reasons-title">
          <h2 id="reasons-title">Why flagged</h2>
          {params.reasons.length > 0 ? (
            <ul>
              {params.reasons.map((reason) => <li key={reason}>{getReasonMessage(reason)}</li>)}
            </ul>
          ) : (
            <p>PhishGuard could not provide a more specific reason.</p>
          )}
        </section>

        {error && <p className="warning-error" role="alert">{error}</p>}
        <div className="warning-actions">
          <button className="button button-primary" onClick={goBack} type="button">Go back to safety</button>
          <button
            className="button button-secondary"
            disabled={isProceeding}
            onClick={() => void proceedAnyway()}
            type="button"
          >
            {isProceeding ? 'Saving temporary bypass...' : 'Proceed anyway'}
          </button>
        </div>
        <p className="bypass-note">Proceeding saves a temporary bypass for this host for five minutes.</p>
      </section>
    </main>
  )
}
