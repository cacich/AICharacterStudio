<script setup lang="ts">
import type { WfShot } from '../../data/workflowsStore'
import { text } from '../../i18n/sections/workflows'
import ConfirmationDialog from '../ConfirmationDialog.vue'
import { tileArt } from '../refs/art'

defineProps<{
  title: string
  /** 會被刪掉的版本 */
  versions: string[]
  /** 這些版本做出來的圖：只是提醒，圖本身不會被刪 */
  shots: WfShot[]
  /** 刪完之後這個工作流就沒有任何版本了 */
  last: boolean
}>()

const emit = defineEmits<{ cancel: []; confirm: [] }>()

const t = text
const MAX = 6
</script>

<!-- 刪除工作流前的確認 -->
<template>
  <ConfirmationDialog class="wflx wflx__box" :title="title" :cancel-label="t.confirm.cancel" :confirm-label="t.confirm.delete"
    danger confirm-class="wflx__go" @cancel="emit('cancel')" @confirm="emit('confirm')">
    <h3>{{ title }}</h3>

    <p class="wflx__vers">
      <span v-for="version in versions" :key="version">{{ version }}</span>
    </p>

    <div v-if="shots.length" class="wflx__thumbs">
      <!-- 示意圖；串接後換成 img -->
      <i v-for="shot in shots.slice(0, MAX)" :key="shot.id" :style="{ background: tileArt(shot.hue, shot.seed) }" />
      <b v-if="shots.length > MAX">+{{ shots.length - MAX }}</b>
    </div>

    <p>{{ t.confirm.note }}</p>
    <p v-if="last" class="wflx__warn">{{ t.confirm.last }}</p>
  </ConfirmationDialog>
</template>

<style>
.wflx { --confirm-width: 460px }

.wflx__box h3 {
  font-size: 19px;
  font-weight: 900;
  overflow-wrap: anywhere;
}

.wflx__vers {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 10px;
  padding-left: 2px;
}

.wflx__vers span {
  padding: 0 9px;
  font-family: var(--font-display);
  font-size: 12.5px;
  font-weight: 700;
  line-height: 21px;
  color: var(--text);
  background: color-mix(in srgb, var(--text) 10%, transparent);
  transform: skewX(-10deg);
}

.wflx__thumbs {
  display: flex;
  gap: 5px;
  margin-top: 12px;
}

.wflx__thumbs i,
.wflx__thumbs b {
  flex: none;
  width: 54px;
  height: 54px;
}

.wflx__thumbs b {
  display: grid;
  place-items: center;
  border: 1px dashed var(--line-strong);
  font-family: var(--font-display);
  font-size: 14px;
  color: var(--text-2);
}

.wflx__box > p:not(.wflx__vers) {
  margin-top: 12px;
  font-size: 13px;
  color: var(--text-2);
}

.wflx__box > p.wflx__warn {
  margin-top: 4px;
  font-weight: 700;
  color: var(--warn);
}

</style>
