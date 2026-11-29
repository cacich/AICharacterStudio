<script setup lang="ts">
import { onBeforeUnmount } from 'vue'
import { album, configure, levels, rangePreview, type BackgroundRange } from '../composables/lobbyBackground'

const props = withDefaults(defineProps<{ field: BackgroundRange; label: string; max?: number }>(), { max: 100 })
function preview(event: Event) {
  const value = (event.target as HTMLInputElement).valueAsNumber
  rangePreview[props.field] = value === album.value[props.field] ? undefined : value
}
async function save(event: Event) {
  const field = props.field
  const value = (event.target as HTMLInputElement).valueAsNumber
  await configure({ [field]: value })
  if (rangePreview[field] === value) delete rangePreview[field]
}
onBeforeUnmount(() => { delete rangePreview[props.field] })
</script>

<template>
  <label class="bg-set__field bg-set__fade">
    <span><b>{{ label }}</b><output>{{ levels[field] }}%</output></span>
    <input type="range" min="0" :max="max" :value="levels[field]" :aria-label="label"
      :aria-valuetext="levels[field] + '%'" :style="{ '--fill': (levels[field] / max * 100) + '%' }"
      @input="preview" @change="save" @pointercancel="delete rangePreview[field]" />
  </label>
</template>

<style scoped>
span { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
output { color: var(--accent); font: 700 14px var(--font-display); }
input { appearance: none; width: 100%; height: 24px; margin: 0; cursor: pointer; background: transparent; }
input::-webkit-slider-runnable-track { height: 5px; background: linear-gradient(to right, var(--accent) var(--fill), var(--line-strong) var(--fill)); }
input::-webkit-slider-thumb { appearance: none; width: 15px; height: 17px; margin-top: -6px; transform: skewX(var(--studio-slant)); background: var(--accent); border: 2px solid var(--card); }
</style>
