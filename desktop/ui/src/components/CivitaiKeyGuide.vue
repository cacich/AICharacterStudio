<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { closeDialog } from '../composables/motion'
import { text as t } from '../i18n/sections/civitaiSettings'

const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
const step = ref(0)
onMounted(() => dialog.value?.showModal())
function leave() { return closeDialog(dialog.value, () => emit('close')) }
</script>

<template>
  <dialog ref="dialog" class="key-guide" closedby="any" aria-labelledby="key-guide-title" @cancel.prevent="leave">
    <header>
      <h2 id="key-guide-title">{{ t.guide }}</h2>
      <button type="button" :aria-label="t.done" @click="leave">×</button>
    </header>
    <div class="key-guide__track" aria-hidden="true">
      <i v-for="(_, i) in t.steps" :key="i" :class="{ filled: i <= step }" />
    </div>
    <section aria-live="polite" aria-atomic="true">
      <small>{{ step + 1 }} / {{ t.steps.length }}</small>
      <h3>{{ t.steps[step][0] }}</h3>
      <p>{{ t.steps[step][1] }}</p>
      <a v-if="step === 0" href="https://civitai.com/user/account" target="_blank" rel="noopener noreferrer">{{ t.account }} ↗</a>
    </section>
    <footer>
      <button v-if="step" type="button" class="btn" @click="step--"><span>{{ t.back }}</span></button>
      <button v-if="step < t.steps.length - 1" type="button" class="btn btn--solid" @click="step++"><span>{{ t.next }}</span></button>
      <button v-else type="button" class="btn btn--solid" @click="leave"><span>{{ t.done }}</span></button>
    </footer>
  </dialog>
</template>

<style scoped>
.key-guide { box-sizing:border-box; margin:auto; width:min(440px,92vw); max-height:90dvh; overflow:auto; padding:clamp(18px,4vw,32px); color:var(--text); background:var(--bg-raise); border:1px solid var(--line-strong); border-top:3px solid var(--accent); }
header, footer, .key-guide__track { display:flex; align-items:center; gap:8px; }
header { justify-content:space-between; }
header button { width:36px; height:36px; font-size:24px; }
h2, h3, p { margin:0; }
h2 { font-size:1.25rem; }
.key-guide__track { margin:16px 0 22px; }
.key-guide__track i { flex:1; height:4px; background:var(--line); transform:skewX(var(--studio-slant)); }
.key-guide__track .filled { background:var(--accent); }
section { min-height:9rem; }
small, a { color:var(--accent); }
h3 { margin:4px 0 10px; font-size:1.4rem; }
p { line-height:1.65; }
a { display:inline-block; margin-top:12px; }
footer { justify-content:flex-end; margin-top:20px; }
</style>
