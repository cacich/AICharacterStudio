<script setup lang="ts">
import { onCatalogChange } from '../catalogSync';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import Lightbox from "../components/Lightbox.vue";
import StudioPanel from "../components/StudioPanel.vue";
import StudioIcon from "../components/StudioIcon.vue";

interface Item { name: string; version: string }
interface RecipeGroup { family: string; label: string; files: string[] }
interface WorkflowGroups { families: Record<string,string>; recipes: Record<string,RecipeGroup>; unknown: string[]; exact: Record<string,string[]> }
interface Metadata {
  width: number; height: number; format: string;
  positive: string[]; negative: string[]; otherText: string[]; models: string[];
  loras: { name: string; model?: number | string; clip?: number | string }[];
  triggers: string[]; settings: Record<string, unknown>; raw: string;
  exports: Partial<Record<"workflow" | "prompt", string>>; omittedExports: string[];
}
const items = ref<Item[]>([]), folder = ref(""), search = ref(""), selected = ref("");
const loading = ref(true), listError = ref(""), detailError = ref(""), actionMessage = ref("");
const metadata = ref<Metadata>(), zoom = ref(false);
const manualCopy = ref(""), manualField = ref<HTMLTextAreaElement>();
const groups = ref<WorkflowGroups>(), groupError = ref("");
const family = ref(""), recipe = ref("");
const recipes = computed(() => Object.entries(groups.value?.recipes || {}).sort((a,b) => b[1].files.length - a[1].files.length || a[0].localeCompare(b[0])));
const fileRecipe = computed(() => new Map(recipes.value.flatMap(([key, group]) => group.files.map(name => [name,key] as const))));
const families = computed(() => {
  const counts = new Map<string,number>();
  for (const [, group] of recipes.value) counts.set(group.family, (counts.get(group.family) || 0) + group.files.length);
  return [...counts].sort((a,b) => b[1] - a[1]);
});
const familyRecipes = computed(() => recipes.value.filter(([, g]) => g.family === family.value));
const selectedRecipe = computed(() => groups.value?.recipes[fileRecipe.value.get(selected.value) || ""]);
const shown = computed(() => {
  const term = search.value.trim().toLowerCase();
  const exactFiles = groups.value?.exact[family.value];
  return items.value.filter(it => {
    if (!it.name.toLowerCase().includes(term)) return false;
    if (exactFiles) return exactFiles.includes(it.name);
    const key = fileRecipe.value.get(it.name);
    if (family.value === "unknown") return !key;
    if (recipe.value) return key === recipe.value;
    return !family.value || (key && groups.value?.recipes[key]?.family === family.value);
  });
});
function sameRecipe() {
  if (!selectedRecipe.value) return;
  family.value = selectedRecipe.value.family;
  recipe.value = fileRecipe.value.get(selected.value) || "";
  search.value = "";
}
const index = computed(() => shown.value.findIndex(it => it.name === selected.value));
const current = computed(() => shown.value[index.value]);
const exportOptions = [
  { key: "workflow", label: "工作流 JSON" },
  { key: "prompt", label: "API Prompt JSON" },
] as const;
function copySummary() {
  const record = metadata.value, item = current.value;
  if (!record || !item) return;
  const summary = {
    檔案: item.name,
    作品資料夾: folder.value,
    成品尺寸: [record.width, record.height],
    格式: record.format,
    "Positive Prompt": record.positive,
    "Negative Prompt": record.negative,
    其他提示詞: record.otherText,
    模型: record.models,
    LoRA: record.loras,
    觸發詞: record.triggers,
    生成參數: record.settings,
    可另行複製: exportOptions.filter(option => record.exports[option.key]).map(option => option.label),
  };
  const introduction = "作品參考庫 · 生成參考資料\n下方欄位是圖片內嵌的中繼資料。空陣列、空物件或 null 表示未讀到對應資訊。請依我另外提出的需求調整提示詞與生成設定。";
  void copy(introduction + "\n\n" + JSON.stringify(summary, null, 2), "生成摘要");
}
const textGroups = computed(() => [
  { label: "Positive Prompt", values: metadata.value?.positive || [] },
  { label: "Negative Prompt", values: metadata.value?.negative || [] },
  { label: "其他提示詞", values: metadata.value?.otherText || [] },
].filter(group => group.values.length));
function url(part: string, it: Item) {
  const params = new URLSearchParams({name: it.name, v: it.version});
  if (part === "metadata") params.set("schema", "3");
  return "/api/artworks/" + part + "?" + params;
}
let listing: AbortController | undefined;
let groupRequest: AbortController | undefined, groupVersion = "";
async function refreshGroups(version: string) {
  if (version === groupVersion && (groups.value || groupRequest)) return;
  groupRequest?.abort();
  groupVersion = version;
  const request = new AbortController();
  groupRequest = request;
  groupError.value = "";
  try {
    const response = await fetch("/api/artworks/groups", {signal: request.signal});
    if (!response.ok) throw Error(await response.text());
    const result: WorkflowGroups = await response.json();
    if (request.signal.aborted) return;
    groups.value = result;
    if (!(family.value in result.families) && !(family.value in result.exact) && !(family.value === "unknown" && result.unknown.length)) family.value = "";
    if (!(recipe.value in result.recipes)) recipe.value = "";
  } catch (e) {
    if (!request.signal.aborted) {
      groupError.value = "工作流分組讀取失敗，可按「重新整理」重試。";
      groups.value = undefined;
      family.value = recipe.value = "";
    }
  } finally {
    if (groupRequest === request) groupRequest = undefined;
  }
}
async function refresh() {
  listing?.abort();
  const request = new AbortController();
  listing = request;
  loading.value = true;
  listError.value = "";
  try {
    const response = await fetch("/api/artworks", {signal: request.signal});
    if (!response.ok) throw Error(await response.text());
    const data = await response.json();
    if (request.signal.aborted) return;
    folder.value = data.folder;
    items.value = data.items;
    if (!request.signal.aborted) void refreshGroups(JSON.stringify(items.value.map(it => [it.name,it.version])));
  } catch (e) {
    if (!request.signal.aborted) listError.value = String(e);
  } finally {
    if (!request.signal.aborted) loading.value = false;
  }
}
watch(shown, list => {
  if (!list.some(it => it.name === selected.value)) selected.value = list[0]?.name || "";
  if (!list.length) zoom.value = false;
});
watch(() => current.value && url("metadata", current.value), async (link, _, cleanup) => {
  metadata.value = undefined; detailError.value = ""; actionMessage.value = ""; manualCopy.value = "";
  if (!link) return;
  const request = new AbortController();
  cleanup(() => request.abort());
  try {
    const response = await fetch(link, {signal: request.signal});
    if (!response.ok) throw Error(await response.text());
    const result = await response.json();
    if (!request.signal.aborted) metadata.value = result;
  } catch (e) {
    if (!request.signal.aborted) detailError.value = String(e);
  }
});
async function openFolder() {
  try {
    const response = await fetch("/api/artworks/open-folder", {method: "POST", headers: {"Content-Type": "application/json"}, body: "{}"});
    if (!response.ok) throw Error(await response.text());
  } catch (e) { listError.value = String(e); }
}
async function copy(text: string, label = "提示詞") {
  const source = metadata.value;
  manualCopy.value = "";
  try {
    await navigator.clipboard.writeText(text);
    if (source === metadata.value) actionMessage.value = "已複製" + label;
  } catch {
    if (source !== metadata.value) return;
    manualCopy.value = text;
    actionMessage.value = "瀏覽器無法寫入剪貼簿。請按 Ctrl+C 複製下方已選取的文字。";
    await nextTick();
    manualField.value?.focus();
    manualField.value?.select();
  }
}
let unsubscribe = () => {};
onMounted(() => { unsubscribe=onCatalogChange(ds=>{if(ds.includes("artFiles")) void refresh()}); refresh(); window.addEventListener("focus", refresh); });
onUnmounted(() => { unsubscribe(); listing?.abort(); groupRequest?.abort(); window.removeEventListener("focus", refresh); });
</script>
<template>
  <div class="page-layout">
    <div class="art-toolbar">
      <div><StudioIcon name="projects" /><code>{{ folder || "external_artworks" }}</code></div>
      <button @click="openFolder">開啟資料夾</button>
      <button @click="refresh" :disabled="loading">重新整理</button>
    </div>
    <p v-if="listError" class="error" role="alert">{{ listError }}</p>
    <div v-if="!items.length" class="empty-panel">
      {{ loading ? "正在讀取資料夾…" : "將下載的 PNG、JPG 或 WebP 原圖放進資料夾，再按「重新整理」。子資料夾內的作品也會顯示。" }}
    </div>
    <div v-else class="art-layout">
      <StudioPanel title="作品" icon="artworks" :count="shown.length">
        <label class="search-field"><StudioIcon name="search" />
          <input v-model="search" aria-label="搜尋作品" placeholder="搜尋檔名或子資料夾" />
        </label>
        <template v-if="groups">
          <label>工作流結構
            <select v-model="family" @change="recipe = ''">
              <option value="">全部工作流</option>
              <option v-for="[key,count] in families" :key="key" :value="key">{{ groups.families[key] }}（{{ count }} 張）</option>
              <optgroup v-if="Object.keys(groups.exact).length" label="API 工作流完全相同（含提示詞與 seed）">
                <option v-for="(files,key) in groups.exact" :key="key" :value="key">{{ files.length }} 張 · {{ files[0] }}</option>
              </optgroup>
              <option v-if="groups.unknown.length" value="unknown">缺少可比對的 API 工作流（{{ groups.unknown.length }} 張）</option>
            </select>
          </label>
          <label v-if="familyRecipes.length">生成設定
            <select v-model="recipe">
              <option value="">全部設定（{{ familyRecipes.length }} 組）</option>
              <option v-for="[key,g] in familyRecipes" :key="key" :value="key">{{ g.files.length }} 張 · {{ g.label }} · {{ g.files[0] }}</option>
            </select>
          </label>
        </template>
        <p v-else class="picker-note" role="status">{{ groupError || "正在比對工作流…" }}</p>
        <div class="art-tiles">
          <button v-for="it in shown" :key="it.name" class="picker-tile" :aria-pressed="selected === it.name" :title="it.name" @click="selected = it.name">
            <img :src="url('thumb', it)" loading="lazy" alt="" /><span>{{ it.name }}</span>
          </button>
        </div>
        <p v-if="!shown.length" class="picker-note">沒有符合篩選條件的作品。</p>
      </StudioPanel>
      <StudioPanel v-if="current" title="作品資訊" icon="eye">
        <div class="art-title"><b>{{ current.name }}</b><small v-if="metadata">{{ metadata.format }} · {{ metadata.width }} × {{ metadata.height }}</small></div>
        <button v-if="selectedRecipe && selectedRecipe.files.length > 1 && !recipe" @click="sameRecipe">查看相同設定的 {{ selectedRecipe.files.length }} 張作品</button>
        <button class="art-preview" aria-label="放大作品" @click="zoom = true"><img :src="url('image',current)" :alt="current.name" /></button>
        <p v-if="detailError" class="error" role="alert">{{ detailError }}</p>
        <p v-else-if="!metadata" class="picker-note">讀取生成資訊中…</p>
        <template v-else>
          <div class="art-copy-actions" aria-label="複製選取作品的生成資料">
            <button class="primary" @click="copySummary">複製給 Codex</button>
            <button v-for="option in exportOptions" :key="option.key" :disabled="!metadata.exports[option.key]"
              :title="metadata.exports[option.key] ? option.label : metadata.omittedExports.includes(option.key) ? '工作流含有內嵌影像' : '圖片未附此格式'"
              @click="copy(metadata.exports[option.key]!, option.label)">複製{{ option.label }}</button>
          </div>
          <p v-if="!Object.keys(metadata.exports).length" class="picker-note">{{ metadata.omittedExports.length ? "工作流含有內嵌影像，可複製文字摘要。" : "圖片未附可複製的 ComfyUI JSON，可複製已讀到的生成摘要。" }}</p>
          <p v-if="actionMessage" role="status" class="picker-note">{{ actionMessage }}</p>
          <div v-if="manualCopy" class="art-manual-copy">
            <textarea ref="manualField" :value="manualCopy" readonly aria-label="手動複製內容" rows="5"></textarea>
            <button @click="manualCopy = ''; actionMessage = ''">收合</button>
          </div>
          <p v-if="!textGroups.length && !metadata.models.length && !metadata.loras.length && !Object.keys(metadata.settings).length" class="picker-note">
            {{ metadata.raw ? "檔案含有其他中繼資料，可展開下方原始紀錄查看。" : "這張圖沒有可辨識的生成紀錄。" }}
          </p>
          <section v-for="group in textGroups" :key="group.label" class="art-section">
            <div class="art-label"><h3>{{ group.label }}</h3><button @click="copy(group.values.join('\n\n'))">複製</button></div>
            <pre v-for="(text,i) in group.values" :key="i">{{ text }}</pre>
          </section>
          <section v-if="metadata.triggers.length" class="art-section"><h3>觸發詞</h3><code>{{ metadata.triggers.join(", ") }}</code></section>
          <section v-if="metadata.models.length" class="art-section"><h3>模型</h3><code v-for="name in metadata.models" :key="name">{{ name }}</code></section>
          <section v-if="metadata.loras.length" class="art-section"><h3>LoRA</h3>
            <table><thead><tr><th>檔名／名稱</th><th>模型強度</th><th>CLIP 強度</th></tr></thead><tbody>
              <tr v-for="(l,i) in metadata.loras" :key="i"><td>{{ l.name }}</td><td>{{ l.model ?? "—" }}</td><td>{{ l.clip ?? "—" }}</td></tr>
            </tbody></table>
          </section>
          <section v-if="Object.keys(metadata.settings).length" class="art-section"><h3>生成參數</h3>
            <dl><div v-for="(v,k) in metadata.settings" :key="k"><dt>{{ k }}</dt><dd>{{ v }}</dd></div></dl>
          </section>
          <details v-if="metadata.raw"><summary>原始生成紀錄與工作流</summary><pre>{{ metadata.raw }}</pre></details>
        </template>
      </StudioPanel>
    </div>
    <Lightbox v-if="zoom && current" :src="url('image', current)" :name="current.name" :index="index" :total="shown.length"
      :can-delete="false" @navigate="selected = shown[$event].name" @close="zoom = false" />
  </div>
