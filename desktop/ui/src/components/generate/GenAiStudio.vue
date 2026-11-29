<script setup lang="ts">
import { clampInt } from '../../composables/numbers'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { motionMs } from '../../composables/motion'
import { genPrefs, useGenerateStore } from '../../data/generateStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/generate'
import GenNewChat from './GenNewChat.vue'
import GenRecipeSide from './GenRecipeSide.vue'
import GenSessions from './GenSessions.vue'
import GenThread from './GenThread.vue'
import { genUi, notify } from './genUi'

const emit = defineEmits<{
  /** 切到手動配方 */
  manual: []
}>()

const t = text
const m = messages
const gen = useGenerateStore()
const { state, ws } = gen

/* ---------- 兩個側欄：可以拖拉寬度、可以收合成一條窄邊 ---------- */
type Side = 'list' | 'side'
const LIMIT = { list: { def: 292, min: 236, max: 440 }, side: { def: 348, min: 292, max: 560 } }
/** 收合後剩下的窄邊 */
const RAIL = 48
/** 中間的對話區至少留這麼寬 */
const CHAT_MIN = 440

const root = ref<HTMLElement>()
const rootWidth = ref(window.innerWidth)
const resizing = ref<Side | null>(null)

/** 右側欄：使用者沒動過的話，畫面夠寬才展開（1280 寬時兩邊都開會太擠） */
const sideOpen = computed(() => genPrefs.sideOpen ?? rootWidth.value >= 1500)
const listOpen = computed(() => genPrefs.listOpen)

const listWidth = computed(() => clampInt(genPrefs.listWidth, LIMIT.list.min, Math.min(LIMIT.list.max, rootWidth.value - CHAT_MIN - (sideOpen.value ? LIMIT.side.min : RAIL))))
const sideWidth = computed(() => clampInt(genPrefs.sideWidth, LIMIT.side.min, Math.min(LIMIT.side.max, rootWidth.value - CHAT_MIN - (listOpen.value ? listWidth.value : RAIL))))

function setWidth(which: Side, value: number) {
  const width = clampInt(value, LIMIT[which].min, LIMIT[which].max)
  if (which === 'list') genPrefs.listWidth = width
  else genPrefs.sideWidth = width
}

function onGripDown(which: Side, e: PointerEvent) {
  if (e.button !== 0) return
  resizing.value = which
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}

function onGripMove(e: PointerEvent) {
  if (!resizing.value || !root.value) return
  const rect = root.value.getBoundingClientRect()
  // 左側欄量左緣到游標，右側欄量游標到右緣
  setWidth(resizing.value, resizing.value === 'list' ? e.clientX - rect.left : rect.right - e.clientX)
}

/** 方向鍵調整寬度：往中間的對話區推就是變寬 */
function onGripKey(which: Side, e: KeyboardEvent) {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  e.preventDefault()
  e.stopPropagation()
  const grow = (which === 'list') === (e.key === 'ArrowRight')
  setWidth(which, (which === 'list' ? listWidth.value : sideWidth.value) + (grow ? 24 : -24))
}

let ro: ResizeObserver | undefined

onMounted(() => {
  // 切到手動配方時這一片是藏起來的，量到 0 不算數
  ro = new ResizeObserver(() => {
    const width = root.value?.clientWidth ?? 0
    if (width) rootWidth.value = width
  })
  if (root.value) ro.observe(root.value)
})

onBeforeUnmount(() => ro?.disconnect())

/* ---------- 對話紀錄 ---------- */
function newChat() {
  gen.openSession(null)
}

const removing = computed(() => state.sessions.find((session) => session.id === genUi.removing) ?? null)
const removingImages = computed(() => removing.value?.rounds.reduce((sum, round) => sum + round.images.length, 0) ?? 0)

function confirmRemove() {
  if (!removing.value) return
  gen.removeSession(removing.value.id)
  genUi.removing = null
  notify(t.value.sessions.deleted)
}

/** 右側欄收合時，窄邊上顯示的成果張數 */
const outputCount = computed(() => gen.allImages.value.length)

const swapMs = computed(() => ({ enter: motionMs('base'), leave: motionMs('fast') }))
const popMs = computed(() => motionMs('slide'))
</script>

