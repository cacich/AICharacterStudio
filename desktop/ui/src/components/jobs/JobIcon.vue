<script setup lang="ts">
import type { JobType } from '../../data/jobsStore'

defineProps<{ type: JobType }>()
</script>

<template>
  <svg class="job-icon" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
    <path v-if="type === 'generate'" d="M9 1.5 3.5 9H8l-1 5.5L12.5 7H8z" />
    <template v-else-if="type === 'train'">
      <rect x="4" y="4" width="8" height="8" />
      <path d="M6.5 1.5V4M9.5 1.5V4M6.5 12v2.5M9.5 12v2.5M1.5 6.5H4M1.5 9.5H4M12 6.5h2.5M12 9.5h2.5" />
    </template>
    <template v-else>
      <path d="M2 2h5.5l6.5 6.5-5.5 5.5L2 7.5z" />
      <circle cx="5.2" cy="5.2" r="1" />
    </template>
  </svg>
</template>
