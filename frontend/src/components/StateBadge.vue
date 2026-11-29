<script setup lang="ts">
import { computed } from "vue";
const props = defineProps<{ value: string }>();
const tone = computed(
  () =>
    ({
      Approved: "success",
      done: "success",
      running: "active",
      queued: "waiting",
      "Pending Review": "waiting",
      "Needs Correction": "waiting",
      failed: "danger",
      Rejected: "danger",
      cancelled: "stopped",
      stopped: "stopped",
      interrupted: "stopped",
      Official: "official",
      Corrected: "official",
    })[props.value] || "neutral",
);
</script>
<template>
  <span class="badge" :class="'tone-' + tone"><i />{{ value }}</span>
</template>
