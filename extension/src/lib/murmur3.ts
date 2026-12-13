const C1 = 0xcc9e2d51
const C2 = 0x1b873593

function rotateLeft(value: number, bits: number): number {
  return (value << bits) | (value >>> (32 - bits))
}

function mixKey(key: number): number {
  let mixed = Math.imul(key, C1)
  mixed = rotateLeft(mixed, 15)
  return Math.imul(mixed, C2) >>> 0
}

function fmix32(value: number): number {
  let mixed = value
  mixed ^= mixed >>> 16
  mixed = Math.imul(mixed, 0x85ebca6b)
  mixed ^= mixed >>> 13
  mixed = Math.imul(mixed, 0xc2b2ae35)
  mixed ^= mixed >>> 16
  return mixed >>> 0
}

/** MurmurHash3 x86 32-bit over UTF-8 bytes. The returned number is unsigned. */
export function murmur3(input: string, seed = 0): number {
  const bytes = new TextEncoder().encode(input)
  const blockEnd = bytes.length & ~3
  let hash = seed >>> 0

  for (let offset = 0; offset < blockEnd; offset += 4) {
    const key = (bytes[offset] ?? 0) |
      ((bytes[offset + 1] ?? 0) << 8) |
      ((bytes[offset + 2] ?? 0) << 16) |
      ((bytes[offset + 3] ?? 0) << 24)
    hash ^= mixKey(key)
    hash = (Math.imul(rotateLeft(hash, 13), 5) + 0xe6546b64) >>> 0
  }

  let tail = 0
  const remainingBytes = bytes.length & 3
  if (remainingBytes >= 3) tail ^= (bytes[blockEnd + 2] ?? 0) << 16
  if (remainingBytes >= 2) tail ^= (bytes[blockEnd + 1] ?? 0) << 8
  if (remainingBytes >= 1) {
    tail ^= bytes[blockEnd] ?? 0
    hash ^= mixKey(tail)
  }

  hash ^= bytes.length
  return fmix32(hash)
}
