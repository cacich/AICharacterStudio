<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { clamp01, hexToHsv, hsvToHex, normalizeHex, type Hsv } from '../composables/color'
import { messages } from '../i18n'

/** 共用調色盤：飽和度／明度面板、色相條與 HEX 欄位。主色調、自訂背景與前景都用這一個。 */
const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [hex: string] }>()

const m = messages

// 色相另外記在本地，飽和度或明度拉到 0 時才不會跳回紅色
const hsv = ref<Hsv>(hexToHsv(props.modelValue))
const hexText = ref(props.modelValue.toUpperCase())
const area = ref<HTMLElement>()

const hueColor = computed(() => `hsl(${hsv.value.h} 100% 50%)`)

function commit() {
  const hex = hsvToHex(hsv.value)
  emit('update:modelValue', hex)
  hexText.value = hex.toUpperCase()
}

// 外部改動（例如恢復預設值）時同步回來
watch(
  () => props.modelValue,
  (hex) => {
    if (hex === hsvToHex(hsv.value)) return
    hsv.value = hexToHsv(hex)
    hexText.value = hex.toUpperCase()
  },
)

function pick(e: PointerEvent) {
  const rect = area.value!.getBoundingClientRect()
  hsv.value = {
    h: hsv.value.h,
    s: clamp01((e.clientX - rect.left) / rect.width),
    v: 1 - clamp01((e.clientY - rect.top) / rect.height),
  }
  commit()
}

function onAreaDown(e: PointerEvent) {
  area.value!.setPointerCapture(e.pointerId)
  pick(e)
}

function onAreaMove(e: PointerEvent) {
  if (area.value!.hasPointerCapture(e.pointerId)) pick(e)
}

function onAreaKey(e: KeyboardEvent) {
  const step = e.shiftKey ? 0.1 : 0.02
  const { h, s, v } = hsv.value
  if (e.key === 'ArrowLeft') hsv.value = { h, s: clamp01(s - step), v }
  else if (e.key === 'ArrowRight') hsv.value = { h, s: clamp01(s + step), v }
  else if (e.key === 'ArrowUp') hsv.value = { h, s, v: clamp01(v + step) }
  else if (e.key === 'ArrowDown') hsv.value = { h, s, v: clamp01(v - step) }
  else return
  e.preventDefault()
  e.stopPropagation() // 不要連帶捲動大廳的入口列
  commit()
}

function onHue(e: Event) {
  hsv.value = { ...hsv.value, h: Number((e.target as HTMLInputElement).value) }
  commit()
}

function onHex() {
  const hex = normalizeHex(hexText.value)
  if (!hex) {
    hexText.value = props.modelValue.toUpperCase()
    return
  }
  hsv.value = hexToHsv(hex)
  commit()
}
</script>

<template>
  <div class="picker" :style="{ '--picked': modelValue }">
    <!-- 橫向飽和度、直向明度 -->
    <div
      ref="area"
      class="picker__area"
      role="slider"
      tabindex="0"
      :aria-label="m.picker.area"
      :aria-valuetext="m.picker.areaValue(Math.round(hsv.s * 100), Math.round(hsv.v * 100))"
      :style="{ '--hue': hueColor }"
      @pointerdown="onAreaDown"
      @pointermove="onAreaMove"
      @keydown="onAreaKey"
    >
      <i :style="{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }" />
    </div>

    <input
      class="picker__hue"
      type="range"
      min="0"
      max="360"
      step="1"
      :aria-label="m.picker.hue"
      :value="hsv.h"
      @input="onHue"
      @keydown.stop
    />

    <div class="picker__row">
      <span class="picker__chip" aria-hidden="true" />
      <label class="picker__hex">
        <span>HEX</span>
        <input
          v-model="hexText"
          type="text"
          maxlength="7"
          spellcheck="false"
          autocomplete="off"
          :aria-label="m.picker.hex"
          @change="onHex"
          @keydown.enter="onHex"
          @keydown.stop
        />
      </label>
    </div>
  </div>
</template>

<style>
.picker {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 16px;
  padding: 14px;
  border: 1px solid var(--line-strong);
  background: var(--card);
}

.picker__area {
  position: relative;
  height: 148px;
  background:
    linear-gradient(to top, #000, transparent),
    linear-gradient(to right, #fff, var(--hue));
  cursor: crosshair;
  touch-action: none;
}

.picker__area i {
  position: absolute;
  width: 16px;
  height: 16px;
  margin: -8px 0 0 -8px;
  border: 2px solid #fff;
  border-radius: 50%;
  background: var(--picked);
  box-shadow:
    0 0 0 1px rgba(0, 0, 0, 0.55),
    0 2px 6px rgba(0, 0, 0, 0.4);
  pointer-events: none;
}

/* 色相條 */
.picker__hue {
  appearance: none;
  -webkit-appearance: none;
  width: 100%;
  height: 14px;
  margin: 0;
  background: linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00);
  cursor: pointer;
}

.picker__hue::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 8px;
  height: 22px;
  border: 2px solid #fff;
  background: transparent;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.55);
}

.picker__hue::-moz-range-thumb {
  width: 4px;
  height: 18px;
  border: 2px solid #fff;
  border-radius: 0;
  background: transparent;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.55);
}

.picker__row {
  display: flex;
  align-items: stretch;
  gap: 10px;
}

.picker__chip {
  flex: none;
  width: 54px;
  margin: 0 4px;
  background: var(--picked);
  border: 1px solid var(--line-strong);
  transform: skewX(-10deg);
}

.picker__hex {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 38px;
  padding: 0 12px;
  border: 1px solid var(--line-strong);
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.2em;
  color: var(--text-3);
  transition: border-color 0.2s;
}

.picker__hex:focus-within {
  border-color: var(--accent);
}

.picker__hex input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: none;
  font: inherit;
  font-size: 14px;
  letter-spacing: 0.12em;
  color: var(--text);
}
</style>
