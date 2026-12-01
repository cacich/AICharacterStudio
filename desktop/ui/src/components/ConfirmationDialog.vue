<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { closeDialog } from '../composables/motion'
import { escapeHeld } from '../composables/escape'

defineProps<{ title: string; cancelLabel: string; confirmLabel: string; danger?: boolean; confirmClass?: string }>()
const emit = defineEmits<{ (event: 'confirm' | 'cancel'): void }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => {
  // 由 Esc 開出來的（按 Esc 離開、有變更先問）要等這一下按鍵處理完再開：
  // 否則瀏覽器會把同一下 Esc 當成要關掉剛開的彈窗，確認框一閃就消失
  if (escapeHeld()) window.setTimeout(() => dialog.value?.showModal())
  else dialog.value?.showModal()
})
function finish(result: 'confirm' | 'cancel') {
  if (dialog.value?.open) closeDialog(dialog.value, () => emit(result))
}
</script>

<template>
  <dialog ref="dialog" class="confirmation-dialog" :class="{ 'is-danger': danger }"
    role="alertdialog" :aria-label="title" closedby="any" @cancel.prevent="finish('cancel')">
    <slot />
    <footer>
      <button type="button" class="btn" autofocus @click="finish('cancel')"><span>{{ cancelLabel }}</span></button>
      <button type="button" class="btn" :class="danger ? ['btn--danger-solid', confirmClass] : 'btn--solid'" @click="finish('confirm')">
        <span>{{ confirmLabel }}</span>
      </button>
    </footer>
  </dialog>
</template>

<style scoped>
.confirmation-dialog {
  margin: auto;
  width: min(var(--confirm-width, 440px), calc(100% - 48px));
  max-height: calc(100dvh - 48px);
  overflow: auto;
  padding: 22px 24px 20px;
  border: 1px solid var(--accent);
  background: var(--card-hover);
  color: var(--text);
  box-shadow: var(--lift);
}
.confirmation-dialog.is-danger { border-color: var(--bad) }
.confirmation-dialog::backdrop { background: rgb(8 8 12 / 62%); backdrop-filter: blur(3px) }
footer { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px }
</style>
