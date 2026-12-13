<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import { outputMarks as marks, useAssetsStore, type OutputBatch, type OutputImage, type OutputState } from '../../data/assetsStore'
import { messages } from '../../i18n'
import AssetPreview from './AssetPreview.vue'
import MarkStatus from './MarkStatus.vue'
import { mockPicture } from '../refs/art'
import { live } from '../../data/workstation'
import { escapeOwnedByOverlay } from '../../composables/escape'
import { isReducedMotion } from '../../composables/useSettings'
import AssetThumbnail from './AssetThumbnail.vue'
import OutputViewer, { type ViewerImage } from '../OutputViewer.vue'

const props = defineProps<{ items: { image: OutputImage; batch: OutputBatch }[] }>()
const emit = defineEmits<{ close: []; show: [id: string] }>()

const m = messages
const { setState, toggleFavorite } = useAssetsStore()

const index = ref(0)
const current = computed(() => props.items[index.value])

/** 釘住一張當對照，之後換圖時會並排顯示 */
const pinnedId = ref<string | null>(null)
const pinned = computed(() => props.items.find((item) => item.image.id === pinnedId.value) ?? null)

const tally = computed(() => {
  const count = { new: 0, keep: 0, trash: 0 }
  for (const item of props.items) count[item.image.state]++
  return count
})
// 重新檢視已整理的作品時，不要讓完成提示一直蓋住圖片。
const finished = ref(false)
watch(() => tally.value.new, (count, previous) => {
  finished.value = previous > 0 && count === 0
})

// 跨頁刪圖或更新排序時維持目前的作品，刪到最後一張才退出。
watch(() => props.items, (items, before) => {
  if (!items.length) return emit('close')
  const id = before[index.value]?.image.id
  const at = items.findIndex(item => item.image.id === id)
  index.value = at < 0 ? Math.min(index.value, items.length - 1) : at
  if (!pinned.value) pinnedId.value = null
})

function go(delta: number) {
  if (props.items.length) index.value = Math.min(props.items.length - 1, Math.max(0, index.value + delta))
}

/** 標記後自動跳到下一張 */
function mark(state: OutputState) {
  if (!current.value) return
  setState(current.value.image, state)
  if (state !== 'new') go(1)
}

/* 放大檢視：可左右切換這次挑片的所有圖，切到哪張，挑片就停在哪張 */
const viewingId = ref('')
const viewerImages = computed<ViewerImage[]>(() => props.items.map(({ image }) => ({
  id: image.id, file: image.file, width: image.width, height: image.height,
  originalUrl: live ? undefined : mockPicture(image.hue, image.art, image.width, image.height),
})))
function viewAt(id: string) {
  viewingId.value = id
  const i = props.items.findIndex((item) => item.image.id === id)
  if (i >= 0 && id !== pinnedId.value) index.value = i
}

function showMark(id: string) {
  const at = props.items.findIndex(item => item.image.id === id)
  if (at < 0) emit('show', id)
  else index.value = at
}

function togglePin() {
  pinnedId.value = pinnedId.value ? null : (current.value?.image.id ?? null)
}

function onKeydown(e: KeyboardEvent) {
  if (escapeOwnedByOverlay(e)) return
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"], dialog[open]')) return
  if (document.querySelector('.shell.is-muted')) return
  const key = e.key.toLowerCase()
  if (key === 'arrowright' || key === 'd') go(1)
  else if (key === 'arrowleft' || key === 'a') go(-1)
  else if (key === 'w' || key === 'arrowup') mark('keep')
  else if (key === 's' || key === 'arrowdown' || key === 'delete') mark('trash')
  else if (key === 'x') mark('new')
  else if (key === 'f') current.value && toggleFavorite(current.value.image)
  else if (key === 'c') togglePin()
  else if (key === 'escape') emit('close')
  else return
  e.preventDefault()
  e.stopImmediatePropagation()
}

/* 底部縮圖列跟著目前這張捲動 */
const strip = ref<HTMLElement>()

