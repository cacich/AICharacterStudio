<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import OutputViewer, { type ViewerImage } from './OutputViewer.vue'
import { displayedImage } from '../data/displayImage'
import { messages } from '../i18n'

const images = shallowRef<ViewerImage[]>([])
const current = ref('')
/** 提供清單的區塊（data-image-owner）；檢視器換圖時通知它跟著選取 */
let owner: Element | null = null
function readImage(el: Element) {
  const local = displayedImage(el)
  if (local) return local.src
  if (el instanceof HTMLImageElement && /^(blob:|data:image\/)/.test(el.currentSrc)) return el.currentSrc
}
function imageIn(el: Element) {
  if (readImage(el)) return el
  return Array.from(el.querySelectorAll('img, [style*="url("]')).find(readImage)
}
/** data-image-list：區塊自己給的完整清單（JSON：[{ src, name }]），用於畫面上只顯示一張大圖的地方 */
function listed(el: Element, src: string) {
  const raw = el.closest('[data-image-list]')?.getAttribute('data-image-list')
  if (!raw) return null
  try {
    const list = (JSON.parse(raw) as { src: string; name?: string }[]).map(x => ({ id: x.src, file: x.name || x.src, originalUrl: x.src, width: 0, height: 0 }))
    const own = new URL(src, location.href).pathname
    const hit = list.find(x => new URL(x.id, location.href).pathname === own)
    return hit ? { list, id: hit.id } : null
  } catch { return null }
}
function select(id: string) {
  current.value = id
  owner?.dispatchEvent(new CustomEvent('imagepreviewselect', { detail: id }))
}
function show(el: Element) {
  const src = readImage(el)
  if (!src) return
  owner = el.closest('[data-image-owner]')
  const given = listed(el, src)
  if (given) {
    images.value = given.list
    current.value = given.id
    return
  }
  const group = el.closest('[data-image-gallery]')
  const elements = group ? Array.from(group.querySelectorAll('[data-image-zoom]')).map(imageIn) : [el]
  const entries = new Map<string, ViewerImage>()
  for (const item of [...elements, el]) {
    const url = item && readImage(item)
    if (!item || !url) continue
    const name = item.getAttribute('alt') || item.closest('[title]')?.getAttribute('title') || new URL(url, location.href).searchParams.get('name') || messages.value.refs.actions.zoom
    entries.set(url, { id: url, file: name, originalUrl: url, width: 0, height: 0 })
  }
  images.value = [...entries.values()]
  current.value = src
}
function click(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || !(event.target instanceof Element)) return
  const target = event.target.closest('[data-image-zoom]')
  if (!target) return
  const image = imageIn(target)
  if (image) {
    event.stopPropagation()
    event.preventDefault()
    show(image)
  }
}
function reset() { current.value = ''; owner = null }
onMounted(() => {
  document.addEventListener('click', click, true)
  window.addEventListener('hashchange', reset)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', click, true)
  window.removeEventListener('hashchange', reset)
})
</script>

<template>
  <OutputViewer v-if="current" :id="current" :images="images" @select="select" @close="reset" />
</template>

<style>
[data-image-zoom] { cursor: zoom-in }
</style>
