import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const outputPath = fileURLToPath(new URL('../extension/public/data/blocklist.bin', import.meta.url))
const hosts = [
  'secure-demobank-login.xyz',
  'paypal.com.account-update.example-secure.top',
  'hdfc-bank-rewards.click',
]

function murmur3(bytes, seed) {
  const rotateLeft = (value, count) => (value << count) | (value >>> (32 - count))
  const multiply = Math.imul
  let hash = seed >>> 0
  const blockEnd = bytes.length & ~3

  for (let offset = 0; offset < blockEnd; offset += 4) {
    let key = bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)
    key = multiply(key, 0xcc9e2d51)
    key = rotateLeft(key, 15)
    key = multiply(key, 0x1b873593)
    hash ^= key
    hash = (multiply(rotateLeft(hash, 13), 5) + 0xe6546b64) >>> 0
  }

  let tail = 0
  switch (bytes.length & 3) {
    case 3: tail ^= bytes[blockEnd + 2] << 16
    case 2: tail ^= bytes[blockEnd + 1] << 8
    case 1:
      tail ^= bytes[blockEnd]
      tail = multiply(tail, 0xcc9e2d51)
      tail = rotateLeft(tail, 15)
      tail = multiply(tail, 0x1b873593)
      hash ^= tail
  }

  hash ^= bytes.length
  hash ^= hash >>> 16
  hash = multiply(hash, 0x85ebca6b)
  hash ^= hash >>> 13
  hash = multiply(hash, 0xc2b2ae35)
  hash ^= hash >>> 16
  return hash >>> 0
}

function makeBloom(entries, falsePositiveRate = 0.001) {
  const uniqueEntries = [...new Set(entries)]
  const count = uniqueEntries.length
  const isPrime = (value) => {
    if (value < 2) return false
    if (value % 2 === 0) return value === 2
    for (let divisor = 3; divisor * divisor <= value; divisor += 2) {
      if (value % divisor === 0) return false
    }
    return true
  }
  let bitCount = count === 0
    ? 8
    : Math.max(1024, Math.ceil((-count * Math.log(falsePositiveRate)) / (Math.LN2 ** 2)))
  while (!isPrime(bitCount)) bitCount += 1
  const hashCount = count === 0 ? 1 : Math.min(0xff, Math.max(1, Math.round((bitCount / count) * Math.LN2)))
  const bits = new Uint8Array(Math.ceil(bitCount / 8))

  for (const entry of uniqueEntries) {
    const input = new TextEncoder().encode(entry)
    const h1 = murmur3(input, 0)
    const h2 = murmur3(input, 1)
    for (let index = 0; index < hashCount; index += 1) {
      const bit = (h1 + index * h2) % bitCount
      bits[Math.floor(bit / 8)] |= 1 << (bit % 8)
    }
  }

  const output = new Uint8Array(16 + bits.length)
  output.set([0x50, 0x47, 0x42, 0x46], 0) // PGBF
  const view = new DataView(output.buffer)
  view.setUint8(4, 1)
  view.setUint8(5, hashCount)
  view.setUint16(6, 0, true)
  view.setUint32(8, bitCount, true)
  view.setUint32(12, count, true)
  output.set(bits, 16)
  return output
}

await mkdir(new URL('../extension/public/data/', import.meta.url), { recursive: true })
const bloom = makeBloom(hosts)
if (bloom.byteLength >= 10 * 1024) throw new Error(`Demo Bloom filter is too large: ${bloom.byteLength} bytes`)
await writeFile(outputPath, bloom)
console.log(`Wrote ${bloom.byteLength}-byte demo blocklist to ${outputPath}`)
