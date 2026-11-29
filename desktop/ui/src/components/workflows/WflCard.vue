<script setup lang="ts">
import { computed } from 'vue'
import { useWorkflowsStore, type WfGroup } from '../../data/workflowsStore'
import { messages } from '../../i18n'
import { text } from '../../i18n/sections/workflows'
import WflCover from './WflCover.vue'

const props = defineProps<{
  group: WfGroup
  /** 成品張數（由外層統一算好，排序與卡片用同一個數字） */
  count: number
  /** 進出詳情頁時，封面與名稱要參與放大轉場 */
  morph: boolean
  /** 剛匯入或剛從參考資源另存進來 */
  fresh: boolean
}>()

const emit = defineEmits<{ open: [] }>()

const m = messages
const t = text
const { coverOf } = useWorkflowsStore()

const head = computed(() => props.group.head)
const cover = computed(() => coverOf(props.group))
const stack = computed(() => props.group.versions.length)
</script>

<template>
  <!-- 同一個工作流的多個版本疊成一張：後面露出幾層邊 -->
  <article class="wflc" :class="{ 'is-stack': stack > 1, 'is-deep': stack > 2, 'is-fresh': fresh }" :data-wfl="group.id">
    <div class="wflc__face">
      <!-- 整張卡片都可以點 -->
      <button class="wflc__open" type="button" :aria-label="`${group.name} ${head.entry.version}`" @click="emit('open')" />

      <div class="wflc__cover" :style="morph ? 'view-transition-name: wfl-cover' : undefined">
        <WflCover :shots="cover" />
      </div>

      <p class="wflc__badges">
        <b>{{ head.extra.format === 'api' ? 'API' : 'CANVAS' }}</b>
        <span v-if="head.extra.origin === 'refs'">{{ t.origins.refs }}</span>
      </p>

      <p v-if="count" class="wflc__count" :title="t.shots(count)">
        <svg viewBox="0 0 14 14" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
          <path d="M1.5 2.5h11v9h-11z" />
          <path d="M1.500 9.500 5 6.500l2.500 2 2-1.500 3 2.500" />
        </svg>
        {{ count }}
      </p>

      <div class="wflc__body">
        <div class="wflc__title">
          <h3 :title="group.name" :style="morph ? 'view-transition-name: wfl-name' : undefined">{{ group.name }}</h3>
          <em>{{ head.entry.version }}</em>
        </div>

        <p class="wflc__tech">
          <span v-for="tech in head.structure.techniques" :key="tech">{{ m.refs.techniques[tech] }}</span>
        </p>

        <footer>
          <span class="wflc__model" :title="head.extra.params.model">{{ head.extra.params.model }}</span>
          <span>{{ m.refs.nodes(head.nodeCount) }}</span>
          <span v-if="stack > 1" class="wflc__vers">
            {{ t.versions(stack) }}<template v-if="group.latest !== head"> · {{ t.latest(group.latest.entry.version) }}</template>
          </span>
        </footer>
      </div>
    </div>
  </article>
</template>

<style>
.wflc {
  position: relative;
  display: flex;
  /* 疊在後面的層用負的 z-index，要關在自己的堆疊環境裡 */
  isolation: isolate;
}

/* 後面的版本：露出右下的邊 */
.wflc::before,
.wflc::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border: 1px solid var(--line-strong);
  background: var(--card);
  opacity: 0;
  transition:
    translate 0.4s var(--ease-out),
    opacity 0.2s;
}

.wflc.is-stack::before {
  opacity: 1;
  translate: 6px 6px;
}

.wflc.is-deep::after {
  z-index: -2;
  opacity: 1;
  background: color-mix(in srgb, var(--text) 6%, var(--card));
  translate: 12px 12px;
}

.wflc__face {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--line);
  background: var(--card);
  transition:
    border-color 0.2s,
    translate 0.35s var(--ease-out),
    box-shadow 0.3s;
}

.wflc:hover .wflc__face,
.wflc:focus-within .wflc__face {
  border-color: var(--line-strong);
  translate: -2px -4px;
  box-shadow: var(--lift);
}

/* 滑鼠移上來：後面幾層再攤開一點 */
.wflc.is-stack:hover::before,
.wflc.is-stack:focus-within::before {
  translate: 8px 8px;
}

.wflc.is-deep:hover::after,
.wflc.is-deep:focus-within::after {
  translate: 16px 16px;
}

.wflc__open {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.wflc__open:focus-visible {
  outline-offset: -3px;
}

.wflc__cover {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--bg);
}

.wflc:hover .wflv__t i {
  scale: 1.06;
}

.wflc__badges {
  position: absolute;
  top: 9px;
  left: 10px;
  z-index: 2;
  display: flex;
  gap: 4px;
  pointer-events: none;
}

.wflc__badges > * {
  padding: 0 8px;
  font-size: 11.5px;
  font-weight: 400;
  line-height: 20px;
  color: #fff;
  background: rgba(8, 8, 12, 0.6);
  transform: skewX(-10deg);
}

.wflc__badges b {
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

/* 成品張數：壓在封面右上 */
.wflc__count {
  position: absolute;
  top: 9px;
  right: 9px;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 7px;
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 20px;
  color: #fff;
  background: rgba(8, 8, 12, 0.6);
  pointer-events: none;
}

.wflc__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
  padding: 11px 14px 12px;
}

.wflc__title {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}

.wflc__title h3 {
  min-width: 0;
  /* 寬度貼著文字，放大成詳情頁標題時比例才對得上 */
  width: fit-content;
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wflc__title em {
  flex: none;
  padding: 0 7px;
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  font-weight: 700;
  line-height: 19px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.wflc__tech {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-left: 2px;
}

.wflc__tech span {
  padding: 0 8px;
  font-size: 12px;
  line-height: 20px;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 9%, transparent);
  transform: skewX(-10deg);
}

.wflc footer {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: auto;
  padding-top: 4px;
  font-size: 11.5px;
  white-space: nowrap;
  color: var(--text-3);
}

.wflc__model {
  min-width: 0;
  padding: 0 6px;
  border: 1px solid var(--line-strong);
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 11px;
  line-height: 17px;
  text-overflow: ellipsis;
  color: var(--text-2);
}

.wflc__vers {
  margin-left: auto;
  color: var(--text-2);
}

/* 剛加進來的：外框亮幾下 */
.wflc.is-fresh .wflc__face {
  animation: wflc-fresh 0.9s ease-in-out 3;
}

@keyframes wflc-fresh {
  50% {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 35%, transparent);
  }
}
</style>
