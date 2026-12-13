<script setup lang="ts">
import { computed, ref } from 'vue'
import type { OutputImage } from '../../data/assetsStore'
import { photo } from '../../data/production'
import { artwork } from '../refs/art'

const props = defineProps<{ image: Pick<OutputImage, 'art' | 'hue' | 'thumbnailUrl'>; preload?: boolean }>()
const failed = ref<string>()
const src = computed(() => {
  const thumbnail = props.image.thumbnailUrl
  return thumbnail && thumbnail !== failed.value ? thumbnail : photo(props.image.art)
})
</script>

<template>
  <img v-if="src" :src="src" :loading="preload && src === image.thumbnailUrl ? 'eager' : 'lazy'" decoding="async" alt="" draggable="false" @error="failed = image.thumbnailUrl" />
  <i v-else :style="{ background: artwork(image.hue, image.art, 'cover') }" />
</template>
