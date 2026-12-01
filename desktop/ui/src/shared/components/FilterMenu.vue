<script setup lang="ts">
// 多選的篩選下拉：我的產出、LoRA 一覽、工作流管理、參考資源與任務歷史共用
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { popoverLeft } from '../../composables/popover'

const props = defineProps<{
  label: string
  options: { value: string; count: number; label?: string }[]
  modelValue: string[]
  /** 清單開在按鈕正下方（預設是以外層容器為基準、用滿寬度）；放不下時會自動往另一邊移 */
  anchored?: boolean
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string[]] }>()

const open = ref(false)
const root = ref<HTMLElement>()
const pop = ref<HTMLElement>()
const shift = ref(0)

async function toggleOpen() {
  open.value = !open.value
  if (!open.value || !props.anchored) return
  shift.value = 0
  await nextTick()
  if (root.value && pop.value) shift.value = popoverLeft(root.value, pop.value.offsetWidth)
}

function toggle(value: string) {
  const next = new Set(props.modelValue)
  if (next.has(value)) next.delete(value)
  else next.add(value)
  emit('update:modelValue', [...next])
}

function onOutside(e: PointerEvent) {
  if (open.value && !root.value?.contains(e.target as Node)) open.value = false
}

// 選單開著時 Esc 只關選單，不要連帶退回功能大廳
function onEsc(e: KeyboardEvent) {
  if (!open.value) return
  e.stopPropagation()
  open.value = false
}

onMounted(() => document.addEventListener('pointerdown', onOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>

<!-- 可複選的篩選下拉：選項旁顯示符合的任務數 -->
<template>
  <div ref="root" class="fmenu" :class="{ 'is-open': open, 'is-active': modelValue.length > 0, 'is-anchored': anchored }" @keydown.esc="onEsc">
    <button class="fmenu__btn" type="button" aria-haspopup="listbox" :aria-expanded="open" @click="toggleOpen">
      <span>
        {{ label }}
        <b v-if="modelValue.length">{{ modelValue.length }}</b>
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M2.5 4.5 6 8l3.5-3.5" />
        </svg>
      </span>
    </button>

    <div
      v-if="open"
      ref="pop"
      class="fmenu__pop"
      role="listbox"
      aria-multiselectable="true"
      :aria-label="label"
      :style="anchored ? { left: `${shift}px` } : undefined"
    >
      <button
        v-for="option in options"
        :key="option.value"
        class="fmenu__opt"
        type="button"
        role="option"
        :aria-selected="modelValue.includes(option.value)"
        :class="{ 'is-zero': option.count === 0 && !modelValue.includes(option.value) }"
        @click="toggle(option.value)"
      >
        <i class="fmenu__check" />
        <span>{{ option.label ?? option.value }}</span>
        <em>{{ option.count }}</em>
      </button>
    </div>
  </div>
</template>

<style>
/* 刻意不設定位：展開的清單以外層容器為基準，窄版面也能用滿寬度 */
.fmenu__btn {
  height: 30px;
  padding: 0 10px;
  border: 1px solid var(--line-strong);
  font-size: 12.5px;
  color: var(--text-2);
  transform: skewX(-10deg);
  transition:
    border-color 0.2s,
    color 0.2s,
    background-color 0.2s;
}

.fmenu__btn span {
  display: flex;
  align-items: center;
  gap: 8px;
  white-space: nowrap;
  transform: skewX(10deg);
}

.fmenu__btn b {
  min-width: 18px;
  padding: 0 5px;
  font-family: var(--font-display);
  font-size: 11px;
  line-height: 18px;
  text-align: center;
  color: var(--on-accent);
  background: var(--accent);
}

.fmenu__btn svg {
  transition: rotate 0.25s var(--ease-out);
}

.fmenu__btn:hover,
.fmenu.is-open .fmenu__btn {
  border-color: var(--text-2);
  color: var(--text);
}

.fmenu.is-active .fmenu__btn {
  border-color: var(--accent);
  color: var(--text);
}

.fmenu.is-open .fmenu__btn svg {
  rotate: 180deg;
}

.fmenu__pop {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 5;
  max-width: 420px;
  max-height: 300px;
  padding: 6px;
  overflow-y: auto;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  box-shadow: var(--lift);
  animation: fmenu-in 0.22s var(--ease-out);
}

@keyframes fmenu-in {
  from {
    opacity: 0;
    translate: 0 -6px;
  }
}

/* 錨定在按鈕下方的版本 */
.fmenu.is-anchored {
  position: relative;
}

.fmenu.is-anchored .fmenu__pop {
  right: auto;
  width: 270px;
  max-width: none;
}

.fmenu__opt {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 8px 10px;
  font-size: 13px;
  text-align: left;
  color: var(--text-2);
  transition:
    background-color 0.15s,
    color 0.15s;
}

.fmenu__opt span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fmenu__opt em {
  font-family: var(--font-display);
  font-size: 12px;
  font-style: normal;
  color: var(--text-3);
}

.fmenu__opt:hover {
  background: color-mix(in srgb, var(--accent) 10%, transparent);
  color: var(--text);
}

.fmenu__check {
  flex: none;
  width: 14px;
  height: 14px;
  border: 1px solid var(--line-strong);
  transform: skewX(-10deg);
  transition:
    background-color 0.15s,
    border-color 0.15s;
}

.fmenu__opt[aria-selected='true'] {
  color: var(--text);
}

/* 目前其他條件下沒有任何任務的選項 */
.fmenu__opt.is-zero {
  opacity: 0.4;
}

.fmenu__opt[aria-selected='true'] .fmenu__check {
  border-color: var(--accent);
  background: var(--accent);
}
</style>
