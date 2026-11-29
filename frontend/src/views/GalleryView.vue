<script setup lang="ts">
import { computed } from "vue";
import { useWorkspace } from "../workspace";
import StudioIcon from "../components/StudioIcon.vue";
import StateBadge from "../components/StateBadge.vue";
import VisualReferencePicker from "../components/VisualReferencePicker.vue";
const {
  s,
  source,
  origin,
  parentImage,
  images,
  importFiles,
  filter,
  sourceFilter,
  search,
  onlyFav,
  selected,
  shown,
  imageURL,
  openPreview,
  askDelete,
  reuse,
  statuses,
  status,
  caption,
  tags,
  rating,
  favorite,
  include,
  holdout,
  review,
  criteria, applyReview,
  guard,
} = useWorkspace();
const visibleSelection = computed(() => {
  const ids = new Set(selected.value);
  return shown.value.filter(r => ids.has(r.id)).map(r => r.id);
});
</script>
<template>
  <div class="page-layout">
    <details class="import-tools" open>
      <summary>批次匯入圖片</summary>
      <div class="grid">
        <label
          >來源<select v-model="source">
            <option v-for="v in ['Official', 'Synthetic', 'Corrected']">
              {{ v }}
            </option>
          </select></label
        ><label>來源及授權<input v-model="origin" /></label
        ><VisualReferencePicker kind="character" title="衍生來源圖" :model-value="parentImage" @pick="parentImage = $event?.id || ''" />
        <label
          >選擇檔案<input
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,image/bmp"
            @change="importFiles"
        /></label>
      </div>
    </details>
    <div class="gallery-tools">
      <label class="search-field"
        ><StudioIcon name="search" /><input
          aria-label="搜尋圖片"
          placeholder="搜尋檔名、Tag 或 Caption"
          v-model="search" /></label
      ><select aria-label="篩選來源" v-model="sourceFilter">
        <option value="">所有來源</option>
        <option v-for="v in ['Official', 'Synthetic', 'Corrected']" :key="v">
          {{ v }}
        </option></select
      ><select aria-label="篩選審核狀態" v-model="filter">
        <option value="">所有狀態</option>
        <option v-for="v in statuses" :key="v">{{ v }}</option></select
      ><label class="inline"
        ><input type="checkbox" v-model="onlyFav" />收藏</label
      >
      <div class="bar">
        <button @click="selected = shown.map((r) => r.id)">全選</button
        ><button @click="selected = []">清除</button>
        <button class="danger-button" :disabled="!visibleSelection.length" @click="askDelete(visibleSelection)">
          <StudioIcon name="trash" :size="15" />刪除已選（{{ visibleSelection.length }}）
        </button>
      </div>
    </div>
    <div class="list-title">
      <StudioIcon name="gallery" />
      <h2>圖片素材</h2>
      <span class="count">{{ shown.length }}</span
      ><small v-if="selected.length">已選 {{ selected.length }} 張</small>
    </div>
    <div class="gallery">
      <article
        class="asset-card"
        v-for="r in shown"
        :key="r.id"
        :class="{ selected: selected.includes(r.id) }"
      >
        <div class="asset-image">
          <button
            class="view-image"
            :aria-label="'放大 ' + r.data.name"
            @click="openPreview(r.id, shown.map(item => item.id))"
          >
            <img
              loading="lazy"
              :src="imageURL(r.id, true)"
              :alt="r.data.name"
            /></button
          ><label class="asset-check"
            ><input
              type="checkbox"
              v-model="selected"
              :value="r.id"
              :aria-label="'選取 ' + r.data.name" /></label
          ><span class="resolution"
            >{{ r.data.width }} × {{ r.data.height }}</span
          >
        </div>
        <div class="asset-body">
          <div class="asset-name" :title="r.data.name">{{ r.data.name }}</div>
          <div class="badges">
            <StateBadge :value="r.data.source" /><StateBadge
              :value="r.status"
            />
          </div>
          <div class="asset-actions"><button
            v-if="r.data.parameters"
            class="asset-reuse"
            @click="reuse(r)"
          >
            重用生成參數 <StudioIcon name="chevron" :size="13" />
          </button>
          <button class="danger-button asset-remove" :aria-label="'刪除 ' + r.data.name" @click="askDelete([r.id])">
            <StudioIcon name="trash" :size="14" />刪除
          </button></div>
        </div>
      </article>
    </div>
    <p v-if="!shown.length" class="empty-panel">目前沒有符合條件的圖片。</p>
    <details v-if="selected.length" open>
      <summary>審核所選 {{ selected.length }} 張</summary>
      <div class="compare">
        <img
          v-for="id in selected.slice(0, 8)"
          tabindex="0"
          role="button"
          :alt="images.find((r) => r.id === id)?.data.name"
          @keydown.enter="openPreview(id, selected)"
          :src="imageURL(id)"
          @click="openPreview(id, selected)"
        />
      </div>
      <div class="grid">
        <label
          >狀態<select v-model="status">
            <option v-for="v in statuses">{{ v }}</option>
          </select></label
        ><label
          >評分<input
            type="number"
            min="0"
            max="5"
            v-model.number="rating" /></label
        ><label>標籤<input v-model="tags" /></label
        ><label v-for="c in criteria"
          >{{ c }}（0–5）<input
            type="number"
            min="0"
            max="5"
            v-model.number="review[c]"
        /></label>
      </div>
      <div class="bar">
        <button
          @click="
            guard(
              () => s.act('enqueue', { task: 'tag', ids: selected }),
              '本機標註已排入佇列',
            )
          "
        >
          產生 WD14 標註建議</button
        ><button
          v-if="
            selected.length === 1 &&
            images.find((r) => r.id === selected[0])?.data.suggestedCaption
          "
          @click="
            caption = images.find((r) => r.id === selected[0])!.data
              .suggestedCaption
          "
        >
          帶入建議 Caption
        </button>
      </div>
      <label>Caption（批次取代）<textarea v-model="caption" /></label>
      <div class="bar">
        <label class="inline"
          ><input type="checkbox" v-model="favorite" />收藏</label
        ><label class="inline"
          ><input
            type="checkbox"
            v-model="review.coreError"
          />核心特徵錯誤</label
        ><label class="inline"
          ><input type="checkbox" v-model="include" />人工確認加入資料集</label
        ><label class="inline"
          ><input type="checkbox" v-model="holdout" />保留為驗證集</label
        >
      </div>
      <button
        class="primary"
        @click="guard(applyReview)"
      >
        套用審核
      </button>
    </details>
  </div>
</template>
