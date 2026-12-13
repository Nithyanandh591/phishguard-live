import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { BloomFilter, buildBloom, loadBlocklist, parseBloom } from './bloom'

const demoPath = fileURLToPath(new URL('../../public/data/blocklist.bin', import.meta.url))

describe('Bloom blocklist', () => {
  it('round trips the version 1 file format and finds inserted hosts', () => {
    const hosts = ['secure-demobank-login.xyz', 'paypal.com.account-update.example-secure.top']
    const bytes = buildBloom(hosts)
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('PGBF')

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const parsed = parseBloom(bytes)
    expect(view.getUint16(6, true)).toBe(0)
    expect(view.getUint32(8, true)).toBe(parsed.m)
    expect(view.getUint32(12, true)).toBe(2)
    expect(parsed).toMatchObject({ version: 1, n: 2 })
    expect(parsed.has(hosts[0] ?? '')).toBe(true)
    expect(parsed.has(hosts[1] ?? '')).toBe(true)
  })

  it('ships the small demo blocklist with the requested test host', () => {
    const bytes = readFileSync(demoPath)
    expect(bytes.byteLength).toBeLessThan(10 * 1024)
    expect(parseBloom(bytes).has('secure-demobank-login.xyz')).toBe(true)
  })

  it('keeps the false-positive rate near the contract target over 10,000 nonmembers', () => {
    const filter = parseBloom(buildBloom(['secure-demobank-login.xyz']))
    let falsePositives = 0
    const sampleCount = 10_000
    for (let index = 0; index < sampleCount; index += 1) {
      if (filter.has(`nonmember-${index}.example`)) falsePositives += 1
    }
    expect(falsePositives / sampleCount).toBeLessThan(0.002)
  })

  it('throws on corrupted headers and inconsistent bit-array lengths', () => {
    const valid = buildBloom(['example.com'])
    const badMagic = valid.slice()
    badMagic[0] = 0
    expect(() => parseBloom(badMagic)).toThrow(/magic/i)

    const badVersion = valid.slice()
    badVersion[4] = 2
    expect(() => parseBloom(badVersion)).toThrow(/version/i)

    expect(() => parseBloom(valid.subarray(0, valid.length - 1))).toThrow(/length/i)
    expect(() => parseBloom(new Uint8Array(8))).toThrow(/shorter than its header/i)
  })

  it('returns an empty filter and warns when the public blocklist is missing', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }))
    try {
      const filter = await loadBlocklist()
      expect(filter).toBeInstanceOf(BloomFilter)
      expect(filter.has('secure-demobank-login.xyz')).toBe(false)
      expect(warning).toHaveBeenCalledOnce()
    } finally {
      vi.unstubAllGlobals()
      warning.mockRestore()
    }
  })
})
