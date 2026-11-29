<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type { Entry } from "../store";
import { useWorkspace } from "../workspace";
import StudioIcon from "./StudioIcon.vue";

const props = defineProps<{ items: Entry[] }>();
const emit = defineEmits<{ close: [] }>();
const { s, imageURL } = useWorkspace();
const dialog = ref<HTMLDialogElement>();
const deleting = ref(false);
const failure = ref("");
const marked = computed(() => props.items.filter(r => r.data.favorite || r.data.included).length);
onMounted(() => dialog.value?.showModal());
function cancel() {
  if (!deleting.value) emit("close");
}
async function remove() {
  if (deleting.value) return;
  deleting.value = true;
  failure.value = "";
  try {
    const result = await s.act("deleteImages", { ids: props.items.map(r => r.id) });
    s.notice = `已刪除 ${result.deleted} 張圖片` +
      (result.pendingFiles ? "。部分檔案等待背景清理。" : "");
    emit("close");
  } catch (e) {
    failure.value = e instanceof Error ? e.message : String(e);
  } finally {
    deleting.value = false;
  }
}
</script>
<template>
  <dialog ref="dialog" class="delete-dialog" aria-labelledby="delete-heading" @cancel.prevent="cancel">
    <h2 id="delete-heading">永久刪除 {{ items.length }} 張圖片？</h2>
    <p>將清除工作室原圖、縮圖及對應的生成輸出副本。此操作無法復原。</p>
    <div class="delete-strip">
      <img v-for="r in items.slice(0, 6)" :key="r.id" :src="imageURL(r.id, true)" :alt="r.data.name" :title="r.data.name" />
      <small v-if="items.length > 6">+{{ items.length - 6 }}</small>
    </div>
    <p v-if="items.length === 1" class="delete-filename">{{ items[0].data.name }}</p>
    <p v-if="marked" class="delete-marked">其中 {{ marked }} 張已收藏或已勾選加入資料集。</p>
    <p v-if="failure" role="alert" class="error">{{ failure }}</p>
    <div class="delete-controls">
      <button autofocus :disabled="deleting" @click="cancel">取消</button>
      <button class="danger-button confirm-remove" :disabled="deleting" @click="remove">
        <StudioIcon name="trash" :size="15" />{{ deleting ? "刪除中…" : "永久刪除" }}
      </button>
    </div>
  </dialog>
</template>
