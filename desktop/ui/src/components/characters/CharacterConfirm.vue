<script setup lang="ts">
import ConfirmationDialog from '../ConfirmationDialog.vue'
import { artwork } from '../refs/art'

defineProps<{
  title: string
  note: string
  /** 額外的提醒（例如刪除後哪些資料會留下） */
  extra?: string
  ok: string
  cancel: string
  /** 無法復原的動作：外框與確認鈕用紅色 */
  danger?: boolean
  /** 相關角色的立繪 */
  art?: { hue: number; art: number } | null
}>()

const emit = defineEmits<{ cancel: []; confirm: [] }>()
</script>

<!-- 放棄變更、刪除角色前的確認。樣子比照素材整理的確認框。 -->
<template>
  <ConfirmationDialog class="chrc chrc__box" :title="title" :cancel-label="cancel" :confirm-label="ok"
    :danger="danger" confirm-class="chrc__go" @cancel="emit('cancel')" @confirm="emit('confirm')">
    <div class="chrc__head">
      <!-- 示意圖；串接後換成 <img> -->
      <span v-if="art" class="chrc__art"><i :style="{ background: artwork(art.hue, art.art, 'cover') }" /></span>
      <h3>{{ title }}</h3>
    </div>
    <p>{{ note }}</p>
    <p v-if="extra" class="chrc__extra">{{ extra }}</p>
  </ConfirmationDialog>
</template>

<style>
.chrc__head {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
}

/* 斜切的小立繪：外框傾斜，圖反向擺正 */
.chrc__art {
  position: relative;
  flex: none;
  width: 44px;
  height: 58px;
  margin-left: 6px;
  overflow: hidden;
  transform: skewX(-10deg);
}

.chrc__art i {
  position: absolute;
  inset: 0 -8px;
  transform: skewX(10deg);
}

.chrc__head h3 {
  min-width: 0;
  font-size: 19px;
  font-weight: 900;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.chrc__box p {
  font-size: 13px;
  color: var(--text-2);
}

.chrc__box p.chrc__extra {
  margin-top: 4px;
  color: var(--text);
}

</style>
