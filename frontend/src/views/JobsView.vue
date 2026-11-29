<script setup lang="ts">
import { useWorkspace } from "../workspace";
import StudioIcon from "../components/StudioIcon.vue";
import LossTrace from "../components/LossTrace.vue";
import StateBadge from "../components/StateBadge.vue";
import { generationModelLabel } from "../generationModels";
const { s, jobs, guard, imageURL, openPreview, fmt } = useWorkspace();
</script>
<template>
  <div class="page-layout">
    <div class="jobs">
      <article class="job-card" v-for="r in jobs" :key="r.id">
        <header class="job-head">
          <span
            class="metric-icon"
            :class="r.data.task === 'train' ? 'violet' : 'cyan'"
            ><StudioIcon
              :name="
                r.data.task === 'train'
                  ? 'training'
                  : r.data.task === 'generate'
                    ? 'generate'
                    : 'tag'
              "
          /></span>
          <div>
            <h2>
              {{ r.data.task }}
              <span v-if="r.data.mode">· {{ r.data.mode }}</span>
              <span v-if="r.data.task === 'generate'">· {{ generationModelLabel(r.data.baseModel) }}</span>
            </h2>
          </div>
          <div class="job-state">
            <StateBadge :value="r.status" /><time>{{ fmt(r.created) }}</time>
          </div>
        </header>
        <div class="job-metrics">
          <div>
            <small>耗時</small><b>{{ r.data.elapsed || 0 }} <em>s</em></b>
          </div>
          <div>
            <small>GPU</small><b>{{ r.data.gpu ?? "–" }} <em>%</em></b>
          </div>
          <div>
            <small>VRAM</small><b>{{ r.data.vramMiB ?? "–" }} <em>MiB</em></b>
          </div>
          <div>
            <small>RAM</small><b>{{ r.data.ramUsedMiB ?? "–" }} <em>MiB</em></b>
          </div>
        </div>
        <progress
          v-if="r.data.totalSteps"
          :value="r.data.step || 0"
          :max="r.data.totalSteps"
          aria-label="任務步數進度"
        />
        <p v-if="r.data.totalSteps && r.data.task === 'generate'">
          取樣 {{ r.data.step || 0 }} / {{ r.data.totalSteps }}
        </p>
        <p v-if="r.data.totalSteps && r.data.task === 'train'">
          Epoch {{ r.data.epoch || "–" }} · Step {{ r.data.step || 0 }} /
          {{ r.data.totalSteps }} · ETA {{ r.data.eta ?? "–" }} 秒 · LR
          {{
            r.data.currentLR
              ? Object.values(r.data.currentLR).join(", ")
              : (r.data.lr ?? "–")
          }}
        </p>
        <div
          class="compare"
          v-if="r.data.task === 'generate' && Array.isArray(r.data.result)"
        >
          <img
            v-for="id in r.data.result"
            tabindex="0"
            role="button"
            alt="放大生成結果"
            @keydown.enter="openPreview(id, r.data.result)"
            :src="imageURL(id, true)"
            @click="openPreview(id, r.data.result)"
          />
        </div>
        <p v-if="r.data.error" class="error">{{ r.data.error }}</p>
        <LossTrace v-if="r.data.losses?.length" :samples="r.data.losses" />
        <div class="bar">
          <button
            v-if="r.status === 'running' && r.data.task === 'train'"
            @click="
              guard(
                () => s.act('checkpoint', { id: r.id }),
                '已要求保存 Checkpoint 及狀態',
              )
            "
          >
            保存 Checkpoint</button
          ><button
            v-if="['queued', 'running'].includes(r.status)"
            @click="guard(() => s.act('cancel', { id: r.id }))"
          >
            取消／安全停止</button
          ><button v-else @click="guard(() => s.act('retry', { id: r.id }))">
            重現任務</button
          ><a
            v-if="r.data.log"
            :href="imageURL(r.id) + '?field=log'"
            target="_blank"
            >Console Log</a
          >
        </div>
      </article>
      <div v-if="!jobs.length" class="empty-panel">目前沒有任務紀錄。</div>
    </div>
  </div>
</template>