</template>
<style scoped>
.art-toolbar,.art-toolbar>div,.art-label,.art-title { display:flex;align-items:center;gap:10px;flex-wrap:wrap }
.art-toolbar>div { margin-right:auto;color:var(--muted);min-width:0 }
.art-toolbar code,.art-title b,.art-section code,td,dd { overflow-wrap:anywhere }
.art-layout { display:grid;grid-template-columns:minmax(240px,.95fr) minmax(0,1.35fr);align-items:start;gap:16px }
.art-tiles {
  display:grid;
  grid-template-columns:repeat(auto-fill,minmax(min(130px,100%),1fr));
  grid-auto-rows:max-content;
  align-content:start;
  gap:8px;
  max-height:73vh;
  overflow:auto;
  scrollbar-gutter:stable;
}
.art-title { justify-content:space-between;margin-bottom:8px }
.art-layout select { width:100%;min-width:0 }
.art-layout label { min-width:0 }
.art-copy-actions { display:flex;flex-wrap:wrap;gap:8px;margin-top:12px }
.art-manual-copy { display:grid;gap:6px;justify-items:start }
.art-manual-copy textarea { width:100%;font-family:var(--mono) }
.art-title small,.art-section code,td,dd { font-family:var(--mono) }
.art-preview { display:block;width:100%;padding:0;background:var(--field);cursor:zoom-in }
.art-preview img { display:block;width:100%;height:clamp(180px,33vh,390px);object-fit:contain }
.art-section,details { margin-top:14px }
.art-section h3 { margin:0 0 5px;font-size:14px;color:var(--ink) }
.art-label { justify-content:space-between }
.art-label button { min-height:26px;padding:2px 8px }
pre { white-space:pre-wrap;overflow-wrap:anywhere;background:var(--field);padding:10px;border:1px solid var(--line);font:13px/1.55 var(--mono);margin:5px 0 }
details pre { max-height:320px;overflow:auto }
.art-section code { display:block }
table { width:100%;border-collapse:collapse;font-size:13px }
th,td { padding:6px;text-align:left;border-bottom:1px solid var(--line) }
dl { display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:6px;margin:0 }
dl>div { padding:6px 9px;border:1px solid var(--line);background:var(--field) }
dt { font-size:12px;color:var(--muted) } dd { margin:3px 0 }
@media(max-width:850px){.art-layout{grid-template-columns:minmax(0,1fr)}.art-tiles{max-height:35vh}}
</style>
