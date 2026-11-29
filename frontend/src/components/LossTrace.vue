<script setup lang="ts">
import { computed } from "vue";
const props = defineProps<{ samples: [number, number][] }>();
const points = computed(() => {
  const valid = props.samples.filter(
    ([step, loss]) => Number.isFinite(step) && Number.isFinite(loss),
  );
  if (!valid.length) return [];
  const peak = valid.reduce(
    (maximum, [, value]) => Math.max(maximum, value),
    0.001,
  );
  const first = valid[0][0],
    span = Math.max(1, valid[valid.length - 1][0] - first);
  return valid.map(([step, loss]) => ({
    x: 3 + (314 * (step - first)) / span,
    y: 57 - (54 * loss) / peak,
    loss,
  }));
});
const latest = computed(() => points.value.at(-1));
</script>
<template>
  <div v-if="latest" class="loss-trace">
    <small
      >Loss <b>{{ latest.loss.toPrecision(4) }}</b></small
    ><svg viewBox="0 0 320 60" role="img" aria-label="訓練 Loss 趨勢">
      <polyline
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        :points="points.map((p) => p.x + ',' + p.y).join(' ')"
      />
      <circle :cx="latest.x" :cy="latest.y" r="2.5" fill="currentColor" />
    </svg>
  </div>
</template>
