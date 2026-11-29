<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount, ref, shallowRef } from 'vue'
import { desk, fail } from '../data/production'
import { localImage, imageAtPoint, displayedImage as source } from '../data/displayImage'
import { defineSection } from '../i18n/section'

const labels = defineSection({
  'zh-TW': { copy: '複製圖片', reveal: '開啟圖片位置' },
  'zh-CN': { copy: '复制图片', reveal: '打开图片位置' },
  en: { copy: 'Copy image', reveal: 'Show image in folder' },
  ja: { copy: '画像をコピー', reveal: '画像の保存場所を開く' },
})

const active = shallowRef<ReturnType<typeof localImage>>()
const host = shallowRef<HTMLElement>(document.body)
const menu = ref<HTMLElement>()
const pos = ref({ x: 0, y: 0 })
function close() {
  active.value = undefined
}

async function open(event: MouseEvent) {
  if (!(event.target instanceof Element)) return
  let item: ReturnType<typeof localImage>
  for (const el of event.composedPath()) {
    if (!(el instanceof Element)) continue
    item = source(el)
    if (!item && el instanceof HTMLButtonElement) {
      // Some thumbnail buttons put a non-interactive image beneath an overlay.
      for (const child of el.querySelectorAll('img, i[style]')) {
        const r = child.getBoundingClientRect()
        if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) {
          item = source(child)
          if (item) break
        }
      }
    }
    if (item) break
  }
  if (!item) {
    const el = imageAtPoint(event.clientX, event.clientY)
    if (el) item = source(el)
  }
  if (!item) { close(); return }
  event.preventDefault()
  host.value = event.target.closest('dialog[open]') ?? document.body
  active.value = item
  pos.value = { x: event.clientX, y: event.clientY }
  await nextTick()
  const panel = menu.value
  if (!panel) return
  panel.showPopover()
  pos.value = {
    x: Math.max(0, Math.min(event.clientX, innerWidth - panel.offsetWidth - 5)),
    y: Math.max(0, Math.min(event.clientY, innerHeight - panel.offsetHeight - 5)),
  }
  panel.querySelector('button')?.focus({ preventScroll: true })
}

async function png(src: string): Promise<Blob> {
  const res = await fetch(src)
  if (!res.ok) throw new Error(`讀取原圖失敗（HTTP ${res.status}）`)
  const blob = await res.blob()
  if (blob.type === 'image/png') return blob
  const bitmap = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('轉換圖片失敗')), 'image/png'))
  } finally { bitmap.close() }
}
async function action(copy: boolean) {
  const item = active.value
  if (!item) return
  close()
  try {
    if (copy) await navigator.clipboard.write([new ClipboardItem({ 'image/png': png(item.src) })])
    else await desk('revealImage', item.payload)
  } catch (error) { fail(error) }
}
function outside(event: PointerEvent) {
  if (!menu.value?.contains(event.target as Node)) close()
}
function onKey(event: KeyboardEvent) {
  if (!active.value) return
  if (event.key === 'Escape') {
    event.stopImmediatePropagation()
    event.preventDefault()
    close()
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const buttons = menu.value?.querySelectorAll('button')
    if (buttons?.length) buttons[document.activeElement === buttons[0] ? 1 : 0].focus()
  }
}
onMounted(() => {
  document.addEventListener('contextmenu', open, true)
  document.addEventListener('pointerdown', outside, true)
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('hashchange', close)
  window.addEventListener('blur', close)
})
onBeforeUnmount(() => {
  document.removeEventListener('contextmenu', open, true)
  document.removeEventListener('pointerdown', outside, true)
  window.removeEventListener('keydown', onKey, true)
  window.removeEventListener('hashchange', close)
  window.removeEventListener('blur', close)
})
</script>

<template>
  <Teleport :to="host">
    <div v-if="active" ref="menu" class="image-context" popover="manual" role="menu" :style="{ left: pos.x + 'px', top: pos.y + 'px' }">
      <button role="menuitem" type="button" @click="action(true)">{{ labels.copy }}</button>
      <button role="menuitem" type="button" @click="action(false)">{{ labels.reveal }}</button>
    </div>
  </Teleport>
</template>

<style scoped>
.image-context { position: fixed; inset: auto; margin: 0; padding: 4px; min-width: 150px; border: 1px solid var(--line-strong); color: var(--text); background: var(--card); box-shadow: var(--lift); }
.image-context button { display: block; width: 100%; padding: 7px 12px; text-align: start; }
.image-context button:hover, .image-context button:focus-visible { color: var(--on-accent); background: var(--accent); }
</style>
