import { murmur3 } from './murmur3'

const MAGIC = [0x50, 0x47, 0x42, 0x46] as const // ASCII PGBF
const HEADER_SIZE = 16
const FORMAT_VERSION = 1

export interface BloomOptions {
  falsePositiveRate?: number
}

function bytesOf(source: ArrayBuffer | Uint8Array): Uint8Array {
  return source instanceof Uint8Array ? source : new Uint8Array(source)
}

function positions(host: string, k: number, m: number): number[] {
  const h1 = murmur3(host, 0)
  const h2 = murmur3(host, 1)
  // The largest intermediate is below 2^40, so integer arithmetic remains exact in JS Number.
  return Array.from({ length: k }, (_, index) => (h1 + index * h2) % m)
}

function isPrime(value: number): boolean {
  if (value < 2) return false
  if (value % 2 === 0) return value === 2
  for (let divisor = 3; divisor * divisor <= value; divisor += 2) {
    if (value % divisor === 0) return false
  }
  return true
}

function nextPrime(value: number): number {
  let candidate = Math.max(2, Math.ceil(value))
  while (!isPrime(candidate)) candidate += 1
  return candidate
}

/** Parsed, read-only Bloom filter. `host` must already be canonicalized and www-stripped. */
export class BloomFilter {
  readonly version: number
  readonly k: number
  readonly m: number
  readonly n: number
  private readonly bits: Uint8Array

  constructor(version: number, k: number, m: number, n: number, bits: Uint8Array) {
    this.version = version
    this.k = k
    this.m = m
    this.n = n
    this.bits = bits
  }

  has(host: string): boolean {
    if (this.m === 0 || this.k === 0) return false
    return positions(host, this.k, this.m).every((position) => {
      const byte = this.bits[Math.floor(position / 8)] ?? 0
      // Bit index zero is the least-significant bit in each byte.
      return (byte & (1 << (position % 8))) !== 0
    })
  }

  static empty(): BloomFilter {
    return new BloomFilter(FORMAT_VERSION, 0, 0, 0, new Uint8Array())
  }
}

/** Parses the version 1 PGBF header and its exact-size little-endian bit array. */
export function parseBloom(source: ArrayBuffer | Uint8Array): BloomFilter {
  const bytes = bytesOf(source)
  if (bytes.byteLength < HEADER_SIZE) throw new Error('Bloom filter is shorter than its header')
  if (!MAGIC.every((byte, index) => bytes[index] === byte)) throw new Error('Invalid Bloom filter magic; expected PGBF')

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const version = view.getUint8(4)
  const k = view.getUint8(5)
  const reserved = view.getUint16(6, true)
  const m = view.getUint32(8, true)
  const n = view.getUint32(12, true)

  if (version !== FORMAT_VERSION) throw new Error(`Unsupported Bloom filter version: ${version}`)
  if (reserved !== 0) throw new Error('Bloom filter reserved field must be zero')
  if (k === 0 || m === 0) throw new Error('Bloom filter k and m must be greater than zero')

  const bitArrayLength = Math.ceil(m / 8)
  if (bytes.byteLength !== HEADER_SIZE + bitArrayLength) {
    throw new Error(`Invalid Bloom filter length: expected ${HEADER_SIZE + bitArrayLength} bytes, got ${bytes.byteLength}`)
  }

  return new BloomFilter(version, k, m, n, bytes.subarray(HEADER_SIZE))
}

/** Builds a version 1 filter for canonical, www-stripped host strings. */
export function buildBloom(hosts: Iterable<string>, options: BloomOptions = {}): Uint8Array {
  const uniqueHosts = [...new Set(hosts)]
  const falsePositiveRate = options.falsePositiveRate ?? 0.001
  if (!(falsePositiveRate > 0 && falsePositiveRate < 1)) {
    throw new RangeError('falsePositiveRate must be between zero and one')
  }
  if (uniqueHosts.length > 0xffffffff) throw new RangeError('Too many Bloom filter entries')

  const n = uniqueHosts.length
  const requestedBits = n === 0
    ? 8
    : Math.max(1024, (-n * Math.log(falsePositiveRate)) / (Math.LN2 * Math.LN2))
  if (requestedBits > 0xffffffff) throw new RangeError('Bloom filter dimensions exceed the file format limits')
  const m = n === 0 ? 8 : nextPrime(requestedBits)
  const k = n === 0 ? 1 : Math.min(0xff, Math.max(1, Math.round((m / n) * Math.LN2)))
  if (m > 0xffffffff || k > 0xff) throw new RangeError('Bloom filter dimensions exceed the file format limits')

  const bitArray = new Uint8Array(Math.ceil(m / 8))
  for (const host of uniqueHosts) {
    for (const position of positions(host, k, m)) {
      const byteIndex = Math.floor(position / 8)
      bitArray[byteIndex] = (bitArray[byteIndex] ?? 0) | (1 << (position % 8))
    }
  }

  const output = new Uint8Array(HEADER_SIZE + bitArray.byteLength)
  output.set(MAGIC, 0)
  const view = new DataView(output.buffer)
  view.setUint8(4, FORMAT_VERSION)
  view.setUint8(5, k)
  view.setUint16(6, 0, true)
  view.setUint32(8, m, true)
  view.setUint32(12, n, true)
  output.set(bitArray, HEADER_SIZE)
  return output
}

/** Fetches the extension's public/data/blocklist.bin, warning and failing open if absent. */
export async function loadBlocklist(): Promise<BloomFilter> {
  let response: Response
  try {
    response = await fetch('data/blocklist.bin')
  } catch (error) {
    console.warn('PhishGuard blocklist is unavailable; continuing with an empty blocklist.', error)
    return BloomFilter.empty()
  }

  if (!response.ok) {
    console.warn(`PhishGuard blocklist is unavailable (HTTP ${response.status}); continuing with an empty blocklist.`)
    return BloomFilter.empty()
  }
  return parseBloom(await response.arrayBuffer())
}
