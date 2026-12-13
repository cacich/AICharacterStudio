<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { photo } from '../../data/production'
import { usePreviewSource } from '../../composables/usePreviewSource'
import type { OutputImage } from '../../data/assetsStore'
import { artwork } from '../refs/art'
import { text } from '../../i18n/sections/imageStatus'

const props = defineProps<{ image: Pick<OutputImage, 'art' | 'hue' | 'thumbnailUrl'>; covered?: boolean }>()
const original = computed(() => photo(props.image.art))
const source = usePreviewSource(() => props.covered ? undefined : original.value, () => props.image.thumbnailUrl)
const failed = ref(false)
const loaded = ref(false)
watch([original, source], () => { failed.value = false; loaded.value = false })

function settle(event: Event) {
  if ((event.currentTarget as HTMLImageElement).getAttribute('src') !== source.value) return
  failed.value = event.type === 'error'
  loaded.value = !failed.value
}
</script>

<template>
  <i v-if="original" :key="original" class="asset-preview">
    <img v-if="image.thumbnailUrl && !loaded" :src="image.thumbnailUrl" alt="" decoding="async" draggable="false" @error="($event.target as HTMLImageElement).hidden = true" />
    <img v-if="source && !failed" :src="source" alt="" decoding="async" fetchpriority="high" draggable="false" @error="settle" @load="settle" />
    <span v-if="failed" role="status">{{ text.missing }}</span>
  </i>
  <i v-else :style="{ background: artwork(image.hue, image.art) }" />
</template>

<style scoped>
.asset-preview img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain }
.asset-preview span { position: absolute; bottom: 8px; left: 8px; padding: 4px 8px; background: var(--card); color: var(--bad); font-style: normal }
</style>
