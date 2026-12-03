<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { postAction } from '../shared/http'
import { text as t } from '../i18n/sections/memorySettings'

interface Status {
  idleUnloadMinutes: number
  running: boolean
  process: { workingSet: number; committed: number } | null
  vramTotal?: number
  vramFree?: number
}

/** 和 backend/model_memory.py 的 IDLE_CHOICES 一致 */
const CHOICES = [0, 5, 15, 30, 60]

const status = ref<Status>()
const busy = ref(false)
const freed = ref(false)
const freeing = ref(false)
const error = ref('')
let timer = 0

async function run(op: 'modelMemory' | 'setModelMemory' | 'freeModels', extra: Record<string, unknown> = {}) {
  if (busy.value) return
  busy.value = true
  freeing.value = op === 'freeModels'
  error.value = ''
  try {
    status.value = await postAction<Status>('desktop', { op, ...extra })
    if (op === 'freeModels') {
      freed.value = true
      // ComfyUI 在下一輪佇列檢查才真正卸下，稍後再讀一次用量
      window.clearTimeout(timer)
      timer = window.setTimeout(() => run('modelMemory'), 2500)
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
    freeing.value = false
  }
}

const vramUsed = computed(() => (status.value?.vramTotal ?? 0) - (status.value?.vramFree ?? 0))

onMounted(() => run('modelMemory'))
onBeforeUnmount(() => window.clearTimeout(timer))
</script>

<template>
  <section class="set">
    <div class="set__label">
      <h3>{{ t.usage }}</h3>
      <p>{{ t.usageHint }}</p>
    </div>
    <div class="mem">
      <p v-if="status && !status.running && !status.process" class="mem__line">{{ t.stopped }}</p>
      <template v-else-if="status">
        <p v-if="status.process" class="mem__line">{{ t.process(status.process.committed, status.process.workingSet) }}</p>
        <p v-if="status.vramTotal" class="mem__line">{{ t.vram(vramUsed, status.vramTotal) }}</p>
      </template>
      <div class="mem__actions">
        <button class="btn btn--solid" type="button" :disabled="busy || !status?.running" @click="run('freeModels')">
          <span>{{ freeing ? t.freeing : t.free }}</span>
        </button>
        <button class="btn" type="button" :disabled="busy" @click="freed = false; run('modelMemory')"><span>{{ t.refresh }}</span></button>
      </div>
      <p v-if="freed" class="mem__note" role="status">{{ t.freed }}</p>
      <p v-if="error" class="mem__error" role="alert">{{ error }}</p>
    </div>
  </section>

  <section class="set">
    <div class="set__label">
      <h3>{{ t.idle }}</h3>
      <p>{{ t.idleHint }}</p>
    </div>
    <div class="seg" role="radiogroup" :aria-label="t.idle">
      <button
        v-for="minutes in CHOICES"
        :key="minutes"
        class="seg__btn"
        type="button"
        role="radio"
        :disabled="!status"
        :aria-checked="status?.idleUnloadMinutes === minutes"
        :class="{ 'is-on': status?.idleUnloadMinutes === minutes }"
        @click="run('setModelMemory', { idleUnloadMinutes: minutes })"
      >
        <span>{{ minutes ? t.minutes(minutes) : t.off }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.mem { display: grid; gap: 8px; }
.mem__line { margin: 0; font-variant-numeric: tabular-nums; }
.mem__actions { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 4px; }
.mem__note { margin: 0; font-size: 13px; color: var(--text-2); }
.mem__error { margin: 0; color: var(--bad); }
</style>
