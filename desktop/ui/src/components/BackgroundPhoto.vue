<script setup lang="ts">
import { useBackgroundUrl, type BackgroundImage } from '../composables/lobbyBackground'

/** clear：收起蓋層顯示圖片原色（只看背景），蓋層仍保留以便轉場淡入淡出 */
const props = defineProps<{ image?: BackgroundImage; fade?: number; clear?: boolean; onTint?: (tint: string) => void }>()
const url = useBackgroundUrl(() => props.image?.id, props.onTint)
</script>

<template>
  <div class="bg-photo" aria-hidden="true">
    <Transition name="bg-photo">
      <img v-if="url" :key="url" :src="url" alt="" :style="{ objectPosition: image?.position }" />
    </Transition>
    <span v-if="url && fade !== undefined" class="bg-photo__veil" :class="{ 'is-clear': clear }">
      <i class="bg-photo__wash" :style="{ opacity: fade / 100 }" />
      <i class="bg-photo__edges" />
    </span>
  </div>
</template>

<style scoped>
.bg-photo, img, span, i { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.bg-photo__veil.is-clear { opacity: 0; }
.bg-photo { overflow: hidden; }
img { object-fit: cover; }
.bg-photo__wash { background: var(--bg); }
.bg-photo__edges {
  background: radial-gradient(ellipse 43% 27% at 3% 4%, var(--bg) 5%, transparent 100%),
    radial-gradient(ellipse 25% 16% at 97% 2%, var(--bg) 4%, transparent 100%);
}
.bg-photo-enter-active, .bg-photo-leave-active { transition: opacity var(--dur-base) linear; }
.bg-photo-enter-from, .bg-photo-leave-to { opacity: 0; }
</style>
