<script setup lang="ts">
import ReferenceGallery from "./ReferenceGallery.vue";
import { onCatalogChange } from '../catalogSync';
import { computed, ref, watch, onBeforeUnmount } from "vue";
import { imageBytes, projectRecords, type Entry } from "../store";
import { useWorkspace } from "../workspace";
import StudioIcon from "./StudioIcon.vue";

const props = defineProps<{
  kind: "character" | "outfit" | "pose";
  title: string;
  modelValue: string;
  owner?: string;
  crossProject?: boolean;
}>();
const emit = defineEmits<{ pick: [item: Entry | null] }>();
const { s, of, imageURL } = useWorkspace();
const dialog = ref<HTMLDialogElement>();
const fileInput = ref<HTMLInputElement>();
const open = ref(false);
const browseOwner = ref("");
const query = ref("");
const draft = ref("");
const error = ref("");
const loading = ref(false);
const importing = ref(false);
const foreignRows = ref<Entry[]>([]);
const selectedCache = ref<Entry>();
const gallery = ref(true);

const isCharacter = computed(() => props.kind === "character");
const owner = computed(() => (open.value ? browseOwner.value : props.owner) || s.character);
const rows = computed(() => {
  if (!isCharacter.value)
    return s.rows.filter(r => r.kind === "reference" && r.data.source === props.kind);
  const source = owner.value === s.character ? s.rows : foreignRows.value;
  return source.filter(r => r.kind === "image" && r.character === owner.value);
});
const selected = computed(() => {
  if (!props.modelValue) return;
  return rows.value.find(r => r.id === props.modelValue) ||
    (open.value && owner.value !== (props.owner || s.character) && selectedCache.value?.id === props.modelValue ? selectedCache.value : undefined);
});
const matches = computed(() => {
  const q = query.value.trim().toLowerCase();
  return rows.value.filter(r => [r.data.name, r.data.caption, r.data.tags, r.data.keywords, r.data.origin]
    .some(v => String(v || "").toLowerCase().includes(q)));
});
const candidate = computed(() => rows.value.find(r => r.id === draft.value));
const icon = computed(() => isCharacter.value ? "projects" : props.kind === "pose" ? "pose" : "outfit");

