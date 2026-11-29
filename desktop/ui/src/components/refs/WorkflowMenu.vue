<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import type { RefWorkflow } from '../../data/refsStore'
import { messages } from '../../i18n'
import MiniGraph from './MiniGraph.vue'

const props = defineProps<{
  /** 各工作流分組、顯示名稱，以及目前其他條件下的張數 */
  options: { workflow: RefWorkflow; label: string; count: number }[]
  modelValue: string[]
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string[]]; rename: [id: string, name: string] }>()

const m = messages
const open = ref(false)
const root = ref<HTMLElement>()

function toggle(id: string) {
  const next = new Set(props.modelValue)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  emit('update:modelValue', [...next])
}

/* ---------- 命名 ---------- */
const editing = ref<string | null>(null)
const draft = ref('')
const field = ref<HTMLInputElement[]>([])

async function startRename(wf: RefWorkflow) {
  editing.value = wf.id
  draft.value = wf.name ?? ''
  await nextTick()
  field.value[0]?.focus()
}

function commit() {
  if (editing.value) emit('rename', editing.value, draft.value)
  editing.value = null
}

function onOutside(e: PointerEvent) {
  if (open.value && !root.value?.contains(e.target as Node)) {
    open.value = false
    editing.value = null
  }
}

// 選單開著時 Esc 只關選單（或取消命名），不要連帶退回功能大廳
function onEsc(e: KeyboardEvent) {
  if (!open.value) return
  e.stopPropagation()
  if (editing.value) editing.value = null
  else open.value = false
}

onMounted(() => document.addEventListener('pointerdown', onOutside))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>

<!-- 工作流篩選：每一種節點結構一張卡片，附縮小示意圖、技法與張數，可以自己命名 -->
<template>
  <div ref="root" class="fmenu wfmenu" :class="{ 'is-open': open, 'is-active': modelValue.length > 0 }" @keydown.esc="onEsc">
    <button class="fmenu__btn wfmenu__btn" type="button" aria-haspopup="listbox" :aria-expanded="open" @click="open = !open">
      <span>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4">
          <rect x="1.5" y="3" width="4" height="3" />
          <rect x="10.5" y="2" width="4" height="3" />
          <rect x="10.5" y="10" width="4" height="3" />
          <path d="M5.5 4.5c2.5 0 2.5-1 5-1M5.5 4.5c2.5 0 2.5 7 5 7" />
        </svg>
        {{ m.refs.filters.workflow }}
        <b v-if="modelValue.length">{{ modelValue.length }}</b>
        <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6">
          <path d="M2.5 4.5 6 8l3.5-3.5" />
        </svg>
      </span>
    </button>

    <div v-if="open" class="wfmenu__pop" role="listbox" aria-multiselectable="true" :aria-label="m.refs.filters.workflow">
      <div
        v-for="{ workflow, label, count } in options"
        :key="workflow.id"
        class="wfcard"
        :class="{ 'is-on': modelValue.includes(workflow.id), 'is-zero': count === 0 && !modelValue.includes(workflow.id) }"
      >
        <button
          class="wfcard__pick"
          type="button"
          role="option"
          :aria-selected="modelValue.includes(workflow.id)"
          :aria-label="label"
          @click="toggle(workflow.id)"
        />
        <div class="wfcard__graph"><MiniGraph :nodes="workflow.graph.nodes" :links="workflow.graph.links" /></div>
        <div class="wfcard__text">
          <form v-if="editing === workflow.id" class="wfcard__form" @submit.prevent="commit">
            <input ref="field" v-model="draft" type="text" maxlength="40" :placeholder="m.refs.renamePlaceholder" :aria-label="m.refs.rename" @blur="commit" />
          </form>
          <p v-else class="wfcard__name">
            <b :class="{ 'is-auto': !workflow.name }">{{ label }}</b>
            <button class="wfcard__edit" type="button" :aria-label="m.refs.rename" :title="m.refs.rename" @click="startRename(workflow)">
              <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.3">
                <path d="M2 10l.6-2.4L8.4 1.8l1.8 1.8-5.8 5.8zM7.3 2.9l1.8 1.8" />
              </svg>
            </button>
          </p>
          <p class="wfcard__tags">
            <span v-for="t in workflow.techniques" :key="t">{{ m.refs.techniques[t] }}</span>
          </p>
          <p class="wfcard__meta">
            #{{ workflow.id }} · {{ m.refs.nodes(workflow.nodeCount) }}
            <i v-if="workflow.saved" :title="m.refs.inLibrary">{{ m.refs.inLibrary }}</i>
          </p>
        </div>
        <em class="wfcard__count">{{ count }}</em>
      </div>
    </div>
  </div>
</template>

<style>
/* 根元素不設定位：展開的面板以篩選列為基準，寬度可以用滿 */
.wfmenu.fmenu {
  position: static;
}

.wfmenu__btn {
  font-weight: 700;
  color: var(--text);
}

.wfmenu__pop {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 6;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 6px;
  max-width: 940px;
  max-height: min(64vh, 520px);
  padding: 8px;
  overflow-y: auto;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  box-shadow: var(--lift);
  animation: fmenu-in 0.22s var(--ease-out);
}

.wfcard {
  position: relative;
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 10px 12px 10px 10px;
  border: 1px solid var(--line);
  transition:
    border-color 0.15s,
    background-color 0.15s,
    opacity 0.15s;
}

/* 整張卡片都可以點來勾選；命名按鈕疊在上面 */
.wfcard__pick {
  position: absolute;
  inset: 0;
}

.wfcard:hover {
  border-color: var(--text-2);
}

.wfcard.is-on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 9%, transparent);
}

.wfcard.is-zero {
  opacity: 0.45;
}

.wfcard__graph {
  height: 54px;
  padding: 5px;
  background: var(--bg);
  pointer-events: none;
}

.wfcard__text {
  min-width: 0;
  pointer-events: none;
}

.wfcard__name {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13.5px;
  line-height: 1.35;
}

.wfcard__name b {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 還沒命名的工作流：用技法組出來的名稱，樣式弱一點 */
.wfcard__name b.is-auto {
  font-weight: 500;
  color: var(--text-2);
}

.wfcard__edit {
  position: relative;
  flex: none;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  color: var(--text-3);
  pointer-events: auto;
  opacity: 0;
  transition:
    opacity 0.15s,
    color 0.15s;
}

.wfcard:hover .wfcard__edit,
.wfcard__edit:focus-visible {
  opacity: 1;
}

.wfcard__edit:hover {
  color: var(--accent);
}

.wfcard__form {
  position: relative;
  pointer-events: auto;
}

.wfcard__form input {
  width: 100%;
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--accent);
  outline: none;
  background: var(--card);
  color: var(--text);
  font: inherit;
  font-size: 13px;
}

.wfcard__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-top: 3px;
}

.wfcard__tags span {
  padding: 0 6px;
  font-size: 11px;
  line-height: 17px;
  color: var(--text-2);
  background: color-mix(in srgb, var(--text) 8%, transparent);
}

.wfcard__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0 8px;
  margin-top: 3px;
  font-family: var(--font-display);
  font-size: 11px;
  letter-spacing: 0.04em;
  color: var(--text-3);
}

.wfcard__meta i {
  font-family: var(--font-sans);
  font-style: normal;
  letter-spacing: 0;
  color: var(--ok);
}

.wfcard__count {
  font-family: var(--font-display);
  font-size: 17px;
  font-style: normal;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
  pointer-events: none;
}

.wfcard.is-on .wfcard__count {
  color: var(--accent);
}
</style>
