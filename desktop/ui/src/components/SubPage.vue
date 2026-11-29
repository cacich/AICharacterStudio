<script setup lang="ts">
import { computed, defineAsyncComponent, type Component } from 'vue'
import { subBar } from '../composables/subRoute'
import { DURATION } from '../composables/motion'
import { reducedMotion } from '../composables/useSettings'
import type { Feature, FeatureId } from '../data/features'
import { handoff } from '../data/handoff'
import { messages } from '../i18n'
const AssetsView = defineAsyncComponent(() => import('../views/AssetsView.vue'))
const CharactersView = defineAsyncComponent(() => import('../views/CharactersView.vue'))
const GenerateView = defineAsyncComponent(() => import('../views/GenerateView.vue'))
const JobsView = defineAsyncComponent(() => import('../views/JobsView.vue'))
const LoraView = defineAsyncComponent(() => import('../views/LoraView.vue'))
const ReferencesView = defineAsyncComponent(() => import('../views/ReferencesView.vue'))
const WorkflowsView = defineAsyncComponent(() => import('../views/WorkflowsView.vue'))

/**
 * 已經設計好的次級介面。還沒登記的功能會顯示暫定區塊。
 * fill：內容佔滿頂列以下的整個畫面、自行處理捲動（工作台式的版面）。
 */
const VIEWS: Partial<Record<FeatureId, { component: Component; fill?: boolean }>> = {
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
/** 從其他功能帶進來、等這個畫面套用的參數（目前只有圖片生成） */
const draft = computed(() => (props.feature.id === 'generate' ? handoff.generate : null))
const loraDraft = computed(() => (props.feature.id === 'generate' ? handoff.generateLora : null))

/** 第三層畫面可以把返回鈕改成回上一層 */
function onBack() {
  if (subBar.back) subBar.back()
  else emit('back')
}
</script>

<!-- 次級介面的外殼：頁首共用，內容由各功能的 view 提供；尚未設計的先放暫定區塊。 -->
<template>
  <article class="sub" :class="[`is-${phase}`, { 'is-fill': view?.fill }]">
    <!-- 固定在頂端的一列：返回鈕在左、標題置中，右側是各功能自己的按鈕與全站的設定按鈕 -->
    <header class="sub__bar">
      <button class="sub__back reveal" type="button" style="--i: 0" @click="onBack">
        <span>
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M14 8H3M7.5 3.5 3 8l4.5 4.5" />
          </svg>
          {{ subBar.backLabel ?? m.sub.back }}
        </span>
      </button>

      <!-- 外框固定不換，入口轉場量的是它的位置；換字只換裡面的文字 -->
      <h1 class="sub__title">
        <Transition name="sub-title" mode="out-in" :css="titleMotion" :duration="titleMs">
          <span :key="title" class="sub__title-text">{{ title }}</span>
        </Transition>
      </h1>

      <!-- 各功能用 Teleport 把自己的按鈕放進這裡 -->
      <div id="sub-bar-tools" class="sub__tools reveal" style="--i: 1" />
    </header>

    <div v-if="view" class="sub__body">
      <component :is="view.component" />
    </div>

    <div v-else class="sub__body">
      <!-- 帶入的 LoRA：畫面設計好之後改成直接加進 LoRA 組合 -->
      <section v-if="loraDraft" class="sub__draft reveal" style="--i: 2">
        <header>
          <h2>{{ m.sub.carriedLora(loraDraft.name) }}</h2>
          <button type="button" :aria-label="m.sub.dismiss" :title="m.sub.dismiss" @click="handoff.generateLora = null">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
        </header>
        <dl>
          <div><dt>LoRA</dt><dd>{{ loraDraft.name }}</dd></div>
          <div><dt>Strength</dt><dd>{{ loraDraft.weight }} / {{ loraDraft.clip }}</dd></div>
          <div v-if="loraDraft.triggers.length"><dt>Trigger</dt><dd>{{ loraDraft.triggers.join(', ') }}</dd></div>
        </dl>
      </section>

      <!-- 帶入的參數：畫面設計好之後改成直接填進表單 -->
      <section v-if="draft" class="sub__draft reveal" style="--i: 2">
        <header>
          <h2>{{ m.sub.carried(draft.source) }}</h2>
          <button type="button" :aria-label="m.sub.dismiss" :title="m.sub.dismiss" @click="handoff.generate = null">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.6">
              <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
            </svg>
          </button>
        </header>
        <dl>
          <div><dt>Workflow</dt><dd>{{ draft.workflow }}</dd></div>
          <div><dt>Model</dt><dd>{{ draft.model }}</dd></div>
          <div><dt>Sampler</dt><dd>{{ draft.sampler }} / {{ draft.scheduler }}</dd></div>
          <div><dt>Steps · CFG</dt><dd>{{ draft.steps }} · {{ draft.cfg }}</dd></div>
          <div><dt>Size</dt><dd>{{ draft.width }} × {{ draft.height }}</dd></div>
          <div><dt>Seed</dt><dd>{{ draft.seed }}</dd></div>
          <div v-if="draft.loras.length" class="is-wide">
            <dt>LoRA</dt>
            <dd>{{ draft.loras.map((l) => `${l.name} (${l.weight})`).join(', ') }}</dd>
          </div>
          <div class="is-wide"><dt>Positive</dt><dd>{{ draft.positive }}</dd></div>
          <div class="is-wide"><dt>Negative</dt><dd>{{ draft.negative }}</dd></div>
        </dl>
      </section>

      <p class="sub__notice reveal" style="--i: 3">
        <b>{{ m.sub.notDesigned }}</b>{{ m.sub.notice }}
      </p>

      <div class="sub__grid">
        <section
          v-for="(span, i) in feature.spans"
          :key="i"
          class="ph reveal"
          :style="{ '--span': span, '--i': 4 + i }"
        >
          <span class="ph__no">{{ m.sub.block(i + 1) }}</span>
          <h2 class="ph__title">{{ text.outline[i]?.title }}</h2>
          <p class="ph__note">{{ text.outline[i]?.note }}</p>
        </section>
      </div>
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

.sub__bar .sub__back {
  justify-self: start;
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

/* ---------- 內容（暫定） ---------- */
.sub__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding-top: 26px;
}

.sub__draft {
  padding: 14px 18px 16px;
  border: 1px solid var(--accent);
  background: color-mix(in srgb, var(--accent) 7%, var(--card));
}

.sub__draft header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}

