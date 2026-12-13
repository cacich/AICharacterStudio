// Node 24 runs the shared TS module directly. No workstation database or media required.
import assert from 'node:assert/strict'
import { compareImages } from '../src/shared/imageSimilarity.ts'

let seed = 20901
function random() {
  seed ^= seed << 13
  seed ^= seed >>> 17
  seed ^= seed << 5
  return seed >>> 0
}
const hex = () => random().toString(16).padStart(8, '0')
const images = Array.from({ length: 400 }, (_, i) => ({
  dhash: hex() + hex(), validation: i % 9 === 1, lineage: [String(i % 183)], sha256: String(i % 297),
}))
for (let i = 0; i < 64; i++) {
  const shift = BigInt(i)
  const a = (1n << shift) | (1n << ((shift + 17n) % 64n))
  const mask = BigInt.asUintN(64, (63n << shift) | (63n >> (64n - shift)))
  for (const sample of [a, a ^ mask, a ^ (mask ^ (1n << shift))]) {
    images.push({ dhash: sample.toString(16), validation: i % 2 === 0 })
  }
}
images.push(
  { sha256: '0', validation: false },
  { dhash: 'broken', validation: true, lineage: ['a', 'a', '2'] },
  { dhash: 'ffffffffffffffff', validation: true, lineage: ['a'] },
  { dhash: '0123456789ABCDef', validation: true },
)
function slow(input) {
  const result = []
  const hashes = input.map(x => /^[0-9a-f]{1,16}$/i.test(x.dhash) ? BigInt('0x' + x.dhash) : null)
  for (let j = 1; j < input.length; j++) for (let i = 0; i < j; i++) {
    const a = input[i], b = input[j]
    const d = hashes[i] === null || hashes[j] === null ? Infinity : (hashes[i] ^ hashes[j]).toString(2).replaceAll('0','').length
    const same = !!a.sha256 && a.sha256 === b.sha256
    if (same || d <= 5 || a.lineage?.some(key => b.lineage?.includes(key))) result.push([i, j, d, same || a.validation !== b.validation])
  }
  return result
}
const expected = slow(images)
const actual = []
compareImages(images, (...match) => actual.push(match))
assert.deepEqual(actual.sort((a,b) => a[1] - b[1] || a[0] - b[0]), expected)
const large = Array.from({ length: 5000 }, (_, i) => ({ dhash: hex() + hex(), lineage: [String(i)], validation: i % 10 === 0 }))
const start = performance.now()
let matches = 0
compareImages(large, () => matches++)
console.log('PASS', images.length, 'images,', expected.length, 'matches identical to full scan. 5000 distinct samples in',
  (performance.now() - start).toFixed(1), 'ms,', matches, 'matches.')
