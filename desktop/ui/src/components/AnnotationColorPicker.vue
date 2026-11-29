<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import eyedropperIcon from './eyedropper.svg'

const color = defineModel<string>({ required: true })
const emit = defineEmits<{ sample: []; cancelSample: [] }>()
defineProps<{ sampling: boolean }>()
const panel = ref<HTMLDetailsElement>()
const modes = ['RGB', 'HSL', 'HEX'] as const
const mode = ref(0)
const hue = ref(0)
const saturation = ref(0)
const brightness = ref(1)
const rgb = computed(() => [1, 3, 5].map(i => parseInt(color.value.slice(i, i + 2), 16)))
const lightness = computed(() => brightness.value * (1 - saturation.value / 2))
const hslSaturation = computed(() => {
  const l = lightness.value
  return l === 0 || l === 1 ? 0 : (brightness.value - l) / Math.min(l, 1 - l)
})
const values = computed(() => mode.value === 0 ? rgb.value : [
  Math.round(hue.value), Math.round(hslSaturation.value * 100), Math.round(lightness.value * 100),
])
function hexFromRGB(channels: number[]) {
  return '#' + channels.map(c => Math.round(c).toString(16).padStart(2, '0')).join('')
}
function currentHex() {
  const chroma = brightness.value * saturation.value
  const sector = hue.value % 360 / 60
  const x = chroma * (1 - Math.abs(sector % 2 - 1))
  const components = [[chroma,x,0], [x,chroma,0], [0,chroma,x], [0,x,chroma], [x,0,chroma], [chroma,0,x]]
  return hexFromRGB(components[Math.floor(sector)].map(c => (c + brightness.value - chroma) * 255))
}
watch(color, () => {
  if (currentHex() === color.value) return
  const [r, g, b] = rgb.value.map(c => c / 255)
  const max = Math.max(r, g, b)
  const delta = max - Math.min(r, g, b)
  brightness.value = max
  saturation.value = max ? delta / max : 0
  if (delta) {
    const sector = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
    hue.value = (sector * 60 + 360) % 360
  }
}, { immediate: true })

