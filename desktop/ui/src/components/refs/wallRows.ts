export function wallRows<T extends { width: number; height: number }>(arts: T[], width: number, rowHeight: number) {
  const rows: { h: number; cells: { art: T; w: number }[] }[] = []
  if (!width) return rows
  let current: { art: T; ratio: number }[] = []
  let sum = 0
  const flush = (h: number) => {
    rows.push({ h, cells: current.map(({ art, ratio }) => ({ art, w: ratio * h })) })
    current = []
    sum = 0
  }
  for (const art of arts) {
    // 太細長的圖限制一下比例，避免單張佔掉整列或細到看不見
    const ratio = Math.min(2.4, Math.max(0.5, art.width / art.height))
    current.push({ art, ratio })
    sum += ratio
    const gaps = 6 * (current.length - 1)
    if (sum * rowHeight + gaps >= width) flush((width - gaps) / sum)
  }
  // 最後一列不拉伸
  if (current.length) flush(rowHeight)
  return rows
}

/** Keep a common coordinate system for the reference and character galleries. */
export function wallLayout<T extends { width: number; height: number }>(arts: T[], width: number, rowHeight: number) {
  const gap = 6
  let y = 0
  const rows = wallRows(arts, width, rowHeight).map(row => {
    let x = 0
    const cells = row.cells.map(({ art, w }) => {
      const cell = { art, x, w }
      x += w + gap
      return cell
    })
    const placed = { y, h: row.h, cells }
    y += row.h + gap
    return placed
  })
  return { rows, height: Math.max(0, y - gap) }
}

export function visibleRows<T extends { y: number; h: number }>(rows: T[], top: number, bottom: number) {
  const margin = 600
  let first = 0, hi = rows.length
  while (first < hi) {
    const mid = (first + hi) >>> 1
    if (rows[mid].y + rows[mid].h <= top - margin) first = mid + 1
    else hi = mid
  }
  let end = first
  while (end < rows.length && rows[end].y < bottom + margin) end++
  return rows.slice(first, end)
}

