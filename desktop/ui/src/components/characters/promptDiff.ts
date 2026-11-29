import { splitTags } from '../../data/tags'
/**
 * 試產對照的修改建議：和表單目前的內容比，標出實際改了哪裡。
 * 提示詞（逗號分隔的標籤）比較標籤的增減；描述文字逐字比對，只顯示改動附近的文字。
 */

export interface TagDiff {
  added: string[]
  removed: string[]
  kept: number
}

export interface DiffPart {
  kind: 'same' | 'add' | 'del' | 'skip'
  text: string
}

const norm = (tag: string) => tag.toLowerCase().replace(/\s+/g, ' ')

export function tagDiff(before: string, after: string): TagDiff {
  const old = splitTags(before)
  const next = splitTags(after)
  const oldSet = new Set(old.map(norm))
  const nextSet = new Set(next.map(norm))
  return {
    added: next.filter((tag) => !oldSet.has(norm(tag))),
    removed: old.filter((tag) => !nextSet.has(norm(tag))),
    kept: next.filter((tag) => oldSet.has(norm(tag))).length,
  }
}

/** 英文以單字為單位，中日文與標點以單一字元為單位 */
const tokens = (text: string) => text.match(/[A-Za-z0-9'’-]+|\s+|[\s\S]/gu) ?? []

/** 最長共同子序列；太長時整段視為替換，避免卡住畫面 */
export function textDiff(before: string, after: string, context = 28): DiffPart[] {
  const a = tokens(before)
  const b = tokens(after)
  const parts: DiffPart[] = []
  const push = (kind: DiffPart['kind'], text: string) => {
    const last = parts[parts.length - 1]
    if (last && last.kind === kind) last.text += text
    else parts.push({ kind, text })
  }
  if (a.length * b.length > 600_000) {
    if (before) push('del', before)
    if (after) push('add', after)
    return parts
  }
  const n = a.length
  const m = b.length
  const lcs = new Uint16Array((n + 1) * (m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * (m + 1) + j] = a[i] === b[j] ? lcs[(i + 1) * (m + 1) + j + 1] + 1 : Math.max(lcs[(i + 1) * (m + 1) + j], lcs[i * (m + 1) + j + 1])
    }
  }
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push('same', a[i])
      i++
      j++
    } else if (lcs[(i + 1) * (m + 1) + j] >= lcs[i * (m + 1) + j + 1]) push('del', a[i++])
    else push('add', b[j++])
  }
  while (i < n) push('del', a[i++])
  while (j < m) push('add', b[j++])
  // 沒改到的長段落只留頭尾，讓改動一眼可見
  return parts.flatMap((part, k) => {
    if (part.kind !== 'same' || part.text.length <= context * 2 + 6) return [part]
    const head = k === 0 ? '' : part.text.slice(0, context)
    const tail = k === parts.length - 1 ? '' : part.text.slice(-context)
    return [
      ...(head ? [{ kind: 'same' as const, text: head }] : []),
      { kind: 'skip' as const, text: '…' },
      ...(tail ? [{ kind: 'same' as const, text: tail }] : []),
    ]
  })
}

/** 兩段文字是否只差空白與大小寫 */
export const sameText = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase()
