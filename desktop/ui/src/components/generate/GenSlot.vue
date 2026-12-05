<script setup lang="ts">
import type { SlotImage } from '../../data/generateStore'
import { text, type SlotName } from '../../i18n/sections/generate'
import { tileArt } from '../refs/art'

defineProps<{
  name: SlotName
  image: SlotImage | null
  /** 局部重繪的來源圖：角落標示有遮罩 */
  mask?: boolean
}>()

const emit = defineEmits<{
  /** 點了卡片；帶出卡片元素，選圖面板要從它放大出來 */
  pick: [origin: HTMLElement]
  clear: []
}>()

const t = text
</script>

<!-- 圖片插槽：空的時候是加號卡片，放了圖之後顯示縮圖；預設插槽放影響程度之類的控制項 -->
<template>
  <div class="gslot" :class="{ 'is-filled': image }">
    <div class="gslot__frame">
      <button class="gslot__card" type="button" :aria-label="`${t.slots.names[name]}：${image ? image.label : t.slots.pick}`" @click="emit('pick', $event.currentTarget as HTMLElement)">
        <!-- 圖鋪滿整個斜框，比例不合時裁掉上下或左右，不留空白 -->
        <i v-if="image" class="gslot__img" :style="{ background: tileArt(image.hue, image.seed, 'cover') }" />
        <span v-else class="gslot__plus">
          <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M10 3v14M3 10h14" /></svg>
        </span>
        <span class="gslot__name">
          <b>{{ t.slots.names[name] }}</b>
          <small v-if="image">{{ image.label }}</small>
        </span>
        <em v-if="image && mask" class="gslot__mask">{{ t.slots.mask }}</em>
      </button>
      <button v-if="image" class="gslot__x" type="button" :aria-label="`${t.common.remove} ${t.slots.names[name]}`" :title="t.common.remove" @click="emit('clear')">
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
      </button>
    </div>
    <slot v-if="image" />
  </div>
</template>

<style>
.gslot {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
}

.gslot__frame {
  position: relative;
  /* 斜框會往左右各凸出一點，留位置給它 */
  padding: 0 12px;
}

.gslot__card {
  position: relative;
  display: block;
  width: 100%;
  height: var(--gslot-h, 128px);
  overflow: hidden;
  border: 1px dashed var(--line-strong);
  background: color-mix(in srgb, var(--text) 4%, transparent);
  color: var(--text-3);
  transform: skewX(-10deg);
  transition:
    border-color 0.2s,
    background-color 0.2s,
    color 0.2s;
}

.gslot.is-filled .gslot__card {
  border-style: solid;
  border-color: var(--line-strong);
}

.gslot__card:hover,
.gslot__card:focus-visible {
  border-color: var(--accent);
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
}

/* 圖本身反向擺正，只有外框是斜的 */
.gslot__img {
  position: absolute;
  inset: 0 -24%;
  transform: skewX(10deg);
  transition: scale 0.5s var(--ease-out);
}

.gslot__card:hover .gslot__img {
  scale: 1.05;
}

.gslot__plus {
  position: absolute;
  inset: 0 0 22px;
  display: grid;
  place-items: center;
  transform: skewX(10deg);
}

.gslot__name {
  position: absolute;
  /* 反向擺正之後左右會露出斜框的角，往外多蓋一點 */
  left: -14px;
  right: -14px;
  bottom: 0;
  display: flex;
  flex-direction: column;
  padding: 5px 26px 6px;
  text-align: left;
  transform: skewX(10deg);
}

.gslot__name b {
  font-size: 12.5px;
  font-weight: 700;
  color: var(--text-2);
}

.gslot.is-filled .gslot__name {
  padding-top: 20px;
  color: rgba(255, 255, 255, 0.82);
  background: linear-gradient(to top, rgba(8, 8, 12, 0.78), transparent);
}

.gslot.is-filled .gslot__name b {
  color: #fff;
}

.gslot__name small {
  overflow: hidden;
  font-family: var(--font-display);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gslot__mask {
  position: absolute;
  top: 6px;
  left: 12px;
  padding: 0 7px;
  font-size: 11px;
  font-style: normal;
  font-weight: 700;
  line-height: 18px;
  color: var(--on-accent);
  background: var(--accent);
}

.gslot__x {
  position: absolute;
  top: -6px;
  right: 0;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    background-color 0.15s,
    border-color 0.15s,
    color 0.15s;
}

.gslot__x svg {
  transform: skewX(10deg);
}

.gslot__x:hover {
  border-color: var(--bad);
  background: var(--bad);
  color: #fff;
}
</style>
