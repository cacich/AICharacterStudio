<script setup lang="ts">
import StudioIcon from "./StudioIcon.vue";
defineProps<{ title: string; icon?: string; count?: number }>();
</script>
<template>
  <section class="panel">
    <header class="panel-head">
      <StudioIcon v-if="icon" :name="icon" />
      <h2>{{ title }}</h2>
      <span v-if="count !== undefined" class="count">{{ count }}</span
      ><slot name="actions" />
    </header>
    <div class="panel-body"><slot /></div>
    <footer v-if="$slots.footer" class="panel-footer">
      <slot name="footer" />
    </footer>
  </section>
</template>
