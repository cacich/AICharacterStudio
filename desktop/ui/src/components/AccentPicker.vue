<script setup lang="ts">
import ColorPicker from './ColorPicker.vue'
import { CUSTOM_ACCENT, settings } from '../composables/useSettings'

/** 主色調的自訂顏色：選了就切到「自訂」色票 */
function pick(hex: string) {
  settings.customAccent = hex
  settings.accent = CUSTOM_ACCENT
}
</script>

<template>
  <ColorPicker :model-value="settings.customAccent" @update:model-value="pick" />
</template>