// 圖片長寬比各異。用累計寬度定位可視區，拖動捲軸也能直接跳到未曾載入的圖。
const stripLeft = ref(0)
const stripWidth = ref(0)
const offsets = computed(() => {
  const x = [0]
  for (const item of props.items) {
    // 尺寸只隨圖片紀錄更換，不必逐張訂閱可變的標記。
    const image = toRaw(item.image)
    const ratio = image.width > 0 && image.height > 0 ? image.width / image.height : 1
    x.push(x[x.length - 1] + Math.round(58 * ratio * 64) / 64 + 4)
  }
  return x
})
function atX(x: number) {
  const steps = offsets.value
  let lo = 0, hi = steps.length - 1
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (steps[mid] > x) hi = mid - 1
    else lo = mid
  }
  return lo
}
const stripWindow = computed(() => {
  const total = props.items.length
  const first = atX(stripLeft.value - 400)
  const last = Math.min(total, atX(stripLeft.value + stripWidth.value + 400) + 1)
  const start = total <= 64 ? 0 : first
  const end = total <= 64 ? total : last
  const x = offsets.value
  return {
    before: x[start] - 4, after: x[total] - x[end] - 4,
    cells: props.items.slice(start, end).map((item, n) => ({
      item, i: n + start, load: n + start >= first && n + start < last,
    })),
  }
})
function onScroll() {
  if (strip.value) stripLeft.value = strip.value.scrollLeft
}
const observer = new ResizeObserver(() => {
  if (strip.value) stripWidth.value = strip.value.clientWidth
})
onBeforeUnmount(() => observer.disconnect())
watch(index, async (i, old) => {
  await nextTick()
  const host = strip.value, x = offsets.value
  if (!host || i >= props.items.length) return
  const left = (x[i] + x[i + 1] - 4 - host.clientWidth) / 2 + parseFloat(getComputedStyle(host).paddingLeft)
  const instant = isReducedMotion() || Math.abs(i - old) > 1
  host.scrollTo({ left, behavior: instant ? 'instant' : 'smooth' })
  onScroll()
})

onMounted(() => {
  if (!props.items.length) return emit('close')
  if (strip.value) {
    stripWidth.value = strip.value.clientWidth
    observer.observe(strip.value)
  }
  window.addEventListener('keydown', onKeydown, true)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown, true))
</script>

