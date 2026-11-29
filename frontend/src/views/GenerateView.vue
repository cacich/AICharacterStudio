<script setup lang="ts">
import { act } from "../api";
import { useWorkspace } from "../workspace";
import StudioPanel from "../components/StudioPanel.vue";
import StudioIcon from "../components/StudioIcon.vue";
import { onCatalogChange } from '../catalogSync';
import { computed, ref, watch, onMounted, onBeforeUnmount } from "vue";
import AssetViewer from "../components/AssetViewer.vue";
import VisualReferencePicker from "../components/VisualReferencePicker.vue";
import type { Entry } from "../store";
import { generationModels as modelOptions, type ModelKey } from "../generationModels";
import kreaCatalog from "../../../configs/krea-loras.json";
const {
  s,
  project,
  of,
  g,
  outfitGuide,
  blocks,
  omit,
  tpl,
  compose,
  images,
  guard,
  choices,
  count,
  variations,
  busy,
  generate,
} = useWorkspace();
const outputs = computed(() =>
  images.value.filter((i) => i.data.parameters || i.data.sampleModel),
);
const poseAvailable = computed(() => ["text", "reference"].includes(g.mode));
const currentModel = computed(() => modelOptions[g.baseModel as ModelKey]);
const anima = computed(() => g.baseModel === "anima");
const krea = computed(() => g.baseModel === "krea2-turbo");
const kreaStack = kreaCatalog.map(({ path, strength, clipStrength }) => ({
  name: path.slice("loras/".length), strength, clipStrength, enabled: true,
}));
const fiveLoras = kreaStack.filter((_, i) => !kreaCatalog[i].additional);
const installed = ref(kreaStack);
let request = 0;
async function loadLoras() {
  const id=++request;
  try {
    const data=await act('desktop',{op:'loras'});
    if(id===request) installed.value=data.filter((f:any)=>f.base==='krea2-turbo' && f.official)
      .map((f:any)=>({name:f.id,strength:f.strength,clipStrength:f.clip,enabled:true}));
  } catch(err) { if(id===request) s.error=String(err) }
}
let unsubscribe=()=>{};
onMounted(()=>{ void loadLoras(); unsubscribe=onCatalogChange(ds=>{if(ds.some(d=>['lora','model','loraFiles'].includes(d))) void loadLoras()}) });
onBeforeUnmount(()=>{request++;unsubscribe()});
const loraChoices = computed(() => krea.value ? installed.value.map(row => row.name) : choices.value);
const perModelFields = [
  "mode", "steps", "cfg", "sampler", "scheduler", "batch", "width", "height",
  "reference", "referenceCharacter", "outfit", "pose", "loras", "refinement",
] as const;
const drafts = new Map<ModelKey, Record<string, unknown>>();
watch(() => s.character, () => drafts.clear());
function selectModel(event: Event) {
  const key = (event.target as HTMLSelectElement).value as ModelKey;
  const model = modelOptions[key];
  drafts.set(g.baseModel, Object.fromEntries(perModelFields.map(field => [field, g[field]])));
  Object.assign(g, drafts.get(key) ?? {
    mode: "text", steps: model.steps, cfg: model.cfg, sampler: model.sampler,
    scheduler: "simple", batch: 1, width: 1024, height: 1024,
    reference: "", referenceCharacter: "", outfit: "", pose: "", loras: [], refinement: null,
  }, { baseModel: key });
}
function pickCharacter(item: Entry | null) {
  g.reference = item?.id || "";
  g.referenceCharacter = item?.character || "";
  if (item && g.mode === "text") g.mode = "reference";
  if (!item && g.mode === "reference") g.mode = "text";
}
function pickOutfit(item: Entry | null) {
  const oldKeywords = s.rows.find(r => r.id === g.outfit)?.data.keywords || "";
  if (!g.outfitText || g.outfitText === oldKeywords) g.outfitText = item?.data.keywords || "";
  g.outfit = item?.id || "";
}
</script>
<template>
  <div class="page-layout">
    <div class="editor-layout">
      <div class="column">
        <StudioPanel title="生成設定" icon="settings"
          ><div class="grid">
            <label>生成模型<select aria-label="生成模型" :value="g.baseModel" @change="selectModel">
              <option v-for="(model, key) in modelOptions" :value="key" :key="key">{{ model.label }}</option>
            </select></label>
            <label
              >生成模式<select aria-label="生成模式" v-model="g.mode">
                <option value="text">文生圖</option>
                <template v-if="anima">
                <option value="reference">參考圖生成</option>
                <option value="img2img">圖生圖</option>
                <option value="inpaint">遮罩局部重繪</option>
                </template>
              </select></label
            >
          </div>
          <div v-if="anima" class="visual-slots">
            <VisualReferencePicker kind="character" title="角色來源圖" cross-project
              :model-value="g.mode === 'text' ? '' : g.reference" :owner="g.referenceCharacter" @pick="pickCharacter" />
            <VisualReferencePicker kind="outfit" title="服裝" :model-value="g.outfit" @pick="pickOutfit" />
            <VisualReferencePicker v-if="poseAvailable" kind="pose" title="姿勢" :model-value="g.pose" @pick="g.pose = $event?.id || ''" />
          </div>
          <p v-if="g.mode === 'inpaint'" class="picker-note">以來源圖的透明區域作為重繪遮罩。</p>
          <p v-if="!poseAvailable" class="picker-note">目前使用來源圖構圖。要用姿勢圖構圖，請切換至「參考圖生成」或「文生圖」。</p>
          <div class="grid pair">
            <label>服裝描述<input v-model="g.outfitText" placeholder="例如：navy coat, brass buttons" /></label>
            <label>姿勢描述<input v-model="g.poseText" placeholder="例如：standing, one hand on hip" /></label>
          </div>
          <label v-if="g.mode === 'reference' && g.outfit">角色與服裝的參考方式
            <select v-model="outfitGuide">
              <option value="description">角色優先 · 角色圖搭配服裝描述</option>
              <option value="image">合圖參考 · 同時使用角色與服裝原圖</option>
            </select>
          </label>
          <label v-if="g.pose && poseAvailable">姿勢圖重繪幅度
            <input type="number" min="0" max="1" step=".01" v-model.number="g.poseDenoise" />
            <small>數值越低，越貼近姿勢圖的構圖與線條。</small>
          </label>
          </StudioPanel
        >
        <StudioPanel title="提示詞" icon="prompt"
          ><label>Positive Prompt<textarea rows="4" v-model="g.prompt" /></label
          ><label
            v-if="g.baseModel !== 'krea2-turbo' || g.refinement">Negative Prompt<textarea rows="2" v-model="g.negative" />
          </label>
          <details>
            <summary>Prompt Builder 與模板</summary>
            <div class="grid">
              <label v-for="(_, k) in blocks"
                >{{ k }}<input v-model="blocks[k]"
              /></label>
            </div>
            <label class="inline"
              ><input
                type="checkbox"
                v-model="omit"
              />參考圖模式略過外觀、服裝及身分描述</label
            >
            <div class="bar">
              <button
                @click="
                  blocks.Identity = project?.data.core || '';
                  blocks.Negative = project?.data.negative || '';
                  compose();
                "
              >
                套用角色核心</button
              ><button @click="compose">組合提示詞</button
              ><input v-model="tpl" placeholder="模板名稱" /><button
                @click="
                  guard(() =>
                    s.act('template', { name: tpl, blocks: { ...blocks } }),
                  )
                "
              >
                儲存模板
              </button>
            </div>
            <button
              v-for="r in of('template')"
              @click="
                Object.assign(blocks, r.data.blocks);
                compose();
              "
            >
              {{ r.data.name }}
            </button>
          </details></StudioPanel
        >
        <StudioPanel title="採樣與尺寸" icon="grid"
          ><div class="grid params">
            <label
              v-for="k in [
                'seed',
                'steps',
                'cfg',
                ...(['text', 'reference'].includes(g.mode)
                  ? ['width', 'height', 'batch']
                  : ['denoise']),
                ...(g.mode === 'reference' || g.outfit
                  ? ['guidance', 'reference_strength']
                  : []),
              ]"
              >{{ k
              }}<input type="number" step="any" v-model.number="g[k]" /></label
            ><label
              >Sampler<select v-model="g.sampler">
                <option
                  v-for="k in [
                    'er_sde',
                    'euler',
                    'euler_ancestral',
                    'dpmpp_2m',
                  ]"
                >
                  {{ k }}
                </option>
              </select></label
            ><label
              >Scheduler<select v-model="g.scheduler">
                <option v-for="k in ['simple', 'beta', 'normal', 'karras']">
                  {{ k }}
                </option>
              </select></label
            >
          </div></StudioPanel
        >
        <div v-if="krea && g.refinement" class="bar">
          <span>第二階段 · {{ g.refinement.width }} × {{ g.refinement.height }} · Euler {{ g.refinement.steps }} 步 · 去噪 {{ g.refinement.denoise }}</span>
          <button @click="g.refinement = null">移除第二階段</button>
        </div>
        <StudioPanel v-if="anima || krea" title="LoRA 組合" icon="stack" :count="g.loras.length"
          ><div v-for="(l, i) in g.loras" :key="i" class="lora-row">
            <label class="inline"
              ><input
                type="checkbox"
                v-model="l.enabled"
                :aria-label="'啟用 LoRA ' + (Number(i) + 1)" /></label
            ><label
              >LoRA<select v-model="l.name">
                <option v-for="v in loraChoices" :key="v">{{ v }}</option>
              </select></label
            ><label
              >權重<input
                type="number"
                step=".05"
                v-model.number="l.strength" /></label
            ><label v-if="krea">CLIP 強度<input type="number" step=".05" v-model.number="l.clipStrength" /></label>
            <button @click="g.loras.splice(i, 1)">移除</button>
          </div>
          <button
            :disabled="krea && !installed.length"
            @click="
              g.loras.push(krea ? { ...installed[0] } : { name: choices[0], strength: 0.9, enabled: true })
            "
          >
            加入 LoRA
          </button>
          <button v-if="krea" :disabled="!fiveLoras.every(l=>installed.some(i=>i.name===l.name))" @click="g.loras = fiveLoras.map(row => ({ ...row }))">套用五組 LoRA 預設</button></StudioPanel
        >
        <details>
          <summary>批次與 Prompt 變體</summary>
          <label
            >每個變體的任務數<input
              type="number"
              min="1"
              max="32"
              v-model.number="count" /></label
          ><label
            >每行一組附加 Prompt，隨機種子填 -1<textarea v-model="variations" />
          </label>
        </details>
      </div>
      <div class="column inspector">
        <AssetViewer
          title="生成結果預覽"
          :items="outputs"
          empty="此角色尚無生成結果。"
        />
        <div class="submit-box">
          <div>
            <StudioIcon name="training" /><span class="mono"
              >{{ currentModel.label }}</span
            >
          </div>
          <button
            class="primary"
            :disabled="busy"
            @click="guard(generate, '已送入本機佇列')"
          >
            <StudioIcon name="generate" :size="16" />提交生成
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
