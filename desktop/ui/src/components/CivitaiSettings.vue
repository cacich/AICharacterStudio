<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { postAction } from '../shared/http'
import { text as t } from '../i18n/sections/civitaiSettings'
import CivitaiKeyGuide from './CivitaiKeyGuide.vue'

type Source = 'saved' | 'environment' | 'none'
const source = ref<Source>()
const input = ref('')
const busy = ref(false)
const error = ref('')
const guide = ref(false)

async function change(action: 'get' | 'set' | 'clear') {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const result = await postAction<{source: Source}>('desktop', {
      op: 'civitaiCredential', action, ...(action === 'set' ? { apiKey: input.value.trim() } : {}),
    })
    source.value = result.source
    if (action !== 'get') input.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}
onMounted(() => change('get'))
</script>

<template>
  <form class="key-settings" @submit.prevent="change('set')">
    <div class="key-settings__head">
      <label for="civitai-key">Civitai API Key</label>
      <button type="button" class="key-settings__help" aria-haspopup="dialog" @click="guide = true">🛈 {{ t.guide }}</button>
    </div>
    <p>{{ t.hint }}</p>
    <input id="civitai-key" v-model="input" type="password" autocomplete="off" spellcheck="false" maxlength="4096" :disabled="busy" />
    <small role="status">{{ source ? t[source] : '' }}</small>
    <div class="key-settings__actions">
      <button type="submit" class="btn btn--solid" :disabled="busy || !input.trim()"><span>{{ source === 'saved' ? t.replace : t.save }}</span></button>
      <button v-if="source === 'saved'" type="button" class="btn" :disabled="busy" @click="change('clear')"><span>{{ t.clear }}</span></button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
  </form>
  <CivitaiKeyGuide v-if="guide" @close="guide = false" />
</template>

<style scoped>
.key-settings { display:grid; gap:12px; padding-block:22px; }
.key-settings__head, .key-settings__actions { display:flex; gap:10px; align-items:center; flex-wrap:wrap; }
label { font-weight:700; }
.key-settings__help { color:var(--accent); font-size:13px; text-decoration:underline; text-underline-offset:3px; }
p, small { margin:0; color:var(--text-2); }
input { width:100%; box-sizing:border-box; padding:10px; background:var(--card); color:var(--text); border:1px solid var(--line-strong); }
[role=alert] { color:var(--bad); }
</style>