<!-- 挑片模式：一次看一張，鍵盤快速保留或淘汰 -->
<template>
  <div class="cm">
    <header class="cm__top">
      <div class="cm__info">
        <b>{{ current?.batch.character }}</b>
        <span>{{ current?.batch.prompt }}</span>
      </div>
      <p class="cm__tally">
        <span class="is-new">{{ m.assets.states.new }} <b>{{ tally.new }}</b></span>
        <span class="is-keep">{{ m.assets.states.keep }} <b>{{ tally.keep }}</b></span>
        <span class="is-trash">{{ m.assets.states.trash }} <b>{{ tally.trash }}</b></span>
      </p>
      <button class="btn" type="button" :class="{ 'btn--solid': pinnedId }" :aria-pressed="!!pinnedId" @click="togglePin">
        <span>{{ pinnedId ? m.assets.cull.unpin : m.assets.cull.pin }}</span>
      </button>
      <button class="btn btn--solid" type="button" @click="emit('close')"><span>{{ m.assets.cull.done }}</span></button>
    </header>

    <div class="cm__stage" :class="{ 'is-split': pinned }">
      <figure v-if="pinned" class="cm__shot is-pinned">
        <div class="cm__img is-zoomable" role="button" tabindex="0" :aria-label="pinned.image.file" @click="viewingId = pinned.image.id" @keydown.enter="viewingId = pinned.image.id" :class="`is-${pinned.image.state}`" :style="{ '--ar': pinned.image.width / pinned.image.height }">
          <AssetPreview :image="pinned.image" />
        </div>
        <figcaption>{{ m.assets.cull.pinned }} · {{ pinned.image.file }}</figcaption>
      </figure>

      <figure v-if="current" class="cm__shot">
        <div class="cm__img is-zoomable" role="button" tabindex="0" :aria-label="current.image.file" @click="viewingId = current.image.id" @keydown.enter="viewingId = current.image.id" :class="`is-${current.image.state}`" :style="{ '--ar': current.image.width / current.image.height }">
          <AssetPreview :image="current.image" :covered="!!viewingId" />
          <span v-if="current.image.state !== 'new'" class="cm__stamp">{{ m.assets.states[current.image.state] }}</span>
          <span v-if="current.image.favorite" class="cm__star">
            <svg viewBox="0 0 14 14" width="16" height="16" fill="currentColor"><path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" /></svg>
          </span>
        </div>
        <figcaption>
          <b>{{ index + 1 }} / {{ items.length }}</b>
          {{ current.image.file }} · {{ current.image.width }} × {{ current.image.height }} · seed {{ current.image.seed }}
        </figcaption>
      </figure>

      <p v-if="finished" class="cm__finished">
        <b>{{ m.assets.cull.finished }}</b>{{ m.assets.cull.finishedHint(tally.keep, tally.trash) }}
      </p>
    </div>

    <div class="cm__actions">
      <button class="cm__act is-trash" type="button" @click="mark('trash')">
        <kbd>S</kbd><kbd>↓</kbd>{{ m.assets.cull.keys.trash }}
      </button>
      <button class="cm__act is-keep" type="button" @click="mark('keep')">
        <kbd>W</kbd><kbd>↑</kbd>{{ m.assets.cull.keys.keep }}
      </button>
      <button class="cm__act" type="button" :class="{ 'is-fav': current?.image.favorite }" @click="current && toggleFavorite(current.image)">
        <kbd>F</kbd>{{ m.assets.cull.keys.fav }}
      </button>
      <p class="cm__keys">
        <span><kbd>A</kbd><kbd>←</kbd> / <kbd>D</kbd><kbd>→</kbd>{{ m.assets.cull.keys.nav }}</span>
        <span><kbd>X</kbd>{{ m.assets.cull.keys.undo }}</span>
        <span><kbd>C</kbd>{{ m.assets.cull.keys.pin }}</span>
      </p>
    </div>

    <div ref="strip" class="cm__strip" @scroll.passive="onScroll">
      <span v-if="stripWindow.before > 0" :style="{ flex: '0 0 ' + stripWindow.before + 'px' }" />
      <button
        v-for="{ item, i, load } in stripWindow.cells"
        :key="item.image.id"
        :data-image-id="item.image.id"
        :data-mark="marks.pending.has(item.image.id) ? 'saving' : marks.failed.has(item.image.id) ? 'failed' : undefined"
        v-memo="[item.image, item.image.state, i, i === index, item.image.id === pinnedId, load, marks.pending.has(item.image.id), marks.failed.has(item.image.id)]"
        type="button"
        :class="[`is-${item.image.state}`, { 'is-on': i === index, 'is-pin': item.image.id === pinnedId }]"
        :style="{ '--ar': item.image.width / item.image.height }"
        :aria-label="item.image.file"
        :aria-current="i === index"
        @click="index = i"
      >
        <AssetThumbnail v-if="i === index || load" :image="item.image" />
      </button>
      <span v-if="stripWindow.after > 0" :style="{ flex: '0 0 ' + stripWindow.after + 'px' }" />
    </div>
    <MarkStatus @show="showMark" />
    <OutputViewer v-if="viewingId" :images="viewerImages" :id="viewingId" @select="viewAt" @close="viewingId = ''" />
  </div>
</template>

<style>
.cm__img.is-zoomable { cursor: zoom-in }
.cm {
  position: absolute;
  inset: 0;
  z-index: 8;
  display: flex;
  flex-direction: column;
  background: var(--bg);
  animation: cm-in 0.32s var(--ease-out);
}

@keyframes cm-in {
  from {
    opacity: 0;
    scale: 0.985;
  }
}

.cm__top {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px 18px;
  padding: 10px var(--gutter);
  border-bottom: 1px solid var(--line);
  background: var(--card);
}

.cm__info {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.cm__info b {
  font-size: 15px;
  font-weight: 900;
}

.cm__info span {
  overflow: hidden;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-3);
}

.cm__tally {
  display: flex;
  gap: 14px;
  font-size: 12.5px;
  white-space: nowrap;
  color: var(--text-2);
}

.cm__tally b {
  margin-left: 2px;
  font-family: var(--font-display);
  font-size: 19px;
  font-variant-numeric: tabular-nums;
  color: var(--text);
}

.cm__tally .is-keep b {
  color: var(--ok);
}

.cm__tally .is-trash b {
  color: var(--bad);
}

/* ---------- 大圖 ---------- */
.cm__stage {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: 14px;
  padding: 16px var(--gutter) 6px;
}

.cm__stage.is-split {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
}

.cm__shot {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-height: 0;
  margin: 0;
  /* 讓圖片依這一格的寬高決定大小 */
  container-type: size;
}

