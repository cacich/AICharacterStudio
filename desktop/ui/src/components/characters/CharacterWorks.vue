<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useAssetsStore, type OutputImage, type TrainAsset } from '../../data/assetsStore'
import type { Character } from '../../data/charactersStore'
import { recordsOf } from '../../data/production'
import { live } from '../../data/workstation'
import { text as t } from '../../i18n/sections/characters'
import { mockPicture } from '../refs/art'
import AssetThumbnail from '../assets/AssetThumbnail.vue'
import OutputViewer, { type ViewerImage } from '../OutputViewer.vue'
import { wallLayout, visibleRows } from '../refs/wallRows'

const props = defineProps<{ character: Character }>()
const emit = defineEmits<{ portrait: [image: OutputImage | TrainAsset]; import: [] }>()
const { state } = useAssetsStore()
const owned = computed(() => new Set(recordsOf('image').filter(r => r.character === props.character.id).map(r => r.id)))
const matches = (id: string, name: string) => live ? owned.value.has(id) : name === props.character.name
const outputs = computed(() => state.batches.flatMap(b => b.images.filter(i => matches(i.id, b.character))))
const assets = computed(() => state.assets.filter(a => matches(a.id, a.character)))
const wall = ref<HTMLElement>()
const wallWidth = ref(0)
// On narrow windows the entire file scrolls. On wide windows only the tab panel scrolls.
const positions = ref<Record<string, number>>({})
const viewport = ref(window.innerHeight)
const groups = computed(() => {
  const group = (key: string, title: string, items: (OutputImage | TrainAsset)[]) =>
    ({ key, title, count: items.length, ...wallLayout(items, wallWidth.value, 190) })
  const sections = [group('outputs', t.value.file.works, outputs.value)]
  if (!props.character.work) sections.push(group('assets', t.value.file.jumps.assets.label, assets.value))
  return sections
})
const shown = computed(() => groups.value.map(group => {
  const top = positions.value[group.key] ?? 0
  return { ...group, rows: visibleRows(group.rows, top, top + viewport.value) }
}))

function measure() {
  if (!wall.value) return
  viewport.value = window.innerHeight
  const offsets: Record<string, number> = {}
  for (const el of wall.value.querySelectorAll<HTMLElement>('.chrworks__grid')) {
    offsets[el.dataset.group!] = -el.getBoundingClientRect().top
  }
  positions.value = offsets
}
let observer: ResizeObserver
let hosts: HTMLElement[] = []
onMounted(() => {
  const el = wall.value!
  hosts = [el.closest<HTMLElement>('.chrf__scroll'), el.closest<HTMLElement>('.chrf')].filter((h): h is HTMLElement => !!h)
  observer = new ResizeObserver(() => {
    const host = hosts.find(h => h.scrollTop > 0 && h.scrollHeight - h.scrollTop - h.clientHeight < 2)
    if (wallWidth.value !== el.clientWidth) {
      wallWidth.value = el.clientWidth
      if (host) void nextTick(() => { host.scrollTop = host.scrollHeight })
    }
    measure()
  })
  observer.observe(el)
  for (const host of hosts) {
    host.addEventListener('scroll', measure, { passive: true })
    observer.observe(host)
  }
})
onBeforeUnmount(() => {
  observer.disconnect()
  for (const host of hosts) host.removeEventListener('scroll', measure)
})
watch(groups, measure, { flush: 'post' })
async function focusFirst() {
  const el = wall.value
  if (!el) return
  wallWidth.value = el.clientWidth
  el.scrollIntoView({ block: 'start' })
  measure()
  await nextTick()
  const target = el.querySelector<HTMLElement>('.chrworks__grid button') ?? el.querySelector<HTMLElement>('header button')
  target?.focus()
}

