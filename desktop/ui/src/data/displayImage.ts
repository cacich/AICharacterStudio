import { externalUrl, imageUrl } from './production'

export function localImage(raw: string) {
  const url = new URL(raw, location.href)
  if (url.origin !== location.origin) return
  const name = url.searchParams.get('name')
  if (name && ['/api/artworks/image', '/api/artworks/thumb', '/api/artworks/display'].includes(url.pathname)) {
    return { src: externalUrl(name), payload: { ref: name } }
  }
  const id = /^\/files\/([^/]+)$/.exec(url.pathname)?.[1]
  const field = url.searchParams.get('field') || 'path'
  if (id && ['path', 'thumb', 'display', 'preview'].includes(field)) {
    const preview = field === 'preview'
    return { src: preview ? url.href : imageUrl(decodeURIComponent(id)), payload: { id: decodeURIComponent(id), preview } }
  }
}

export function displayedImage(el: Element) {
  if (el instanceof HTMLImageElement && el.currentSrc) return localImage(el.currentSrc)
  if (!el.hasAttribute('style')) return
  const bg = getComputedStyle(el).backgroundImage
  const url = /^url\("(.*)"\)$/.exec(bg)?.[1]
  return url ? localImage(url) : undefined
}


// Painted covers can sit beneath an empty card-navigation button.
export function imageAtPoint(x: number, y: number) {
  for (const layer of document.elementsFromPoint(x, y)) {
    if (displayedImage(layer)) return layer
    if (layer.matches('.wflv__t, .lcard__cover, .wflc__cover, .lcard, .wflc__face')) {
      for (const child of layer.querySelectorAll('img, [style*="url("]')) {
        const box = child.getBoundingClientRect()
        if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom && displayedImage(child)) return child
      }
    }
    if (layer.matches('dialog, [aria-modal="true"]')) break
  }
}
