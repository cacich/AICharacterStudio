<script setup lang="ts">
import { errorText as t, showError } from '../../data/errorDetails'
import { messages } from '../../i18n'
defineProps<{ message: string, context: string, status?: string }>()
</script>

<template>
  <button type="button" class="gen-failure" @click="showError(message, context)">
    <strong>{{ status === 'cancelled' ? messages.jobs.status.cancelled : ['interrupted','stopped'].includes(status || '') ? messages.jobs.status.stopped : t.failed }}</strong>
    <span>{{ message }}</span><b>{{ t.view }} →</b>
  </button>
</template>

<style scoped>
.gen-failure { width: 100%; display: grid; gap: 6px; padding: 12px 16px; text-align: start; border: 1px solid color-mix(in srgb, var(--bad) 42%, transparent); border-left: 3px solid var(--bad); background: color-mix(in srgb, var(--bad) 9%, var(--card)); color: var(--text) }
.gen-failure strong { color: var(--bad) }
.gen-failure span { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.65 }
.gen-failure b { color: var(--accent); font-size: 12px }
</style>
