import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearTimingStats, getAllTimingStats, getTimingStats, startTimer, TIMING_SAMPLE_LIMIT } from './timing'

afterEach(() => {
  clearTimingStats()
  vi.restoreAllMocks()
})

describe('timing statistics', () => {
  it('records elapsed time once per stopped timer', () => {
    const readings = [10, 25, 100]
    vi.spyOn(performance, 'now').mockImplementation(() => readings.shift() ?? 100)
    const stop = startTimer('url')
    expect(stop()).toBe(15)
    expect(stop()).toBe(15)
    expect(getTimingStats('url')).toEqual({ count: 1, min: 15, median: 15, max: 15 })
  })

  it('keeps only the most recent N samples and computes min, median, and max', () => {
    const durations = Array.from({ length: TIMING_SAMPLE_LIMIT + 2 }, (_, index) => index + 1)
    const readings = durations.flatMap((duration, index) => [index * 100, index * 100 + duration])
    vi.spyOn(performance, 'now').mockImplementation(() => readings.shift() ?? 0)
    for (let index = 0; index < durations.length; index += 1) startTimer('url')()

    expect(TIMING_SAMPLE_LIMIT).toBe(100)
    expect(getTimingStats('url')).toEqual({ count: 100, min: 3, median: 52.5, max: 102 })
    expect(getAllTimingStats()).toEqual({ url: { count: 100, min: 3, median: 52.5, max: 102 } })
  })

  it('returns null for labels without samples and can clear one label', () => {
    const readings = [1, 3, 4, 8]
    vi.spyOn(performance, 'now').mockImplementation(() => readings.shift() ?? 8)
    startTimer('url')()
    startTimer('page')()
    expect(getTimingStats('missing')).toBeNull()
    clearTimingStats('url')
    expect(getTimingStats('url')).toBeNull()
    expect(getTimingStats('page')).toMatchObject({ min: 4, max: 4 })
  })
})