<!-- AI 協作：左邊是對話紀錄，中間是對話（或新對話畫面），右邊是目前的配方與成果 -->
<template>
  <div ref="root" class="gai" :class="{ 'is-resizing': resizing }">
    <!-- 左側欄：對話紀錄 -->
    <aside class="gpanel gpanel--list" :class="{ 'is-closed': !listOpen }" :style="{ width: `${listOpen ? listWidth : RAIL}px` }">
      <div class="gpanel__full" :style="{ width: `${listWidth}px` }" :inert="(!listOpen && rootWidth > 900) || undefined">
        <GenSessions @new="newChat" @collapse="genPrefs.listOpen = false" />
      </div>

      <!-- 收合後剩下的窄邊：展開、新對話 -->
      <div class="gpanel__rail" :inert="listOpen || undefined">
        <button class="gen-ibtn" type="button" :aria-label="`${t.common.expand} ${t.sessions.title}`" :title="`${t.common.expand} ${t.sessions.title}`" @click="genPrefs.listOpen = true">
          <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5.5 3l4 4-4 4M2 3v8" /></svg>
        </button>
        <button class="gen-ibtn is-solid" type="button" :aria-label="t.chat.reset" :title="t.chat.reset" @click="newChat">
          <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 2v10M2 7h10" /></svg>
        </button>
        <b>{{ state.sessions.length }}</b>
      </div>

      <div
        v-if="listOpen"
        class="gpanel__grip"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="m.jobs.resize"
        :title="m.jobs.resize"
        @pointerdown="onGripDown('list', $event)"
        @pointermove="onGripMove"
        @pointerup="resizing = null"
        @pointercancel="resizing = null"
        @dblclick="genPrefs.listWidth = LIMIT.list.def"
        @keydown="onGripKey('list', $event)"
      />
    </aside>

    <!-- 中間：進行中的對話，沒有就是新對話畫面。切換時短暫交叉淡入淡出 -->
    <section class="gai__chat">
      <Transition name="gai-swap" mode="out-in" :duration="swapMs">
        <GenThread v-if="gen.active.value" :key="ws.id" @manual="emit('manual')" />
        <GenNewChat v-else key="new" />
      </Transition>
    </section>

    <!-- 右側欄：目前的配方與成果 -->
    <aside class="gpanel gpanel--side" :class="{ 'is-closed': !sideOpen }" :style="{ width: `${sideOpen ? sideWidth : RAIL}px` }">
      <div class="gpanel__full" :style="{ width: `${sideWidth}px` }" :inert="(!sideOpen && rootWidth > 900) || undefined">
        <Transition name="gai-swap" mode="out-in" :duration="swapMs">
          <GenRecipeSide :key="ws.id" @manual="emit('manual')" @collapse="genPrefs.sideOpen = false" />
        </Transition>
      </div>

      <div class="gpanel__rail" :inert="sideOpen || undefined">
        <button class="gen-ibtn" type="button" :aria-label="`${t.common.expand} ${t.side.recipe}`" :title="`${t.common.expand} ${t.side.recipe}`" @click="genPrefs.sideOpen = true">
          <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M8.5 3 4.5 7l4 4M12 3v8" /></svg>
        </button>
        <em v-if="ws.current">v{{ ws.current }}</em>
        <b v-if="outputCount">{{ outputCount }}</b>
      </div>

      <div
        v-if="sideOpen"
        class="gpanel__grip"
        role="separator"
        tabindex="0"
        aria-orientation="vertical"
        :aria-label="m.jobs.resize"
        :title="m.jobs.resize"
        @pointerdown="onGripDown('side', $event)"
        @pointermove="onGripMove"
        @pointerup="resizing = null"
        @pointercancel="resizing = null"
        @dblclick="genPrefs.sideWidth = LIMIT.side.def"
        @keydown="onGripKey('side', $event)"
      />
    </aside>

    <!-- 刪除對話前先確認 -->
    <Transition name="gen-pop" :duration="popMs">
      <div v-if="removing" class="gen-modal gdel" role="alertdialog" aria-modal="true" :aria-label="t.sessions.confirmTitle" @click.self="genUi.removing = null">
        <div class="gen-modal__box gdel__box">
          <h3>{{ t.sessions.confirmTitle }}</h3>
          <p class="gdel__name">{{ removing.title || t.tasks[removing.kind].title }}</p>
          <p>{{ t.sessions.confirmNote(removing.versions.length, removingImages) }}</p>
          <div class="gdel__btns">
            <button class="btn" type="button" @click="genUi.removing = null"><span>{{ t.common.cancel }}</span></button>
            <button class="btn gdel__go" type="button" @click="confirmRemove"><span>{{ t.common.delete }}</span></button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style>
.gai {
  /* 兩個側欄貼著畫面邊緣的那一側留多少空間 */
  --gai-edge: clamp(14px, 1.6vw, 26px);
  display: flex;
  height: 100%;
  min-height: 0;
}

/* ---------- 側欄 ---------- */
.gpanel {
  position: relative;
  flex: none;
  overflow: hidden;
  background: var(--card);
  transition: width 0.34s var(--ease-out);
}

