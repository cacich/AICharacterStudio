<script setup lang="ts">
import { computed } from 'vue'
import { useMenu } from './menu'

const props = defineProps<{
  modelValue: string
  options: { value: string; label: string; hint?: string }[]
  /** 給輔助工具的名稱 */
  label: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const { open, button, pop, place, popStyle, toggle, close, onArrow } = useMenu()
const current = computed(() => props.options.find((option) => option.value === props.modelValue))

function choose(value: string) {
  emit('update:modelValue', value)
  close()
}
</script>

<!-- 單選下拉：清單掛到整頁的浮層，不會被欄位邊界裁掉 -->
<template>
  <button ref="button" class="gsel" type="button" aria-haspopup="listbox" :aria-expanded="open" :aria-label="label" :class="{ 'is-open': open }" @click="toggle">
    <span>
      <b>{{ current?.label ?? modelValue }}</b>
      <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
    </span>
  </button>

  <Teleport defer to="#gen-layer">
    <div v-if="open" ref="pop" class="gsel__pop" role="listbox" :aria-label="label" :class="{ 'is-up': place.up }" :style="popStyle" @keydown.down.prevent="onArrow($event, 1)" @keydown.up.prevent="onArrow($event, -1)">
      <button v-for="option in options" :key="option.value" type="button" role="option" :aria-selected="option.value === modelValue" @click="choose(option.value)">
        <span>{{ option.label }}</span>
        <em v-if="option.hint">{{ option.hint }}</em>
      </button>
    </div>
  </Teleport>
</template>

<style>
.gsel {
  width: 100%;
  height: 32px;
  padding: 0 10px 0 12px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  font-size: 13px;
  text-align: left;
  color: var(--text);
  transform: skewX(-10deg);
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.gsel > span {
  display: flex;
  align-items: center;
  gap: 8px;
  transform: skewX(10deg);
}

.gsel b {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gsel svg {
  flex: none;
  color: var(--text-2);
  transition: rotate 0.25s var(--ease-out);
}

.gsel:hover,
.gsel.is-open {
  border-color: var(--accent);
}

.gsel.is-open svg {
  rotate: 180deg;
}

.gsel__pop {
  position: absolute;
  z-index: 3;
  padding: 5px;
  overflow-y: auto;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  box-shadow: var(--lift);
  pointer-events: auto;
  animation: gsel-in 0.2s var(--ease-out);
}

/* 往上開：以按鈕上緣為底 */
.gsel__pop.is-up {
  translate: 0 -100%;
  animation-name: gsel-in-up;
}

@keyframes gsel-in {
  from {
    opacity: 0;
    translate: 0 -6px;
  }
}

@keyframes gsel-in-up {
  from {
    opacity: 0;
    translate: 0 calc(-100% + 6px);
  }
}

.gsel__pop button {
  display: flex;
  align-items: baseline;
  gap: 10px;
  width: 100%;
  padding: 7px 10px;
  border-left: 2px solid transparent;
  font-size: 13px;
  text-align: left;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.gsel__pop button span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.gsel__pop button em {
  flex: none;
  font-family: var(--font-display);
  font-size: 11.5px;
  font-style: normal;
  color: var(--text-3);
}

.gsel__pop button:hover,
.gsel__pop button:focus-visible {
  outline: none;
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--text);
}

.gsel__pop button[aria-selected='true'] {
  border-left-color: var(--accent);
  font-weight: 700;
  color: var(--text);
}
</style>
