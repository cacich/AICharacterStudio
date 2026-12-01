<script setup lang="ts">
import '../../shared/loraRows.css'
import '../../shared/controls.css'
import { computed, nextTick, ref } from 'vue'
import type { CharacterLora } from '../../data/charactersStore'
import { KREA_PRESET } from '../../data/generateStore'
import { useLorasStore } from '../../data/lorasStore'
import { text as characterText } from '../../i18n/sections/characters'
import { text } from '../../i18n/sections/generate'
import GenSlider from '../generate/GenSlider.vue'

type Entry = CharacterLora & { enabled: boolean }
const stack = defineModel<Entry[]>({ required: true })
const library = useLorasStore()
const files = computed(() => library.state.loras.filter(l => l.base === 'Krea 2')
  .flatMap(l => l.versions.filter(v => !v.checkpoint).map(v => ({
    name: v.file, strength: l.strength, clipStrength: l.clip, range: l.strengthRange ?? [-3, 3]
  }))).sort((a, b) => a.name.localeCompare(b.name)))
const byName = computed(() => new Map(files.value.map(f => [f.name, f])))
const preset = computed(() => KREA_PRESET.map(([key, strength, clipStrength]) => {
  const file = files.value.find(f => f.name.toLowerCase().includes(key.toLowerCase()))
  return file ? { name: file.name, enabled: true, strength, clipStrength } : undefined
}))
const open = ref(false)
const query = ref('')
const search = ref<HTMLInputElement>()
const addButton = ref<HTMLButtonElement>()
const available = computed(() => files.value.filter(f => !stack.value.some(l => l.name === f.name)
  && f.name.toLowerCase().includes(query.value.trim().toLowerCase())))
async function togglePicker() {
  open.value = !open.value
  query.value = ''
  await nextTick()
  if (open.value) search.value?.focus()
  else addButton.value?.focus()
}
function add(name: string) {
  const file = byName.value.get(name)
  if (!file || stack.value.some(l => l.name === name)) return
  stack.value.push({ name, enabled: true, strength: file.strength, clipStrength: file.clipStrength })
  void togglePicker()
}
function applyPreset() {
  if (preset.value.some(entry => !entry)) return
  for (const entry of preset.value) {
    if (!entry) continue
    const existing = stack.value.find(l => l.name === entry.name)
    if (existing) Object.assign(existing, entry)
    else stack.value.push({ ...entry })
  }
  open.value = false
}
</script>

<template>
  <section class="chrf__sec chr-loras" :aria-label="characterText.file.lora.title">
    <header class="chrf__h">
      <h3>{{ text.manual.loras }}</h3>
      <em>{{ stack.filter(l => l.enabled).length }} / {{ stack.length }}</em>
      <small>Krea 2 Turbo</small>
    </header>
    <ul class="gman__loras has-clip">
      <li class="gman__lorahead" aria-hidden="true"><span /><span /><span>{{ characterText.file.lora.strength }}</span><span>CLIP</span><span /></li>
      <li v-for="(lora, i) in stack" :key="lora.name" :class="{ 'is-off': !lora.enabled }">
        <label class="lform__check"><input v-model="lora.enabled" type="checkbox" :aria-label="lora.name" /><i /></label>
        <div class="gman__loraname"><strong :title="lora.name">{{ lora.name }}</strong>
          <small v-if="!byName.has(lora.name)">{{ characterText.file.lora.missing }}</small>
        </div>
        <GenSlider v-model="lora.strength" :data-label="characterText.file.lora.strength" inline :min="byName.get(lora.name)?.range[0] ?? -3" :max="byName.get(lora.name)?.range[1] ?? 3" :step="0.05" :label="lora.name + ' ' + characterText.file.lora.strength" />
        <GenSlider v-model="lora.clipStrength" data-label="CLIP" inline :min="-3" :max="3" :step="0.05" :label="lora.name + ' CLIP'" />
        <button class="gen-ibtn" type="button" :aria-label="text.common.remove + ' ' + lora.name" @click="stack.splice(i, 1)">×</button>
      </li>
    </ul>
    <div class="gman__btns">
      <button ref="addButton" class="btn" type="button" :aria-expanded="open" @click="togglePicker"><span>＋ {{ text.manual.addLora }}</span></button>
      <button class="btn" type="button" :disabled="preset.some(entry => !entry)" @click="applyPreset"><span>{{ text.manual.kreaPreset }}</span></button>
    </div>
    <div v-if="open" class="chr-loras__picker" @keydown.esc.prevent.stop="togglePicker">
      <label class="chrf__field"><input ref="search" v-model="query" type="search" :placeholder="text.loraPicker.search" :aria-label="text.loraPicker.search" /></label>
      <ul><li v-for="file in available" :key="file.name"><button type="button" @click="add(file.name)">{{ file.name }}</button></li></ul>
      <small v-if="!available.length">{{ text.loraPicker.count(0, files.length) }}</small>
    </div>
  </section>
</template>

<style scoped>
.chr-loras { container-type: inline-size; }
.chr-loras header small { color: var(--text-2); }
.chr-loras__picker { border: 1px solid var(--line); padding: 8px; max-width: 560px; margin-top: 8px; }
.chr-loras__picker ul { max-height: 190px; overflow: auto; list-style: none; margin: 4px 0 0; padding: 0; }
.chr-loras__picker button { width: 100%; padding: 7px; text-align: left; overflow-wrap: anywhere; }
.chr-loras__picker button:hover, .chr-loras__picker button:focus-visible { background: var(--bg-raise); color: var(--accent); }
@container (max-width: 610px) {
  .chr-loras .gman__loras li { grid-template-columns: 20px minmax(0,1fr) minmax(0,1fr) 28px; gap: 6px; }
  .chr-loras .gman__lorahead { display: none; }
  .chr-loras .gman__loraname { grid-column: 2 / 4; }
  .chr-loras .gen-ibtn { grid-column: 4; grid-row: 1; }
  .chr-loras .gsl { grid-row: 2; grid-column: 1 / 3; }
  .chr-loras .gsl + .gsl { grid-column: 3 / 5; }
  .chr-loras .gsl::before { grid-column: 1 / -1; content: attr(data-label); font-size: 11px; color: var(--text-2); }
}
</style>