.gpanel--list {
  border-right: 1px solid var(--line-strong);
}

.gpanel--side {
  border-left: 1px solid var(--line-strong);
}

/* 拖拉時寬度要即時跟手 */
.gai.is-resizing .gpanel {
  transition: none;
}

.gai.is-resizing {
  cursor: col-resize;
  user-select: none;
}

/* 內容固定用展開時的寬度排版：收合的動畫期間不會跟著重排，只是被裁掉 */
.gpanel__full {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  transition:
    opacity 0.22s,
    visibility 0.22s;
}

.gpanel.is-closed .gpanel__full {
  opacity: 0;
  visibility: hidden;
}

/* 收合後的窄邊 */
.gpanel__rail {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding-top: 14px;
  opacity: 0;
  visibility: hidden;
  transition:
    opacity 0.22s,
    visibility 0.22s;
}

.gpanel.is-closed .gpanel__rail {
  opacity: 1;
  visibility: visible;
  transition-delay: 0.12s;
}

.gpanel__rail .gen-ibtn.is-solid {
  border-color: var(--accent);
  background: var(--accent);
  color: var(--on-accent);
}

.gpanel__rail .gen-ibtn.is-solid:hover {
  filter: brightness(1.1);
}

.gpanel__rail b,
.gpanel__rail em {
  font-family: var(--font-display);
  font-size: 12.5px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
  color: var(--text-3);
}

.gpanel__rail em {
  padding: 0 6px;
  line-height: 19px;
  color: var(--on-accent);
  background: var(--accent);
}

/* 調整寬度的把手：貼在側欄靠對話區的那一邊 */
.gpanel__grip {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 4;
  width: 9px;
  cursor: col-resize;
  touch-action: none;
}

.gpanel--list .gpanel__grip {
  right: 0;
  width: 6px;
}

.gpanel--side .gpanel__grip {
  left: 0;
}

.gpanel__grip::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--accent);
  opacity: 0;
  transition: opacity 0.2s;
}

.gpanel--list .gpanel__grip::after {
  right: 0;
}

.gpanel--side .gpanel__grip::after {
  left: 0;
}

.gpanel__grip:hover::after,
.gpanel__grip:focus-visible::after,
.gai.is-resizing .gpanel__grip::after {
  opacity: 1;
}

.gpanel__grip:focus-visible {
  outline: none;
}

/* ---------- 中間 ---------- */
.gai__chat {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 0;
  /* 讓裡面的版面依對話區自己的寬度調整（側欄開合會改變它） */
  container: gchat / inline-size;
}

/* 切換對話：舊的先淡出，新的再淡入 */
.gai-swap-enter-active {
  transition:
    opacity var(--dur-base),
    translate var(--dur-base) var(--ease-out);
}

.gai-swap-leave-active {
  transition: opacity var(--dur-fast);
}

.gai-swap-enter-from {
  opacity: 0;
  translate: 0 6px;
}

.gai-swap-leave-to {
  opacity: 0;
}

/* ---------- 刪除確認 ---------- */
.gen-modal__box.gdel__box {
  width: min(420px, 100%);
  padding: 22px 24px 20px;
  border-color: var(--bad);
}

.gdel__box h3 {
  font-size: 19px;
  font-weight: 900;
}

.gdel__box p {
  margin-top: 6px;
  font-size: 13px;
  color: var(--text-2);
}

.gdel__box p.gdel__name {
  margin-top: 10px;
  padding: 6px 10px;
  border-left: 2px solid var(--bad);
  font-size: 14px;
  font-weight: 700;
  color: var(--text);
  background: var(--card-hover);
  overflow-wrap: anywhere;
}

.gdel__btns {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 18px;
}

/* 危險動作預設就用紅色實心 */
.btn.gdel__go {
  border-color: var(--bad);
  background: var(--bad);
  color: #fff;
  font-weight: 700;
}

.btn.gdel__go:hover:not(:disabled) {
  color: #fff;
  filter: brightness(1.1);
}

@media (max-width: 900px) {
  /* 窄畫面：三塊上下排，整頁一起捲；側欄不收合、不拖拉 */
  .gai {
    display: block;
    overflow-y: auto;
  }

  .gpanel {
    width: auto !important;
    overflow: visible;
    border: 0;
    border-bottom: 1px solid var(--line-strong);
  }

  .gpanel__full {
    position: static;
    width: auto !important;
    opacity: 1 !important;
    visibility: visible !important;
  }

  .gpanel--list .gpanel__full {
    max-height: 46vh;
    height: 46vh;
  }

  .gpanel__rail,
  .gpanel__grip {
    display: none;
  }

  .gai__chat {
    border-bottom: 1px solid var(--line-strong);
  }
}
</style>
