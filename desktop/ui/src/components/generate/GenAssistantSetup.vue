<script setup lang="ts">
import {live} from '../../data/workstation'
import {desk} from '../../data/production'
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { motionMs } from '../../composables/motion'
import { useGenerateStore } from '../../data/generateStore'
import { text } from '../../i18n/sections/generate'
import { text as extraText } from '../../i18n/sections/generateExtra'
import { closeSetup, genUi, notify } from './genUi'
import { effortChoices as listEfforts, modelChoices as listModels } from './assistantChoices'
import UiSelect from '../../shared/components/UiSelect.vue'

const t = text
const gen = useGenerateStore()

const assistant = computed(() => gen.state.assistants.find((a) => a.id === genUi.setup) ?? null)
const draft = reactive({ name: '', via: 'cli' as 'cli' | 'api', target: '', model: '', effort: '' })
const test = ref<'idle' | 'testing' | 'ok'>('idle')
const first = ref<HTMLInputElement>()
let timer = 0

/** 各家常見的預設值，省得從空白開始填 */
const SUGGEST: Record<string, { cli: string; api: string }> = {
  claude: { cli: 'claude', api: 'https://api.anthropic.com/v1/messages' },
  codex: { cli: 'codex', api: 'https://api.openai.com/v1/responses' },
  gemini: { cli: 'agy', api: 'https://generativelanguage.googleapis.com/v1beta' },
}

const modelChoices = computed(() => listModels(assistant.value?.id, draft.via))
const effortChoices = computed(() => listEfforts(assistant.value?.id, draft.model, draft.via))
watch(effortChoices, levels => { if (!levels.includes(draft.effort)) draft.effort = '' })

watch(assistant, async (value) => {
  if (!value) return
  const target = value.id === 'gemini' && value.via === 'cli' && (!value.target || value.target === 'gemini')
    ? SUGGEST.gemini.cli
    : value.target || SUGGEST[value.id]?.[value.via] || ''
  Object.assign(draft, { name: value.name, model: value.model || '', effort: value.effort || '', via: value.via, target })
  test.value = 'idle'
  await nextTick()
  first.value?.focus()
})

const connection = computed(() => JSON.stringify([assistant.value?.id, draft.via, draft.target, draft.model, draft.effort]))
watch(connection, () => { test.value = 'idle' })
function setVia(via: 'cli' | 'api') {
  if (draft.via === via) return
  // 換連線方式時，還沒改過的預設值跟著換
  const suggest = SUGGEST[genUi.setup ?? '']
  const isDefaultTarget = !draft.target || draft.target === suggest?.[draft.via] || (genUi.setup === 'gemini' && draft.via === 'cli' && draft.target === 'gemini')
  if (isDefaultTarget) draft.target = suggest?.[via] ?? ''
  draft.model = ''
  draft.effort = ''
  draft.via = via
  test.value = 'idle'
}

/** 示意的測試連線：等一下就說正常 */
async function runTest() {
  if (live) {
    const requested = connection.value
    test.value = 'testing'
    try {
      await desk('testAssistant', { assistant: { ...draft, id: assistant.value?.id } })
      if (connection.value === requested) test.value = 'ok'
    } catch (e) {
      if (connection.value === requested) { test.value = 'idle'; throw e }
    }
    return
  }
  test.value = 'testing'
  window.clearTimeout(timer)
  timer = window.setTimeout(() => (test.value = 'ok'), 900)
}

async function save() {
  if(live && test.value!=="ok")await runTest()
  if (live && test.value !== 'ok') return
  const target = assistant.value
  if (!target || !draft.target.trim()) return
  Object.assign(target, { name: draft.name.trim() || target.name, via: draft.via, target: draft.target.trim(), model: draft.model.trim(), effort: draft.effort, connected: true })
  closeSetup(target.id)
  notify(t.value.toast.assistantReady(target.name))
}

onBeforeUnmount(() => window.clearTimeout(timer))

const duration = computed(() => motionMs('slide'))
</script>

