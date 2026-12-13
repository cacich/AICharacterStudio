/** Same criteria as the final snapshot check in studio.py. A hash has at most 64 bits. */
export interface Signature {
  sha256?: string
  dhash?: string
  lineage?: string[]
  validation: boolean
}

function bitCount(bits: number) {
  bits -= (bits >>> 1) & 0x55555555
  bits = (bits & 0x33333333) + ((bits >>> 2) & 0x33333333)
  return (((bits + (bits >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24
}

function fingerprint(item: Signature) {
  const hex = item.dhash && /^[0-9a-f]{1,16}$/i.test(item.dhash) ? item.dhash.padStart(16, '0') : ''
  const high = parseInt(hex.slice(0, 8), 16)
  const low = parseInt(hex.slice(8), 16)
  const keys: (string | number)[] = []
  if (item.sha256) keys.push('s:' + item.sha256)
  for (const ancestor of item.lineage ?? []) keys.push('l:' + ancestor)
  // Six disjoint bands (11, 11, 10 bits in each half). At distance <= 5 at least one band
  // must still be identical. The upper bits of the key identify its band.
  if (hex) keys.push(
    low & 2047, (1 << 11) | ((low >>> 11) & 2047), (2 << 11) | (low >>> 22),
    (3 << 11) | (high & 2047), (4 << 11) | ((high >>> 11) & 2047), (5 << 11) | (high >>> 22),
  )
  return { item, high, low, keys }
}

/** Report every matching pair once. SHA and lineage still work when either dHash is absent. */
export function compareImages(items: Signature[], hit: (a: number, b: number, distance: number, blocked: boolean) => void) {
  const inputs = items.map(fingerprint)
  const buckets = new Map<string | number, number[]>()
  const seen = new Uint32Array(inputs.length)
  for (let j = 0; j < inputs.length; j++) {
    const b = inputs[j]
    for (const key of b.keys) {
      let candidates = buckets.get(key)
      if (!candidates) buckets.set(key, candidates = [])
      for (const i of candidates) {
        if (i === j || seen[i] === j) continue
        seen[i] = j
        const a = inputs[i]
        const distance = Number.isNaN(a.low) || Number.isNaN(b.low) ? Infinity :
          bitCount(a.low ^ b.low) + bitCount(a.high ^ b.high)
        // Exact digest and lineage buckets precede all numeric buckets.
        if (distance > 5 && typeof key === 'number') continue
        const identical = !!a.item.sha256 && a.item.sha256 === b.item.sha256
        hit(i, j, distance, identical || a.item.validation !== b.item.validation)
      }
      candidates.push(j)
    }
  }
}
