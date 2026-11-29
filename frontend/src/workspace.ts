import { act } from './api';
import { generationModels } from './generationModels';
import {
  ref,
  reactive,
  computed,
  watch,
  onMounted,
  onUnmounted,
  provide,
  inject,
  type InjectionKey,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { useStudio, imageBytes, projectRecords, type Entry } from "./store";

import { monitorCatalog, onCatalogChange, published } from './catalogSync';

import { fieldDraft } from './fieldDraft';

function createWorkspace() {
  const s = useStudio(),
    route = useRoute(),
    router = useRouter();
  const tabs = [
    ["projects", "角色專案"],
    ["generate", "圖片生成"],
    ["gallery", "圖片審核"],
    ["artworks", "作品參考庫"],
    ["datasets", "資料集"],
    ["training", "LoRA 訓練"],
    ["compare", "版本比較"],
    ["library", "模型與工作流"],
    ["jobs", "任務紀錄"],
  ];
  const tab = computed(() => String(route.params.view || "projects"));
  const of = (kind: string) =>
    s.rows.filter(
      (r) =>
        r.kind === kind &&
        (kind === "character" || r.character === s.character),
    );
  const project = computed(() =>
    of("character").find((r) => r.id === s.character),
  );
  const selected = ref<string[]>([]),
    filter = ref(""),
    sourceFilter = ref(""),
    search = ref(""),
    full = ref(""),
    busy = ref(false);
  const draft = reactive<Record<string, string>>({});
  const fields: Record<string, string> = {
    game: "作品名稱",
    name: "角色名稱",
    trigger: "LoRA Trigger Word",
    core: "角色核心 Prompt",
    negative: "Negative Prompt",
    hair: "髮型與髮色",
    eyes: "眼型與瞳色",
    face: "五官特徵",
    body: "身材比例",
    outfit: "服裝設定",
    items: "標誌性物件",
    mood: "氣質與表情",
    fixed: "核心辨識特徵",
    editable: "可變特徵",
    unknown: "待確認設定",
    source: "資料來源與授權",
  };
  const roleFields = fieldDraft();
  const newProject = ref(false);
  function editProject(fresh = false) {
    newProject.value = fresh;
    syncRole(true);
  }
  function syncRole(reset=false) {
    const data = newProject.value ? {} : project.value?.data || {};
    const incoming = Object.fromEntries(Object.keys(fields).map(k=>[k,data[k] || ""]));
    Object.assign(draft,roleFields.update(draft,incoming,data,reset));
  }
  watch(
    () => project.value?.id,
    () => {
      editProject();
      selected.value = [];
      g.reference = "";
      g.referenceCharacter = "";
      parentImage.value = "";
      t.snapshot = "";
      t.parent = "";
    },
  );
  watch(project,(now,old)=>{ if (now?.id === old?.id && !newProject.value) syncRole() });
  const guard = async (fn: () => Promise<any>, msg = "已儲存") => {
    if (busy.value) return;
    busy.value = true;
    s.error = "";
    s.notice = "";
    try {
      await fn();
      s.notice = msg;
    } catch (e) {
      s.error = String(e);
    } finally {
      busy.value = false;
    }
  };
  async function saveProject() {
    const id = await s.act("character", {
      ...(newProject.value ? draft : {...roleFields.patch(draft).fields, expectedFields:roleFields.patch(draft).expectedFields}),
      id: newProject.value ? undefined : project.value?.id,
    });
    await s.select(id);
    editProject();
  }
  const imageURL = (id: string, thumb = false) =>
    "/files/" + id + (thumb ? "?field=thumb" : "");
  const source = ref("Official"),
    origin = ref(""),
    parentImage = ref("");
  async function importFiles(ev: Event) {
    const input = ev.target as HTMLInputElement,
      files = Array.from(input.files || []);
    await guard(async () => {
      const batch = { character: s.character, source: source.value, origin: origin.value,
        parent: parentImage.value || undefined };
      let imported = 0;
      try {
        for (const file of files) {
          await act("import", { ...batch, bytes: await imageBytes(file), name: file.name }, false);
          imported++;
        }
      } finally {
        if (imported) {
          published("import", batch, true);
          await s.refresh();
        }
      }
    }, "圖片已匯入");
    input.value = "";
  }
  const images = computed(() => of("image")),
    shown = computed(() =>
      images.value.filter(
        (r) =>
          (!filter.value || r.status === filter.value) &&
          (!sourceFilter.value || r.data.source === sourceFilter.value) &&
          (!onlyFav.value || r.data.favorite) &&
          JSON.stringify([r.data.name, r.data.tags, r.data.caption])
            .toLowerCase()
            .includes(search.value.toLowerCase()),
      ),
    );
  const onlyFav = ref(false);
  const previewOrder = ref<string[]>([]);
  const deleteTargets = ref<Entry[]>([]);
  function openPreview(id: string, order: string[]) {
    previewOrder.value = [...order];
    full.value = id;
  }
  function askDelete(ids: string[]) {
    const requested = new Set(ids);
    deleteTargets.value = images.value.filter(r => requested.has(r.id));
  }
  watch(() => s.character, () => {
    full.value = "";
    previewOrder.value = [];
    deleteTargets.value = [];
  });
  watch(images, list => {
    const live = new Set(list.map(r => r.id));
    if (full.value && !live.has(full.value)) {
      const pos = previewOrder.value.indexOf(full.value);
      full.value = previewOrder.value.slice(pos + 1).find(id => live.has(id))
        || previewOrder.value.slice(0, pos).reverse().find(id => live.has(id)) || "";
    }
    previewOrder.value = previewOrder.value.filter(id => live.has(id));
    if (selected.value.some(id => !live.has(id)))
      selected.value = selected.value.filter(id => live.has(id));
    const globalRefs = new Set(s.rows.filter(r=>r.kind==="reference").map(r=>r.id));
    for (const slot of ["outfit","pose"]) if (g[slot] && !globalRefs.has(g[slot])) g[slot]="";
    if (parentImage.value && !live.has(parentImage.value)) parentImage.value = "";
    if (g.reference && (!g.referenceCharacter || g.referenceCharacter === s.character) && !live.has(g.reference))
      g.reference = "";
  });
  const visualDefaults = {
    refinement: null,
    baseModel: "anima", referenceCharacter: "", outfit: "", pose: "", outfitText: "", poseText: "", poseDenoise: 0.78, outfitGuide: "auto",
  };
  const g = reactive<any>({
    ...visualDefaults,
    task: "generate",
    mode: "text",
    prompt: "",
    negative: "",
    seed: 42,
    width: 512,
    height: 512,
    steps: generationModels.anima.steps,
    cfg: generationModels.anima.cfg,
    sampler: generationModels.anima.sampler,
    scheduler: "simple",
    batch: 1,
    guidance: 4.5,
    reference_strength: 1,
    denoise: 0.65,
    reference: "",
    loras: [],
  });
  const blocks = reactive<Record<string, string>>({
    Quality: "masterpiece, best quality",
    Identity: "",
    Appearance: "",
    Outfit: "",
    Expression: "",
    Action: "",
    Environment: "",
    Camera: "",
    Shot: "",
    Lighting: "",
    Style: "",
    Negative: "",
  });
  const outfitGuide = computed({
    get: () => g.outfitGuide === "auto" ? (g.outfitText.trim() ? "description" : "image") : g.outfitGuide,
    set: (value: string) => { g.outfitGuide = value; },
  });
  const omit = ref(true),
    tpl = ref(""),
    count = ref(1),
    variations = ref("");
  function compose() {
    g.prompt = Object.entries(blocks)
      .filter(
        ([k]) =>
          k !== "Negative" &&
          !(
            g.mode === "reference" &&
            omit.value &&
            ["Identity", "Appearance", "Outfit"].includes(k)
          ),
      )
      .map(([, v]) => v.trim())
      .filter(Boolean)
      .join(", ");
    g.negative = blocks.Negative;
  }
  const models = computed(() => of("model")),
    snaps = computed(() => of("snapshot")),
    jobs = computed(() => of("job"));
  const choices = computed(() => [
    "ANIFR_V1.1.safetensors",
    "anima-highres-aesthetic-boost.safetensors",
    "anima-greg-rutkowski-style.safetensors",
    ...models.value.map((m) => m.data.registered),
    ...of("lora").map((m) => m.data.registered),
  ]);
  function reuse(r: Entry) {
    const p = r.data.parameters || r.data;
    Object.assign(g, visualDefaults, {reference: ""}, p);
    if (p.outfit && !p.outfitGuide) g.outfitGuide = "image";
    g.prompt = p.manualPrompt ?? p.prompt ?? "";
    router.push("/generate");
  }
  async function generate() {
    const target = s.character;
    const source = g.referenceCharacter || target;
    if (g.mode !== "text" && g.reference) {
      const records = await projectRecords(source);
      if (target !== s.character || source !== (g.referenceCharacter || s.character)) throw Error("角色已切換，請重新確認來源圖");
      if (!records.some(r => r.kind === "image" && r.character === source && r.id === g.reference)) {
        g.reference = "";
        throw Error("來源圖已移動或刪除，請重新選擇");
      }
    }
    if (g.mode !== "text" && !g.reference) throw Error("請先選擇角色來源圖");
    if (g.mode === "reference" && g.outfit && outfitGuide.value === "description" && !g.outfitText.trim())
      throw Error("角色優先模式需要服裝描述，或可改用角色與服裝合圖");
    const usePose = ["text", "reference"].includes(g.mode);
    if (![g.prompt, g.outfitText, g.poseText].some(v => v.trim()) && !g.outfit && !(usePose && g.pose))
      throw Error("請填入正向提示詞或選擇服裝、姿勢");
    for (const line of variations.value.trim()
      ? variations.value.trim().split("\n")
      : [""])
      for (let i = 0; i < Math.max(1, Math.min(32, count.value)); i++)
        await s.act("enqueue", {
          ...g,
          reference: g.mode === "text" ? "" : g.reference,
          referenceCharacter: g.mode === "text" ? "" : g.referenceCharacter,
          pose: usePose ? g.pose : "",
          outfitGuide: g.mode === "reference" && g.outfit ? outfitGuide.value : "image",
          manualPrompt: [g.prompt, line].filter(Boolean).join(", "),
          prompt: [g.prompt, line, g.outfitText, g.poseText].map(v => v.trim()).filter(Boolean).join(", "),
        });
  }
  const status = ref("Approved"),
    caption = ref(""),
    tags = ref(""),
    rating = ref(3),
    favorite = ref(false),
    include = ref(false),
    holdout = ref(false),
    review = reactive<Record<string, any>>({});
  const criteria = [
    "五官辨識度",
    "髮型髮色",
    "眼睛瞳孔",
    "服裝",
    "配件",
    "比例",
    "圖片品質",
  ];
  const reviewFields = fieldDraft();
  const formRefs = {status,caption,tags,rating,favorite,included:include,validation:holdout};
  function reviewValues() {
    return {...Object.fromEntries(Object.entries(formRefs).map(([k,r])=>[k,r.value])),review:{...review}};
  }
  const reviewSelection = computed(()=>selected.value.map(id=>images.value.find(r=>r.id===id)).filter((r):r is Entry=>!!r));
  let selectedKey = "";
  let batchBase:Record<string,Record<string,any>> = {};
  watch(reviewSelection,list=>{
    const key = JSON.stringify(list.map(r=>r.id));
    const reset = key !== selectedKey;
    selectedKey = key;
    if (!list.length) return;
    const rec=list[0], raw={...rec.data,status:rec.status};
    const values = {status:rec.status,caption:rec.data.caption||"",tags:rec.data.tags||"",rating:rec.data.rating??0,
      favorite:!!rec.data.favorite,included:!!rec.data.included,validation:!!rec.data.validation,
      review:{...Object.fromEntries(criteria.map(k=>[k,rec.data.review?.[k]||0])),coreError:!!rec.data.review?.coreError}};
    if (reset) batchBase=Object.fromEntries(list.map(r=>[r.id,{...r.data,status:r.status}]));
    const clean=reviewFields.update(reviewValues(),values,raw,reset);
    for (const entry of list) {
      const current:Record<string,any> = {...entry.data,status:entry.status};
      for (const key of Object.keys(clean)) batchBase[entry.id][key] = current[key] ?? null;
    }
    for (const [k,r] of Object.entries(formRefs)) if (k in clean) r.value=clean[k];
    if (clean.review) Object.assign(review,clean.review);
  });
  async function applyReview() {
    const {fields,expectedFields}=reviewFields.patch(reviewValues());
    if (!Object.keys(fields).length) return;
    const ids=selected.value;
    if (ids.length === 1) await s.act("review",{ids,...fields,expectedFields});
    else {
      const expectedById=Object.fromEntries(ids.map(id=>[id,Object.fromEntries(Object.keys(fields).map(k=>[k,batchBase[id]?.[k]??null]))]));
      await s.act("review",{ids,...fields,expectedById});
      batchBase=Object.fromEntries(reviewSelection.value.map(r=>[r.id,{...r.data,status:r.status}]));
    }
  }
  const snapshotName = ref(""),
    weights = reactive({ Official: 1, Synthetic: 1, Corrected: 1 });
  const t = reactive<any>({
    task: "train",
    mode: "fresh",
    version: "",
    snapshot: "",
    parent: "",
    rank: 4,
    alpha: 4,
    lr: 0.0001,
    optimizer: "AdamW",
    scheduler: "constant",
    steps: 2,
    epochs: 0,
    batch: 1,
    accum: 1,
    resolution: 512,
    precision: "bf16",
    checkpointing: true,
    latentCache: true,
    textCache: true,
    swap: 12,
    interval: 1,
    seed: 42,
  });
  const tnums: Record<string, string> = {
    rank: "Network Rank",
    alpha: "Network Alpha",
    lr: "Learning Rate",
    steps: "總步數",
    epochs: "Epochs（0 依步數）",
    batch: "Batch Size",
    accum: "梯度累積",
    resolution: "解析度",
    swap: "Block Swap",
    interval: "Checkpoint 間隔",
    seed: "Seed",
  };
  const lib = reactive({
    name: "",
    version: "v1",
    file: "",
    source: "",
    license: "",
    category: "Style",
  });
  const checkpointFiles = reactive<Record<string, string>>({});
  async function importWorkflow(event: Event) {
    const inp = event.target as HTMLInputElement;
    const f = inp.files?.[0];
    if (!f) return;
    await guard(() =>
      f.text().then((text) =>
        s.act("workflow", {
          name: lib.name || f.name,
          version: lib.version,
          json: JSON.parse(text),
        }),
      ),
    );
    inp.value = "";
  }
  const similar = computed(() => {
    const found: string[] = [];
    const seen = images.value;
    for (let i = 0; i < seen.length; i++)
      for (let j = i + 1; j < seen.length; j++) {
        const a = seen[i].data,
          b = seen[j].data;
        if (
          a.sha256 === b.sha256 ||
          (
            (BigInt("0x" + a.dhash) ^ BigInt("0x" + b.dhash))
              .toString(2)
              .match(/1/g) || []
          ).length <= 5
        )
          found.push(a.name + " ／ " + b.name);
      }
    return found;
  });
  const statuses = [
    "Official",
    "Generated",
    "Pending Review",
    "Approved",
    "Rejected",
    "Needs Correction",
  ];
  const benchmark = [
    "front view, close-up",
    "side profile, close-up",
    "back view",
    "upper body",
    "full body",
    "laughing",
    "running",
    "original outfit",
    "wearing a raincoat",
    "plain background",
    "busy night market",
    "backlit, sunset",
  ];
  const benchModels = ref<string[]>([]),
    benchWeights = ref("0.7,1.0"),
    benchScenarios = ref<string[]>([benchmark[0]]),
    benchStyle = ref(false),
    note = ref(""),
    issues = ref(""),
    strength = ref(0.9);
  watch(models, list => {
    const live = new Set(list.map(r=>r.id));
    benchModels.value = benchModels.value.filter(id=>live.has(id));
    if (t.parent && !live.has(t.parent)) t.parent="";
  });
  watch(snaps,list=>{ if (t.snapshot && !list.some(r=>r.id===t.snapshot)) t.snapshot="" });
  async function compare() {
    if (!benchModels.value.length || !benchScenarios.value.length)
      throw Error("請選擇版本和情境");
    const weights = benchWeights.value.split(",").map(Number);
    if (weights.some((w) => !Number.isFinite(w) || Math.abs(w) > 3))
      throw Error("權重無效");
    for (const id of benchModels.value)
      for (const w of weights)
        for (const scene of benchScenarios.value) {
          const m = models.value.find((r) => r.id === id)!;
          const loras = [{ name: m.data.registered, strength: w }];
          if (benchStyle.value)
            loras.push({ name: "ANIFR_V1.1.safetensors", strength: 0.9 });
          await s.act("enqueue", {
            ...g,
            ...visualDefaults,
            reference: "",
            manualPrompt: undefined,
            task: "generate",
            mode: "text",
            seed: 42,
            batch: 1,
            steps: 30,
            sampler: "er_sde",
            scheduler: "simple",
            cfg: 4.5,
            width: 512,
            height: 512,
            prompt: [
              project.value?.data.trigger,
              project.value?.data.core,
              scene,
              benchStyle.value ? "@anifr" : "",
            ]
              .filter(Boolean)
              .join(", "),
            loras,
            benchmark: scene,
            version: id,
            strength: w,
          });
        }
  }
  const benchmarkImages = computed(() =>
    images.value.filter((r) => r.data.parameters?.benchmark),
  );
  function xyKey(r: Entry) {
    const p = r.data.parameters;
    return [
      p.benchmark,
      p.strength,
      p.loras?.some((l: any) => l.name === "ANIFR_V1.1.safetensors")
        ? "AniFrame"
        : "Base",
    ].join(" ／ ");
  }
  const xyRows = computed(() => [...new Set(benchmarkImages.value.map(xyKey))]);
  const xyCols = computed(() =>
    models.value.filter((m) =>
      benchmarkImages.value.some((r) => r.data.parameters.version === m.id),
    ),
  );
  function cell(row: string, id: string) {
    return benchmarkImages.value.find(
      (r) => r.data.parameters.version === id && xyKey(r) === row,
    );
  }
  const fmt = (v: number) => new Date(v * 1000).toLocaleString("zh-TW");
  const queueCount = ref<number | null>(null);
  const connected = ref(false);
  let stopMonitor = () => {}, unsubscribe = () => {};
  onMounted(async () => {
    const refresh = () => s.refresh().catch(e => { s.error = String(e) });
    const fileDomains = new Set(["artFiles", "loraFiles", "galleries", "diagnostics"]);
    unsubscribe = onCatalogChange((domains, refreshedLocally) => {
      if (!refreshedLocally && domains.some(d => !d.startsWith("meta.") && !fileDomains.has(d))) void refresh();
    });
    let previous = 0;
    stopMonitor = monitorCatalog((active, hasVersions) => {
      queueCount.value = active;
      if ((active || previous) && !(hasVersions && s.recordsCursor)) void refresh();
      previous = active;
    }, open => { connected.value = open; if (!open) queueCount.value = null });
    await refresh();
  });
  onUnmounted(() => { unsubscribe(); stopMonitor() });

  return {
    s,
    tab,
    tabs,
    of,
    project,
    selected,
    filter,
    sourceFilter,
    search,
    full,
    openPreview,
    previewOrder,
    deleteTargets,
    askDelete,
    busy,
    draft,
    fields,
    newProject,
    editProject,
    guard,
    saveProject,
    imageURL,
    source,
    origin,
    parentImage,
    importFiles,
    images,
    shown,
    onlyFav,
    g,
    outfitGuide,
    blocks,
    omit,
    tpl,
    count,
    variations,
    compose,
    models,
    snaps,
    jobs,
    choices,
    reuse,
    generate,
    status,
    caption,
    tags,
    rating,
    favorite,
    include,
    holdout,
    review,
    criteria, applyReview,
    snapshotName,
    weights,
    t,
    tnums,
    lib,
    checkpointFiles,
    importWorkflow,
    similar,
    statuses,
    benchmark,
    benchModels,
    benchWeights,
    benchScenarios,
    benchStyle,
    note,
    issues,
    strength,
    compare,
    xyRows,
    xyCols,
    cell,
    fmt,
    queueCount,
    connected,
  };
}
const key: InjectionKey<ReturnType<typeof createWorkspace>> =
  Symbol("workspace");
export function provideWorkspace() {
  const workspace = createWorkspace();
  provide(key, workspace);
  return workspace;
}
export function useWorkspace() {
  const workspace = inject(key);
  if (!workspace) throw new Error("Workspace provider missing");
  return workspace;
}
