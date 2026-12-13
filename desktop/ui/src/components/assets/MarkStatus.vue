<script setup lang="ts">
import { computed } from 'vue'
import { outputMarks as marks } from '../../data/assetsStore'
import { text } from '../../i18n/sections/imageStatus'

const emit = defineEmits<{ show: [id: string] }>()
const first = computed(() => marks.failed.keys().next().value)
</script>

<template>
  <div v-if="marks.pending.size || first || marks.conflicts.size" class="mark-status" role="status">
    <span v-if="marks.pending.size">{{ text.saving }} · {{ marks.pending.size }}</span>
    <template v-if="first">
      <b>{{ text.failed(marks.failed.size) }}</b>
      <button v-if="marks.byId.value.has(first)" type="button" @click="emit('show', first)">{{ text.show }}</button>
      <button type="button" @click="marks.retry()">{{ text.retry }}</button>
    </template>
    <span v-if="marks.conflicts.size">{{ text.conflict(marks.conflicts.size) }}</span>
    <button v-if="first || marks.conflicts.size" type="button" @click="marks.dismiss()">{{ text.dismiss }}</button>
  </div>
</template>

<style scoped>
.mark-status {
  position: absolute;
  z-index: 7;
  bottom: 18px;
  left: var(--gutter);
  max-width: calc(100% - 2 * var(--gutter));
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  color: var(--text);
  font-size: 13px;
  box-shadow: var(--lift);
}
.cm .mark-status { bottom: 152px }
.mark-status b { color: var(--bad) }
.mark-status button { padding: 3px 8px; border: 1px solid var(--line-strong); font-weight: 700 }
.mark-status button:hover { background: var(--card-hover) }
</style>