<!-- 助手的連線設定（示意）：存了就視為已連線 -->
<template>
  <Transition name="gen-pop" :duration="duration">
    <div v-if="genUi.setup" class="gen-modal gsetup" role="dialog" aria-modal="true" :aria-label="t.setup.title(draft.name)" @click.self="closeSetup()">
      <form class="gen-modal__box gsetup__box" @submit.prevent="save">
        <h2>{{ t.setup.title(draft.name) }}</h2>

        <label class="gen-field">
          <span>{{ t.setup.name }}</span>
          <input ref="first" v-model="draft.name" class="gen-input" type="text" maxlength="30" />
        </label>

        <div class="gen-field">
          <span>{{ t.setup.via }}</span>
          <div class="rseg" role="radiogroup" :aria-label="t.setup.via">
            <button v-for="via in ['cli', 'api'] as const" :key="via" type="button" role="radio" :aria-checked="draft.via === via" :class="{ 'is-on': draft.via === via }" @click="setVia(via)">
              <span>{{ t.brief.via[via] }}</span>
            </button>
          </div>
        </div>

        <label class="gen-field">
          <span>{{ draft.via === 'cli' ? t.setup.command : t.setup.endpoint }}</span>
          <input v-model="draft.target" class="gen-input gen-input--mono" type="text" maxlength="200" spellcheck="false" @input="test = 'idle'" />
        </label>

        <div v-if="live" class="gsetup__models">
          <label class="gen-field">
            <span>{{ t.setup.model }}</span>
            <UiSelect v-model="draft.model" class="gen-input" editable :options="modelChoices" :label="t.setup.model" :maxlength="120" :placeholder="t.setup.defaultModel" spellcheck="false" />
          </label>
          <label class="gen-field">
            <span>{{ t.setup.effort }}</span>
            <UiSelect v-model="draft.effort" class="gen-input" :disabled="!effortChoices.length" :label="t.setup.effort"
              :options="[{ value: '', label: t.setup.defaultModel }, ...effortChoices]" />
          </label>
        </div>
        <div class="gsetup__btns">
          <button class="btn" type="button" :disabled="!draft.target.trim() || test === 'testing'" @click="runTest">
            <span>{{ test === 'testing' ? t.setup.testing : t.setup.test }}</span>
          </button>
          <button v-if="live && draft.via==='cli'" class="btn" type="button" @click="desk('assistantLogin',{assistant:{id:assistant?.id,via:draft.via,target:draft.target}})"><span>{{ extraText.assistantLogin }}</span></button>
          <span v-if="test === 'ok'" class="badge is-done" role="status"><i />{{ t.setup.ok }}</span>
          <span v-else-if="test === 'testing'" class="badge is-running"><i />{{ t.setup.testing }}</span>
          <button class="btn gsetup__cancel" type="button" @click="closeSetup()"><span>{{ t.common.cancel }}</span></button>
          <button class="btn btn--solid" type="submit" :disabled="!draft.target.trim() || test === 'testing'"><span>{{ t.setup.save }}</span></button>
        </div>
      </form>
    </div>
  </Transition>
</template>

<style>
/* 蓋在選圖面板、角色選擇器之上 */
.gen-modal.gsetup {
  z-index: 15;
}

.gsetup__box {
  display: flex;
  flex-direction: column;
  gap: 14px;
  width: min(480px, 100%);
  padding: 22px 26px 20px;
}

.gsetup__box h2 {
  align-self: flex-start;
  font-size: 19px;
  font-weight: 900;
  transform: skewX(-10deg);
  transform-origin: left bottom;
}

.gsetup__box .rseg {
  padding-left: 4px;
}

.gsetup__models { display:grid; grid-template-columns:minmax(0,1.6fr) minmax(0,1fr); gap:12px }
.gsetup__box { max-height:90vh; overflow:auto }

.gsetup__btns {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  padding-left: 4px;
}

.gsetup__cancel {
  margin-left: auto;
}
</style>
