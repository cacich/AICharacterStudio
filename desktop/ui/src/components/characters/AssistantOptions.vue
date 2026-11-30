<script lang="ts">
import { genPrefs, useGenerateStore, type Assistant } from '../../data/generateStore'
import { effortChoices, modelChoices } from '../generate/assistantChoices'

export interface AssistantChoice {
  assistant: string
  /** 空字串：沿用助手連線設定裡的模型 */
  model: string
  /** 空字串：沿用助手連線設定裡的推理強度 */
  effort: string
}

/** 角色的 AI 功能預設用的模型與推理強度；其他助手沿用連線設定 */
export const CHARACTER_AI_PRESETS: Record<string, { model: string; effort: string }> = {
  claude: { model: 'claude-opus-5-5', effort: 'high' },
  codex: { model: 'gpt-6.2-sol', effort: 'high' },
  gemini: { model: 'gemini-4-neon', effort: 'high' },
}

export function presetFor(assistant: string): Pick<AssistantChoice, 'model' | 'effort'> {
  if (assistant === 'gemini') {
    const found = useGenerateStore().state.assistants.find((a) => a.id === 'gemini')
    if (found && found.via !== 'cli') return { model: '', effort: '' }
  }
  return { ...(CHARACTER_AI_PRESETS[assistant] ?? { model: '', effort: '' }) }
}

/** 預設用圖片生成目前選的助手，模型與推理強度用上面的預設 */
export function defaultChoice(): AssistantChoice {
  const gen = useGenerateStore()
  const connected = gen.state.assistants.filter((a) => a.connected)
  const assistant = connected.find((a) => a.id === genPrefs.assistant)?.id ?? connected[0]?.id ?? ''
  return { assistant, ...presetFor(assistant) }
}

/** 送給後端的助手設定：這次指定的模型與推理強度蓋過連線設定 */
export function assistantConfig(choice: AssistantChoice): Assistant | null {
  const found = useGenerateStore().state.assistants.find((a) => a.id === choice.assistant && a.connected)
  if (!found) return null
  const model = choice.model.trim() || found.model || ''
  const allowedEfforts = effortChoices(found.id, model, found.via)
  const inheritedEffort = found.effort && allowedEfforts.includes(found.effort) ? found.effort : ''
  const effort = choice.effort || inheritedEffort
  return { ...found, model, effort }
}
</script>

<script setup lang="ts">
import { computed, watch } from 'vue'
import { text as genText } from '../../i18n/sections/generate'
import { text as t } from '../../i18n/sections/characters'
import UiSelect from '../../../../../frontend/src/components/UiSelect.vue'

/** 助手、模型、推理強度三個選項；角色的 AI 填寫與試產比對共用 */
const choice = defineModel<AssistantChoice>({ required: true })
const gen = useGenerateStore()
const assistants = computed(() => gen.state.assistants.filter((a) => a.connected))
const current = computed(() => assistants.value.find((a) => a.id === choice.value.assistant))
const models = computed(() => modelChoices(current.value?.id, current.value?.via))
const efforts = computed(() => effortChoices(current.value?.id, choice.value.model.trim() || current.value?.model || '', current.value?.via))

// 換助手時帶入該助手的預設模型與強度；強度不適用目前的模型時清掉
watch(() => choice.value.assistant, (id) => Object.assign(choice.value, presetFor(id)))
watch(efforts, (levels) => { if (choice.value.effort && !levels.includes(choice.value.effort)) choice.value.effort = '' })
</script>

<template>
  <div class="chrai">
    <label><span>{{ t.autofill.assistant }}</span>
      <UiSelect v-model="choice.assistant" class="chraf__input" :options="assistants.map((a) => ({ value: a.id, label: a.name }))" :label="t.autofill.assistant" />
    </label>
    <label><span>{{ genText.setup.model }}</span>
      <UiSelect v-model="choice.model" class="chraf__input" editable :options="models" :label="genText.setup.model" :maxlength="120" spellcheck="false"
        :placeholder="current?.model ? `${genText.setup.defaultModel}（${current.model}）` : genText.setup.defaultModel" />
    </label>
    <label><span>{{ genText.setup.effort }}</span>
      <UiSelect v-model="choice.effort" class="chraf__input" :disabled="!efforts.length" :label="genText.setup.effort"
        :options="[{ value: '', label: current?.effort ? `${genText.setup.defaultModel}（${current.effort}）` : genText.setup.defaultModel }, ...efforts]" />
    </label>
  </div>
</template>

<style>
.chrai { display:grid; grid-template-columns:minmax(0,0.8fr) minmax(0,1.3fr) minmax(0,0.9fr); gap:10px }
.chrai label { display:flex; flex-direction:column; gap:4px; min-width:0; font-size:12.5px; color:var(--text-2) }
@media (max-width:760px) { .chrai { grid-template-columns:1fr } }
</style>
