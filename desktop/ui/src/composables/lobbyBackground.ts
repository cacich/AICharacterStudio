import { computed, onScopeDispose, reactive, ref, shallowRef, watch, watchEffect } from 'vue'

export type BackgroundMode = 'default' | 'single' | 'slides'
export type Position = 'top' | 'center' | 'bottom'
export interface BackgroundImage { id: string; name: string; position: Position }
interface Album {
  mode: BackgroundMode
  tinted: boolean
  frosted: boolean
  tintRatio: number
  frostTransparency: number
  single: BackgroundImage | null
  slides: BackgroundImage[]
  fade: number
  seconds: number
  shuffle: boolean
  revision: number
}
const defaults: Album = {
  mode: 'default', tinted: true, frosted: true, tintRatio: 45, frostTransparency: 40,
  single: null, slides: [], fade: 30, seconds: 30, shuffle: false, revision: 0,
}
type StoredAlbum = Partial<Album> & { material?: 'tinted' | 'frosted' }
function restoreAlbum(stored: StoredAlbum = {}): Album {
  const { material, ...fields } = stored
  return { ...structuredClone(defaults), frosted: material === undefined ? defaults.frosted : material === 'frosted', ...fields }
}
export const album = shallowRef(defaults)
export type BackgroundRange = 'tintRatio' | 'frostTransparency' | 'fade'
export const rangePreview = reactive<Partial<Record<BackgroundRange, number>>>({})
export const levels = computed(() => ({
  tintRatio: rangePreview.tintRatio ?? album.value.tintRatio,
  frostTransparency: rangePreview.frostTransparency ?? album.value.frostTransparency,
  fade: rangePreview.fade ?? album.value.fade,
}))
export const backgroundError = ref<'read' | 'write' | 'invalid' | null>(null)
export const images = computed(() => {
  const { mode, single, slides } = album.value
  if (mode === 'slides') return slides
  return mode === 'single' && single ? [single] : []
})
export const selectedId = ref('')
export const currentImage = computed(() => images.value.find(image => image.id === selectedId.value) ?? images.value[0])
export const trial = ref(false)
const channel = new BroadcastChannel('studio-lobby-background')
let connection: Promise<IDBDatabase> | undefined
const tints = new Map<string, string>()

function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('studio-lobby-background', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('settings')
        request.result.createObjectStore('images')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    }).catch(error => { connection = undefined; throw error })
  }
  return connection
}

function read<T>(store: IDBObjectStore, key: string): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const request = store.get(key)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function accept(next: Album) {
  if (next.revision < album.value.revision) return
  album.value = next
  const retained = new Set([next.single?.id, ...next.slides.map(image => image.id)])
  for (const id of tints.keys()) if (!retained.has(id)) tints.delete(id)
}
async function refresh() {
  try {
    const db = await database()
    accept(restoreAlbum(await read<StoredAlbum>(db.transaction('settings').objectStore('settings'), 'album')))
  } catch { backgroundError.value = 'read' }
}
channel.onmessage = refresh
void refresh()

// Read the latest album inside the write transaction so two open tabs can both edit it.
async function edit(change: (next: Album, blobs: IDBObjectStore) => void) {
  try {
    const db = await database()
    const next = await new Promise<Album>((resolve, reject) => {
      const tx = db.transaction(['settings', 'images'], 'readwrite')
      const settings = tx.objectStore('settings')
      const request = settings.get('album')
      let updated: Album
      request.onsuccess = () => {
        updated = restoreAlbum(request.result)
        change(updated, tx.objectStore('images'))
        updated.revision++
        settings.put(updated, 'album')
      }
      tx.oncomplete = () => resolve(updated)
      tx.onabort = () => reject(tx.error)
    })
    accept(next)
    channel.postMessage(next.revision)
    backgroundError.value = null
    return true
  } catch { backgroundError.value = 'write'; return false }
}

