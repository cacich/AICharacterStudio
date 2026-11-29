<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { escapeOwnedByOverlay } from '../composables/escape'
import LoraDetail from '../components/lora/LoraDetail.vue'
import LoraLibrary from '../components/lora/LoraLibrary.vue'
import TrainBench from '../components/lora/TrainBench.vue'
import { viewMorph } from '../composables/motion'
import { goTo, resetSubBar, route, subBar } from '../composables/subRoute'
import { handoff } from '../data/handoff'
import { useLorasStore, type Lora } from '../data/lorasStore'
import { messages } from '../i18n'

const m = messages
const { state } = useLorasStore()

/* ---------- 第三層路由：#/lora、#/lora/<id>、#/lora/train[/<id>] ---------- */
const sub = computed(() => (route.parts[0] === 'lora' ? route.parts.slice(1) : []))
const lora = computed(() => (sub.value[0] && sub.value[0] !== 'train' ? (state.loras.find((l) => l.id === sub.value[0]) ?? null) : null))
const mode = computed(() => (sub.value[0] === 'train' ? 'train' : lora.value ? 'detail' : 'library'))
/** 接續訓練的來源 */
const trainFrom = computed(() => (mode.value === 'train' && sub.value[1] ? (state.loras.find((l) => l.id === sub.value[1]) ?? null) : null))

/** 進出詳情頁時要做放大轉場的那張卡片 */
const morph = ref<string | null>(null)

function navigate(parts: string[], morphId?: string, back = false) {
  const go = () => goTo('lora', ...parts)
  if (!morphId) return go()
  // 封面從卡片放大成詳情頁的封面（回來時縮回卡片）
  viewMorph(go, { back, begin: () => (morph.value = morphId), end: () => (morph.value = null) })
}

const openLora = (item: Lora) => navigate([item.id], item.id)
const backToLibrary = () => navigate([], lora.value?.id, true)

// 第三層改寫頂列：標題換成名稱，返回鈕回 LoRA 一覽
watchEffect(() => {
  if (mode.value === 'library') return resetSubBar()
  subBar.title = mode.value === 'train' ? m.value.lora.trainPage.title : (lora.value?.name ?? null)
  subBar.backLabel = m.value.features.lora.title
  subBar.back = backToLibrary
})

/* ---------- 跨功能 ---------- */
function sendToGenerate(item: Lora) {
  handoff.generateLora = { name: item.name, weight: item.strength, clip: item.clip, triggers: [...item.triggers] }
  location.hash = '#/generate'
}

function openJobs() {
  location.hash = '#/jobs'
}

function showInReferences(item: Lora) {
  handoff.referencesLora = item.name
  location.hash = '#/references'
}

/* ---------- 回饋訊息 ---------- */
const toast = ref('')
let toastTimer = 0

function notify(text: string) {
  toast.value = text
  window.clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => (toast.value = ''), 1900)
}

/* ---------- Esc：第三層先回上一層 ---------- */
const detail = ref<InstanceType<typeof LoraDetail>>()

function onKeydown(e: KeyboardEvent) {
  // 彈窗或展開的下拉選單會自己處理 Esc
  if (escapeOwnedByOverlay(e)) return
  if ((e.target as Element | null)?.closest?.('.output-viewer')) return
  if (e.key !== 'Escape' || mode.value === 'library') return
  if (document.querySelector('.shell.is-muted')) return
  if ((e.target as HTMLElement | null)?.closest?.('.fmenu.is-open')) return
  if (!detail.value?.dismiss()) backToLibrary()
  e.stopImmediatePropagation()
}

onMounted(() => window.addEventListener('keydown', onKeydown, true))

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  window.clearTimeout(toastTimer)
  resetSubBar()
})
</script>

<template>
  <!-- 頂列右側：訓練新 LoRA（只在一覽顯示） -->
  <Teleport defer to="#sub-bar-tools">
    <button v-if="mode === 'library'" class="btn btn--solid" type="button" @click="navigate(['train'])">
      <span>
        <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M7 2v10M2 7h10" /></svg>
        {{ m.lora.train }}
      </span>
    </button>
  </Teleport>

  <div class="lora reveal" style="--i: 2">
    <!-- 第二層：一覽。進第三層時只是藏起來，回來時篩選與捲動位置都還在 -->
    <LoraLibrary v-show="mode === 'library'" :morph="morph" @open="openLora" />

    <!-- 第三層：單一 LoRA -->
    <LoraDetail
      v-if="mode === 'detail' && lora"
      ref="detail"
      :key="lora.id"
      :lora="lora"
      :morph="morph === lora.id"
      @notify="notify"
      @send="sendToGenerate(lora)"
      @continue="navigate(['train', lora.id])"
      @refs="showInReferences(lora)"
    />

    <!-- 第三層：訓練工作台。送出後跳到任務監控看進度 -->
    <TrainBench v-else-if="mode === 'train'" :from="trainFrom" @notify="notify" @submitted="openJobs" />

    <Transition name="rtoast">
      <p v-if="toast" class="rtoast" role="status"><span>{{ toast }}</span></p>
    </Transition>
  </div>
</template>

<style>
.lora {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border-top: 1px solid var(--line);
}

/* ---------- 一覽 ↔ 詳情：封面放大／縮回（其餘畫面的淡入淡出在 style.css） ---------- */
::view-transition-group(lora-cover) {
  animation-duration: var(--dur-move);
  animation-timing-function: var(--ease-out);
}

html.vt-back::view-transition-group(lora-cover) {
  animation-duration: var(--dur-slide);
}

::view-transition-old(lora-cover),
::view-transition-new(lora-cover) {
  height: 100%;
  object-fit: cover;
}
</style>
