<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { dismissNotice, errorDetail, errorNotices, errorText as t, showError } from '../data/errorDetails'
import { closeDialog } from '../composables/motion'

const dialog = ref<HTMLDialogElement>()
const copyStatus = ref('')
watch(errorDetail, detail => {
  copyStatus.value = ''
  if (detail && !dialog.value?.open) dialog.value?.showModal()
}, { flush: 'post' })

async function copy() {
  const detail = errorDetail.value
  if (!detail) return
  try {
    await navigator.clipboard.writeText(detail.message)
    if (errorDetail.value === detail) copyStatus.value = t.value.copied
  } catch {
    if (errorDetail.value === detail) copyStatus.value = t.value.manual
  }
}
function leave() {
  const detail = errorDetail.value
  closeDialog(dialog.value, () => {
    if (errorDetail.value === detail) errorDetail.value = null
    else if (errorDetail.value) dialog.value?.showModal()
  })
}
function onEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !dialog.value?.open) return
  event.stopImmediatePropagation()
  event.preventDefault()
  leave()
}
onMounted(() => window.addEventListener('keydown', onEscape, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onEscape, true))
</script>

<template>
  <aside v-if="errorNotices.length" class="error-notices" aria-live="polite">
    <div v-for="message in errorNotices" :key="message" class="error-notice">
      <button type="button" class="error-notice-open" @click="showError(message)">
        <span>{{ message }}</span><strong>{{ t.view }} →</strong>
      </button>
      <button type="button" class="error-notice-close" :aria-label="t.close" @click="dismissNotice(message)">×</button>
    </div>
  </aside>
  <dialog ref="dialog" class="error-detail" aria-labelledby="error-detail-title" @cancel.prevent="leave">
    <template v-if="errorDetail">
      <header><h2 id="error-detail-title">{{ t.title }}</h2><small v-if="errorDetail.context">{{ errorDetail.context }}</small></header>
      <pre tabindex="0">{{ errorDetail.message }}</pre>
      <footer><span role="status">{{ copyStatus }}</span>
        <button type="button" class="btn" @click="copy"><span>{{ t.copy }}</span></button>
        <button type="button" class="btn btn--solid" @click="leave"><span>{{ t.close }}</span></button>
      </footer>
    </template>
  </dialog>
</template>

<style scoped>
.error-notices { position: fixed; inset: auto auto 20px 20px; width: min(540px, calc(100% - 40px)); max-height: 40vh; overflow-y: auto; z-index: 99999; display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px }
.error-notice { display: flex; background: var(--card); color: var(--text); border: 1px solid var(--line-strong); border-left: 4px solid var(--bad); box-shadow: var(--lift) }
.error-notice-open { flex: 1; min-width: 0; padding: 12px 14px; text-align: start }
.error-notice-open span { display: block; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.5 }
.error-notice-open strong { color: var(--accent); font-size: 12px }
.error-notice-close { padding: 8px 14px; align-self: start; font-size: 18px }
.error-detail { position: fixed; inset: 0; margin: auto; padding: 0; width: min(680px, 92vw); max-height: 85vh; border: 1px solid var(--line-strong); border-top: 3px solid var(--bad); background: var(--card); color: var(--text); box-shadow: var(--lift) }
.error-detail[open] { display: flex; flex-direction: column }
.error-detail::backdrop { background: rgb(12 14 18 / .58) }
.error-detail header, .error-detail footer { padding: 14px 20px }
.error-detail h2 { margin: 0; font-size: 20px }
.error-detail small { color: var(--text-2) }
.error-detail pre { margin: 0; padding: 16px 20px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; line-height: 1.7; user-select: text; background: var(--bg-raise); border-block: 1px solid var(--line) }
.error-detail footer { display: flex; align-items: center; justify-content: end; flex-wrap: wrap; gap: 10px }
</style>
