<script setup lang="ts">
import { computed, ref } from 'vue'
import ColorPicker from './ColorPicker.vue'
import { settings } from '../composables/useSettings'
import { DEFAULT_CUSTOM } from '../composables/palette'
import { contrastRatio } from '../composables/color'
import { text as t } from '../i18n/sections/customColors'

/** 外觀模式「自訂」：背景與前景兩列，點色塊在該列下方展開調色盤（一次只開一個） */
const FIELDS = ['bg', 'fg'] as const
const open = ref<(typeof FIELDS)[number] | null>(null)

const ratio = computed(() => contrastRatio(settings.custom.bg, settings.custom.fg))
const isDefault = computed(() => settings.custom.bg === DEFAULT_CUSTOM.bg && settings.custom.fg === DEFAULT_CUSTOM.fg)

function reset() {
  settings.custom = { ...DEFAULT_CUSTOM }
}
</script>

<template>
  <div class="ccolors">
    <div v-for="field in FIELDS" :key="field" class="ccolors__field">
      <div class="ccolors__row">
        <div class="ccolors__label">
          <b>{{ t[field] }}</b>
          <small>{{ field === 'bg' ? t.bgHint : t.fgHint }}</small>
        </div>
        <button
          class="ccolors__value"
          type="button"
          :aria-expanded="open === field"
          :aria-label="t[field] + ' ' + settings.custom[field].toUpperCase()"
          :class="{ 'is-open': open === field }"
          @click="open = open === field ? null : field"
        >
          <i :style="{ background: settings.custom[field] }" />
          <span>{{ settings.custom[field].toUpperCase() }}</span>
        </button>
      </div>
      <ColorPicker v-if="open === field" v-model="settings.custom[field]" />
    </div>
    <p v-if="ratio < 4.5" class="ccolors__warn" role="status">{{ t.low(ratio.toFixed(1)) }}</p>
    <button v-if="!isDefault" class="ccolors__reset" type="button" @click="reset">{{ t.reset }}</button>
  </div>
</template>

<style scoped>
.ccolors { display: grid; gap: 4px; }
.ccolors__field + .ccolors__field { border-top: 1px solid var(--line); }
.ccolors__row { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 0; }
.ccolors__label { display: grid; min-width: 0; line-height: 1.4; }
.ccolors__label b { font-size: 13.5px; font-weight: 650; }
.ccolors__label small { font-size: 12px; color: var(--text-3); }

/* 色塊＋色碼：比照設定其他按鈕的斜切外框 */
.ccolors__value {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 36px;
  padding: 0 14px 0 10px;
  border: 1px solid var(--line-strong);
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.08em;
  transform: skewX(-10deg);
  transition: border-color 0.2s;
}
.ccolors__value > * { transform: skewX(10deg); }
.ccolors__value i { width: 18px; height: 18px; border: 1px solid var(--line-strong); border-radius: 50%; }
.ccolors__value:hover,
.ccolors__value.is-open { border-color: var(--accent); }

.ccolors__field :deep(.picker) { margin: 0 0 12px; }
.ccolors__warn { margin: 6px 0 0; font-size: 12.5px; color: var(--warn); }
.ccolors__reset {
  justify-self: start;
  margin-top: 8px;
  font-size: 12.5px;
  color: var(--text-2);
  border-bottom: 1px solid var(--line-strong);
  transition: color 0.2s, border-color 0.2s;
}
.ccolors__reset:hover { color: var(--accent); border-color: var(--accent); }
</style>
