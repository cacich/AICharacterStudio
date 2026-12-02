<script setup lang="ts">
import { computed, defineAsyncComponent, ref, type Component } from 'vue'
import { origin, returnToOrigin, subBar, travel } from '../composables/subRoute'
import { DURATION } from '../composables/motion'
import { reducedMotion } from '../composables/useSettings'
import { FEATURES, type Feature, type FeatureId } from '../data/features'
import { useJobsStore } from '../data/jobsStore'
import { messages } from '../i18n'
import { text as navText } from '../i18n/sections/nav'
import { text as downloadText } from '../i18n/sections/downloads'
import { activeDownloads } from '../data/downloadTasks'
const AssetsView = defineAsyncComponent(() => import('../views/AssetsView.vue'))
const CharactersView = defineAsyncComponent(() => import('../views/CharactersView.vue'))
const GenerateView = defineAsyncComponent(() => import('../views/GenerateView.vue'))
const JobsView = defineAsyncComponent(() => import('../views/JobsView.vue'))
const LoraView = defineAsyncComponent(() => import('../views/LoraView.vue'))
const ReferencesView = defineAsyncComponent(() => import('../views/ReferencesView.vue'))
const WorkflowsView = defineAsyncComponent(() => import('../views/WorkflowsView.vue'))

/**
 * 各功能的次級介面。
 * fill：內容佔滿頂列以下的整個畫面、自行處理捲動（工作台式的版面）。
 */
const VIEWS: Record<FeatureId, { component: Component; fill?: boolean }> = {
  jobs: { component: JobsView, fill: true },
  references: { component: ReferencesView, fill: true },
  lora: { component: LoraView, fill: true },
  assets: { component: AssetsView, fill: true },
  characters: { component: CharactersView, fill: true },
  generate: { component: GenerateView, fill: true },
  workflows: { component: WorkflowsView, fill: true },
}

const m = messages
const props = defineProps<{
  feature: Feature
  /** expand：入口放大中；open：已開啟；closing：正在收回 */
  phase: string
}>()

const emit = defineEmits<{ back: [] }>()

const text = computed(() => messages.value.features[props.feature.id])
/** 頂列標題：第三層會改寫成自己的名稱 */
const title = computed(() => subBar.title ?? text.value.title)
/** 只在已開啟時淡入淡出換字；入口放大與收回期間由分身代替標題，換字要立即完成 */
const titleMotion = computed(() => props.phase === 'open' && !reducedMotion.value)
// 明確指定時間：分頁在背景時瀏覽器不會送出轉場結束事件
const titleMs = { enter: DURATION.base, leave: DURATION.fast }
const view = computed(() => VIEWS[props.feature.id])
/** 返回鈕的文字：從別的畫面跳過來時是「回到〈來源〉」，否則回上一層或功能大廳 */
const backLabel = computed(() => (origin.value ? navText.value.backTo(origin.value.label) : (subBar.backLabel ?? m.value.sub.back)))

/** 有未儲存的內容時，離開這一頁前先讓該功能問一聲 */
const leave = (action: () => void) => (subBar.guardLeave ? subBar.guardLeave(action) : action())

/** 從別的畫面跳過來的，返回鈕先回來源；第三層畫面可以把返回鈕改成回上一層 */
function onBack() {
  if (origin.value) return leave(returnToOrigin)
  if (subBar.back) subBar.back()
  else emit('back')
}

/* ---------- 切換工作區：不必先回功能大廳 ---------- */
const switchButton = ref<HTMLButtonElement>()
const switchMenu = ref<HTMLElement>()
const switchOpen = ref(false)

/** 選單是原生 Popover（在最上層，Esc 與點外面會自己關）；展開前把它擺到按鈕下方 */
function placeMenu(e: Event) {
  switchOpen.value = (e as ToggleEvent).newState === 'open'
  const button = switchButton.value
  const menu = switchMenu.value
  if (!switchOpen.value || !button || !menu) return
  const box = button.getBoundingClientRect()
  menu.style.left = `${Math.round(box.left)}px`
  menu.style.top = `${Math.round(box.bottom + 8)}px`
  // 焦點放到目前所在的那一項，鍵盤可以直接用上下鍵選
  menu.querySelector<HTMLButtonElement>('.is-here')?.focus()
}

function switchTo(id: FeatureId | null) {
  switchMenu.value?.hidePopover()
  if (id === props.feature.id) return
  leave(() => {
    location.hash = id ? `#/${id}` : '#/'
  })
}

function onMenuKey(e: KeyboardEvent) {
  const items = Array.from(switchMenu.value?.querySelectorAll<HTMLButtonElement>('button') ?? [])
  const at = items.indexOf(document.activeElement as HTMLButtonElement)
  const to = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : null
  if (to === null) return
  e.preventDefault()
  items[(to + items.length) % items.length]?.focus()
}

/* ---------- 有任務在跑或排隊、或參考資源正在下載時，頂列放一個到任務監控的捷徑 ---------- */
const jobs = useJobsStore()
const jobsLabel = computed(() => [navText.value.jobsChip(jobs.counts.value.running, jobs.counts.value.queued),
  activeDownloads.value ? downloadText.value.chip(activeDownloads.value) : ''].filter(Boolean).join(' · '))
