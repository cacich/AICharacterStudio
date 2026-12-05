<script setup lang="ts">
import { computed } from 'vue'
import type { WfShot } from '../../data/workflowsStore'
import { tileArt } from '../refs/art'

const props = defineProps<{
  /** 這個工作流做出來的圖，最多用前三張；沒有圖就畫空的版位 */
  shots: WfShot[]
  fullResolution?: boolean
}>()

const tiles = computed(() => props.shots.slice(0, 3))
</script>

<!-- 成品圖拼貼：一大兩小，中間沿斜線切開。卡片封面與詳情頁的主視覺共用，轉場時才能直接放大。 -->
<template>
  <div class="wflv" data-image-gallery :class="[`is-n${tiles.length || 3}`, { 'is-blank': !tiles.length }]">
    <template v-if="tiles.length">
      <component :is="fullResolution && shot.originalUrl ? 'button' : 'span'" :data-image-zoom="fullResolution && shot.originalUrl ? '' : undefined" :title="shot.file" v-for="(shot, i) in tiles" :key="shot.id" class="wflv__t" :class="`wflv__t--${i}`">
        <img v-if="fullResolution && shot.originalUrl" :src="shot.displayUrl ?? shot.originalUrl" :alt="shot.file" />
        <i v-else :style="{ background: tileArt(shot.hue, shot.seed, 'cover') }" />
      </component>
    </template>

    <!-- 還沒有成品：同樣的版位，只留斜紋 -->
    <template v-else>
      <span v-for="i in 3" :key="i" class="wflv__t" :class="`wflv__t--${i - 1}`" />
      <svg class="wflv__glyph" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M9 8h20l-3 24H6z" />
        <path d="M8.200 26.500 14 20l4.500 4.500 3.500-3.500 4.200 5.500" />
        <circle cx="22" cy="14.500" r="2" />
        <path d="M32.500 6v7M29 9.500h7" />
      </svg>
    </template>
  </div>
</template>

<style>
.wflv {
  --split: 63%;
  --gap: 3px;
  /* 鋪滿外層（外層要有定位）；用百分比高度的話，外層靠 aspect-ratio 撐高時會算不出來 */
  position: absolute;
  inset: 0;
  overflow: hidden;
  /* 讓裡面可以用 cqh 算出斜邊的水平位移 */
  container-type: size;
}

.wflv > * {
  /* 斜 10 度：上下緣各自偏移「高度 × tan(10°) ÷ 2」 */
  --s: 8.82cqh;
}

.wflv__t {
  position: absolute;
  overflow: hidden;
}

.wflv__t i {
  position: absolute;
  inset: 0;
  transition: scale 0.7s var(--ease-out);
}

.wflv__t img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 只有一張：整面 */
.wflv.is-n1 .wflv__t--0 {
  inset: 0;
}

/* 大圖：右緣是斜的 */
.wflv:not(.is-n1) .wflv__t--0 {
  top: 0;
  bottom: 0;
  left: 0;
  width: calc(var(--split) + var(--s));
  clip-path: polygon(0 0, 100% 0, calc(100% - var(--s) * 2) 100%, 0 100%);
}

/* 兩張：右邊一張直的 */
.wflv.is-n2 .wflv__t--1 {
  top: 0;
  bottom: 0;
  left: calc(var(--split) - var(--s) + var(--gap));
  right: 0;
  clip-path: polygon(calc(var(--s) * 2) 0, 100% 0, 100% 100%, 0 100%);
}

/* 三張：右邊上下各一張，左緣接著同一條斜線 */
.wflv.is-n3 .wflv__t--1 {
  top: 0;
  height: calc(50% - var(--gap) / 2);
  left: calc(var(--split) + var(--gap));
  right: 0;
  clip-path: polygon(var(--s) 0, 100% 0, 100% 100%, 0 100%);
}

.wflv.is-n3 .wflv__t--2 {
  bottom: 0;
  height: calc(50% - var(--gap) / 2);
  left: calc(var(--split) - var(--s) + var(--gap));
  right: 0;
  clip-path: polygon(var(--s) 0, 100% 0, 100% 100%, 0 100%);
}

/* ---------- 沒有成品圖 ---------- */
.wflv.is-blank .wflv__t {
  background:
    repeating-linear-gradient(-55deg, transparent 0 8px, var(--line) 8px 9px),
    color-mix(in srgb, var(--text) 5%, transparent);
}

.wflv.is-blank .wflv__t--1 {
  background:
    repeating-linear-gradient(-55deg, transparent 0 4px, var(--line) 4px 5px),
    color-mix(in srgb, var(--accent) 9%, transparent);
}

.wflv.is-blank .wflv__t--2 {
  background: color-mix(in srgb, var(--text) 9%, transparent);
}

.wflv__glyph {
  position: absolute;
  top: 50%;
  left: calc(var(--split) / 2);
  width: clamp(30px, 26cqh, 58px);
  height: clamp(30px, 26cqh, 58px);
  color: var(--text-3);
  translate: -50% -50%;
}
</style>
