<script setup lang="ts">
import { computed } from 'vue'
import type { Feature } from '../data/features'
import { messages } from '../i18n'
import { settings } from '../composables/useSettings'
import FeatureArt from './FeatureArt.vue'
import { live, counts } from '../data/workstation'

const props = defineProps<{ feature: Feature; launching: boolean }>()

const text = computed(() => messages.value.features[props.feature.id])
// 英文介面下名稱本身就是英文，不再重複顯示英文代號
const showCode = computed(() => settings.locale !== 'en')
defineEmits<{ open: [] }>()
</script>

<template>
  <button
    class="card"
    type="button"
    :class="{ 'is-launching': launching }"
    :data-feature="feature.id"
    :aria-label="`${text.title} — ${text.desc}`"
    @click="$emit('open')"
  >
    <!-- 四條邊線：滑過時越過轉角，點擊後由轉場接手延伸到整個畫面 -->
    <span class="card__edge card__edge--t" aria-hidden="true" />
    <span class="card__edge card__edge--b" aria-hidden="true" />
    <span class="card__edge card__edge--l" aria-hidden="true" />
    <span class="card__edge card__edge--r" aria-hidden="true" />

    <span class="card__head">
      <span class="card__mark" aria-hidden="true" />
      <span class="card__title">{{ text.title }}</span>
      <span v-if="showCode" class="card__en">{{ feature.code }}</span>
    </span>

    <span class="card__art">
      <FeatureArt :name="feature.id" />
    </span>

    <span class="card__foot">
      <span class="card__desc">{{ text.desc }}</span>
      <span class="card__meta">
        <span>{{ live ? counts[feature.id] ?? '…' : text.meta }}</span>
        <span class="card__go" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6">
            <path d="M2 8h11M8.5 3.5 13 8l-4.5 4.5" />
          </svg>
        </span>
      </span>
    </span>
    <!-- 只看背景轉場時淡入，讓收起的卡片變成一條主色線 -->
    <span class="card__beam" aria-hidden="true" />
  </button>
</template>

<style>
.card {
  --s: 1;
  /* 七個入口均分入口列的寬度（100cqi 是入口列扣掉左右留白後的寬度），太窄時維持最小寬度、改成橫向捲動 */
  --card-w: clamp(150px, calc((100cqi - 6 * var(--rail-gap, 14px)) / 7), 284px);
  position: relative;
  flex: 0 0 var(--card-w);
  height: 100%;
  max-height: 620px;
  display: flex;
  flex-direction: column;
  /* 字級與內距跟著卡寬縮放，窄卡片也放得下功能名稱 */
  padding: 24px clamp(14px, calc(var(--card-w) * 0.092), 22px) 20px;
  text-align: left;
  color: var(--text);
  --card-base: var(--card);
  background-color: var(--card-surface, var(--card-base));
  border: 1px solid var(--line-strong);
  /* 整張卡片連同文字一起向右傾 */
  transform: skewX(var(--studio-slant)) scale(var(--s));
  transition:
    transform 0.45s var(--ease-out),
    background-color var(--card-color-duration, var(--dur-base)) linear,
    border-color 0.3s,
    box-shadow 0.45s,
    opacity 0.35s;
}

.card:hover,
.card:focus-visible,
.card.is-launching {
  --s: 1.05;
  --art-accent: var(--accent);
  z-index: 2;
  --card-base: var(--card-hover);
  border-color: var(--accent);
  box-shadow: var(--lift);
  outline: none;
}

.lobby[data-tinted] .card {
  --tinted-card: color-mix(in srgb, var(--wallpaper-tint) var(--tint-ratio), var(--card-base));
  --card-surface: var(--tinted-card);
}
.lobby[data-wallpaper] .card {
  --card-caption: color-mix(in srgb, var(--text) 78%, var(--text-2));
}

@supports (backdrop-filter: blur(1px)) {
  .lobby[data-frosted] .card {
    --card-surface: color-mix(in srgb, transparent var(--frost-transparency), var(--tinted-card, var(--card-base)));
    --card-wash: color-mix(in srgb, var(--card-base) 50%, transparent);
    background-image: linear-gradient(to bottom, var(--card-wash) 0 70px, transparent 42%,
      transparent 56%, var(--card-wash) calc(100% - 96px));
    backdrop-filter: blur(14px);
  }
}

/* 邊線 */
.card__edge {
  position: absolute;
  background: var(--accent);
  pointer-events: none;
  transition: transform 0.5s var(--ease-out);
}

.card__edge--t,
.card__edge--b {
  left: -16px;
  right: -16px;
  height: 1px;
  transform: scaleX(0);
}

.card__edge--l,
.card__edge--r {
  top: -16px;
  bottom: -16px;
  width: 1px;
  transform: scaleY(0);
}

.card__edge--t {
  top: -1px;
}
.card__edge--b {
  bottom: -1px;
}
.card__edge--l {
  left: -1px;
}
.card__edge--r {
  right: -1px;
}

.card:hover .card__edge,
.card:focus-visible .card__edge,
.card.is-launching .card__edge {
  transform: none;
}

.card__beam {
  position: absolute;
  inset: -1px;
  z-index: 1;
  background: var(--accent);
  box-shadow: 0 0 14px var(--accent);
  opacity: 0;
  pointer-events: none;
}

/* 左上：主色調短線＋粗體功能名稱 */
.card__head {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.card__mark {
  width: 22px;
  height: 2px;
  background: var(--accent);
  transition: width 0.45s var(--ease-out);
}

.card:hover .card__mark,
.card:focus-visible .card__mark,
.card.is-launching .card__mark {
  width: 56px;
}

.card__title {
  margin-top: 12px;
  font-size: clamp(17px, calc(var(--card-w) * 0.12), 31px);
  font-weight: 900;
  line-height: 1.2;
  letter-spacing: 0.02em;
  white-space: nowrap;
}

.card__en {
  margin-top: 6px;
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: clamp(0.12em, calc(var(--card-w) * 0.001), 0.24em);
  color: var(--card-caption, var(--text-3));
}

/* 中段線稿 */
.card__art {
  flex: 1;
  min-height: 0;
  display: grid;
  place-items: center;
  padding: 18px 0;
  color: var(--text-3);
  transition:
    color 0.3s,
    transform 0.6s var(--ease-out);
}

.card__art .art {
  width: min(78%, 190px);
  max-height: 100%;
}

.card:hover .card__art,
.card.is-launching .card__art {
  color: var(--text-2);
  transform: translateY(-6px);
}

/* 底部說明 */
.card__foot {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}

.card__desc {
  min-height: 3.2em;
  font-size: clamp(12px, calc(var(--card-w) * 0.056), 13px);
  line-height: 1.6;
  color: var(--card-caption, var(--text-2));
}

.card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-family: var(--font-display);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--card-caption, var(--text-3));
}

.card__go {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid var(--line-strong);
  color: var(--text-2);
  transition:
    background-color 0.3s,
    border-color 0.3s,
    color 0.3s;
}

.card:hover .card__go,
.card:focus-visible .card__go,
.card.is-launching .card__go {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--on-accent);
}
</style>
