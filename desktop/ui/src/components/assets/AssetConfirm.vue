<script setup lang="ts">
import { computed } from 'vue'
import { messages } from '../../i18n'
import ConfirmationDialog from '../ConfirmationDialog.vue'
import { tileArt } from '../refs/art'

const props = defineProps<{
  /** 要刪除的圖片；favorite、include 用來提醒使用者裡面有重要的圖 */
  items: { id: string; hue: number; art: number; favorite?: boolean; include?: boolean }[]
}>()

const emit = defineEmits<{ cancel: []; confirm: [] }>()

const m = messages
const MAX = 6
const favorites = computed(() => props.items.filter((item) => item.favorite).length)
const inDataset = computed(() => props.items.filter((item) => item.include).length)
</script>

<!-- 永久刪除前的確認：列出縮圖與張數 -->
<template>
  <ConfirmationDialog class="acf acf__box" :title="m.assets.confirm.title(items.length)" :cancel-label="m.assets.confirm.cancel" :confirm-label="m.assets.confirm.delete"
    danger confirm-class="acf__go" @cancel="emit('cancel')" @confirm="emit('confirm')">
    <h3>{{ m.assets.confirm.title(items.length) }}</h3>
    <div class="acf__thumbs">
      <i v-for="item in items.slice(0, MAX)" :key="item.id" :style="{ background: tileArt(item.hue, item.art) }" />
      <b v-if="items.length > MAX">+{{ items.length - MAX }}</b>
    </div>
    <p>{{ m.assets.confirm.note }}</p>
    <p v-if="favorites" class="acf__warn">{{ m.assets.confirm.favorites(favorites) }}</p>
    <p v-if="inDataset" class="acf__warn">{{ m.assets.confirm.inDataset(inDataset) }}</p>
  </ConfirmationDialog>
</template>

<style>
.acf__box h3 {
  font-size: 19px;
  font-weight: 900;
}

.acf__thumbs {
  display: flex;
  gap: 5px;
  margin: 14px 0 12px;
}

.acf__thumbs i,
.acf__thumbs b {
  flex: none;
  width: 54px;
  height: 54px;
}

.acf__thumbs b {
  display: grid;
  place-items: center;
  border: 1px dashed var(--line-strong);
  font-family: var(--font-display);
  font-size: 14px;
  color: var(--text-2);
}

.acf__box p {
  font-size: 13px;
  color: var(--text-2);
}

.acf__box p.acf__warn {
  margin-top: 4px;
  font-weight: 700;
  color: var(--warn);
}

</style>