.sub__draft h2 {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  font-weight: 700;
}

.sub__draft header button {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.sub__draft header button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.sub__draft dl {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 8px 22px;
  margin: 0;
}

.sub__draft dl > div.is-wide {
  grid-column: 1 / -1;
}

.sub__draft dt {
  font-family: var(--font-display);
  font-size: 11.5px;
  letter-spacing: 0.08em;
  color: var(--text-3);
}

.sub__draft dd {
  margin: 0;
  font-size: 13.5px;
  overflow-wrap: anywhere;
}

.sub__notice {
  display: flex;
  align-items: baseline;
  gap: 12px;
  font-size: 13px;
  color: var(--text-2);
}

.sub__notice b {
  flex: none;
  padding: 1px 10px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.sub__grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-rows: minmax(150px, 1fr);
  gap: 14px;
}

.ph {
  grid-column: span var(--span);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: 18px 20px;
  border: 1px dashed var(--line-strong);
  background: color-mix(in srgb, var(--card) 60%, transparent);
}

.ph__no {
  margin-bottom: auto;
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
  color: var(--text-3);
}

.ph__title {
  font-size: 17px;
  font-weight: 700;
}

.ph__note {
  font-size: 12px;
  color: var(--text-3);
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

@media (max-width: 900px) {
  .ph {
    grid-column: span 12;
  }
}
</style>
