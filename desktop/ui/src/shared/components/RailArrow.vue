<script setup lang="ts">
defineProps<{ direction: 'prev' | 'next'; label: string }>()
</script>

<template>
  <button type="button" class="rail-nav" :class="`rail-nav--${direction}`" :aria-label="label" :title="label">
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" aria-hidden="true">
      <path :d="direction === 'prev' ? 'M10 3 5 8l5 5' : 'm6 3 5 5-5 5'" />
    </svg>
  </button>
</template>

<style>
/* 兩端的箭頭：入口放不下時出現。只有符號，沒有外框與底色 */
.rail-nav {
  position: absolute;
  top: calc(50% - 9px);
  z-index: 3;
  display: grid;
  place-items: center;
  width: 40px;
  height: 72px;
  color: var(--text);
  translate: 0 -50%;
  transition:
    color 0.2s,
    translate 0.2s var(--ease-out);
}

.rail-nav svg {
  width: 26px;
  height: 26px;
  /* 符號壓在卡片或背景圖上都看得清楚 */
  filter: drop-shadow(0 0 3px var(--bg)) drop-shadow(0 0 1px var(--bg));
}

.rail-nav--prev {
  left: calc(var(--gutter) * 0.3);
}

.rail-nav--next {
  right: calc(var(--gutter) * 0.3);
}

.rail-nav:hover:not(:disabled) {
  color: var(--accent);
}

.rail-nav--prev:hover:not(:disabled) {
  translate: -3px -50%;
}

.rail-nav--next:hover:not(:disabled) {
  translate: 3px -50%;
}
</style>
