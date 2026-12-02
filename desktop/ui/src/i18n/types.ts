import type { FeatureId } from '../data/features'
import type { AssetMedium, AssetSource, AssetStatus, OutputState } from '../data/assetsStore'
import type { LoraType } from '../data/lorasStore'
import type { Technique } from '../data/refGraph'

export interface FeatureText {
  title: string
  desc: string
  /** 入口卡片底部的示意數值，串接後改由實際資料帶入 */
  meta: string
  /** 次級介面的暫定區塊，數量要和 features.ts 的 spans 對應 */
  outline: { title: string; note: string }[]
}

/** 一份語言檔要提供的全部文字。缺任何一項 TypeScript 會報錯。 */
export interface Messages {
  brand: string
  lobby: {
    hideInterface: string
    showInterface: string
    home: string
    title: string
  }
  features: Record<FeatureId, FeatureText>
  sub: {
    back: string
    notDesigned: string
    notice: string
    block: (n: number) => string
    /** 從其他功能帶入參數時的說明 */
    carried: (source: string) => string
    carriedLora: (name: string) => string
    dismiss: string
  }
  settings: {
    title: string
    open: string
    close: string
    language: string
    mode: string
    modeHint: string
    modes: { dark: string; light: string; system: string }
    accent: string
    customColor: string
    custom: (hex: string) => string
    motion: string
    motionHint: string
    motions: { full: string; reduced: string; system: string }
    grid: string
    gridHint: string
    reset: string
  }
  /** 任務監控 */
  jobs: {
    imageDeleted: string
    mockNote: string
    connected: string
    openComfy: string
    counts: { running: string; queued: string; doneToday: string; failed: string }
    now: string
    idle: string
    idleHint: string
    preview: string
    workflowProgress: string
    generating: string
    waitPreview: string
    lossCurve: string
    steps: (done: number, total: number) => string
    elapsed: string
    eta: string
    stop: string
    saveCkpt: string
    ckptSent: string
    nodesTitle: string
    nodeCount: (done: number, total: number) => string
    cached: string
    queueTitle: string
    queueEmpty: string
    cancel: string
    historyTitle: string
    showing: (shown: number, total: number) => string
    empty: string
    clear: string
    rerun: string
    reuse: string
    log: string
    duration: string
    vramPeak: string
    error: string
    outputs: (n: number) => string
    size: string
    prompt: string
    filters: { type: string; character: string; model: string; workflow: string; lora: string }
    hwTitle: string
    minimize: string
    expand: string
    close: string
    fit: string
    follow: string
    zoomIn: string
    zoomOut: string
    resize: string
    types: { generate: string; train: string; tag: string }
    status: { queued: string; running: string; done: string; failed: string; cancelled: string; stopped: string }
  }
  /** 參考資源 */
  refs: {
    addArtwork: string
    dropTitle: string
    dropAccepts: string
    browse: string
    another: string
    embedded: string
    noEmbeddedTitle: string
    saveTo: string
    readMeta: string
    resource: { selectMissing: string; install: string; downloading: string; installed: string; missing: string; download: string; candidate: string; search: string; foreignBase: (base: string) => string; foreignBaseHint: (base: string) => string }
    noEmbedded: string
    saveImage: string
    fileLabel: string
    tooLarge: string

    search: string
    clearSearch: string
    count: (shown: number, total: number) => string
    root: string
    here: string
    source: string
    openFolder: string
    refresh: string
    refreshed: string
    groupBy: string
    groups: { none: string; folder: string; workflow: string }
    density: string
    favOnly: string
    addFav: string
    removeFav: string
    techniques: Record<Technique, string>
    filters: {
      technique: string
      workflow: string
      model: string
      lora: string
      sampler: string
      ratio: string
      meta: string
      setting: string
    }
    ratios: { portrait: string; landscape: string; square: string }
    metaStates: { with: string; without: string }
    clear: string
    empty: string
    emptyHint: string
    noMeta: string
    noMetaHint: string
    nodes: (n: number) => string
    images: (n: number) => string
    inLibrary: string
    rename: string
    renamePlaceholder: string
    tabs: { recipe: string; prompt: string; flow: string; raw: string }
    facts: {
      model: string
      sampler: string
      scheduler: string
      steps: string
      cfg: string
      seed: string
      denoise: string
      size: string
    }
    strength: { model: string; clip: string }
    sameWorkflow: (n: number) => string
    sameSetting: (n: number) => string
    positive: string
    negative: string
    triggers: string
    asText: string
    asTags: string
    copy: string
    copied: string
    copyPrompt: string
    actions: { save: string; ai: string; send: string; more: string; canvas: string; api: string; zoom: string }
    missing: string
    saveForm: {
      name: string
      version: string
      save: string
      saveVersion: string
      cancel: string
      done: (name: string) => string
      exactTitle: string
      exactNote: (name: string) => string
      similarTitle: string
      similarNote: (name: string) => string
      exact: string
      sameStructure: string
      skip: string
      anyway: string
      clash: (name: string) => string
    }
    sent: string
    prev: string
    next: string
    expand: string
    collapse: string
    close: string
    position: (index: number, total: number) => string
    searchTag: (tag: string) => string
    aiPreface: string
  }
  /** LoRA 一覽 */
  lora: {
    search: string
    count: (shown: number, total: number) => string
    train: string
    trainQueue: (n: number) => string
    own: string
    external: string
    unsorted: string
    organize: string
    favOnly: string
    addFav: string
    removeFav: string
    groupBy: string
    groups: { none: string; author: string; type: string; base: string }
    sortBy: string
    sorts: { recent: string; name: string; used: string }
    types: Record<LoraType, string>
    filters: { author: string; base: string }
    clear: string
    empty: string
    emptyHint: string
    versions: (n: number) => string
    uses: (n: number) => string
    strength: string
    strengthParts: string
    triggers: string
    noTrigger: string
    copied: string
    tabs: { effect: string; versions: string; training: string }
    actions: { send: string; edit: string; continue: string; openFolder: string }
    facts: {
      author: string
      source: string
      license: string
      type: string
      base: string
      file: string
      size: string
      hash: string
      tags: string
      note: string
    }
    effect: {
      strengthTitle: string
      strengthNote: string
      off: string
      recommended: string
      regenerate: string
      generate: string
      queued: string
      samplesTitle: string
      usedTitle: string
      viewInRefs: (n: number) => string
      emptyTitle: string
      emptyHint: string
    }
    version: {
      current: string
      setCurrent: string
      checkpoint: string
      download: string
      downloading: string
      steps: (n: number) => string
    }
    training: {
      dataset: string
      images: (train: number, val: number) => string
      duration: string
      params: string
      loss: string
      finalLoss: string
      viewJobs: string
    }
    edit: {
      title: string
      name: string
      own: string
      author: string
      source: string
      license: string
      type: string
      base: string
      triggers: string
      tags: string
      listHint: string
      note: string
      save: string
      cancel: string
      saved: string
    }
    /** 訓練工作台 */
    bench: {
      mode: string
      modes: Record<'fresh' | 'continued' | 'resume', { title: string; note: string }>
      source: string
      resumeState: string
      lastState: string
      dataset: string
      datasetNote: string
      lockedDataset: string
      trainVal: (train: number, val: number) => string
      newSnapshot: string
      subject: string
      snapshotName: string
      snapshotNameHint: string
      repeats: string
      eligible: (eligible: number, approved: number) => string
      checks: string
      nearDupes: (n: number) => string
      lowRes: (n: number) => string
      clean: string
      distance: (d: number) => string
      crossSplit: string
      blocked: string
      create: string
      created: string
      preset: string
      presets: Record<'quick' | 'standard' | 'fine', { title: string; note: string }>
      custom: string
      groups: { network: string; steps: string; output: string; advanced: string }
      epochsHint: string
      caches: { checkpointing: string; latentCache: string; textCache: string }
      loraName: string
      versionName: string
      samplePrompt: string
      samplePromptHint: string
      review: string
      summary: string
      totalSteps: string
      estimate: string
      next: string
      prev: string
      submit: string
      submitted: string
      missing: { dataset: string; source: string; name: string; version: string; versionTaken: string }
    }
    trainPage: {
      title: string
      continueFrom: (name: string) => string
      steps: { title: string; note: string }[]
    }
  }
  /** 素材整理 */
  assets: {
    galleries: Record<'poses' | 'outfits', string>
    hub: Record<'outputs' | 'training', { title: string; desc: string; stat: (total: number, part: number) => string }>
    searchOutputs: string
    searchTraining: string
    count: (shown: number, total: number) => string
    states: Record<OutputState, string>
    favOnly: string
    addFav: string
    removeFav: string
    filters: { character: string; model: string; workflow: string; lora: string }
    clear: string
    empty: string
    emptyHint: string
    batch: { cull: string; dropRest: string; images: (n: number) => string }
    deleteMode: string
    exitDeleteMode: string
    startCull: string
    trashBar: (n: number) => string
    emptyTrash: string
    restoreAll: string
    panel: { reuse: string; promote: string; promoted: string; promotedToast: string; close: string; prompt: string; negative: string }
    cull: {
      done: string
      pin: string
      unpin: string
      pinned: string
      keys: { nav: string; keep: string; trash: string; undo: string; fav: string; pin: string }
      finished: string
      finishedHint: (keep: number, trash: number) => string
    }
    confirm: {
      title: (n: number) => string
      note: string
      favorites: (n: number) => string
      inDataset: (n: number) => string
      cancel: string
      delete: string
      deleted: (n: number) => string
    }
    sources: Record<AssetSource, string>
    statuses: Record<AssetStatus, string>
    media: Record<AssetMedium, string>
    captionWarning: string
    ready: { approved: string; usable: string; noCaption: string; validation: string; snapshot: string }
    importer: {
      open: string
      drop: string
      choose: string
      source: string
      origin: string
      originHint: string
      license: string
      medium: string
      done: (n: number) => string
    }
    review: {
      status: string
      rating: string
      coreError: string
      tags: string
      listHint: string
      caption: string
      wd14: string
      wd14Working: string
      wd14Queued: string
      useSuggestion: string
      include: string
      includeHint: string
      validation: string
      detail: string
      scores: string[]
      origin: string
      license: string
    }
    bulk: {
      selected: (n: number) => string
      selectAll: string
      setStatus: string
      include: string
      exclude: string
      wd14: string
      delete: string
      clear: string
    }
  }
  /** 預設色票名稱，key 對應 useSettings 的 ACCENTS id */
  accents: Record<string, string>
  picker: {
    area: string
    areaValue: (saturation: number, brightness: number) => string
    hue: string
    hex: string
  }
}
