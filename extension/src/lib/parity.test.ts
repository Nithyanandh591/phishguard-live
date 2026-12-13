import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import featureList from '@shared/feature_list.json'
import { extractFeatures } from './features'

const sharedPath = fileURLToPath(new URL('../../../shared', import.meta.url))
const csvPath = `${sharedPath}/test_urls.csv`
const expectedPath = `${sharedPath}/expected_features.json`

interface ExpectedFeatureRow {
  url: string
  features: number[]
}

function numericFeatures(value: unknown): number[] {
  if (Array.isArray(value) && value.every((item) => typeof item === 'number')) return value
  if (typeof value === 'object' && value !== null) {
    const named = value as Record<string, unknown>
    return featureList.features.map((name) => {
      const item = named[name]
      if (typeof item !== 'number') throw new Error(`Missing numeric expected feature: ${name}`)
      return item
    })
  }
  throw new Error('Expected features must be a numeric array or feature-name object')
}

function readExpectedRows(text: string): ExpectedFeatureRow[] {
  const data: unknown = JSON.parse(text)
  if (Array.isArray(data)) return data.map((row: unknown) => {
    if (typeof row !== 'object' || row === null || !('url' in row) || !('features' in row)) {
      throw new Error('Each expected feature row must contain url and features')
    }
    const { url, features } = row
    if (typeof url !== 'string') throw new Error('Expected rows need a string url')
    return { url, features: numericFeatures(features) }
  })

  // Accept URL-keyed JSON too, allowing B to serialize either rows or a lookup map.
  if (typeof data === 'object' && data !== null) {
    return Object.entries(data).map(([url, value]) => {
      if (typeof value === 'object' && value !== null && 'features' in value) {
        return { url, features: numericFeatures(value.features) }
      }
      return { url, features: numericFeatures(value) }
    })
  }
  throw new Error('expected_features.json must contain URL rows or a URL-keyed object')
}

const parityTest = it.skipIf(!existsSync(expectedPath))

describe('Python/TypeScript shared URL parity', () => {
  it('resolves the shared URL corpus from the repo root', () => {
    expect(existsSync(csvPath)).toBe(true)
  })

  if (!existsSync(expectedPath)) {
    it.skip('expected_features.json is not present yet; parity comparison will run when B adds it')
  } else {
    parityTest('matches every shared URL feature, with named diffs', () => {
      const expectedRows = readExpectedRows(readFileSync(expectedPath, 'utf8'))
      const csvLines = readFileSync(csvPath, 'utf8').trim().split(/\r?\n/)
      const urls = csvLines.slice(1).map((line) => line.split(',', 1)[0] ?? '')
      const expectedByUrl = new Map(expectedRows.map((row) => [row.url, row.features]))
      const differences: string[] = []
      const floatFeatures = new Set(['digit_ratio_host', 'host_entropy'])

      for (const url of urls) {
        const expected = expectedByUrl.get(url)
        if (!expected) {
          differences.push(`${url}: missing expected feature row`)
          continue
        }
        const actual = extractFeatures(url)
        if (expected.length !== featureList.features.length) {
          differences.push(`${url}: expected ${expected.length} values, got ${featureList.features.length}`)
          continue
        }
        featureList.features.forEach((name, index) => {
          const expectedValue = expected[index]
          const actualValue = actual[index]
          if (expectedValue === undefined || actualValue === undefined) return
          const differs = floatFeatures.has(name)
            ? Math.abs(actualValue - expectedValue) > 1e-4
            : actualValue !== expectedValue
          if (differs) differences.push(`${url} — ${name}: expected ${expectedValue}, got ${actualValue}`)
        })
      }

      if (differences.length) console.error(`Feature parity differences:\n${differences.join('\n')}`)
      expect(differences, differences.join('\n')).toEqual([])
    })
  }
})
