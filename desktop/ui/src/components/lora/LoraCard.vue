<script setup lang="ts">
import type { Lora } from '../../data/lorasStore'
import { photo } from '../../data/production'
import { live } from '../../data/workstation'
import { messages } from '../../i18n'
import { artwork } from '../refs/art'

/** 和 artwork() 同一套判斷：正式模式（或負數代號）要有實際圖片才算有封面，示意模式一律畫示意圖 */
const hasCover = (lora: Lora) => (live || lora.seed < 0 ? !!photo(lora.seed) : true)

defineProps<{
  lora: Lora
  /** 進出詳情頁時，封面要參與放大轉場 */
  morph: boolean
}>()

const emit = defineEmits<{ open: []; fav: [] }>()
const m = messages
</script>

<template>
  <article class="lcard" :class="{ 'is-own': lora.own, 'is-unsorted': !lora.organized }">
    <!-- 整張卡片都可以點；收藏按鈕疊在上面 -->
    <button class="lcard__open" type="button" :aria-label="lora.name" @click="emit('open')" />

    <div class="lcard__cover" :class="{ 'is-blank': lora.organized && !hasCover(lora) }" :style="morph ? 'view-transition-name: lora-cover' : undefined">
      <!-- 等比例放大填滿封面，不留空白條 -->
      <i v-if="lora.organized && hasCover(lora)" :style="{ background: artwork(lora.hue, lora.seed, 'cover') }" />
      <!-- 還沒有封面：斜紋底加圖示，和工作流卡的空封面同一種做法 -->
      <svg v-else-if="lora.organized" class="lcard__glyph" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M9 8h20l-3 24H6z" />
        <path d="M8.200 26.500 14 20l4.500 4.500 3.500-3.500 4.200 5.500" />
        <circle cx="22" cy="14.500" r="2" />
      </svg>
      <svg v-else viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.3">
        <path d="M6 3h8l4 4v14H6zM14 3v4h4M9.5 13h5M9.5 16.5h5" />
      </svg>
    </div>

    <p class="lcard__badges">
      <b v-if="lora.own" class="lcard__own">{{ m.lora.own }}</b>
      <span v-if="lora.type">{{ m.lora.types[lora.type] }}</span>
      <span v-if="!lora.organized" class="lcard__warn">{{ m.lora.unsorted }}</span>
    </p>

    <button
      v-if="lora.organized"
      class="lcard__star"
      type="button"
      :class="{ 'is-on': lora.favorite }"
      :aria-pressed="lora.favorite"
      :aria-label="lora.favorite ? m.lora.removeFav : m.lora.addFav"
      :title="lora.favorite ? m.lora.removeFav : m.lora.addFav"
      @click="emit('fav')"
    >
      <svg viewBox="0 0 14 14" width="13" height="13" :fill="lora.favorite ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round">
        <path d="M7 1.4l1.7 3.5 3.9.6-2.8 2.7.7 3.9L7 10.2l-3.5 1.9.7-3.9L1.4 5.5l3.9-.6z" />
      </svg>
    </button>

    <div class="lcard__body">
      <h3 :title="lora.name">{{ lora.name }}</h3>

      <template v-if="lora.organized">
        <!-- 沒有作者名時不留孤單的人形圖示；連底模也沒有就整列不顯示 -->
        <p v-if="(!lora.own && lora.author) || lora.base" class="lcard__by">
          <template v-if="!lora.own && lora.author">
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.3">
              <circle cx="6" cy="4" r="2.2" />
              <path d="M1.8 11c.5-2.2 2.1-3.4 4.2-3.4s3.7 1.200 4.200 3.400" />
            </svg>
            <span>{{ lora.author }}</span>
          </template>
          <em v-if="lora.base">{{ lora.base }}</em>
        </p>
        <p class="lcard__trigger" :class="{ 'is-none': !lora.triggers.length }">
          {{ lora.triggers.length ? lora.triggers.join(', ') : m.lora.noTrigger }}
        </p>
        <footer>
          <span class="lcard__strength"><i :style="{ '--v': lora.strength / 1.2 }" />{{ lora.strength.toFixed(2) }}</span>
          <span>{{ m.lora.versions(lora.versions.length) }}</span>
          <span>{{ m.lora.uses(lora.uses) }}</span>
        </footer>
      </template>

      <template v-else>
        <p class="lcard__by"><em>{{ lora.versions[0].size }} MB</em></p>
        <p class="lcard__todo"><span>{{ m.lora.organize }}</span></p>
      </template>
    </div>
  </article>
</template>

<style>
.lcard {
  position: relative;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--line);
  background: var(--card);
  transition:
    border-color 0.2s,
    translate 0.3s var(--ease-out),
    box-shadow 0.3s;
}