const revision = ref(0);
const unsubscribe = onCatalogChange(domains=>{if(domains.some(k=>["image","character","reference"].includes(k))) revision.value++});
onBeforeUnmount(unsubscribe);
watch([owner, () => s.character, revision, open], async ([id], _, cleanup) => {
  if (foreignRows.value.some(r=>r.kind==="image" && r.character!==id)) foreignRows.value=[];
  loading.value = false;
  if (!isCharacter.value || !id || id === s.character) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  loading.value = true;
  try {
    const refreshed = await projectRecords(id, controller.signal);
    if (controller.signal.aborted) return;
    foreignRows.value = refreshed;
    if (props.modelValue && props.owner === id && !refreshed.some(r=>r.kind==="image" && r.id===props.modelValue)) {
      selectedCache.value=undefined; emit("pick",null);
    }
  } catch (e) {
    if (!controller.signal.aborted) error.value = String(e);
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}, { immediate: true });

function show() {
  browseOwner.value = props.owner || s.character;
  selectedCache.value = selected.value;
  draft.value = props.modelValue;
  query.value = error.value = "";
  gallery.value = !isCharacter.value;
  open.value = true;
  dialog.value?.showModal();
}
function close() {
  dialog.value?.close();
  open.value = false;
}
watch(() => s.character, () => { if (open.value) close(); });
function accept() {
  if (!candidate.value) return;
  selectedCache.value = candidate.value;
  emit("pick", candidate.value);
  close();
}
async function galleryPick(item: {id:string}) {
  const kind = props.kind
  try {
    await s.refresh()
    if (!open.value || props.kind !== kind) return
    const row = rows.value.find(r=>r.id===item.id)
    if (!row) throw Error("找不到已匯入的本機圖片")
    selectedCache.value = row
    emit("pick",row)
    close()
  } catch(e) { error.value = String(e) }
}
async function importOne(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  importing.value = true;
  error.value = "";
  try {
    if (file.size > 59 * 1024 * 1024) throw Error("請選擇 59 MB 以內的圖片");
    const id = await s.act("import", {referenceType: props.kind, bytes: await imageBytes(file), name: file.name});
    if (open.value) { query.value = ""; draft.value = id; }
  } catch (e) {
    error.value = String(e);
  } finally {
    input.value = "";
    importing.value = false;
  }
}
</script>
<template>
  <div class="visual-slot">
    <button type="button" class="slot-open" :aria-label="'選擇' + title" @click="show">
      <span class="slot-image">
        <img v-if="modelValue" :src="imageURL(modelValue,true)" alt="" />
        <StudioIcon v-else :name="icon" :size="28" />
      </span>
      <span class="slot-copy"><strong>{{ title }}</strong>
        <small :title="selected?.data.name">{{ selected?.data.name || (modelValue ? '已選取圖片' : '看圖選擇') }}</small></span>
      <StudioIcon name="chevron" :size="15" />
    </button>
    <button v-if="modelValue" type="button" class="slot-clear" :aria-label="'移除' + title" @click="emit('pick', null)">移除</button>
  </div>
  <Teleport to="body">
    <dialog ref="dialog" class="reference-dialog" :aria-label="'選擇' + title" @cancel.prevent="close" @click="($event.target === dialog) && close()">
      <div v-if="open" class="picker-shell">
        <header class="picker-head"><StudioIcon :name="icon" /><h2>選擇{{ title }}</h2>
          <button class="icon-btn" aria-label="關閉選圖介面" @click="close"><StudioIcon name="close" /></button></header>
        <div class="picker-tools">
          <label v-if="crossProject">角色專案<select v-model="browseOwner" @change="draft = ''">
            <option v-for="r in of('character')" :key="r.id" :value="r.id">{{ r.data.game }} / {{ r.data.name }}</option>
          </select></label>
          <label v-if="!gallery">搜尋圖片<input type="search" v-model="query" placeholder="名稱或關鍵字" /></label>
          <template v-if="!isCharacter">
            <button :aria-pressed="gallery" @click="gallery=true">{{ kind==='pose'?'動作一覽':'服飾一覽' }}</button>
            <button :aria-pressed="!gallery" @click="gallery=false">已存參考圖</button>
            <button :disabled="importing" @click="gallery=false; fileInput?.click()"><StudioIcon name="plus" />匯入本機圖片</button>
            <input ref="fileInput" type="file" hidden accept="image/png,image/jpeg,image/webp,image/bmp" @change="importOne" />
          </template>
        </div>
        <ReferenceGallery v-if="gallery && kind!=='character'" :kind="kind" picker @pick="galleryPick" />
        <p v-if="error" role="alert" class="picker-error">{{ error }}</p>
        <div v-if="!gallery" class="picker-body" :aria-busy="loading || importing">
          <div class="picker-tiles">
            <button v-for="item in matches" :key="item.id" class="picker-tile" :aria-pressed="draft === item.id" @click="draft = item.id" @dblclick="draft = item.id; accept()">
              <img :src="imageURL(item.id,true)" :alt="item.data.name" loading="lazy" />
              <span>{{ item.data.name }}</span>
            </button>
            <p v-if="!matches.length" class="picker-empty">{{ loading ? '載入角色圖片中…' : query ? '沒有符合的圖片' : isCharacter ? '這個角色還沒有圖片。請在圖片審核頁匯入，或切換角色。' : '尚無已存參考圖，可從圖庫選圖或匯入本機圖片。' }}</p>
          </div>
          <aside class="picker-preview">
            <template v-if="candidate"><img :src="imageURL(candidate.id)" :alt="candidate.data.name" />
              <strong>{{ candidate.data.name }}</strong><small>{{ candidate.data.width }} × {{ candidate.data.height }}</small>
              <span v-if="candidate.data.keywords">{{ candidate.data.keywords }}</span>
            </template>
            <template v-else><StudioIcon name="eye" :size="30" /><span>點選縮圖以預覽</span></template>
          </aside>
        </div>
        <footer v-if="!gallery" class="picker-footer">
          <span role="status">{{ importing ? '正在匯入圖片…' : matches.length + ' 張圖片' }}</span>
          <button @click="close">取消</button>
          <button class="primary" :disabled="!candidate || importing" @click="accept"><StudioIcon name="check" />使用這張圖</button>
        </footer>
      </div>
    </dialog>
  </Teleport>
</template>