const jobsShort = computed(() => [
  jobs.counts.value.running || jobs.counts.value.queued ? [jobs.counts.value.running, jobs.counts.value.queued].join(' · ') : '',
  activeDownloads.value ? `↓${activeDownloads.value}` : '',
].filter(Boolean).join(' · '))
const chipRunning = computed(() => jobs.counts.value.running > 0 || activeDownloads.value > 0)
function openJobs() {
  leave(() => travel(['jobs'], title.value))
}
</script>

<!-- 次級介面的外殼：頁首共用，內容由各功能的 view 提供。 -->
<template>
  <article class="sub" :class="[`is-${phase}`, { 'is-fill': view.fill }]">
    <!-- 固定在頂端的一列：返回鈕在左、標題置中，右側是各功能自己的按鈕與全站的設定按鈕 -->
    <header class="sub__bar">
      <div class="sub__lead reveal" style="--i: 0">
        <button class="sub__back" type="button" :title="backLabel" @click="onBack">
          <span>
            <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M14 8H3M7.5 3.5 3 8l4.5 4.5" />
            </svg>
            <b>{{ backLabel }}</b>
          </span>
        </button>

        <!-- 切換工作區 -->
        <button ref="switchButton" class="sub__switch" type="button" popovertarget="sub-switch-menu" aria-haspopup="menu" :aria-expanded="switchOpen" :aria-label="navText.switcher" :title="navText.switcher">
          <svg viewBox="0 0 16 16" width="15" height="15" fill="currentColor" aria-hidden="true">
            <path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z" />
          </svg>
        </button>
        <div id="sub-switch-menu" ref="switchMenu" class="sub__menu" popover role="menu" :aria-label="navText.switcher" @toggle="placeMenu" @keydown="onMenuKey">
          <button type="button" role="menuitem" class="sub__menu-home" @click="switchTo(null)">{{ m.lobby.title }}</button>
          <button v-for="item in FEATURES" :key="item.id" type="button" role="menuitem" :class="{ 'is-here': item.id === feature.id }" :aria-current="item.id === feature.id ? 'page' : undefined" @click="switchTo(item.id)">
            {{ m.features[item.id].title }}
          </button>
        </div>

        <!-- 有任務在跑或排隊：隨時看得到，點了去任務監控，返回鈕會回到這一頁 -->
        <button v-if="feature.id !== 'jobs' && jobsLabel" class="sub__jobs" type="button" :class="{ 'is-running': chipRunning }" :title="`${m.features.jobs.title}：${jobsLabel}`" :aria-label="`${m.features.jobs.title}：${jobsLabel}`" @click="openJobs">
          <span>
            <i aria-hidden="true" />
            <b class="sub__jobs-long">{{ jobsLabel }}</b>
            <b class="sub__jobs-short">{{ jobsShort }}</b>
          </span>
        </button>
      </div>

      <!-- 外框固定不換，入口轉場量的是它的位置；換字只換裡面的文字 -->
      <h1 class="sub__title">
        <Transition name="sub-title" mode="out-in" :css="titleMotion" :duration="titleMs">
          <span :key="title" class="sub__title-text">{{ title }}</span>
        </Transition>
      </h1>

      <!-- 各功能用 Teleport 把自己的按鈕放進這裡 -->
      <div id="sub-bar-tools" class="sub__tools reveal" style="--i: 1" />
    </header>

    <div class="sub__body">
      <component :is="view.component" />
    </div>
  </article>
</template>

<style>
.sub {
  min-height: 100%;
  display: flex;
  flex-direction: column;
  padding: 0 var(--gutter) 48px;
}

/* ---------- 頁首 ---------- */
.sub__bar {
  position: sticky;
  top: 0;
  z-index: 4;
  flex: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 16px;
  height: var(--bar-h);
  margin: 0 calc(var(--gutter) * -1);
  padding: 0 var(--gutter);
  background: color-mix(in srgb, var(--bg-raise) 86%, transparent);
  backdrop-filter: blur(12px);
  transition: background-color 0.3s;
}

/* 轉場期間先透明，讓入口放大的底色完整露出 */
.sub.is-expand .sub__bar,
.sub.is-closing .sub__bar {
  background: transparent;
  backdrop-filter: none;
}

/* 左側：返回、切換工作區、任務捷徑。放不下時返回鈕的文字先縮 */
.sub__lead {
  justify-self: start;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 100%;
}

.sub__lead .sub__back {
  flex: 0 1 auto;
  min-width: 0;
}

