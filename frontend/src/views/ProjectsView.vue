<script setup lang="ts">
import { useWorkspace } from "../workspace";
import StudioIcon from "../components/StudioIcon.vue";
import { ref, computed, watch } from "vue";
import AssetViewer from "../components/AssetViewer.vue";
const {
  project,
  newProject,
  draft,
  fields,
  busy,
  guard,
  saveProject,
  images,
  models,
  snaps,
} = useWorkspace();

const groups = [
  {
    id: "basic",
    label: "基本設定",
    keys: ["game", "name", "trigger", "core", "negative"],
  },
  {
    id: "appearance",
    label: "外觀與設定細節",
    keys: [
      "hair",
      "eyes",
      "face",
      "body",
      "outfit",
      "items",
      "mood",
      "fixed",
      "editable",
      "unknown",
    ],
  },
  { id: "source", label: "版權與來源", keys: ["source"] },
];
const section = ref("basic");
watch(newProject, () => {
  section.value = "basic";
});
const activeFields = computed(
  () => groups.find((g) => g.id === section.value)!.keys,
);
const preferred = computed(
  () =>
    images.value.find(
      (i) => i.status === "Approved" && i.data.source === "Synthetic",
    )?.id || images.value.find((i) => i.data.source === "Official")?.id,
);
const metrics = computed(() => [
  {
    label: "角色素材",
    value: images.value.length,
    icon: "gallery",
    tone: "cyan",
    to: "/gallery",
  },
  {
    label: "資料集快照",
    value: snaps.value.length,
    icon: "datasets",
    tone: "amber",
    to: "/datasets",
  },
  {
    label: "LoRA 版本",
    value: models.value.length,
    icon: "training",
    tone: "violet",
    to: "/training",
  },
]);
</script>
<template>
  <div class="page-layout">
    <div v-if="project && !newProject" class="overview">
      <RouterLink v-for="m in metrics" :key="m.to" :to="m.to" class="metric"
        ><span class="metric-icon" :class="m.tone"
          ><StudioIcon :name="m.icon" :size="21"
        /></span>
        <div>
          <span>{{ m.label }}</span
          ><strong>{{ String(m.value).padStart(2, "0") }}</strong>
        </div>
        <StudioIcon class="metric-link" name="chevron" :size="14"
      /></RouterLink>
    </div>
    <div class="editor-layout">
      <form class="character-form panel" @submit.prevent="guard(saveProject)">
        <header class="panel-head">
          <StudioIcon name="edit" />
          <h2>{{ newProject || !project ? "建立角色" : "角色設定" }}</h2>
        </header>
        <div class="section-switch" role="group" aria-label="角色設定區塊">
          <button
            v-for="item in groups"
            :key="item.id"
            type="button"
            :class="{ chosen: section === item.id }"
            :aria-pressed="section === item.id"
            @click="section = item.id"
          >
            {{ item.label }}
          </button>
        </div>
        <div class="panel-body">
          <div class="grid editor-fields">
            <label
              v-for="key in activeFields"
              :key="key"
              :class="{
                wide: ['trigger', 'core', 'negative', 'source'].includes(key),
              }"
              >{{ fields[key]
              }}<textarea
                v-model="draft[key]"
                :rows="['core', 'negative', 'source'].includes(key) ? 3 : 1"
                :class="{ mono: key === 'trigger' }"
              />
            </label>
          </div>
        </div>
        <footer class="panel-footer">
          <button class="primary" :disabled="busy">
            <StudioIcon name="save" :size="16" />儲存角色
          </button>
        </footer>
      </form>
      <AssetViewer
        title="角色素材預覽"
        :items="newProject ? [] : images"
        :preferred="preferred"
        empty="匯入角色圖片後會顯示預覽。"
      />
    </div>
  </div>
</template>
