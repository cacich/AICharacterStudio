<script setup lang="ts">
import { computed, ref } from "vue";
import type { Entry } from "../store";
import { useWorkspace } from "../workspace";
import StudioIcon from "./StudioIcon.vue";
import StudioPanel from "./StudioPanel.vue";
import StateBadge from "./StateBadge.vue";
const props = defineProps<{
  title: string;
  items: Entry[];
  preferred?: string;
  empty: string;
}>();
const { openPreview, imageURL } = useWorkspace();
const picked = ref("");
const current = computed(
  () =>
    props.items.find((i) => i.id === picked.value) ||
    props.items.find((i) => i.id === props.preferred) ||
    props.items[0],
);
const index = computed(() =>
  props.items.findIndex((i) => i.id === current.value?.id),
);
const strip = computed(() => {
  const start = Math.min(
    Math.max(0, index.value - 2),
    Math.max(0, props.items.length - 5),
  );
  return props.items.slice(start, start + 5);
});
function advance(offset: number) {
  picked.value =
    props.items[
      (index.value + offset + props.items.length) % props.items.length
    ].id;
}
</script>
<template>
  <StudioPanel class="viewer" :title="title" icon="eye"
    ><template #actions
      ><span class="counter" v-if="current"
        >{{ String(index + 1).padStart(2, "0") }} /
        {{ String(items.length).padStart(2, "0") }}</span
      ></template
    >
    <template v-if="current"
      ><div class="viewport">
        <button
          class="view-image"
          @click="openPreview(current.id, items.map(r => r.id))"
          aria-label="放大目前圖片"
        >
          <img :src="imageURL(current.id)" :alt="current.data.name" /></button
        ><i class="mark tl" /><i class="mark tr" /><i class="mark bl" /><i
          class="mark br"
        /><button
          class="expand"
          @click="openPreview(current.id, items.map(r => r.id))"
          aria-label="開啟完整圖片"
        >
          <StudioIcon name="expand" :size="15" />
        </button>
      </div>
      <div class="film" v-if="items.length > 1">
        <button class="icon-btn prev" @click="advance(-1)" aria-label="上一張">
          <StudioIcon name="chevron" :size="15" />
        </button>
        <div class="filmstrip">
          <button
            v-for="r in strip"
            :key="r.id"
            @click="picked = r.id"
            :class="{ picked: current.id === r.id }"
            :aria-label="'預覽 ' + r.data.name"
            :aria-pressed="current.id === r.id"
          >
            <img :src="imageURL(r.id, true)" alt="" />
          </button>
        </div>
        <button class="icon-btn" @click="advance(1)" aria-label="下一張">
          <StudioIcon name="chevron" :size="15" />
        </button>
      </div>
      <dl class="asset-facts">
        <div>
          <dt>來源</dt>
          <dd>{{ current.data.source }}</dd>
        </div>
        <div>
          <dt>解析度</dt>
          <dd class="mono">
            {{ current.data.width }} × {{ current.data.height }}
          </dd>
        </div>
        <div>
          <dt>審核狀態</dt>
          <dd><StateBadge :value="current.status" /></dd>
        </div></dl
    ></template>
    <div v-else class="empty-view">
      <StudioIcon name="gallery" :size="32" /><span>{{ empty }}</span>
    </div></StudioPanel
  >
</template>
