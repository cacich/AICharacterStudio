<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { escapeOwnedByOverlay } from '../composables/escape'
import WflDetail from '../components/workflows/WflDetail.vue'
import WflImport from '../components/workflows/WflImport.vue'
import WflLibrary from '../components/workflows/WflLibrary.vue'
import { motionMs, viewMorph, wait } from '../composables/motion'
import { goTo, resetSubBar, route, subBar, travel } from '../composables/subRoute'
import { useToast } from '../composables/useToast'
import { handoff } from '../data/handoff'
import { useWorkflowsStore, type WfGroup } from '../data/workflowsStore'
import { messages } from '../i18n'
import { text } from '../i18n/sections/workflows'

const m = messages
const t = text
const { groups, coverOf } = useWorkflowsStore()

/* ---------- 第三層路由：#/workflows（工作流庫）、#/workflows/<工作流識別>（詳情） ---------- */
const sub = computed(() => (route.parts[0] === 'workflows' ? route.parts.slice(1) : []))
const group = computed(() => (sub.value[0] ? (groups.value.find((g) => g.id === sub.value[0]) ?? null) : null))
const mode = computed(() => (group.value ? 'detail' : 'library'))

/* ---------- 工作流庫 ↔ 詳情：成品圖拼貼放大成頁首的主視覺，返回時縮回卡片 ---------- */
/** 正在做放大轉場的那個工作流 */
const morph = ref<string | null>(null)

/** 匯入面板：外框淡入、面板往下展開；收起只淡出 */
const importMs = computed(() => ({ enter: motionMs('slide'), leave: motionMs('base') }))

function navigate(parts: string[], morphId?: string, back = false) {
  const go = () => goTo('workflows', ...parts)
  if (!morphId) return go()
  viewMorph(go, { back, begin: () => (morph.value = morphId), end: () => (morph.value = null) })
}

/*
 * 詳情主視覺用顯示版（長寬不超過 4K 的 JPEG），第一次顯示仍要先解碼並上傳到 GPU。
 * 放在轉場中途做會掉格，所以指標移到卡片上或鍵盤聚焦時就先解碼，點開時最多再等一下。
 */
const DECODE_WAIT = 250
const DECODE_KEEP = 12
const decoding = new Map<string, { img: HTMLImageElement; done: Promise<void> }>()

function predecode(item: WfGroup) {
  const urls = coverOf(item).flatMap((shot) => { const url = shot.displayUrl ?? shot.originalUrl; return url ? [url] : [] })
  return Promise.all(urls.map((url) => {
    let entry = decoding.get(url)
    if (entry) decoding.delete(url)
    else {
      const img = new Image()
      img.src = url
      entry = { img, done: img.decode().catch(() => {}) }
    }
    // 保留最近用到的幾張，解碼結果才不會馬上被回收
    decoding.set(url, entry)
    if (decoding.size > DECODE_KEEP) decoding.delete(decoding.keys().next().value!)
    return entry.done
  }))
}

function prepareFrom(e: Event) {
  const id = (e.target as Element | null)?.closest?.('[data-wfl]')?.getAttribute('data-wfl')
  const item = id && mode.value === 'library' ? groups.value.find((g) => g.id === id) : undefined
  if (item) void predecode(item)
}

let opening = false
async function openGroup(item: WfGroup) {
  if (opening) return
  opening = true
  importing.value = false
  try {
    await Promise.race([predecode(item), wait(DECODE_WAIT)])
  } finally {
    opening = false
  }
  navigate([item.id], item.id)
}

const backToLibrary = () => navigate([], group.value?.id, true)

// 第三層改寫頂列：標題換成工作流名稱，返回鈕回工作流庫
watchEffect(() => {
  if (mode.value === 'library') return resetSubBar()
  subBar.title = group.value?.name ?? null
  subBar.backLabel = m.value.features.workflows.title
  subBar.back = backToLibrary
})

/* ---------- 匯入 ---------- */
const importing = ref(false)

function onImported(label: string) {
  importing.value = false
  notify(t.value.import.done(label))
}

/* ---------- 跨功能 ---------- */
function generateWith(label: string) {
  handoff.generateWorkflow = label
  travel(['generate'], subBar.title ?? m.value.features.workflows.title)
}

