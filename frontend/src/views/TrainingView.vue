<script setup lang="ts">
import { useWorkspace } from "../workspace";
import StudioPanel from "../components/StudioPanel.vue";
import StudioIcon from "../components/StudioIcon.vue";

const { s, t, tnums, snaps, models, checkpointFiles, fmt, imageURL, guard } =
  useWorkspace();

const groups = [
  { name: "網路與學習率", keys: ["rank", "alpha", "lr"] },
  { name: "步數與批次", keys: ["steps", "epochs", "batch", "accum"] },
  { name: "解析度與儲存", keys: ["resolution", "swap", "interval", "seed"] },
];
</script>
<template>
  <div class="page-layout">
    <div class="editor-layout">
      <div class="column">
        <StudioPanel title="Anima Base v1.0" icon="training"
          ><div class="grid">
            <label
              >訓練模式<select aria-label="訓練模式" v-model="t.mode">
                <option value="fresh">Fresh · 重新訓練</option>
                <option value="continued">Continued · 載入 LoRA 權重</option>
                <option value="resume">Resume · 恢復完整狀態</option>
              </select></label
            ><label
              >不可變資料集<select v-model="t.snapshot">
                <option v-for="r in snaps" :value="r.id">
                  {{ r.data.name }}
                </option>
              </select></label
            ><label v-if="t.mode !== 'fresh'"
              >來源版本<select v-model="t.parent">
                <option v-for="r in models" :value="r.id">
                  {{ r.data.name }}
                </option>
              </select></label
            ><label v-if="t.mode === 'resume'"
              >恢復的狀態<select aria-label="恢復的狀態" v-model="t.stateName">
                <option value="">來源版本保存的狀態</option>
                <option
                  v-for="state in models.find((r) => r.id === t.parent)?.data
                    .states"
                >
                  {{ state }}
                </option>
              </select></label
            ><label
              >訓練取樣 Prompt（選填）<input v-model="t.samplePrompt" /></label
            ><label
              >新版本名稱<input v-model="t.version"
            /></label></div></StudioPanel
        ><StudioPanel title="訓練參數" icon="settings"
          ><div class="param-group" v-for="group in groups" :key="group.name">
            <h3>{{ group.name }}</h3>
            <div class="grid params">
              <label v-for="k in group.keys" :key="k"
                >{{ tnums[k]
                }}<input type="number" step="any" v-model.number="t[k]"
              /></label>
            </div>
          </div>
          <div class="grid params">
            <label
              >Optimizer<select v-model="t.optimizer">
                <option>AdamW</option>
                <option>AdamW8bit</option>
              </select></label
            ><label
              >Scheduler<select v-model="t.scheduler">
                <option>constant</option>
                <option>linear</option>
                <option>cosine</option>
              </select></label
            ><label
              >Precision<select v-model="t.precision">
                <option>bf16</option>
                <option>fp16</option>
              </select></label
            >
          </div>
          <div class="bar">
            <label
              class="inline"
              v-for="k in ['checkpointing', 'latentCache', 'textCache']"
              ><input type="checkbox" v-model="t[k]" />{{ k }}</label
            >
          </div>
          <template #footer
            ><button
              class="primary"
              @click="guard(() => s.act('enqueue', t), '訓練已排入佇列')"
            >
              提交訓練
            </button></template
          ></StudioPanel
        >
      </div>
      <StudioPanel title="已訓練版本" icon="stack" :count="models.length"
        ><div class="record-list">
          <article v-for="r in models" :key="r.id" class="record">
            <div class="record-title">
              <StudioIcon name="training" />
              <h3>{{ r.data.name }}</h3>
            </div>
            <time>{{ fmt(r.created) }}</time>
            <dl class="asset-facts">
              <div>
                <dt>Trigger</dt>
                <dd class="mono">{{ r.data.trigger }}</dd>
              </div>
              <div>
                <dt>Base</dt>
                <dd class="mono">{{ r.data.base }}</dd>
              </div>
            </dl>
            <a :href="imageURL(r.id)" download
              ><StudioIcon name="download" :size="14" />下載 LoRA</a
            >
            <div v-if="!r.data.checkpointOf" class="checkpoint">
              <label
                >Checkpoint<select v-model="checkpointFiles[r.id]">
                  <option v-for="file in r.data.checkpoints" :key="file">
                    {{ file }}
                  </option>
                </select></label
              ><button
                @click="
                  guard(() =>
                    s.act('checkpointModel', {
                      id: r.id,
                      file: checkpointFiles[r.id],
                    }),
                  )
                "
              >
                註冊 Checkpoint 供比較
              </button>
            </div>
            <details>
              <summary>版本與訓練紀錄</summary>
              <pre>{{ JSON.stringify(r.data, null, 2) }}</pre>
            </details>
          </article>
          <p v-if="!models.length" class="empty">此角色尚無已訓練版本。</p>
        </div></StudioPanel
      >
    </div>
  </div>
</template>