.sub__switch {
  flex: none;
  display: grid;
  place-items: center;
  width: 38px;
  height: 36px;
  border: 1px solid var(--line-strong);
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.sub__switch svg {
  transform: skewX(10deg);
}

.sub__switch:hover,
.sub__switch[aria-expanded='true'] {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}

.sub__menu {
  position: fixed;
  inset: auto;
  margin: 0;
  min-width: 190px;
  padding: 6px;
  border: 1px solid var(--line-strong);
  color: var(--text);
  background: var(--card);
  box-shadow: var(--lift);
}

.sub__menu:popover-open {
  display: flex;
  flex-direction: column;
  animation: sub-menu-in var(--dur-fast) var(--ease-out);
}

@keyframes sub-menu-in {
  from {
    opacity: 0;
    translate: 0 -6px;
  }
}

.sub__menu button {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  font-size: 13.5px;
  text-align: left;
  transition:
    background-color 0.15s,
    color 0.15s;
}

.sub__menu button::before {
  content: '';
  flex: none;
  width: 3px;
  height: 14px;
  background: transparent;
  transform: skewX(-10deg);
}

.sub__menu button.is-here {
  font-weight: 700;
}

.sub__menu button.is-here::before {
  background: var(--accent);
}

.sub__menu button:hover,
.sub__menu button:focus-visible {
  background: var(--accent);
  color: var(--on-accent);
  outline: none;
}

.sub__menu button:hover::before,
.sub__menu button:focus-visible::before {
  background: currentColor;
}

.sub__menu-home {
  margin-bottom: 4px;
  border-bottom: 1px solid var(--line);
  color: var(--text-2);
}

.sub__jobs {
  flex: none;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--line-strong);
  font-family: var(--font-display);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.sub__jobs span {
  display: flex;
  align-items: center;
  gap: 8px;
  transform: skewX(10deg);
}

.sub__jobs b {
  font-weight: 600;
}

.sub__jobs i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-3);
}

.sub__jobs.is-running i {
  background: var(--accent);
  animation: sub-jobs-pulse 1.6s ease-in-out infinite;
}

@keyframes sub-jobs-pulse {
  50% {
    opacity: 0.35;
  }
}

.sub__jobs:hover {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}

.sub__jobs:hover i {
  background: currentColor;
}

.sub__jobs-short {
  display: none;
}

/* 窄視窗：任務捷徑只留數字，來源名稱縮短，讓出標題的位置 */
@media (max-width: 1240px) {
  .sub__jobs-long {
    display: none;
  }

  .sub__jobs-short {
    display: inline;
  }

  .sub__back b {
    max-width: min(16vw, 240px);
  }
}

/* 右側工具：最右邊留給固定在畫面上的圓鈕（數量由 App 的 --app-tools 決定） */
.sub__tools {
  justify-self: end;
  display: flex;
  align-items: center;
  gap: 8px;
  margin-right: calc((var(--app-tool-w) + var(--app-tool-gap)) * var(--app-tools) + 5px);
}

/* 工作台式的版面：內容佔滿頂列以下的畫面，不讓整頁捲動 */
.sub.is-fill {
  height: 100%;
  min-height: 0;
  padding: 0;
}

.sub.is-fill .sub__bar {
  margin: 0;
}

.sub.is-fill .sub__body {
  min-height: 0;
  padding-top: 0;
}

.sub__back {
  height: 36px;
  padding: 0 16px 0 12px;
  border: 1px solid var(--line-strong);
  font-size: 13px;
  letter-spacing: 0.06em;
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.2s,
    border-color 0.2s,
    color 0.2s;
}

.sub__back span {
  display: flex;
  align-items: center;
  gap: 8px;
  transform: skewX(10deg);
}

/* 來源名稱可能很長（角色名），超過就截斷，完整名稱在 title */
.sub__back b {
  max-width: min(22vw, 240px);
  overflow: hidden;
  font-weight: inherit;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sub__back:hover {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}

.sub__title {
  font-size: clamp(22px, 2.3vw, 30px);
  font-weight: 900;
  line-height: 1.2;
  letter-spacing: 0.04em;
  white-space: nowrap;
  transform: skewX(-10deg);
}

/* 行內元素不能位移，換字動畫要用區塊 */
.sub__title-text {
  display: block;
}

/* 換字：舊標題往上淡出，新標題從下方浮上 */
.sub-title-enter-active {
  transition:
    opacity var(--dur-base),
    translate var(--dur-base) var(--ease-out);
}

.sub-title-leave-active {
  transition:
    opacity var(--dur-fast),
    translate var(--dur-fast) ease-in;
}

.sub-title-enter-from {
  opacity: 0;
  translate: 0 8px;
}

.sub-title-leave-to {
  opacity: 0;
  translate: 0 -6px;
}

/* ---------- 內容 ---------- */
.sub__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding-top: 26px;
}

/* ---------- 與轉場同步 ---------- */
.sub.is-expand .reveal,
.sub.is-closing .reveal {
  opacity: 0;
}

.sub.is-closing .reveal {
  transition: opacity 0.09s;
}

/* 放大與收回期間，標題由轉場用的分身代替 */
.sub.is-expand .sub__title,
.sub.is-closing .sub__title {
  visibility: hidden;
}

.sub.is-open .reveal {
  animation: sub-rise var(--dur-move) var(--ease-out) both;
  animation-delay: calc(var(--i) * 30ms);
}

@keyframes sub-rise {
  from {
    opacity: 0;
    translate: 0 18px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}
</style>
