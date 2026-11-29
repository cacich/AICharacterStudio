<script setup lang="ts">
import { isCharacterLora } from '../../data/workflowLoras'
import { text } from '../../i18n/sections/workflows'

defineProps<{
  loras: { name: string; weight?: number | null; clip?: number | null }[]
  /** 標題下的說明；沒給就用存檔時的說明 */
  hint?: string
}>()

/** 要移除的 LoRA 名稱（取消勾選的那些） */
const drop = defineModel<string[]>({ required: true })

const t = text

function toggle(name: string, keep: boolean) {
  drop.value = keep ? drop.value.filter((item) => item !== name) : [...drop.value, name]
}
const strength = (value?: number | null) => (typeof value === 'number' ? value.toFixed(2) : '—')
</script>

<!-- 存成工作流時要保留哪些 LoRA：勾選的保留，取消的從節點圖移除 -->
<template>
  <fieldset class="wlc">
    <legend>
      <b>{{ t.loraChoice.title }}</b>
      <small v-if="drop.length">{{ t.loraChoice.dropped(drop.length) }}</small>
    </legend>
    <p>{{ hint ?? t.loraChoice.hint }}</p>
    <label v-for="lora in loras" :key="lora.name" class="wlc__row" :class="{ 'is-off': drop.includes(lora.name) }">
      <input type="checkbox" :checked="!drop.includes(lora.name)" :aria-label="`${t.loraChoice.keep} ${lora.name}`" @change="toggle(lora.name, ($event.target as HTMLInputElement).checked)" />
      <i />
      <span :title="lora.name">{{ lora.name }}</span>
      <em v-if="isCharacterLora(lora.name)">{{ t.loraChoice.character }}</em>
      <small>{{ strength(lora.weight) }} / {{ strength(lora.clip) }}</small>
    </label>
  </fieldset>
</template>

<style>
.wlc {
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

.wlc legend {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 0;
  font-size: 13px;
}

.wlc legend small {
  font-size: 12px;
  color: var(--accent);
}

.wlc > p {
  margin: 3px 0 8px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--text-3);
}

.wlc .wlc__row {
  flex: none;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 10px;
  padding: 7px 4px;
  border-top: 1px solid var(--line);
  font-size: 13px;
  color: var(--text);
  cursor: pointer;
  transition: color 0.15s;
}

.wlc .wlc__row:last-child {
  border-bottom: 1px solid var(--line);
}

/* 外層表單（例如參考資源的另存表單）對 label、input 另有樣式，這裡都加上 .wlc 提高權重 */

/* 勾選框：斜向小方塊，勾選時填滿主色 */
.wlc .wlc__row input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.wlc .wlc__row i {
  grid-column: 1;
  grid-row: 1;
  width: 15px;
  height: 15px;
  border: 1px solid var(--line-strong);
  background: var(--accent) center / 11px no-repeat;
  background-color: var(--accent);
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12' fill='none' stroke='white' stroke-width='1.8'%3E%3Cpath d='M2.5 6.2 5 8.6l4.6-5.2'/%3E%3C/svg%3E");
  transform: skewX(-10deg);
  transition: background-color 0.15s;
}

.wlc .wlc__row.is-off i {
  background-color: transparent;
  background-image: none;
}

.wlc .wlc__row input:focus-visible + i {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.wlc .wlc__row span {
  overflow: hidden;
  font-family: var(--font-display);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wlc .wlc__row.is-off span {
  color: var(--text-3);
  text-decoration: line-through;
}

.wlc .wlc__row em {
  padding: 0 6px;
  font-size: 11px;
  font-style: normal;
  font-weight: 700;
  line-height: 17px;
  color: var(--on-accent);
  background: var(--accent);
  transform: skewX(-10deg);
}

.wlc .wlc__row small {
  grid-column: 4;
  font-family: var(--font-display);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--text-2);
}
</style>