function editField(event: Event, index = 0) {
  const input = event.target as HTMLInputElement
  if (mode.value === 2) {
    const hex = input.value.trim().replace(/^#/, '')
    if (/^[0-9a-f]{6}$/i.test(hex)) color.value = '#' + hex.toLowerCase()
    input.value = color.value
    return
  }
  const limit = mode.value === 0 ? 255 : index === 0 ? 360 : 100
  const value = Number(input.value.trim().replace(/[%°]$/, ''))
  if (Number.isFinite(value)) {
    const channels = [...values.value]
    channels[index] = Math.max(0, Math.min(limit, Math.round(value)))
    if (mode.value === 0) color.value = hexFromRGB(channels)
    else {
      const [h, s, l] = channels
      hue.value = h
      brightness.value = (l + s * Math.min(l, 100 - l) / 100) / 100
      saturation.value = brightness.value ? 2 * (1 - l / 100 / brightness.value) : 0
      color.value = currentHex()
    }
  }
  input.value = String(values.value[index])
}
function choosePoint(event: PointerEvent) {
  const plane = event.currentTarget as HTMLElement
  if (event.type === 'pointerdown') {
    if (!event.isPrimary || event.button !== 0) return
    plane.setPointerCapture(event.pointerId)
  } else if (!plane.hasPointerCapture(event.pointerId)) return
  const rect = plane.getBoundingClientRect()
  saturation.value = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
  brightness.value = 1 - Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
  color.value = currentHex()
}
function adjustPoint(event: KeyboardEvent) {
  const step = event.shiftKey ? 0.1 : 0.01
  switch (event.key) {
    case 'ArrowLeft': saturation.value = Math.max(0, saturation.value - step); break
    case 'ArrowRight': saturation.value = Math.min(1, saturation.value + step); break
    case 'ArrowUp': brightness.value = Math.min(1, brightness.value + step); break
    case 'ArrowDown': brightness.value = Math.max(0, brightness.value - step); break
    default: return
  }
  event.preventDefault()
  color.value = currentHex()
}
function close() {
  if (panel.value) panel.value.open = false
}
function leave(event: FocusEvent) {
  if (!panel.value?.contains(event.relatedTarget as Node | null)) close()
}
function escape(event: KeyboardEvent) {
  if (!panel.value?.open) return
  event.preventDefault()
  event.stopPropagation()
  close()
  panel.value.querySelector('summary')?.focus()
}
</script>

<template>
  <details ref="panel" @focusout="leave" @keydown.esc="escape">
    <summary :title="color" @click="emit('cancelSample')">{{ sampling ? '點圖取色' : '顏色' }} <span :style="{ backgroundColor: color }" /></summary>
    <div class="palette" :style="{ '--hue': 'hsl(' + hue + ' 100% 50%)' }">
      <div class="plane" tabindex="0" role="group" aria-label="飽和度與明度，方向鍵調整" @pointerdown="choosePoint" @pointermove="choosePoint" @keydown="adjustPoint">
        <i :style="{ left: saturation * 100 + '%', top: (1 - brightness) * 100 + '%', backgroundColor: color }" />
      </div>
      <div class="adjust">
        <button type="button" aria-label="滴管・從圖片取色" title="滴管・從圖片取色" @click="close(); emit('sample')"><img :src="eyedropperIcon" alt="" /></button>
        <span class="preview" :style="{ backgroundColor: color }" />
        <input class="hue" aria-label="色相" type="range" min="0" max="360" :value="hue" @input="hue = Number(($event.target as HTMLInputElement).value); color = currentHex()" />
      </div>
      <div class="fields" @keydown.enter.prevent="($event.target as HTMLElement).blur()">
        <label v-if="mode === 2"><input aria-label="筆色色碼" maxlength="7" :value="color" @change="editField($event)" /> HEX</label>
        <template v-else>
          <label v-for="(name, i) in modes[mode]" :key="name">
            <input :aria-label="name" inputmode="numeric" maxlength="4" :value="values[i]" @change="editField($event, i)" />{{ name }}
          </label>
        </template>
        <button type="button" title="切換 RGB、HSL、HEX" aria-label="切換色碼格式" @keydown.enter.stop @click="mode = (mode + 1) % modes.length">↕</button>
      </div>
    </div>
  </details>
</template>

<style scoped>
details { position: relative }
summary { display: flex; align-items: center; gap: 5px; padding: 5px 8px; cursor: pointer }
summary span { width: 22px; height: 22px; border: 2px solid #ddd }
.palette { position: absolute; z-index: 1; bottom: 100%; left: 50%; transform: translateX(-50%); width: min(234px, calc(100vw - 32px)); background: #fff; color: #181818; border: 1px solid #aaa; box-shadow: 0 3px 12px #0004; color-scheme: light; font: 13px/1.4 "Segoe UI", sans-serif }
.plane { position: relative; height: 138px; overflow: hidden; background: linear-gradient(transparent, #000), linear-gradient(to right, #fff, var(--hue)); cursor: crosshair; touch-action: none }
.plane i { position: absolute; width: 12px; height: 12px; border: 2px solid white; border-radius: 50%; box-shadow: 0 0 0 1px #333; transform: translate(-50%, -50%); pointer-events: none }
.adjust { display: grid; grid-template-columns: 30px 32px minmax(0, 1fr); align-items: center; gap: 5px; padding: 7px 12px 6px 6px }
.preview { width: 32px; height: 32px; border-radius: 50%; border: 1px solid #0002 }
button { display: grid; place-items: center; padding: 0; color: inherit; background: transparent; cursor: pointer }
button:hover { background: #eee }
button img { width: 20px; height: 20px }
.adjust button { height: 32px }
.hue { appearance: none; margin: 0; width: 100%; height: 12px; border-radius: 3px; background: linear-gradient(to right, red, yellow, lime, cyan, blue, magenta, red) }
.hue::-webkit-slider-thumb { appearance: none; width: 16px; height: 16px; border: 2px solid white; border-radius: 50%; box-shadow: 0 0 2px #333; background: var(--hue) }
.fields { display: flex; align-items: end; gap: 5px; padding: 0 8px 9px 20px }
.fields label { display: grid; grid-template-columns: minmax(0, 1fr); flex: 1; min-width: 0; gap: 5px; text-align: center }
.fields input { width: 100%; min-width: 0; height: 32px; padding: 2px; border: 1px solid #bbb; background: white; color: #111; font: inherit; text-align: center }
.fields button { width: 18px; height: 20px }
@media (max-width: 700px) {
  details { position: static }
}
</style>
