<script setup lang="ts">
import { computed, ref } from 'vue'
import type { SlotImage } from '../../data/generateStore'
import { externalUrl, photo, smallUrl } from '../../data/production'
import { localImage } from '../../data/displayImage'
import { live } from '../../data/workstation'
import OutputViewer, { type ViewerImage } from '../OutputViewer.vue'
import { artwork } from '../refs/art'

const props = defineProps<{ attachments: SlotImage[]; saveLabel: string; annotate: (file: File, original: SlotImage) => Promise<void> }>()
const selected = ref('')
const images = computed(() => props.attachments.map((image, index) => {
  const src = image.url || (live && image.artworkId ? externalUrl(image.artworkId) : photo(image.seed))
  return {
    id: String(index), file: image.label, width: 0, height: 0,
    originalUrl: src && (localImage(src)?.src || src),
    // 訊息裡的附件最大只畫 240×160，用縮圖；點開的檢視器才讀原圖
    previewUrl: src && smallUrl(localImage(src)?.src || src),
    placeholder: src ? undefined : artwork(image.hue, image.seed),
  }
}))
const available = computed(() => images.value.filter(image => image.originalUrl))
function open(index: string) { selected.value = index }
function save(file: File, image: ViewerImage) {
  return props.annotate(file, props.attachments[Number(image.id)])
}
</script>

<template>
  <slot :images="images" :open="open">
  <div class="message-attachments">
    <button v-for="image in images" :key="image.id" type="button" :disabled="!image.originalUrl"
      :aria-label="image.file" :title="image.file" @click="selected = image.id">
      <img v-if="image.originalUrl" :src="image.previewUrl" :alt="image.file" />
      <span v-else :style="{ background: image.placeholder }">{{ image.file }}</span>
    </button>
  </div>
  </slot>
  <Teleport to="body">
    <OutputViewer v-if="selected" dim-background :id="selected" :images="available" :save-annotation="save" :save-label="saveLabel" no-tools @select="open" @close="selected = ''" />
  </Teleport>
</template>

<style scoped>
.message-attachments { display: flex; flex-wrap: wrap; justify-content: flex-end; align-items: flex-end; gap: 8px; max-width: 100%; }
button { max-width: 100%; min-width: 0; overflow: hidden; border: 1px solid var(--line); border-radius: 8px; background: var(--card); cursor: zoom-in; }
button:disabled { cursor: default; }
img { display: block; width: auto; height: auto; max-width: min(240px, 100%); max-height: 160px; object-fit: contain; }
span { display: grid; place-items: center; width: 144px; min-height: 96px; overflow-wrap: anywhere; }
</style>
