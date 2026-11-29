<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { provideWorkspace } from "./workspace";
import StudioIcon from "./components/StudioIcon.vue";
import Lightbox from "./components/Lightbox.vue";
import DeleteImagesDialog from "./components/DeleteImagesDialog.vue";
import ProjectsView from "./views/ProjectsView.vue";
import GenerateView from "./views/GenerateView.vue";
import GalleryView from "./views/GalleryView.vue";
import ArtworksView from "./views/ArtworksView.vue";
import DatasetsView from "./views/DatasetsView.vue";
import TrainingView from "./views/TrainingView.vue";
import CompareView from "./views/CompareView.vue";
import LibraryView from "./views/LibraryView.vue";
import JobsView from "./views/JobsView.vue";
const {
  s,
  tab,
  tabs,
  project,
  of,
  connected,
  queueCount,
  full,
  previewOrder,
  deleteTargets,
  askDelete,
  images,
  imageURL,
  editProject,
} = provideWorkspace();
const compact = ref(false),
  mobileOpen = ref(false);
const title = computed(
  () => tabs.find(([id]) => id === tab.value)?.[1] || "任務紀錄",
);
const pages: Record<string, any> = {
  projects: ProjectsView,
  generate: GenerateView,
  gallery: GalleryView,
  artworks: ArtworksView,
  datasets: DatasetsView,
  training: TrainingView,
  compare: CompareView,
  library: LibraryView,
  jobs: JobsView,
};
watch(tab, () => {
  full.value = "";
  deleteTargets.value = [];
  mobileOpen.value = false;
  window.scrollTo(0, 0);
});
function toggleNav() {
  if (window.matchMedia("(max-width: 760px)").matches)
    mobileOpen.value = !mobileOpen.value;
  else compact.value = !compact.value;
}
</script>
<template>
  <div
    class="shell"
    :class="{ compact, 'mobile-open': mobileOpen }"
    @keydown.esc="mobileOpen = false"
  >
    <button
      v-if="mobileOpen"
      class="nav-scrim"
      aria-label="關閉導覽"
      @click="mobileOpen = false"
    />
    <aside class="sidebar" id="studio-navigation">
      <div class="brand">
        <svg class="brand-mark" viewBox="0 0 40 42" aria-hidden="true">
          <path
            fill="currentColor"
            d="M19 1 37 11.5v8.3l-7-4.1v-0.3L19 9 8 15.4v12.3l11 6.4 11-6.4v-4.1l7 4.1v4.1L19 42 1 31.7V11.5z"
          />
          <path fill="currentColor" d="m19 14 12 7-6.8 4-5.2-3-5 2.9v-8z" />
        </svg>
        <div class="brand-text">
          <b>角色工作室</b><small>AI Character Studio</small>
        </div>
        <button
          class="mobile-close icon-btn"
          aria-label="關閉導覽"
          @click="mobileOpen = false"
        >
          <StudioIcon name="close" />
        </button>
      </div>
      <label class="project-switch"
        ><span>目前專案</span
        ><select
          aria-label="目前專案"
          :value="s.character"
          @change="s.select(($event.target as HTMLSelectElement).value)"
        >
          <option v-if="!of('character').length" value="">尚無角色</option>
          <option v-for="r in of('character')" :key="r.id" :value="r.id">
            {{ r.data.game }} ／ {{ r.data.name }}
          </option>
        </select></label
      >
      <nav aria-label="主要導覽">
        <RouterLink
          v-for="[id, label] in tabs"
          :key="id"
          :to="'/' + id"
          :aria-label="label"
          :title="label"
          :class="{ active: tab === id }"
          :aria-current="tab === id ? 'page' : undefined"
          @click="mobileOpen = false"
          ><StudioIcon :name="id" /><span>{{ label }}</span></RouterLink
        >
      </nav>
      <div class="sidebar-bottom">
        <a
          class="comfy-link"
          href="http://127.0.0.1:8189"
          target="_blank"
          rel="noopener"
          aria-label="開啟 ComfyUI ↗"
          ><StudioIcon name="terminal" /><span>開啟 ComfyUI</span
          ><StudioIcon name="external" :size="14"
        /></a>
        <div class="connection" role="status">
          <i :class="{ online: connected }" /><span>{{
            connected ? "本機工作站已連線" : "等待即時連線"
          }}</span>
        </div>
      </div>
    </aside>
    <div class="workspace-main">
      <header class="context">
        <button
          class="icon-btn"
          aria-label="切換導覽列"
          aria-controls="studio-navigation"
          @click="toggleNav"
        >
          <StudioIcon name="menu" /></button
        ><span class="context-divider" />
        <div class="crumb">
          <span>{{ tab === "artworks" ? "本機工作站" : project?.data.game || "本機工作站" }}</span
          ><StudioIcon name="chevron" :size="12" /><strong>{{ title }}</strong>
        </div>
        <RouterLink to="/jobs" class="queue-link"
          ><i :class="{ working: queueCount }" />{{
            queueCount === null
              ? "佇列連線中"
              : queueCount
                ? "佇列 " + queueCount + " 項"
                : "佇列閒置"
          }}</RouterLink
        >
      </header>
      <main>
        <header class="page-heading">
          <div>
            <div v-if="project && tab !== 'artworks'" class="project-context">
              <StudioIcon name="projects" :size="14" />{{ project.data.name }}
            </div>
            <h1>{{ title }}</h1>
          </div>
          <button
            v-if="tab === 'projects'"
            class="primary"
            @click="editProject(true)"
          >
            <StudioIcon name="plus" />新增角色
          </button>
        </header>
        <p v-if="s.error" role="alert" class="error">{{ s.error }}</p>
        <p v-else-if="s.notice" role="status" class="notice">{{ s.notice }}</p>
        <component
          :is="pages[tab] || JobsView"
          v-if="tab === 'projects' || tab === 'artworks' || project"
        />
        <div v-else class="empty-panel">
          先建立角色專案即可開始。<RouterLink to="/projects"
            >角色專案</RouterLink
          >
        </div>
      </main>
    </div>
    <Lightbox
      v-if="full"
      :src="imageURL(full)"
      :name="images.find((r) => r.id === full)?.data.name || '圖片預覽'"
      :index="previewOrder.indexOf(full)"
      :total="previewOrder.length"
      :can-delete="tab === 'gallery'"
      @navigate="full = previewOrder[$event]"
      @remove="askDelete([full])"
      @close="full = ''"
    />
    <DeleteImagesDialog v-if="deleteTargets.length" :items="deleteTargets" @close="deleteTargets = []" />
  </div>
</template>