/* 放大檢視：和「我的產出」同一個全螢幕檢視器，左右切換同一區的圖 */
const groupKey = ref('outputs')
const id = ref('')
const viewer = ref<InstanceType<typeof OutputViewer>>()
const list = computed(() => groupKey.value === 'outputs' ? outputs.value : assets.value)
const selected = computed(() => list.value.find(i => i.id === id.value))
const viewerImages = computed<ViewerImage[]>(() => list.value.map(i => ({
  id: i.id, file: i.file, width: i.width, height: i.height,
  originalUrl: live ? undefined : mockPicture(i.hue, i.art, i.width, i.height),
})))
function open(key: string, imageId: string) {
  groupKey.value = key
  id.value = imageId
}
function dismiss() {
  if (!viewer.value) return false
  viewer.value.close()
  return true
}
function choose() {
  const image = selected.value
  if (image) viewer.value?.close(() => emit('portrait', image))
}
watch(selected, image => { if (!image) id.value = '' })
defineExpose({ dismiss, focusFirst })
</script>

<template>
  <div ref="wall" class="chrworks">
    <section v-for="group in shown" :key="group.key">
      <header class="chrf__h"><h3>{{ group.title }}</h3><em>{{ group.count }}</em>
        <button v-if="group.key === 'assets' && live && character.game" class="btn" type="button" @click="emit('import')"><span>{{ t.file.viewer.addPortrait }}</span></button>
      </header>
      <div v-if="group.count" class="chrworks__grid" :data-group="group.key" :style="{ height: group.height + 'px' }">
        <div v-for="line in group.rows" :key="line.cells[0].art.id" class="chrworks__row" :style="{ top: line.y + 'px', height: line.h + 'px', '--row-h': line.h + 'px' }">
          <button v-for="{ art: im, w } in line.cells" :key="im.id" :style="{ width: w + 'px' }" type="button" :aria-label="im.file" :title="im.file" @click="open(group.key, im.id)">
            <AssetThumbnail :image="im" />
          </button>
        </div>
      </div>
      <p v-else-if="group.key === 'outputs'">{{ t.file.emptyWorks }}</p>
    </section>
    <OutputViewer v-if="selected" ref="viewer" :images="viewerImages" :id="id" @select="id = $event" @close="id = ''">
      <template #actions>
        <button type="button" class="chrworks__portrait" @click="choose">{{ t.file.viewer.setPortrait }}</button>
      </template>
    </OutputViewer>
  </div>
</template>

<style>
#chr-area-works { overflow-anchor: none; scrollbar-gutter: stable }
.chrworks { display:grid; grid-template-columns:minmax(0,1fr); gap:28px; align-content:start }
.chrworks .chrf__h { align-items:center; margin-bottom:12px }
.chrworks .chrf__h button { margin-left:auto }
.chrworks p { color:var(--text-2) }
.chrworks__grid { position:relative; transition-property:none }
.chrworks__row, .chrworks__row button { transition-property: none }
.chrworks__row { position:absolute; left:0; right:0; display:flex; gap:6px; min-width:0 }
.chrworks__grid button { position:relative; flex:none; height:100%; padding:0; overflow:hidden; border:0; background:var(--card) }
/* 圖被斜切，外框線會被切掉；滑過時提亮，鍵盤聚焦時加一圈內陰影 */
.chrworks__grid button img,.chrworks__grid button i { transition:filter .2s, scale .35s var(--ease-out) }
.chrworks__grid button:hover :is(img,i) { filter:brightness(1.12); scale:1.03 }
.chrworks__grid button::after { content:''; position:absolute; inset:0; box-shadow:inset 0 0 0 3px var(--accent); opacity:0; pointer-events:none }
.chrworks__grid button:focus-visible { outline:0 }
.chrworks__grid button:focus-visible::after { opacity:1 }
.chrworks__grid button:focus-visible :is(img,i) { filter:brightness(1.12) }
.chrworks__grid img,.chrworks__grid i { display:block; width:100%; height:100%; object-fit:cover }
/* 在角色檔案裡，捲動區整塊斜切 10 度，圖格就是平行四邊形；圖反向擺正並加寬，蓋滿斜邊 */
.chrf__scroll .chrworks__grid :is(img,i) { width:calc(100% + var(--row-h) * 0.1763); margin-left:calc(var(--row-h) * -0.0882); transform:skewX(10deg) }
.chrworks__portrait { flex:none; padding:4px 12px; border:1px solid var(--accent); color:#fff; background:var(--accent) }
.chrworks__portrait:hover { filter:brightness(1.1) }
</style>
