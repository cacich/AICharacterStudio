<script setup lang="ts">
import { useWorkspace } from "../workspace";
import StudioPanel from "../components/StudioPanel.vue";

const {
  s,
  models,
  benchmark,
  benchModels,
  benchWeights,
  benchScenarios,
  benchStyle,
  guard,
  compare,
  xyRows,
  xyCols,
  cell,
  openPreview,
  imageURL,
  note,
  issues,
  strength,
  of,
} = useWorkspace();
function previewCell(row: string, model: string) {
  const item = cell(row, model);
  if (!item) return;
  const order = xyRows.value.flatMap(r => xyCols.value.flatMap(m => {
    const image = cell(r, m.id);
    return image ? [image.id] : [];
  }));
  openPreview(item.id, order);
}
</script>
<template>
  <div class="page-layout">
    <StudioPanel title="固定種子 42 的版本比較" icon="compare"
      ><div class="param-strip">
        <span>512 × 512</span><span>er_sde / simple</span><span>30 steps</span
        ><span>CFG 4.5</span>
      </div>
      <h3>模型版本</h3>
      <div class="choice-grid">
        <label class="inline" v-for="r in models"
          ><input type="checkbox" v-model="benchModels" :value="r.id" />{{
            r.data.name
          }}</label
        >
      </div>
      <h3>Prompt／情境</h3>
      <div class="choice-grid">
        <label class="inline" v-for="v in benchmark"
          ><input type="checkbox" v-model="benchScenarios" :value="v" />{{
            v
          }}</label
        >
      </div>
      <div class="grid pair">
        <label>Strength（逗號分隔）<input v-model="benchWeights" /></label
        ><label class="inline"
          ><input type="checkbox" v-model="benchStyle" />搭配 AniFrame
          v1.1</label
        >
      </div>
      <template #footer
        ><button class="primary" @click="guard(compare, '比較矩陣已排入佇列')">
          生成比較矩陣
        </button></template
      ></StudioPanel
    >
    <StudioPanel title="比較矩陣" icon="grid"
      ><div class="matrix" v-if="xyRows.length">
        <table>
          <thead>
            <tr>
              <th>情境 ／ 強度 ／ 畫風</th>
              <th v-for="m in xyCols">{{ m.data.name }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in xyRows">
              <th>{{ row }}</th>
              <td v-for="m in xyCols">
                <img
                  v-if="cell(row, m.id)"
                  tabindex="0"
                  role="button"
                  :alt="row + ' ／ ' + m.data.name"
                  @keydown.enter="previewCell(row, m.id)"
                  :src="imageURL(cell(row, m.id)!.id, true)"
                  @click="previewCell(row, m.id)"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-if="!xyRows.length" class="empty">
        生成比較矩陣後可並排檢視版本。
      </p></StudioPanel
    >
    <StudioPanel title="版本評估" icon="edit"
      ><div class="grid pair">
        <label>版本評估<textarea v-model="note" /></label
        ><label>已知問題<textarea v-model="issues" /></label>
      </div>
      <label
        >建議 Strength<input type="number" step=".05" v-model.number="strength"
      /></label>
      <article v-for="r in of('evaluation')">
        {{ r.data.note }} · {{ r.data.issues }} · {{ r.data.strength }}
      </article>
      <template #footer
        ><button
          @click="
            guard(() =>
              s.act('evaluation', {
                versions: benchModels,
                note,
                issues,
                strength,
              }),
            )
          "
        >
          儲存評估
        </button></template
      ></StudioPanel
    >
  </div>
</template>
