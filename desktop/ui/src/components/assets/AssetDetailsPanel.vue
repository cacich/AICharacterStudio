<script setup lang="ts">
import { clampInt } from '../../composables/numbers'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { messages } from '../../i18n'
import { usePersisted } from '../../composables/usePersisted'

const props = defineProps<{ section: string; defaultWidth: number }>()
const panel = ref<HTMLElement>()
const available = ref(window.innerWidth)
const prefs = usePersisted('asset-panel-' + props.section, { width: props.defaultWidth })
// The existing narrow layout overlays the gallery. Leave space to reach it on either layout.
const maximum = computed(() => Math.max(1, available.value - (available.value <= 900 ? 28 : 320)))
const minimum = computed(() => Math.min(260, maximum.value))
const clamp = (value: number) => clampInt(value, minimum.value, maximum.value)
const width = computed(() => clamp(prefs.width))
let observer: ResizeObserver | undefined
let drag: { id: number; x: number; width: number } | undefined

onMounted(() => {
  const parent = panel.value!.parentElement!
  available.value = parent.clientWidth
  observer = new ResizeObserver(() => { available.value = parent.clientWidth })
  observer.observe(parent)
})
onBeforeUnmount(() => observer?.disconnect())

function start(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary) return
  event.preventDefault()
  const handle = event.currentTarget as HTMLElement
  handle.focus({ preventScroll: true })
  handle.setPointerCapture(event.pointerId)
  drag = { id: event.pointerId, x: event.clientX, width: width.value }
}
function move(event: PointerEvent) {
  if (drag?.id === event.pointerId) prefs.width = clamp(drag.width + drag.x - event.clientX)
}
</script>

<template>
  <aside ref="panel" class="ao__panel" :style="{ width: width + 'px' }">
    <div class="asset-panel-grip" role="separator" tabindex="0" aria-orientation="vertical"
      :aria-label="messages.jobs.resize" :title="messages.jobs.resize"
      :aria-valuemin="minimum" :aria-valuemax="maximum" :aria-valuenow="width"
      @pointerdown="start" @pointermove="move" @dragstart.prevent @lostpointercapture="drag = undefined"
      @keydown.left.stop.prevent="prefs.width = clamp(width + 24)"
      @keydown.right.stop.prevent="prefs.width = clamp(width - 24)"
      @dblclick="prefs.width = defaultWidth" />
    <slot />
  </aside>
</template>

<style>
.asset-panel-grip {
  position: absolute;
  z-index: 5;
  inset: 0 auto 0 -6px;
  width: 12px;
  cursor: col-resize;
  touch-action: none;
  user-select: none;
}
.asset-panel-grip::after {
  content: '';
  position: absolute;
  inset: 45% auto 45% 4px;
  width: 3px;
  background: var(--line-strong);
}
.asset-panel-grip:is(:hover, :focus-visible, :active)::after {
  inset-block: 0;
  background: var(--accent);
}
</style>
