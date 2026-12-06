<script setup lang="ts">
import { computed } from 'vue'
import { castOutfit, type CastOutfits, type Character, type CharacterOutfit } from '../../data/charactersStore'
import { text } from '../../i18n/sections/characters'
import GenSelect from './GenSelect.vue'

const props = defineProps<{ character: Character; choices?: CastOutfits }>()
const emit = defineEmits<{ choose: [outfit: CharacterOutfit | null] }>()
const selected = computed(() => castOutfit(props.character, props.choices))
const outfits = computed(() => {
  const options = props.character.outfitPresets?.options ?? []
  const saved = selected.value
  return saved && !options.some(option => option.id === saved.id) ? [...options, saved] : options
})
const options = computed(() => [
  { value: '', label: text.value.file.outfits.none },
  ...outfits.value.map(option => ({ value: option.id, label: option.name })),
])
</script>

<template>
  <div v-if="outfits.length" class="gen-character-outfit">
    <span>{{ text.file.outfits.selected }}</span>
    <GenSelect :model-value="selected?.id ?? ''" :options="options" :label="character.name + ' · ' + text.file.outfits.selected"
      @update:model-value="id => emit('choose', outfits.find(option => option.id === id) ?? null)" />
  </div>
</template>

<style scoped>
.gen-character-outfit { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 8px; align-items: center; padding: 6px; color: var(--text-2); font-size: 12px; }
</style>
