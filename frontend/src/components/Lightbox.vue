<script setup lang="ts">
import { ref, onMounted, onUnmounted } from "vue";
import StudioIcon from "./StudioIcon.vue";
import ImageZoomStage from "./ImageZoomStage.vue";
const props = defineProps<{ src: string; name: string; index: number; total: number; canDelete: boolean }>();
const emit = defineEmits<{ close: []; navigate: [index: number]; remove: [] }>();
const closeButton = ref<HTMLButtonElement>();
function advance(step: number) {
  if (props.index < 0 || props.total <= 1) return;
  if (modal.value?.querySelector(".zoom-stage :focus")) closeButton.value?.focus({ preventScroll: true });
  emit("navigate", (props.index + step + props.total) % props.total);
}
const modal = ref<HTMLDialogElement>();
onMounted(() => modal.value?.showModal());
onUnmounted(() => modal.value?.close());
</script>
<template>
  <dialog
    ref="modal"
    class="overlay"
    aria-label="完整圖片"
    @keydown.left.prevent="advance(-1)"
    @keydown.right.prevent="advance(1)"
    @cancel.prevent="emit('close')"
    @click.self="emit('close')"
  >
    <div class="lightbox-head">
      <span class="lightbox-name">{{ props.name }}</span>
      <small v-if="index >= 0" aria-live="polite" class="counter">{{ index + 1 }} / {{ total }}</small>
      <button v-if="canDelete" class="danger-button" aria-label="刪除目前圖片" @click="emit('remove')">
        <StudioIcon name="trash" :size="15" />刪除
      </button>
      <button ref="closeButton" autofocus @click="emit('close')">
        <StudioIcon name="close" />關閉
      </button>
    </div>
    <div class="lightbox-stage">
      <ImageZoomStage :key="src" :src="src" :alt="name" @backdrop="emit('close')" />
      <template v-if="total > 1 && index >= 0">
        <button class="lightbox-step previous" aria-label="上一張" @click="advance(-1)"><StudioIcon name="chevron" /></button>
        <button class="lightbox-step next" aria-label="下一張" @click="advance(1)"><StudioIcon name="chevron" /></button>
      </template>
    </div>
  </dialog>
</template>