export function configure(patch: Partial<Pick<Album, 'mode' | 'tinted' | 'frosted' | BackgroundRange | 'seconds' | 'shuffle'>>) {
  return edit(next => Object.assign(next, patch))
}
export function resetBackground() {
  trial.value = false
  return configure({ mode: 'default', tinted: defaults.tinted, frosted: defaults.frosted, tintRatio: defaults.tintRatio,
    frostTransparency: defaults.frostTransparency, fade: defaults.fade, seconds: defaults.seconds, shuffle: false })
}
export async function addImages(files: File[], mode: 'single' | 'slides') {
  if (!files.length) return false
  const entries: BackgroundImage[] = []
  const copies: Blob[] = []
  // Decode before committing so a damaged file cannot replace a working background.
  try {
    for (const file of files) {
      const copy = new Blob([await file.arrayBuffer()], { type: file.type })
      const bitmap = await createImageBitmap(copy)
      bitmap.close()
      copies.push(copy)
      entries.push({ id: crypto.randomUUID(), name: file.name, position: 'center' })
    }
  } catch { backgroundError.value = 'invalid'; return false }
  const saved = await edit((next, blobs) => {
    if (mode === 'single' && next.single) blobs.delete(next.single.id)
    entries.forEach((entry, i) => blobs.put(copies[i], entry.id))
    if (mode === 'single') next.single = entries[0]
    else next.slides.push(...entries)
  })
  if (saved && album.value.mode === mode) selectedId.value = entries[0].id
  return saved
}
export function removeImage(id: string) {
  return edit((next, blobs) => {
    if (next.single?.id === id) next.single = null
    next.slides = next.slides.filter(image => image.id !== id)
    blobs.delete(id)
  })
}
export function moveImage(id: string, step: number) {
  return edit(({ slides }) => {
    const i = slides.findIndex(image => image.id === id)
    const to = i + step
    if (i >= 0 && to >= 0 && to < slides.length) slides.splice(to, 0, slides.splice(i, 1)[0])
  })
}
export function setPosition(id: string, position: Position) {
  return edit(next => {
    const image = next.single?.id === id ? next.single : next.slides.find(entry => entry.id === id)
    if (image) image.position = position
  })
}

export function nextSlide() {
  const list = images.value
  if (list.length < 2) return
  const i = list.findIndex(image => image.id === currentImage.value?.id)
  const step = album.value.shuffle ? 1 + Math.floor(Math.random() * (list.length - 1)) : 1
  selectedId.value = list[(i + step) % list.length].id
}
export function useSlideTimer(lobbyActive: () => boolean) {
  const visible = ref(!document.hidden)
  const visibility = () => { visible.value = !document.hidden }
  document.addEventListener('visibilitychange', visibility)
  onScopeDispose(() => document.removeEventListener('visibilitychange', visibility))
  watchEffect(onCleanup => {
    if (album.value.mode !== 'slides' || images.value.length < 2 || !visible.value || !(lobbyActive() || trial.value)) return
    const timer = window.setInterval(nextSlide, album.value.seconds * 1000)
    onCleanup(() => window.clearInterval(timer))
  })
}

// Group related hues before averaging so opposing colours cannot cancel each other.
function wallpaperTint(id: string, img: HTMLImageElement) {
  const cached = tints.get(id)
  if (cached) return cached
  let tint = 'var(--card)'
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const bucket = () => ({ rgb: [0, 0, 0], weight: 0 })
    const hues = Array.from({ length: 12 }, bucket)
    const all = bucket()
    function accumulate(group: ReturnType<typeof bucket>, offset: number, weight: number) {
      group.weight += weight
      for (let c = 0; c < 3; c++) group.rgb[c] += data[offset + c] * weight
    }
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2], alpha = data[i + 3]
      if (!alpha) continue
      accumulate(all, i, alpha)
      const chroma = Math.max(r, g, b) - Math.min(r, g, b)
      if (chroma < 18) continue
      const angle = Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b)
      const bin = (Math.round(angle * 6 / Math.PI) + 12) % 12
      accumulate(hues[bin], i, alpha * chroma / 255)
    }
    const strongest = hues.reduce((best, hue) => hue.weight > best.weight ? hue : best)
    const chosen = strongest.weight > all.weight * 0.025 ? strongest : all
    if (chosen.weight) tint = `rgb(${chosen.rgb.map(total => Math.round(total / chosen.weight)).join(' ')})`
  }
  tints.set(id, tint)
  return tint
}

// Only mounted thumbnails and the current wallpaper hold an object URL.
export function useBackgroundUrl(id: () => string | undefined, onTint?: (tint: string) => void) {
  const url = ref('')
  watch(id, async (key, _, onCleanup) => {
    let active = true
    let source = ''
    onCleanup(() => { active = false; if (source) URL.revokeObjectURL(source) })
    function clear() { url.value = ''; onTint?.('') }
    if (!key) { clear(); return }
    try {
      const db = await database()
      const blob = await read<Blob>(db.transaction('images').objectStore('images'), key)
      if (!active) return
      if (!blob) { clear(); return }
      source = URL.createObjectURL(blob)
      const img = new Image()
      img.src = source
      await img.decode()
      if (active) {
        url.value = source
        if (onTint) {
          let tint = 'var(--card)'
          // A canvas read may be unavailable even though the wallpaper decoded.
          try { tint = wallpaperTint(key, img) } catch { /* keep the theme surface */ }
          onTint(tint)
        }
      }
    } catch { if (active) { clear(); backgroundError.value = 'read' } }
  }, { immediate: true })
  return url
}
