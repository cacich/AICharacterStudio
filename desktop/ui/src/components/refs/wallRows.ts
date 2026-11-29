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

