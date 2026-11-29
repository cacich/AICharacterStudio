<script setup lang="ts">
import { computed } from 'vue'
import { graphColumns, type JobLink, type JobNode } from '../../data/jobGraph'

const props = defineProps<{ nodes: JobNode[]; links: JobLink[] }>()

const W = 15
const H = 7
const GAP_X = 9
const GAP_Y = 5

const layout = computed(() => {
  const columns = graphColumns(props.nodes, props.links)
  const tallest = Math.max(1, ...columns.map((c) => c.length))
  const height = tallest * (H + GAP_Y) - GAP_Y
  const boxes = new Map<string, { x: number; y: number; kind: string }>()
  columns.forEach((list, c) => {
    const own = list.length * (H + GAP_Y) - GAP_Y
    list.forEach((n, r) => boxes.set(n.id, { x: c * (W + GAP_X), y: (height - own) / 2 + r * (H + GAP_Y), kind: n.kind }))
  })
  const wires = props.links.flatMap((l) => {
    const a = boxes.get(l.from)
    const b = boxes.get(l.to)
    if (!a || !b) return []
    const x1 = a.x + W
    const y1 = a.y + H / 2
    const x2 = b.x
    const y2 = b.y + H / 2
    const bend = Math.max(4, (x2 - x1) / 2)
    return [`M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`]
  })
  return { boxes: [...boxes.values()], wires, width: Math.max(W, columns.length * (W + GAP_X) - GAP_X), height }
})
</script>

<!-- 工作流的縮小示意圖：只畫節點方塊與連線，用來辨認結構 -->
<template>
  <svg class="mini" :viewBox="`-1 -1 ${layout.width + 2} ${layout.height + 2}`" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    <path v-for="(d, i) in layout.wires" :key="i" :d="d" />
    <rect v-for="(box, i) in layout.boxes" :key="i" :class="`kind-${box.kind}`" :x="box.x" :y="box.y" :width="W" :height="H" />
  </svg>
</template>

<style>
.mini {
  display: block;
  width: 100%;
  height: 100%;
}

.mini path {
  fill: none;
  stroke: var(--line-strong);
  stroke-width: 0.8;
}

.mini rect {
  fill: #7d8794;
}

.mini rect.kind-conditioning {
  fill: #e8872a;
}

.mini rect.kind-sampling {
  fill: var(--accent);
}

.mini rect.kind-latent {
  fill: #d95fd0;
}

.mini rect.kind-image {
  fill: #3d8fe0;
}
</style>
