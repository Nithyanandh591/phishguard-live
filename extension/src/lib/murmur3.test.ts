import { describe, expect, it } from 'vitest'
import { murmur3 } from './murmur3'

describe('MurmurHash3 x86 32-bit', () => {
  it('matches published seed-zero vectors and fixed seed vectors', () => {
    expect(murmur3('')).toBe(0x00000000)
    expect(murmur3('foo')).toBe(0xf6a5c420)
    expect(murmur3('hello')).toBe(0x248bfa47)
    expect(murmur3('foo', 1)).toBe(0x34be5f72)
    expect(murmur3('hello', 1)).toBe(0xbb4abcad)
  })

  it('hashes Unicode text as UTF-8 bytes', () => {
    expect(murmur3('\u00e9')).toBe(0x10110787)
    expect(murmur3('\u00e9', 1)).toBe(0xea1bc878)
  })
})
