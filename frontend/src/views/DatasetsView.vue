<script setup lang="ts">
import { ref } from "vue";
import SnapshotRecovery from "../../../desktop/ui/src/components/lora/SnapshotRecovery.vue";
import { useWorkspace } from "../workspace";
import StudioPanel from "../components/StudioPanel.vue";
import StudioIcon from "../components/StudioIcon.vue";

const {
  s,
  snaps,
  similar,
  images,
  snapshotName,
  weights,
  guard,
  fmt,
  imageURL,
} = useWorkspace();
const diagnosisRevision = ref(0);
async function createSnapshot() {
  await guard(() => s.act("snapshot", { name: snapshotName.value, ...weights }));
  diagnosisRevision.value++;
}
</script>
<template>
  <div class="page-layout">
    <div class="dual-layout">
      <div class="column">
        <StudioPanel title="建立不可變快照" icon="datasets"
          ><label>版本名稱<input v-model="snapshotName" /></label>
          <div class="grid">
            <label v-for="(_, k) in weights"
              >{{ k }} 抽樣次數<input
                type="number"
                min="1"
                v-model.number="weights[k]"
            /></label>
          </div>
          <template #footer
            ><button
              class="primary"
              @click="createSnapshot"
            >
              建立快照
            </button></template
          ></StudioPanel
        >
        <SnapshotRecovery v-if="s.character" :character="s.character" :revision="diagnosisRevision" />
        <details>
          <summary>解析度與近似圖檢查</summary>
          <p v-for="pair in similar">近似或重複：{{ pair }}</p>
          <p v-if="!similar.length">目前沒有發現近似圖。</p>
          <p
            v-for="r in images.filter(
              (r) => Math.min(r.data.width, r.data.height) < 512,
            )"
          >
            低解析度：{{ r.data.name }} · {{ r.data.width }}×{{ r.data.height }}
          </p>
        </details>
      </div>
      <StudioPanel title="資料集版本" icon="stack" :count="snaps.length"
        ><div class="record-list">
          <article class="record" v-for="r in snaps" :key="r.id">
            <div class="record-title">
              <StudioIcon name="datasets" />
              <h3>{{ r.data.name }}</h3>
            </div>
            <time>{{ fmt(r.created) }}</time>
            <div class="split-stats">
              <span
                >訓練 <b>{{ r.data.train }}</b> 張</span
              ><span
                >驗證 <b>{{ r.data.count - r.data.train }}</b> 張</span
              >
            </div>
            <div class="record-actions">
              <a :href="imageURL(r.id)" target="_blank" rel="noopener"
                ><StudioIcon name="file" :size="14" />檢視 Manifest</a
              ><button
                v-if="!r.data.archive"
                @click="
                  guard(() => s.act('export', { id: r.id }), 'ZIP 已備妥')
                "
              >
                準備資料集 ZIP</button
              ><a
                v-if="r.data.archive"
                :href="imageURL(r.id) + '?field=archive'"
                ><StudioIcon name="download" :size="14" />下載資料集 ZIP</a
              >
            </div>
          </article>
          <p v-if="!snaps.length" class="empty">尚無資料集快照。</p>
        </div></StudioPanel
      >
    </div>
  </div>
</template>
