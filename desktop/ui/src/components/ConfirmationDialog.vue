<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { closeDialog } from '../composables/motion'

defineProps<{ title: string; cancelLabel: string; confirmLabel: string; danger?: boolean; confirmClass?: string }>()
const emit = defineEmits<{ (event: 'confirm' | 'cancel'): void }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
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
      <button type="button" class="btn" :class="danger ? ['btn--danger', confirmClass] : 'btn--solid'" @click="finish('confirm')">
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
.is-danger .btn--danger { border-color: var(--bad); background: var(--bad); color: #fff; font-weight: 700 }
.is-danger .btn--danger:hover { filter: brightness(1.1) }
</style>
