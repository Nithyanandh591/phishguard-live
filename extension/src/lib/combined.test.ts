import { describe, expect, it } from 'vitest'
import type { StoredPageVerdict, StoredUrlVerdict } from './messages'
import { combineVerdicts } from './combined'

const urlVerdict = (verdict: StoredUrlVerdict['verdict'], score = 0.2, reasons: StoredUrlVerdict['reasons'] = []): StoredUrlVerdict => ({
  type: 'URL_VERDICT', version: 1, verdict, score, reasons, timestamp: 1, navStartedAt: 1,
})
const pageVerdict = (verdict: StoredPageVerdict['verdict'], score = 0.3, reasons: StoredPageVerdict['reasons'] = []): StoredPageVerdict => ({
  type: 'PAGE_VERDICT', version: 1, verdict, score, reasons, timestamp: 1,
})

describe('combineVerdicts', () => {
  it('returns null when both inputs are null', () => expect(combineVerdicts(null, null)).toBeNull())
  it('normalizes a URL only result', () => expect(combineVerdicts(urlVerdict('warn'), null)).toMatchObject({ verdict: 'warn', score: 0.2, escalated: false }))
  it('normalizes a page only result', () => expect(combineVerdicts(null, pageVerdict('block'))).toMatchObject({ verdict: 'block', score: 0.3, escalated: false }))
  it('uses page warn over URL allow', () => expect(combineVerdicts(urlVerdict('allow'), pageVerdict('warn'))?.verdict).toBe('warn'))
  it('escalates warn plus warn to block', () => expect(combineVerdicts(urlVerdict('warn'), pageVerdict('warn'))).toMatchObject({ verdict: 'block', escalated: true }))
  it('keeps block plus allow at block', () => expect(combineVerdicts(urlVerdict('block'), pageVerdict('allow'))).toMatchObject({ verdict: 'block', escalated: false }))
  it('selects the maximum input score', () => expect(combineVerdicts(urlVerdict('allow', 0.8), pageVerdict('allow', 0.4))?.score).toBe(0.8))
  it('deduplicates reasons while preserving URL-first order', () => {
    const result = combineVerdicts(urlVerdict('warn', 0, ['URL_MODEL_HIGH', 'IP_HOST']), pageVerdict('warn', 0, ['IP_HOST', 'HIDDEN_IFRAME']))
    expect(result?.reasons).toEqual(['URL_MODEL_HIGH', 'IP_HOST', 'HIDDEN_IFRAME'])
  })
  it('clamps scores to the unit interval', () => {
    expect(combineVerdicts(urlVerdict('allow', 2), null)?.score).toBe(1)
    expect(combineVerdicts(urlVerdict('allow', -2), null)?.score).toBe(0)
  })
  it('does not mutate either input', () => {
    const url = urlVerdict('warn', 0.4, ['URL_MODEL_HIGH'])
    const page = pageVerdict('warn', 0.5, ['HIDDEN_IFRAME'])
    const beforeUrl = structuredClone(url)
    const beforePage = structuredClone(page)
    combineVerdicts(url, page)
    expect(url).toEqual(beforeUrl)
    expect(page).toEqual(beforePage)
  })
  it('does not escalate warn plus block', () => expect(combineVerdicts(urlVerdict('warn'), pageVerdict('block'))).toMatchObject({ verdict: 'block', escalated: false }))
  it('treats a NaN score as zero', () => expect(combineVerdicts(urlVerdict('allow', Number.NaN), null)?.score).toBe(0))
})
