<script setup lang="ts">
import { computed } from 'vue'
import { useGenerateStore, type Assistant } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
import { openSetup } from './genUi'
import { useMenu } from './menu'

const props = defineProps<{
  /** 助手的 id */
  modelValue: string
}>()

const emit = defineEmits<{ 'update:modelValue': [id: string] }>()

const t = text
const gen = useGenerateStore()
const { open, button, pop, place, popStyle, toggle, close, onArrow } = useMenu(292)

/** 指定的助手還沒連線時，實際會用的是第一個連得上的 */
const current = computed(() => gen.state.assistants.find((a) => a.id === props.modelValue && a.connected) ?? gen.state.assistants.find((a) => a.connected) ?? gen.state.assistants[0])

const pick = (id: string) => emit('update:modelValue', id)

function choose(assistant: Assistant) {
  // 還沒設定的助手：先開連線設定，存了才會切過去
  if (!assistant.connected) return openSetup(assistant.id, pick)
  pick(assistant.id)
  close()
}
</script>

<!-- 助手選擇器：看得到在跟誰說話、各家的連線狀態，也從這裡進連線設定 -->
<template>
  <button ref="button" class="gpai" type="button" aria-haspopup="listbox" :aria-expanded="open" :aria-label="t.chat.talkingTo(current.name)" :title="t.chat.talkingTo(current.name)" :class="{ 'is-open': open }" @click="toggle">
    <span>
      <b class="gen-avatar is-on">{{ current.name.slice(0, 1) }}</b>
      <strong>{{ current.name }}<small v-if="current.model"> · {{ current.model }}{{ current.effort ? ' / ' + current.effort : '' }}</small></strong>
      <i class="gpai__dot" :class="{ 'is-off': !current.connected }" />
      <svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M2.5 4.5 6 8l3.5-3.5" /></svg>
    </span>
  </button>

  <Teleport defer to="#gen-layer">
    <div v-if="open" ref="pop" class="gpai__pop" role="listbox" :aria-label="t.brief.assistant" :class="{ 'is-up': place.up }" :style="popStyle" @keydown.down.prevent="onArrow($event, 1)" @keydown.up.prevent="onArrow($event, -1)">
      <div v-for="assistant in gen.state.assistants" :key="assistant.id" class="gpai__row" :class="{ 'is-on': assistant.id === current.id && assistant.connected, 'is-off': !assistant.connected }">
        <button type="button" role="option" :aria-selected="assistant.id === current.id && assistant.connected" @click="choose(assistant)">
          <b class="gen-avatar">{{ assistant.name.slice(0, 1) }}</b>
          <span>
            <strong>{{ assistant.name }}</strong>
            <small>{{ t.brief.via[assistant.via] }}<code v-if="assistant.target">{{ assistant.model || assistant.target }}{{ assistant.effort ? ' / ' + assistant.effort : '' }}</code></small>
          </span>
          <em class="badge" :class="assistant.connected ? 'is-done' : 'is-queued'"><i />{{ assistant.connected ? t.brief.connected : t.brief.notSet }}</em>
        </button>
        <button class="gen-ibtn" type="button" :aria-label="`${assistant.name} ${t.brief.setup}`" :title="t.brief.setup" @click="openSetup(assistant.id, pick)">
          <svg viewBox="0 0 14 14" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 4h6M11 4h1M2 10h1M6 10h6" /><circle cx="9.5" cy="4" r="1.5" /><circle cx="4.5" cy="10" r="1.5" /></svg>
        </button>
      </div>
    </div>
  </Teleport>
</template>

<style>
.gpai {
  flex: none;
  height: 32px;
  padding: 0 10px 0 7px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  font-size: 13px;
  color: var(--text);
  transform: skewX(-10deg);
  transition: border-color 0.2s;
}

.gpai > span {
  display: flex;
  align-items: center;
  gap: 8px;
  transform: skewX(10deg);
}

.gpai .gen-avatar {
  width: 22px;
  height: 22px;
  font-size: 12px;
}

.gpai strong {
  font-weight: 700;
  white-space: nowrap;
}

.gpai svg {
  color: var(--text-2);
  transition: rotate 0.25s var(--ease-out);
}

.gpai:hover,
.gpai.is-open {
  border-color: var(--accent);
}

.gpai.is-open svg {
  rotate: 180deg;
}

/* 連線狀態：實心是已連線，空心是還沒設定 */
.gpai__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--ok);
}

.gpai__dot.is-off {
  background: none;
  box-shadow: inset 0 0 0 1.5px var(--warn);
}

.gpai__pop {
  position: absolute;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  overflow-y: auto;
  border: 1px solid var(--line-strong);
  background: var(--card-hover);
  box-shadow: var(--lift);
  pointer-events: auto;
  animation: gsel-in 0.2s var(--ease-out);
}

.gpai__pop.is-up {
  translate: 0 -100%;
  animation-name: gsel-in-up;
}

.gpai__row {
  flex: none;
  display: flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--line-strong);
  transition:
    border-color 0.2s,
    background-color 0.2s;
}

.gpai__row.is-on {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 9%, transparent);
}

.gpai__row.is-off {
  border-style: dashed;
  border-left-style: solid;
}

.gpai__row > button:first-child {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 7px 4px 7px 9px;
  text-align: left;
}

.gpai__row > button:first-child:hover strong {
  color: var(--accent);
}

.gpai__row > button:first-child:focus-visible {
  outline-offset: -2px;
}

.gpai__row > button > span {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.gpai__row strong {
  font-size: 14px;
  line-height: 1.3;
  transition: color 0.15s;
}

.gpai__row small {
  display: flex;
  gap: 6px;
  overflow: hidden;
  font-size: 11.5px;
  white-space: nowrap;
  color: var(--text-3);
}

.gpai__row code {
  overflow: hidden;
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  text-overflow: ellipsis;
}

.gpai__row.is-on .gen-avatar {
  color: var(--on-accent);
  background: var(--accent);
}

.gpai__row .badge {
  flex: none;
  padding: 0 7px;
  font-size: 11.5px;
  font-style: normal;
}

.gpai__row .gen-ibtn {
  margin-right: 7px;
}
</style>