.lcard:hover,
.lcard:focus-within {
  border-color: var(--line-strong);
  translate: 0 -4px;
  box-shadow: var(--lift);
}

/* 自製的 LoRA：左側一條主色 */
.lcard.is-own::before {
  content: '';
  position: absolute;
  top: -1px;
  bottom: -1px;
  left: -1px;
  z-index: 2;
  width: 3px;
  background: var(--accent);
}

.lcard.is-unsorted {
  border-style: dashed;
  border-color: var(--line-strong);
  background: transparent;
}

.lcard__open {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.lcard__open:focus-visible {
  outline-offset: -3px;
}

/* 封面：下緣斜切，呼應大廳入口的斜邊 */
.lcard__cover {
  position: relative;
  display: grid;
  place-items: center;
  aspect-ratio: 5 / 4;
  overflow: hidden;
  color: var(--text-3);
  background: color-mix(in srgb, var(--text) 6%, transparent);
  clip-path: polygon(0 0, 100% 0, 100% 86%, 0 100%);
}

.lcard__cover i {
  position: absolute;
  inset: 0;
  transition: scale 0.6s var(--ease-out);
}

.lcard:hover .lcard__cover i {
  scale: 1.06;
}

/* 已整理但還沒有封面：斜紋底，比照工作流卡的空封面 */
.lcard__cover.is-blank {
  background:
    repeating-linear-gradient(-55deg, transparent 0 8px, var(--line) 8px 9px),
    color-mix(in srgb, var(--text) 5%, transparent);
}

.lcard__glyph {
  width: clamp(30px, 26%, 52px);
  height: auto;
  margin-top: -6%;
  color: var(--text-3);
}

.lcard.is-unsorted .lcard__cover {
  background: repeating-linear-gradient(-45deg, transparent 0 9px, var(--line) 9px 10px);
}

.lcard__badges {
  position: absolute;
  top: 9px;
  left: 10px;
  z-index: 2;
  display: flex;
  gap: 4px;
  pointer-events: none;
}

.lcard__badges > * {
  padding: 0 8px;
  font-size: 11.5px;
  font-weight: 400;
  line-height: 20px;
  color: #fff;
  background: rgba(8, 8, 12, 0.6);
  transform: skewX(-10deg);
}

.lcard__badges .lcard__own {
  font-weight: 700;
  color: var(--on-accent);
  background: var(--accent);
}

.lcard__badges .lcard__warn {
  color: #1c1300;
  background: #f2b84b;
}

.lcard__star {
  position: absolute;
  top: 7px;
  right: 7px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 26px;
  height: 26px;
  color: #fff;
  background: rgba(8, 8, 12, 0.55);
  opacity: 0;
  transition:
    opacity 0.15s,
    background-color 0.15s,
    color 0.15s;
}

.lcard:hover .lcard__star,
.lcard__star:focus-visible,
.lcard__star.is-on {
  opacity: 1;
}

.lcard__star.is-on {
  color: #ffd257;
}

.lcard__star:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.lcard__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 5px 14px 12px;
}

.lcard__body h3 {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 15.5px;
  font-weight: 700;
  line-height: 1.35;
  letter-spacing: 0.01em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lcard__by {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  font-size: 12.5px;
  color: var(--text-2);
}

.lcard__by svg {
  flex: none;
}

.lcard__by span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lcard__by em {
  flex: none;
  margin-left: auto;
  padding: 0 6px;
  border: 1px solid var(--line-strong);
  font-family: var(--font-display);
  font-size: 11px;
  font-style: normal;
  line-height: 17px;
  white-space: nowrap;
  color: var(--text-2);
}

.lcard__by em:first-child {
  margin-left: 0;
}

.lcard__trigger {
  margin-top: 3px;
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--accent);
}

.lcard__trigger.is-none {
  font-family: var(--font-sans);
  color: var(--text-3);
}

.lcard footer {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: auto;
  padding-top: 9px;
  font-size: 11.5px;
  white-space: nowrap;
  color: var(--text-3);
}

.lcard__strength {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-right: auto;
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--text);
}

.lcard__strength i {
  width: 34px;
  height: 5px;
  background: linear-gradient(to right, var(--accent) calc(var(--v) * 100%), var(--line) 0);
  transform: skewX(-10deg);
}

.lcard__todo {
  margin-top: auto;
  padding-top: 10px;
}

.lcard__todo span {
  display: inline-block;
  padding: 2px 14px;
  border: 1px solid var(--warn);
  font-size: 12.5px;
  font-weight: 700;
  color: var(--warn);
}
</style>
