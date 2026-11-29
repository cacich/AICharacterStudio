<script setup lang="ts">
import { act } from '../../../../../frontend/src/api'
import { onCatalogChange } from '../../../../../frontend/src/catalogSync'
import { ref, watch, onBeforeUnmount } from 'vue'

const props = defineProps<{ character?: string; revision: number }>()
interface Interrupted {
  character: string
  id: string
  path: string
  copied: number
  name?: string
  stage?: string
  file?: string
  total?: number
  error?: string
}

const items = ref<Interrupted[]>([])
const unsubscribe = onCatalogChange(ds=>{ if(ds.some(d=>['snapshot','diagnostics','character'].includes(d))) void load() })
onBeforeUnmount(unsubscribe)
const error = ref('')
const busy = ref(false)
let loadId = 0

async function load() {
  const id = ++loadId
  try {
    const result = await act('desktop', { op: 'snapshotDiagnostics', character: props.character })
    if (id === loadId) { items.value = result; error.value = '' }
  } catch (e) {
    if (id === loadId) error.value = String(e)
  }
}

async function clean(item: Interrupted) {
  if (busy.value) return
  busy.value = true
  try {
    await act('desktop', { op: 'cleanSnapshot', character: item.character, id: item.id })
    await load()
  } catch (e) { error.value = String(e) }
  finally { busy.value = false }
}

watch(() => [props.character, props.revision], () => { items.value = []; void load() }, { immediate: true })
</script>

<template>
  <section v-if="items.length || error" class="snapshot-recovery" aria-live="polite">
    <h3>中斷快照診斷</h3>
    <p v-if="error">{{ error }} <button type="button" @click="load">重新檢查</button></p>
    <article v-for="item in items" :key="item.path">
      <strong>{{ item.name || item.id }}</strong>
      <p>{{ item.stage || '沒有完成登錄，未取得建立階段' }} · 已寫入 {{ item.copied }}{{ item.total ? ' / ' + item.total : '' }} 組圖文</p>
      <p v-if="item.file">{{ item.file }}</p>
      <p v-if="item.error">{{ item.error }}</p>
      <code>{{ item.path }}</code>
      <button type="button" :disabled="busy" @click="clean(item)">清除此中斷快照</button>
    </article>
  </section>
</template>

<style scoped>
.snapshot-recovery { border-left: 3px solid #a16816; padding: 10px 14px; overflow-wrap: anywhere; }
.snapshot-recovery article { margin: 8px 0; }
.snapshot-recovery button { display: block; margin-top: 6px; padding: 4px 8px; border: 1px solid currentColor; }
</style>
