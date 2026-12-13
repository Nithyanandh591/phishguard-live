export const TIMING_SAMPLE_LIMIT = 100

export interface TimingStats {
  count: number
  min: number
  median: number
  max: number
}

const samplesByLabel = new Map<string, number[]>()

function now(): number {
  return globalThis.performance?.now() ?? Date.now()
}

function record(label: string, durationMs: number): void {
  const samples = samplesByLabel.get(label) ?? []
  samples.push(durationMs)
  if (samples.length > TIMING_SAMPLE_LIMIT) samples.splice(0, samples.length - TIMING_SAMPLE_LIMIT)
  samplesByLabel.set(label, samples)
}

/** Starts a timer; the returned stop function records one sample and returns its duration. */
export function startTimer(label: string): () => number {
  const startedAt = now()
  let durationMs: number | undefined
  return () => {
    if (durationMs === undefined) {
      durationMs = Math.max(0, now() - startedAt)
      record(label, durationMs)
    }
    return durationMs
  }
}

export function getTimingStats(label: string): TimingStats | null {
  const samples = samplesByLabel.get(label)
  if (!samples?.length) return null
  const sorted = [...samples].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : sorted[middle] ?? 0
  return {
    count: sorted.length,
    min: sorted[0] ?? 0,
    median,
    max: sorted[sorted.length - 1] ?? 0,
  }
}

export function getAllTimingStats(): Record<string, TimingStats> {
  return Object.fromEntries(
    [...samplesByLabel.keys()].flatMap((label) => {
      const stats = getTimingStats(label)
      return stats ? [[label, stats]] : []
    }),
  )
}

export function clearTimingStats(label?: string): void {
  if (label === undefined) samplesByLabel.clear()
  else samplesByLabel.delete(label)
}