.cm__img {
  position: relative;
  flex: none;
  width: min(100cqw, calc((100cqh - 30px) * var(--ar)));
  aspect-ratio: var(--ar);
  overflow: hidden;
  outline: 0 solid transparent;
  box-shadow: var(--lift);
  transition: outline-color 0.15s;
}

.cm__img i {
  position: absolute;
  inset: 0;
  transition: filter 0.2s;
}

.cm__img.is-keep {
  outline: 4px solid var(--ok);
}

.cm__img.is-trash {
  outline: 4px solid var(--bad);
}

.cm__img.is-trash i {
  filter: grayscale(0.85) brightness(0.6);
}

.cm__shot.is-pinned .cm__img {
  box-shadow: none;
}

.cm__stamp {
  position: absolute;
  top: 16px;
  left: -4px;
  padding: 3px 18px 3px 20px;
  font-size: 15px;
  font-weight: 900;
  color: #fff;
  background: var(--ok);
  transform: skewX(-10deg);
}

.cm__img.is-trash .cm__stamp {
  background: var(--bad);
}

.cm__star {
  position: absolute;
  top: 14px;
  right: 14px;
  color: #ffd257;
  filter: drop-shadow(0 1px 3px rgba(0, 0, 0, 0.6));
}

.cm__shot figcaption {
  flex: none;
  height: 30px;
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 12.5px;
  line-height: 30px;
  letter-spacing: 0.03em;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}

.cm__shot figcaption b {
  margin-right: 10px;
  font-size: 15px;
  color: var(--text);
}

.cm__finished {
  position: absolute;
  top: 26px;
  left: 50%;
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding: 7px 20px;
  font-size: 13px;
  white-space: nowrap;
  color: var(--on-accent);
  background: var(--accent);
  box-shadow: var(--lift);
  translate: -50% 0;
}

.cm__finished b {
  font-size: 15px;
}

/* ---------- 動作與快捷鍵 ---------- */
.cm__actions {
  flex: none;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 6px var(--gutter) 10px;
}

.cm kbd {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 5px;
  border: 1px solid currentColor;
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 700;
  opacity: 0.8;
}

.cm__act {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 42px;
  padding: 0 22px 0 14px;
  border: 1px solid var(--line-strong);
  font-size: 15px;
  font-weight: 700;
  color: var(--text);
  background: var(--card);
  transform: skewX(-10deg);
  transition:
    background-color 0.15s,
    border-color 0.15s,
    color 0.15s;
}

.cm__act.is-keep {
  border-color: var(--ok);
  color: var(--ok);
}

.cm__act.is-keep:hover {
  background: var(--ok);
  color: #fff;
}

.cm__act.is-trash {
  border-color: var(--bad);
  color: var(--bad);
}

.cm__act.is-trash:hover {
  background: var(--bad);
  color: #fff;
}

.cm__act.is-fav {
  border-color: #d9a400;
  color: #d9a400;
}

.cm__keys {
  display: flex;
  gap: 16px;
  margin-left: 18px;
  font-size: 12px;
  color: var(--text-3);
}

.cm__keys span {
  display: flex;
  align-items: center;
  gap: 5px;
}

/* ---------- 底部縮圖列 ---------- */
.cm__strip {
  overflow-anchor: none;
  flex: none;
  display: flex;
  gap: 4px;
  padding: 8px var(--gutter) 12px;
  overflow-x: auto;
  border-top: 1px solid var(--line);
  background: var(--card);
}

.cm__strip button {
  position: relative;
  flex: none;
  width: calc(58px * var(--ar));
  height: 58px;
  overflow: hidden;
  border-bottom: 4px solid var(--line-strong);
  opacity: 0.6;
  transition:
    opacity 0.15s,
    translate 0.2s var(--ease-out);
}

.cm__strip i, .cm__strip img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cm__strip button.is-keep {
  border-bottom-color: var(--ok);
}

.cm__strip button.is-trash {
  border-bottom-color: var(--bad);
}

.cm__strip button.is-trash :is(i, img) {
  filter: grayscale(0.85) brightness(0.55);
}

.cm__strip button:hover,
.cm__strip button.is-on {
  opacity: 1;
}

.cm__strip button.is-on {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
  translate: 0 -3px;
}

.cm__strip button.is-pin::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 8px;
  height: 8px;
  background: var(--accent);
  transform: skewX(-10deg);
}

@media (max-width: 900px) {
  .cm__keys,
  .cm__tally .is-new {
    display: none;
  }
}
</style>
