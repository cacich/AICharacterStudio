<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  modelValue: number
  min: number
  max: number
  step: number
  label: string
  /** 不顯示標題，滑桿和數字排成一列（LoRA 列用） */
  inline?: boolean
}>()

const emit = defineEmits<{ 'update:modelValue': [value: number] }>()

const digits = computed(() => (String(props.step).split('.')[1] ?? '').length)
const percent = computed(() => `${Math.min(100, Math.max(0, ((props.modelValue - props.min) / (props.max - props.min)) * 100))}%`)

/** 夾在範圍內，並對齊步幅 */
function commit(raw: string) {
  const value = Number(raw)
  if (raw === '' || Number.isNaN(value)) return
  const snapped = Math.round(value / props.step) * props.step
  emit('update:modelValue', Number(Math.min(props.max, Math.max(props.min, snapped)).toFixed(digits.value)))
}

function onChange(e: Event) {
  const input = e.target as HTMLInputElement
  commit(input.value)
  // 超出範圍被夾回原值時畫面不會重繪，先把輸入框改回來；值有變的話下一拍會更新成新的
  input.value = String(props.modelValue)
}
</script>

<!-- 數值：滑桿加輸入框，兩邊同步 -->
<template>
  <div class="gsl" :class="{ 'gsl--inline': inline }">
    <span v-if="!inline" class="gsl__label">{{ label }}</span>
    <input
      class="gsl__range"
      type="range"
      :min="min"
      :max="max"
      :step="step"
      :value="modelValue"
      :aria-label="label"
      :style="{ '--p': percent }"
      @input="commit(($event.target as HTMLInputElement).value)"
    />
    <input
      class="gsl__num"
      type="number"
      :min="min"
      :max="max"
      :step="step"
      :value="modelValue"
      :aria-label="label"
      @change="onChange"
    />
  </div>
</template>

<style>
.gsl {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 68px;
  align-items: center;
  gap: 4px 10px;
  min-width: 0;
}

.gsl__label {
  grid-column: 1;
  overflow: hidden;
  font-size: 12.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--text-2);
}

.gsl:not(.gsl--inline) .gsl__num {
  grid-column: 2;
  grid-row: 1;
}

.gsl:not(.gsl--inline) .gsl__range {
  grid-column: 1 / -1;
  grid-row: 2;
}

.gsl--inline {
  grid-template-columns: minmax(60px, 1fr) 60px;
}

/* 軌道：左邊已經走過的部分用主色 */
.gsl__range {
  appearance: none;
  -webkit-appearance: none;
  width: 100%;
  height: 18px;
  margin: 0;
  background: linear-gradient(to right, var(--accent) var(--p), var(--line-strong) var(--p)) center / 100% 3px no-repeat;
  cursor: pointer;
}

.gsl__range::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 9px;
  height: 18px;
  border: 0;
  background: var(--text);
  transform: skewX(-10deg);
  transition: background-color 0.15s;
}

.gsl__range::-moz-range-thumb {
  width: 9px;
  height: 18px;
  border: 0;
  border-radius: 0;
  background: var(--text);
  transform: skewX(-10deg);
}

.gsl__range:hover::-webkit-slider-thumb,
.gsl__range:focus-visible::-webkit-slider-thumb {
  background: var(--accent);
}

.gsl__range:hover::-moz-range-thumb,
.gsl__range:focus-visible::-moz-range-thumb {
  background: var(--accent);
}

.gsl__range:focus-visible {
  outline-offset: 1px;
}

.gsl__num {
  width: 100%;
  height: 28px;
  padding: 0 4px 0 8px;
  border: 1px solid var(--line-strong);
  outline: none;
  background: var(--card);
  color: var(--text);
  font-family: var(--font-display);
  font-size: 13.5px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  transition:
    border-color 0.15s,
    box-shadow 0.15s;
}

.gsl__num:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 20%, transparent);
}
</style>
