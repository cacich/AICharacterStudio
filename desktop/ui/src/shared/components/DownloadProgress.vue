<script setup lang="ts">
/**
 * 一筆進行中下載的進度：斜向進度條、百分比、已下載／總量、速度、剩餘時間與取消。
 * 參考圖詳情的資源列與任務監控的下載區共用。不知道總量時進度條改成來回移動的不定長度。
 */
import { computed, ref } from 'vue'
import { cancelDownload, downloadView, type DownloadTask } from '../../data/downloadTasks'
import { text as t } from '../../i18n/sections/downloads'

const props = defineProps<{ task: DownloadTask; compact?: boolean }>()
const view = computed(() => downloadView(props.task))
const sending = ref(false)
const cancelling = computed(() => props.task.status === 'cancelling' || sending.value)

async function cancel() {
  if (cancelling.value) return
  sending.value = true
  try { await cancelDownload(props.task.id) } finally { sending.value = false }
}
</script>

<template>
  <div class="dlprog" :class="{ 'is-compact': compact }">
    <div class="dlprog__bar" :class="{ 'is-indeterminate': view.percent === null }" role="progressbar"
      :aria-label="t.progressLabel(task.name)" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="view.percent ?? undefined">
      <i :style="view.percent === null ? undefined : { width: `${view.percent}%` }" />
    </div>
    <p class="dlprog__nums">
      <b v-if="view.percent !== null">{{ view.percent }}%</b>
      <span>{{ view.total ? t.of(view.received, view.total) : `${view.received} · ${t.unknownTotal}` }}</span>
      <span v-if="task.status === 'cancelling'">{{ t.status.cancelling }}</span>
      <template v-else>
        <span v-if="view.speed">{{ t.speed(view.speed) }}</span>
        <span v-if="view.remaining !== null">{{ t.remaining(view.remaining) }}</span>
      </template>
      <button type="button" class="dlprog__cancel" :disabled="cancelling" @click="cancel"><span>{{ t.cancel }}</span></button>
    </p>
  </div>
</template>

<style>
.dlprog { display: flex; flex-direction: column; gap: 5px; min-width: 0 }
.dlprog__bar { position: relative; height: 8px; margin: 0 3px; overflow: hidden; background: var(--line); transform: skewX(-10deg) }
.dlprog__bar > i { position: absolute; inset: 0 auto 0 0; background: var(--accent); transition: width 0.6s linear }
/* 不知道總量：一段色塊來回跑 */
.dlprog__bar.is-indeterminate > i { width: 30%; animation: dlprog-slide 1.4s ease-in-out infinite alternate }
@keyframes dlprog-slide { from { left: -10% } to { left: 80% } }
.dlprog__nums { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 12px; margin: 0; font-size: 12px; color: var(--text-2); font-variant-numeric: tabular-nums }
.dlprog__nums b { font-family: var(--font-display); font-size: 15px; font-weight: 700; color: var(--accent) }
.dlprog__cancel { height: 24px; margin-left: auto; padding: 0 12px; border: 1px solid color-mix(in srgb, var(--bad) 60%, transparent); font-size: 12px; color: color-mix(in srgb, var(--bad) 85%, var(--text)); transform: skewX(-10deg); transition: background-color 0.2s, color 0.2s }
.dlprog__cancel span { display: block; transform: skewX(10deg); white-space: nowrap }
.dlprog__cancel:hover:not(:disabled) { border-color: var(--bad); background: var(--bad); color: var(--on-bad) }
.dlprog__cancel:disabled { opacity: 0.55; cursor: default }
.dlprog.is-compact .dlprog__nums { font-size: 11.5px }
.dlprog.is-compact .dlprog__nums b { font-size: 13px }
</style>
