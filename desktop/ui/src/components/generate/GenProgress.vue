<script setup lang="ts">
import { computed } from 'vue'
import { jobPreviewUrl } from '../../data/production'
import type { RoundImage } from '../../data/generateStore'
import { messages } from '../../i18n'

const props = defineProps<{ image: RoundImage; thumbnail?: boolean }>()
const preview = computed(() => jobPreviewUrl(props.image.jobId))
const percent = computed(() => Math.floor(props.image.progress * 100 + 1e-8))
</script>

<template>
  <div class="ground__wait" :class="{ 'has-preview': preview, 'is-thumb': thumbnail }"
    role="progressbar" :aria-label="messages.jobs.workflowProgress" :aria-valuenow="percent" aria-valuemin="0" aria-valuemax="100">
    <img v-if="preview" :src="preview" :alt="messages.jobs.preview" />
    <b v-if="!thumbnail">{{ messages.jobs.workflowProgress }} {{ percent }}%</b>
    <i :style="{ scale: `${image.progress} 1` }" />
  </div>
</template>

<style scoped>
.ground__wait { position: absolute; inset: 0; display: grid; place-items: center; overflow: hidden;
  background: repeating-linear-gradient(-45deg, transparent 0 9px, var(--line) 9px 10px); }
.ground__wait img { width: 100%; height: 100%; object-fit: contain; position: absolute; inset: 0; }
.ground__wait b { position: relative; font-family: var(--font-display); font-variant-numeric: tabular-nums; }
.ground__wait.has-preview b { align-self: end; justify-self: end; margin: 8px; padding: 2px 7px; color: white; background: #151619dc; }
.ground__wait i { position: absolute; inset: auto 0 0; height: 4px; background: var(--accent); transform-origin: left; transition: scale .15s linear; }
.ground__wait.is-thumb img { object-fit: cover; }
</style>