function showInReferences(fingerprint: string) {
  handoff.referencesWorkflow = fingerprint
  travel(['references'], subBar.title ?? m.value.features.workflows.title)
}

/* ---------- 回饋訊息 ---------- */
const { toast, notify } = useToast()

/* ---------- Esc：由內而外逐層收起，最後才回上一層 ---------- */
const detail = ref<InstanceType<typeof WflDetail>>()

function onKeydown(e: KeyboardEvent) {
  // 彈窗或展開的下拉選單會自己處理 Esc
  if (escapeOwnedByOverlay(e)) return
  if ((e.target as Element | null)?.closest?.('.output-viewer')) return
  if (e.key !== 'Escape') return
  if (document.querySelector('.shell.is-muted')) return
  if ((e.target as HTMLElement | null)?.closest?.('.fmenu.is-open')) return
  if (importing.value) importing.value = false
  else if (mode.value === 'detail') {
    if (!detail.value?.dismiss()) backToLibrary()
  }
  // 工作流庫沒有東西要收：不攔截，讓 App 回功能大廳
  else return
  e.stopImmediatePropagation()
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  resetSubBar()
})
</script>

<template>
  <!-- 頂列右側：匯入工作流（只在工作流庫顯示） -->
  <Teleport defer to="#sub-bar-tools">
    <button v-if="mode === 'library'" class="btn btn--solid" type="button" aria-haspopup="dialog" :aria-expanded="importing" @click="importing = !importing">
      <span>
        <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 1.5v8M3.500 6 7 9.500 10.500 6M2 12.500h10" /></svg>
        {{ t.import.open }}
      </span>
    </button>
  </Teleport>

  <div class="wfl reveal" style="--i: 2" @pointerover="prepareFrom" @focusin="prepareFrom">
    <!-- 第二層：工作流庫。進詳情時只是藏起來，回來時篩選與捲動位置都還在 -->
    <WflLibrary v-show="mode === 'library'" :morph="morph" :active="mode === 'library'" @open="openGroup" @import="importing = true" />

    <!-- 第三層：單一工作流（同名的版本在裡面切換） -->
    <WflDetail
      v-if="group"
      ref="detail"
      :key="group.id"
      :group="group"
      :morph="morph === group.id"
      @notify="notify"
      @generate="generateWith"
      @refs="showInReferences"
      @gone="goTo('workflows')"
    />

    <!-- 明確指定時間：分頁在背景時瀏覽器不會送出動畫結束事件 -->
    <Transition name="wfli" :duration="importMs">
      <WflImport v-if="importing && mode === 'library'" @close="importing = false" @done="onImported" />
    </Transition>

    <Transition name="rtoast">
      <p v-if="toast" class="rtoast" role="status"><span>{{ toast }}</span></p>
    </Transition>
  </div>
</template>

<style>
.wfl {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border-top: 1px solid var(--line);
}

/* 回饋訊息要蓋過匯入面板與確認視窗 */
.wfl > .rtoast {
  z-index: 13;
}

/* ---------- 工作流庫 ↔ 詳情 ---------- */

/* 成品圖拼貼：從卡片封面放大成頁首的主視覺；起步快、收尾慢（其餘畫面的淡入淡出在 style.css） */
::view-transition-group(wfl-cover) {
  animation-duration: var(--dur-move);
  animation-timing-function: var(--ease-out);
}

/* 兩邊的拼貼比例不同：各自填滿外框，很快地換成新的那一張 */
::view-transition-old(wfl-cover),
::view-transition-new(wfl-cover) {
  height: 100%;
  object-fit: cover;
  animation-duration: var(--dur-base);
}

/* 名稱：晚一拍跟上，維持文字比例、靠左對齊 */
::view-transition-group(wfl-name) {
  animation-duration: var(--dur-move);
  animation-delay: 50ms;
  animation-timing-function: var(--ease-out);
}

::view-transition-old(wfl-name),
::view-transition-new(wfl-name) {
  height: 100%;
  object-fit: contain;
  object-position: left center;
}

/* 返回：縮回卡片的動作收得快一點 */
html.vt-back::view-transition-group(wfl-cover),
html.vt-back::view-transition-group(wfl-name) {
  animation-duration: var(--dur-slide);
  animation-delay: 0ms;
}
</style>
