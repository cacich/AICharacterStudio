/**
 * 圖片生成的文字（四種語言）。
 * ai 區塊是示意的 AI 助手回覆用的句子；串接真正的助手之後，那一段可以整個拿掉。
 */
import { defineSection } from '../section'

export type ReasonKey = 'face' | 'hands' | 'composition' | 'outfit' | 'dark' | 'style' | 'expression'
export type BuilderKey = 'quality' | 'identity' | 'appearance' | 'outfit' | 'expression' | 'action' | 'environment' | 'camera' | 'shot' | 'lighting' | 'style' | 'negative'
export type SlotName = 'style' | 'pose' | 'character' | 'outfit' | 'source' | 'attach'
export type TaskKind = 'character' | 'style' | 'pose' | 'text' | 'edit'

export type ReferencePreset = 'style' | 'camera' | 'light'

export interface GenerateText {
  deepReview: { label: string; hint: string }
  delegate: { label: string; request: string }
  referencePresets: Record<ReferencePreset, string> & { discuss: string }
  swap: { title: string; outfit: string; reference: string; character: string; gallery: string; insert: string; request: (character: string, outfit: string) => string }
  ways: { label: string; ai: string; manual: string }
  common: { cancel: string; close: string; remove: string; change: string; copy: string; copied: string; random: string; clear: string; collapse: string; expand: string; rename: string; delete: string }
  carried: {
    label: string
    kinds: { params: string; lora: string; character: string; workflow: string }
    remapped: (from: string, to: string) => string
    undo: string
    undone: string
    dismiss: string
  }
  brief: {
    character: string
    pickCharacter: string
    workflow: string
    refs: string
    influence: string
    assistant: string
    connected: string
    notSet: string
    setup: string
    via: { cli: string; api: string }
  }
  slots: { names: Record<SlotName, string>; pick: string; mask: string }
  picker: {
    title: (slot: string) => string
    tabs: { refs: string; assets: string; outputs: string; upload: string }
    search: string
    count: (n: number) => string
    use: string
    empty: string
    uploadTitle: string
    uploadPick: string
    uploaded: string
    info: { size: string; from: string; prompt: string; noPrompt: string }
  }
  characters: { title: string; search: string; count: (n: number, total: number) => string; empty: string; unset: string; selected: string }
  setup: {
    title: (name: string) => string
    name: string
    via: string
    model: string
    effort: string
    defaultModel: string
    command: string
    endpoint: string
    test: string
    testing: string
    ok: string
    save: string
  }
  chat: {
    talkingTo: (name: string) => string
    reset: string
    placeholder: string
    send: string
    attach: string
    hint: string
    thinking: (name: string) => string
    startTitle: string
    starters: string[]
    quick: { retry: string; keep: string; batch: string }
    notes: { restored: (v: number) => string; manualSaved: (v: number) => string; assistant: (name: string) => string; setup: string }
  }
  tasks: Record<TaskKind, { title: string; desc: string; opener: string }>
  newChat: { presets: string; ideas: string; setup: string; carriedParams: string }
  sessions: {
    title: string
    search: string
    groups: { today: string; yesterday: string; earlier: string }
    empty: string
    busy: string
    confirmTitle: string
    confirmNote: (versions: number, images: number) => string
    deleted: string
  }
  dialog: {
    start: string; apply: string; recommended: string; more: string; note: string; notePlaceholder: string; settings: string; applied: string; none: string
    /** 出場角色（多人場景） */
    cast: string; castHint: string; addCharacter: string; change: string; refs: string; generation: string; castCount: (n: number) => string
  }
  /** 快速按鈕只把文字填進輸入框；檢視整輪或調整回饋另外附帶那一輪的資料，按送出才一起送 */
  compose: { fill: string; review: (round: number) => string; feedback: (round: number) => string; attached: string; remove: string }
  proposal: {
    title: string
    first: string
    versus: (v: number) => string
    current: string
    manual: string
    added: string
    removed: string
    params: string
    one: string
    batch: string
    toManual: string
    adopt: string
  }
  round: {
    title: (n: number) => string
    manual: string
    progress: (done: number, total: number) => string
    images: (n: number) => string
    like: string
    dislike: string
    zoom: string
    keep: string
    kept: string
    feedback: string
    target: { round: string; images: (list: string) => string }
    reasons: Record<ReasonKey, string>
    note: string
    send: string
    sent: string
  }
  side: {
    recipe: string
    empty: string
    edited: string
    viewing: (v: number) => string
    backToCurrent: string
    history: string
    restore: string
    params: string
    toManual: string
    outputs: string
    queue: { busy: (running: number, waiting: number) => string; idle: string; link: string; back: string }
  }
  manual: {
    model: string
    mode: string
    modes: { text: string; reference: string; img2img: string; inpaint: string }
    stage2: string
    prompt: string
    negativeOff: string
    version: (v: number) => string
    images: string
    loras: string
    addLora: string
    kreaPreset: string
    kreaPresetDone: string
    insertTrigger: string
    baseMismatch: string
    sampling: string
    ratio: string
    swap: string
    width: string
    height: string
    batch: string
    poseDenoise: string
    variants: string
    variantPlaceholder: string
    addVariant: string
    tasks: string
    results: string
    submit: string
    summary: (images: number, tasks: number) => string
    submitted: (tasks: number) => string
    askAi: string
    draft: string
  }
  builder: {
    applyCore: string
    coreApplied: string
    needCharacter: string
    compose: string
    composed: string
    templates: string
    templateName: string
    saveTemplate: string
    templateSaved: (name: string) => string
    templateLoaded: (name: string) => string
    fields: Record<BuilderKey, string>
  }
  loraPicker: { title: string; search: string; type: string; base: string; added: string; add: string; count: (n: number, total: number) => string; empty: string; addedToast: (name: string) => string; removedToast: (name: string) => string }
  lightbox: { prev: string; next: string }
  /** 訊息輸入框的附件（GenComposer） */
  attachments: { full: string; gone: string; apply: string }
  /** 手動配方的重繪遮罩（MaskEditor） */
  maskEditor: { title: string; hint: string; brush: string; reset: string; cancel: string; apply: string; encodeFailed: string }
  /** 圖片標記編輯器（ImageAnnotationEditor） */
  annotate: {
    canvas: string
    tools: string
    toolNames: { pen: string; ellipse: string; text: string }
    label: string
    labelPlaceholder: string
    width: string
    widthLabel: string
    undo: string
    redo: string
    toMask: string
    toMaskHint: string
    handoff: string
    handoffHint: string
    cancel: string
    saving: string
    readFailed: string
    transparent: string
    pixelsFailed: string
    needText: string
    maskFailed: string
    markedFailed: string
  }
  toast: { applied: (v: number) => string; restored: (v: number) => string; assistantReady: (name: string) => string; needAssistant: string }
  ai: {
    introCharacter: (name: string) => string
    introGeneric: string
    introManual: (v: number) => string
    scene: (tags: string) => string
    fallback: string
    styleRef: (file: string, tags: string) => string
    poseRef: (file: string, tags: string) => string
    attachRef: (file: string) => string
    lead: (v: number) => string
    revised: (v: number) => string
    fix: Record<ReasonKey, string>
    noteTags: (tags: string) => string
    reseed: string
    retry: (v: number) => string
    batch: (v: number, n: number) => string
    keep: (seed: number, tags: string) => string
    needPrompt: string
    swapCharacter: (name: string) => string
    sourceRef: (file: string) => string
  }
}

export const text = defineSection<GenerateText>({
  'zh-TW': {
    deepReview: { label: '精細複核', hint: '僅此回合：提出方案時，再請助手檢查一次提示詞與參考圖。' },
    delegate: { label: '交給AI', request: '請保留已確認的要求，其餘細節交給你決定，直接提出一張方案卡供我確認。' },
    referencePresets: { style: '沿用風格，替換畫面', camera: '保留場景，改變鏡位', light: '保留構圖，重設光影', discuss: '請參考原圖，主題明確時直接提出畫面方案；鏡位與光影由你安排。' },
    swap: { title: '保留構圖、替換角色', outfit: '服裝', reference: '沿用原圖的服裝', character: '使用角色原本的服裝', gallery: '從服裝庫選擇', insert: '放入輸入框', request: (character, outfit) => `保留參考圖的構圖、姿勢、鏡頭、場景和光線，將人物換成「${character}」。${outfit}。` },
    ways: { label: '製作方式', ai: 'AI 協作', manual: '手動配方' },
    common: { cancel: '取消', close: '關閉', remove: '移除', change: '更換', copy: '複製', copied: '已複製', random: '隨機', clear: '清除', collapse: '收合', expand: '展開', rename: '改名', delete: '刪除' },
    carried: {
      label: '已帶入',
      kinds: { params: '整組參數', lora: 'LoRA', character: '角色', workflow: '工作流' },
      remapped: (from, to) => `${from} 改用 ${to}`,
      undo: '復原',
      undone: '已復原成帶入前的配方',
      dismiss: '收起',
    },
    brief: {
      character: '角色',
      pickCharacter: '選擇角色',
      workflow: '工作流',
      refs: '參考圖',
      influence: '影響程度',
      assistant: 'AI 助手',
      connected: '已連線',
      notSet: '尚未設定',
      setup: '連線設定',
      via: { cli: '本機 CLI', api: 'API' },
    },
    slots: {
      names: { style: '風格參考', pose: '動作參考', character: '角色圖', outfit: '服裝圖', source: '來源圖', attach: '附加參考圖' },
      pick: '選擇圖片',
      mask: '遮罩',
    },
    picker: {
      title: (slot) => `選擇${slot}`,
      tabs: { refs: '參考資源', assets: '訓練素材', outputs: '我的產出', upload: '上傳' },
      search: '搜尋檔名、資料夾、提示詞',
      count: (n) => `${n} 張`,
      use: '使用這張',
      empty: '沒有符合條件的圖片',
      uploadTitle: '把圖片拖到這裡',
      uploadPick: '選擇檔案',
      uploaded: '剛上傳',
      info: { size: '尺寸', from: '來源', prompt: '提示詞', noPrompt: '沒有內嵌提示詞' },
    },
    characters: {
      title: '選擇角色',
      search: '搜尋名稱、Trigger、標籤',
      count: (n, total) => `${n} / ${total}`,
      empty: '沒有符合條件的角色',
      unset: '不指定角色',
      selected: '使用中',
    },
    setup: {
      title: (name) => `${name} 連線設定`,
      name: '名稱',
      via: '連線方式',
      model: '助手模型',
      effort: '推理強度',
      defaultModel: '沿用預設',
      command: '指令',
      endpoint: '端點',
      test: '測試連線',
      testing: '測試中',
      ok: '連線正常',
      save: '儲存並使用',
    },
    chat: {
      talkingTo: (name) => `正在和 ${name} 對話`,
      reset: '新對話',
      placeholder: '描述想要的場景，或說說哪裡要改',
      send: '送出',
      attach: '附加參考圖',
      hint: 'Enter 送出・Shift+Enter 換行・可貼上圖片',
      thinking: (name) => `${name} 正在思考`,
      startTitle: '從一句描述開始',
      starters: ['夜市裡回頭微笑，浴衣', '雨天撐傘站在電車月台，全身', '咖啡廳靠窗坐著看書，午後陽光', '海邊黃昏，風吹起頭髮，側臉特寫', '屋頂上看星空，從背後拍', '教室裡趴在桌上打瞌睡'],
      quick: { retry: '再試一次', keep: '保持構圖換個表情', batch: '這個方向批量 8 張' },
      notes: {
        restored: (v) => `已回復成 v${v}`,
        manualSaved: (v) => `手動配方的修改記為 v${v}`,
        assistant: (name) => `改由 ${name} 接手`,
        setup: '已更新這場對話的設定',
      },
    },
    proposal: {
      title: '提示詞提案',
      first: '初版',
      versus: (v) => `對照 v${v}`,
      current: '目前採用',
      manual: '手動',
      added: '新增',
      removed: '移除',
      params: '參數調整',
      one: '生成 1 張',
      batch: '批量生成',
      toManual: '套用到手動配方',
      adopt: '改用這一版',
    },
    round: {
      title: (n) => `第 ${n} 輪`,
      manual: '手動配方',
      progress: (done, total) => `${done} / ${total}`,
      images: (n) => `${n} 張`,
      like: '滿意',
      dislike: '不滿意',
      zoom: '放大',
      keep: '加入我的產出',
      kept: '已加入我的產出',
      feedback: '哪裡不滿意',
      target: { round: '整輪', images: (list) => `第 ${list} 張` },
      reasons: { face: '臉不像', hands: '手部崩壞', composition: '構圖不對', outfit: '服裝錯了', dark: '太暗', style: '風格跑掉', expression: '表情不對' },
      note: '補充說明',
      send: '請 AI 調整',
      sent: '已送出回饋',
    },
    side: {
      recipe: '目前的配方',
      empty: '提示詞會出現在這裡',
      edited: '已手動調整',
      viewing: (v) => `正在查看 v${v}`,
      backToCurrent: '回到目前',
      history: '版本紀錄',
      restore: '回復',
      params: '主要參數',
      toManual: '到手動配方微調',
      outputs: '這次的產出',
      queue: { busy: (running, waiting) => `生成中 ${running}・等待 ${waiting}`, idle: '佇列閒置', link: '到任務監控查看', back: '回到圖片生成' },
    },
    manual: {
      model: '模型',
      mode: '模式',
      modes: { text: '文生圖', reference: '參考圖生成', img2img: '圖生圖', inpaint: '局部重繪' },
      stage2: '第二階段',
      prompt: '提示詞',
      negativeOff: '單階段不使用負向提示詞',
      version: (v) => `v${v}`,
      images: '圖片素材',
      loras: 'LoRA 組合',
      addLora: '加入 LoRA',
      kreaPreset: '套用五組預設',
      kreaPresetDone: '已套用五組 LoRA 預設',
      insertTrigger: '插入觸發詞',
      baseMismatch: '基底不同',
      sampling: '採樣與尺寸',
      ratio: '比例',
      swap: '寬高對調',
      width: '寬',
      height: '高',
      batch: '每個任務張數',
      poseDenoise: '姿勢重繪幅度',
      variants: '批次變體',
      variantPlaceholder: '附加提示詞，例如 smile, summer dress',
      addVariant: '新增一組',
      tasks: '任務數',
      results: '產出',
      submit: '提交生成',
      summary: (images, tasks) => `${images} 張・${tasks} 個任務`,
      submitted: (tasks) => `已送出 ${tasks} 個任務`,
      askAi: '回 AI 協作討論',
      draft: '草稿配方',
    },
    builder: {
      applyCore: '套用角色核心',
      coreApplied: '已填入角色核心',
      needCharacter: '請先選擇角色',
      compose: '組合提示詞',
      composed: '已覆寫主提示詞',
      templates: '模板',
      templateName: '模板名稱',
      saveTemplate: '存成模板',
      templateSaved: (name) => `已儲存模板「${name}」`,
      templateLoaded: (name) => `已載入「${name}」`,
      fields: {
        quality: '品質',
        identity: '身分',
        appearance: '外觀',
        outfit: '服裝',
        expression: '表情',
        action: '動作',
        environment: '環境',
        camera: '視角',
        shot: '景別',
        lighting: '光線',
        style: '風格',
        negative: '負向',
      },
    },
    loraPicker: {
      title: '加入 LoRA',
      search: '搜尋名稱、觸發詞、標籤',
      type: '類型',
      base: '基底',
      added: '已加入',
      add: '加入',
      count: (n, total) => `${n} / ${total}`,
      empty: '沒有符合條件的 LoRA',
      addedToast: (name) => `已加入 ${name}`,
      removedToast: (name) => `已移除 ${name}`,
    },
    tasks: {
      character: { title: '指定角色生成', desc: '選角色與工作流，描述場景', opener: '用這個角色先寫一版，場景由你決定' },
      style: { title: '模仿風格', desc: '照一張圖的畫風與配色', opener: '照這張圖的風格畫一張' },
      pose: { title: '模仿動作', desc: '照一張圖的姿勢與構圖', opener: '照這張圖的動作與構圖畫一張' },
      text: { title: '只用文字描述', desc: '說出想要的畫面，AI 寫提示詞', opener: '先寫一版通用的，我再調整' },
      edit: { title: '修改既有的圖', desc: '拿一張圖當底，改局部或氣氛', opener: '以這張圖為底，保留構圖重畫一版' },
    },
    newChat: { presets: '或從工作內容開始', ideas: '靈感', setup: '目前的設定', carriedParams: '帶入的參數' },
    sessions: {
      title: '對話紀錄',
      search: '搜尋對話',
      groups: { today: '今天', yesterday: '昨天', earlier: '更早' },
      empty: '沒有符合條件的對話',
      busy: '進行中',
      confirmTitle: '刪除這場對話？',
      confirmNote: (versions, images) => `${versions} 版提示詞與 ${images} 張產出的紀錄會一起移除。`,
      deleted: '已刪除對話',
    },
    compose: { fill: '填入對話框', review: (n) => `第 ${n} 輪・整輪檢視`, feedback: (n) => `第 ${n} 輪・調整回饋`, attached: '附帶', remove: '移除附帶內容' },
    dialog: {
      start: '開始對話',
      apply: '套用設定',
      recommended: '建議',
      more: '更多設定',
      note: '額外說明',
      notePlaceholder: '想要的場景、動作、氣氛，可以留白',
      settings: '對話設定',
      applied: '設定已更新',
      none: '未指定',
      cast: '出場角色',
      castHint: '可加入多位角色做多人場景，彼此沒有主次；關係與位置寫在額外說明。同一部作品的角色一起出場時，產出歸在該作品的一格；跨作品則歸在「多人構圖」',
      addCharacter: '加入角色',
      change: '更換角色',
      refs: '參考圖',
      generation: '生成設定',
      castCount: (n) => `${n} 位角色`,
    },
    lightbox: { prev: '上一張', next: '下一張' },
    attachments: { full: '附件已滿，請移除一張圖片後再貼上參考資料。', gone: '這張附件已從草稿移除。', apply: '套用到附件' },
    maskEditor: { title: '繪製重繪遮罩', hint: '在圖上塗出要重新生成的範圍。格紋處會寫入 PNG 透明通道。', brush: '筆刷', reset: '重設', cancel: '取消', apply: '套用遮罩', encodeFailed: '無法編碼遮罩' },
    annotate: {
      canvas: '圖片標記畫布',
      tools: '圖片標記工具',
      toolNames: { pen: '畫筆', ellipse: '畫圈', text: '文字' },
      label: '標記文字',
      labelPlaceholder: '輸入文字後點圖放置',
      width: '粗細',
      widthLabel: '筆畫粗細',
      undo: '復原',
      redo: '重做',
      toMask: '轉成遮罩重繪',
      toMaskHint: '畫筆與畫圈的範圍轉成遮罩，開到手動配方用 Anima 局部重繪',
      handoff: '標記交給 Gemini',
      handoffHint: '把標記副本和提示詞範本交給 Gemini 修改',
      cancel: '取消',
      saving: '儲存中…',
      readFailed: '無法讀取原圖，請重新開啟圖片。',
      transparent: '此處完全透明，請點選有顏色的位置。',
      pixelsFailed: '無法讀取這張圖片的像素，請手動選色。',
      needText: '請輸入文字，再點選圖片上的位置。',
      maskFailed: '無法輸出遮罩',
      markedFailed: '無法輸出標記圖',
    },
    toast: {
      applied: (v) => `v${v} 已套用到手動配方`,
      restored: (v) => `已回復成 v${v}`,
      assistantReady: (name) => `${name} 已連線`,
      needAssistant: '請先完成助手的連線設定',
    },
    ai: {
      introCharacter: (name) => `以「${name}」的核心設定為基礎。`,
      introGeneric: '還沒指定角色，先用通用的人物描述。',
      introManual: (v) => `接續你手動調整的 v${v}。`,
      scene: (tags) => `從描述對應出 ${tags}。`,
      fallback: '描述裡沒有對到明確的場景詞，先補上通用的構圖與光線。',
      styleRef: (file, tags) => `風格參考 ${file}：加入 ${tags}。`,
      poseRef: (file, tags) => `動作參考 ${file}：加入 ${tags}，並接到姿勢圖。`,
      attachRef: (file) => `已對照你附的 ${file}。`,
      lead: (v) => `寫好 v${v} 了，可以直接生成，或告訴我要調整的地方。`,
      revised: (v) => `依你的回饋調整成 v${v}。`,
      fix: {
        face: '臉不像：加強臉部與角色設定的描述，負向排除走樣，並提高角色的權重。',
        hands: '手部崩壞：負向加入 bad hands、extra fingers，正向補 detailed hands，Steps 加 4。',
        composition: '構圖不對：換掉鏡頭相關的標籤，改用三分法與動態視角，seed 重新隨機。',
        outfit: '服裝錯了：拿掉和角色設定衝突的服裝詞，重新強調原本的服裝。',
        dark: '太暗：移除夜晚類的標籤，改成明亮的柔光，負向排除曝光不足。',
        style: '風格跑掉：補回畫風標籤，負向排除寫實與 3D，CFG 降 0.5。',
        expression: '表情不對：換掉原本的表情詞，讓表情更清楚。',
      },
      noteTags: (tags) => `依你的補充加入 ${tags}。`,
      reseed: '這次沒有對到要改的標籤，先換 seed 並微調構圖。',
      retry: (v) => `用 v${v} 換一個 seed 再跑一張。`,
      batch: (v, n) => `用 v${v} 批量生成 ${n} 張。`,
      keep: (seed, tags) => `鎖定 seed ${seed} 保持構圖，表情換成 ${tags}。`,
      needPrompt: '先告訴我想要的場景，我來寫第一版提示詞。',
      swapCharacter: (name) => `角色換成「${name}」，核心設定一併替換。`,
      sourceRef: (file) => `以 ${file} 為底圖，用圖生圖保留構圖。`,
    },
  },

  'zh-CN': {
    deepReview: { label: '精细复核', hint: '仅此回合：提出方案时，再请助手检查一次提示词与参考图。' },
    delegate: { label: '交给AI', request: '请保留已确认的要求，其余细节交给你决定，直接提出一张方案卡供我确认。' },
    referencePresets: { style: '沿用风格，替换画面', camera: '保留场景，改变镜位', light: '保留构图，重设光影', discuss: '请参考原图，主题明确时直接提出画面方案；镜位与光影由你安排。' },
    swap: { title: '保留构图、替换角色', outfit: '服装', reference: '沿用原图的服装', character: '使用角色原本的服装', gallery: '从服装库选择', insert: '放入输入框', request: (character, outfit) => `保留参考图的构图、姿势、镜头、场景和光线，将人物换成「${character}」。${outfit}。` },
    ways: { label: '制作方式', ai: 'AI 协作', manual: '手动配方' },
    common: { cancel: '取消', close: '关闭', remove: '移除', change: '更换', copy: '复制', copied: '已复制', random: '随机', clear: '清除', collapse: '收起', expand: '展开', rename: '改名', delete: '删除' },
    carried: {
      label: '已带入',
      kinds: { params: '整组参数', lora: 'LoRA', character: '角色', workflow: '工作流' },
      remapped: (from, to) => `${from} 改用 ${to}`,
      undo: '撤销',
      undone: '已恢复成带入前的配方',
      dismiss: '收起',
    },
    brief: {
      character: '角色',
      pickCharacter: '选择角色',
      workflow: '工作流',
      refs: '参考图',
      influence: '影响程度',
      assistant: 'AI 助手',
      connected: '已连接',
      notSet: '尚未设置',
      setup: '连接设置',
      via: { cli: '本机 CLI', api: 'API' },
    },
    slots: {
      names: { style: '风格参考', pose: '动作参考', character: '角色图', outfit: '服装图', source: '来源图', attach: '附加参考图' },
      pick: '选择图片',
      mask: '遮罩',
    },
    picker: {
      title: (slot) => `选择${slot}`,
      tabs: { refs: '参考资源', assets: '训练素材', outputs: '我的产出', upload: '上传' },
      search: '搜索文件名、文件夹、提示词',
      count: (n) => `${n} 张`,
      use: '使用这张',
      empty: '没有符合条件的图片',
      uploadTitle: '把图片拖到这里',
      uploadPick: '选择文件',
      uploaded: '刚上传',
      info: { size: '尺寸', from: '来源', prompt: '提示词', noPrompt: '没有内嵌提示词' },
    },
    characters: {
      title: '选择角色',
      search: '搜索名称、Trigger、标签',
      count: (n, total) => `${n} / ${total}`,
      empty: '没有符合条件的角色',
      unset: '不指定角色',
      selected: '使用中',
    },
    setup: {
      title: (name) => `${name} 连接设置`,
      name: '名称',
      via: '连接方式',
      model: '助手模型',
      effort: '推理强度',
      defaultModel: '使用默认值',
      command: '命令',
      endpoint: '端点',
      test: '测试连接',
      testing: '测试中',
      ok: '连接正常',
      save: '保存并使用',
    },
    chat: {
      talkingTo: (name) => `正在和 ${name} 对话`,
      reset: '新对话',
      placeholder: '描述想要的场景，或说说哪里要改',
      send: '发送',
      attach: '附加参考图',
      hint: 'Enter 发送・Shift+Enter 换行・可粘贴图片',
      thinking: (name) => `${name} 正在思考`,
      startTitle: '从一句描述开始',
      starters: ['夜市里回头微笑，浴衣', '雨天撑伞站在电车站台，全身', '咖啡厅靠窗坐着看书，午后阳光', '海边黄昏，风吹起头发，侧脸特写', '屋顶上看星空，从背后拍', '教室里趴在桌上打瞌睡'],
      quick: { retry: '再试一次', keep: '保持构图换个表情', batch: '这个方向批量 8 张' },
      notes: {
        restored: (v) => `已恢复成 v${v}`,
        manualSaved: (v) => `手动配方的修改记为 v${v}`,
        assistant: (name) => `改由 ${name} 接手`,
        setup: '已更新这场对话的设置',
      },
    },
    proposal: {
      title: '提示词提案',
      first: '初版',
      versus: (v) => `对照 v${v}`,
      current: '当前采用',
      manual: '手动',
      added: '新增',
      removed: '移除',
      params: '参数调整',
      one: '生成 1 张',
      batch: '批量生成',
      toManual: '应用到手动配方',
      adopt: '改用这一版',
    },
    round: {
      title: (n) => `第 ${n} 轮`,
      manual: '手动配方',
      progress: (done, total) => `${done} / ${total}`,
      images: (n) => `${n} 张`,
      like: '满意',
      dislike: '不满意',
      zoom: '放大',
      keep: '加入我的产出',
      kept: '已加入我的产出',
      feedback: '哪里不满意',
      target: { round: '整轮', images: (list) => `第 ${list} 张` },
      reasons: { face: '脸不像', hands: '手部崩坏', composition: '构图不对', outfit: '服装错了', dark: '太暗', style: '风格跑偏', expression: '表情不对' },
      note: '补充说明',
      send: '请 AI 调整',
      sent: '已发送反馈',
    },
    side: {
      recipe: '当前的配方',
      empty: '提示词会出现在这里',
      edited: '已手动调整',
      viewing: (v) => `正在查看 v${v}`,
      backToCurrent: '回到当前',
      history: '版本记录',
      restore: '恢复',
      params: '主要参数',
      toManual: '到手动配方微调',
      outputs: '这次的产出',
      queue: { busy: (running, waiting) => `生成中 ${running}・等待 ${waiting}`, idle: '队列闲置', link: '到任务监控查看', back: '回到图片生成' },
    },
    manual: {
      model: '模型',
      mode: '模式',
      modes: { text: '文生图', reference: '参考图生成', img2img: '图生图', inpaint: '局部重绘' },
      stage2: '第二阶段',
      prompt: '提示词',
      negativeOff: '单阶段不使用负向提示词',
      version: (v) => `v${v}`,
      images: '图片素材',
      loras: 'LoRA 组合',
      addLora: '加入 LoRA',
      kreaPreset: '应用五组预设',
      kreaPresetDone: '已应用五组 LoRA 预设',
      insertTrigger: '插入触发词',
      baseMismatch: '基底不同',
      sampling: '采样与尺寸',
      ratio: '比例',
      swap: '宽高对调',
      width: '宽',
      height: '高',
      batch: '每个任务张数',
      poseDenoise: '姿势重绘幅度',
      variants: '批次变体',
      variantPlaceholder: '附加提示词，例如 smile, summer dress',
      addVariant: '新增一组',
      tasks: '任务数',
      results: '产出',
      submit: '提交生成',
      summary: (images, tasks) => `${images} 张・${tasks} 个任务`,
      submitted: (tasks) => `已提交 ${tasks} 个任务`,
      askAi: '回 AI 协作讨论',
      draft: '草稿配方',
    },
    builder: {
      applyCore: '套用角色核心',
      coreApplied: '已填入角色核心',
      needCharacter: '请先选择角色',
      compose: '组合提示词',
      composed: '已覆盖主提示词',
      templates: '模板',
      templateName: '模板名称',
      saveTemplate: '存成模板',
      templateSaved: (name) => `已保存模板“${name}”`,
      templateLoaded: (name) => `已载入“${name}”`,
      fields: {
        quality: '品质',
        identity: '身份',
        appearance: '外观',
        outfit: '服装',
        expression: '表情',
        action: '动作',
        environment: '环境',
        camera: '视角',
        shot: '景别',
        lighting: '光线',
        style: '风格',
        negative: '负向',
      },
    },
    loraPicker: {
      title: '加入 LoRA',
      search: '搜索名称、触发词、标签',
      type: '类型',
      base: '基底',
      added: '已加入',
      add: '加入',
      count: (n, total) => `${n} / ${total}`,
      empty: '没有符合条件的 LoRA',
      addedToast: (name) => `已加入 ${name}`,
      removedToast: (name) => `已移除 ${name}`,
    },
    tasks: {
      character: { title: '指定角色生成', desc: '选角色与工作流，描述场景', opener: '用这个角色先写一版，场景由你决定' },
      style: { title: '模仿风格', desc: '照一张图的画风与配色', opener: '照这张图的风格画一张' },
      pose: { title: '模仿动作', desc: '照一张图的姿势与构图', opener: '照这张图的动作与构图画一张' },
      text: { title: '只用文字描述', desc: '说出想要的画面，AI 写提示词', opener: '先写一版通用的，我再调整' },
      edit: { title: '修改已有的图', desc: '拿一张图当底，改局部或氛围', opener: '以这张图为底，保留构图重画一版' },
    },
    newChat: { presets: '或从工作内容开始', ideas: '灵感', setup: '当前的设置', carriedParams: '带入的参数' },
    sessions: {
      title: '对话记录',
      search: '搜索对话',
      groups: { today: '今天', yesterday: '昨天', earlier: '更早' },
      empty: '没有符合条件的对话',
      busy: '进行中',
      confirmTitle: '删除这场对话？',
      confirmNote: (versions, images) => `${versions} 版提示词与 ${images} 张产出的记录会一起移除。`,
      deleted: '已删除对话',
    },
    compose: { fill: '填入对话框', review: (n) => `第 ${n} 轮・整轮检视`, feedback: (n) => `第 ${n} 轮・调整反馈`, attached: '附带', remove: '移除附带内容' },
    dialog: {
      start: '开始对话',
      apply: '应用设置',
      recommended: '建议',
      more: '更多设置',
      note: '额外说明',
      notePlaceholder: '想要的场景、动作、氛围，可以留空',
      settings: '对话设置',
      applied: '设置已更新',
      none: '未指定',
      cast: '出场角色',
      castHint: '可加入多位角色制作多人场景，彼此没有主次；关系与位置写在额外说明。同一部作品的角色一起出场时，产出归在该作品的一格；跨作品则归在「多人构图」',
      addCharacter: '加入角色',
      change: '更换角色',
      refs: '参考图',
      generation: '生成设置',
      castCount: (n) => `${n} 位角色`,
    },
    lightbox: { prev: '上一张', next: '下一张' },
    attachments: { full: '附件已满，请移除一张图片后再粘贴参考资料。', gone: '这张附件已从草稿移除。', apply: '应用到附件' },
    maskEditor: { title: '绘制重绘遮罩', hint: '在图上涂出要重新生成的范围。格纹处会写入 PNG 透明通道。', brush: '笔刷', reset: '重置', cancel: '取消', apply: '应用遮罩', encodeFailed: '无法编码遮罩' },
    annotate: {
      canvas: '图片标记画布',
      tools: '图片标记工具',
      toolNames: { pen: '画笔', ellipse: '画圈', text: '文字' },
      label: '标记文字',
      labelPlaceholder: '输入文字后点图放置',
      width: '粗细',
      widthLabel: '笔画粗细',
      undo: '撤销',
      redo: '重做',
      toMask: '转成遮罩重绘',
      toMaskHint: '画笔与画圈的范围转成遮罩，打开手动配方用 Anima 局部重绘',
      handoff: '标记交给 Gemini',
      handoffHint: '把标记副本和提示词模板交给 Gemini 修改',
      cancel: '取消',
      saving: '保存中…',
      readFailed: '无法读取原图，请重新打开图片。',
      transparent: '此处完全透明，请点选有颜色的位置。',
      pixelsFailed: '无法读取这张图片的像素，请手动选色。',
      needText: '请输入文字，再点选图片上的位置。',
      maskFailed: '无法输出遮罩',
      markedFailed: '无法输出标记图',
    },
    toast: {
      applied: (v) => `v${v} 已应用到手动配方`,
      restored: (v) => `已恢复成 v${v}`,
      assistantReady: (name) => `${name} 已连接`,
      needAssistant: '请先完成助手的连接设置',
    },
    ai: {
      introCharacter: (name) => `以“${name}”的核心设定为基础。`,
      introGeneric: '还没指定角色，先用通用的人物描述。',
      introManual: (v) => `接续你手动调整的 v${v}。`,
      scene: (tags) => `从描述对应出 ${tags}。`,
      fallback: '描述里没有对到明确的场景词，先补上通用的构图与光线。',
      styleRef: (file, tags) => `风格参考 ${file}：加入 ${tags}。`,
      poseRef: (file, tags) => `动作参考 ${file}：加入 ${tags}，并接到姿势图。`,
      attachRef: (file) => `已对照你附的 ${file}。`,
      lead: (v) => `写好 v${v} 了，可以直接生成，或告诉我要调整的地方。`,
      revised: (v) => `按你的反馈调整成 v${v}。`,
      fix: {
        face: '脸不像：加强脸部与角色设定的描述，负向排除走样，并提高角色的权重。',
        hands: '手部崩坏：负向加入 bad hands、extra fingers，正向补 detailed hands，Steps 加 4。',
        composition: '构图不对：换掉镜头相关的标签，改用三分法与动态视角，seed 重新随机。',
        outfit: '服装错了：去掉和角色设定冲突的服装词，重新强调原本的服装。',
        dark: '太暗：移除夜晚类的标签，改成明亮的柔光，负向排除曝光不足。',
        style: '风格跑偏：补回画风标签，负向排除写实与 3D，CFG 降 0.5。',
        expression: '表情不对：换掉原本的表情词，让表情更清楚。',
      },
      noteTags: (tags) => `按你的补充加入 ${tags}。`,
      reseed: '这次没有对到要改的标签，先换 seed 并微调构图。',
      retry: (v) => `用 v${v} 换一个 seed 再跑一张。`,
      batch: (v, n) => `用 v${v} 批量生成 ${n} 张。`,
      keep: (seed, tags) => `锁定 seed ${seed} 保持构图，表情换成 ${tags}。`,
      needPrompt: '先告诉我想要的场景，我来写第一版提示词。',
      swapCharacter: (name) => `角色换成“${name}”，核心设定一并替换。`,
      sourceRef: (file) => `以 ${file} 为底图，用图生图保留构图。`,
    },
  },

  en: {
    deepReview: { label: 'Detailed review', hint: 'For this turn, ask the assistant to check the proposed prompts and references a second time.' },
    delegate: { label: 'Let AI decide', request: 'Keep my confirmed requirements, decide the remaining details, and propose one plan for my review.' },
    referencePresets: { style: 'Keep style, change scene', camera: 'Keep scene, change camera', light: 'Keep composition, relight', discuss: 'Use the reference and propose a scene once the theme is clear. Choose the camera and lighting.' },
    swap: { title: 'Keep composition, replace character', outfit: 'Outfit', reference: 'Reference image outfit', character: 'Character’s own outfit', gallery: 'Choose from outfit library', insert: 'Insert into message', request: (character, outfit) => `Keep the reference composition, pose, camera, scene and lighting. Replace the subject with ${character}. Use the selected outfit: ${outfit}.` },
    ways: { label: 'Mode', ai: 'AI Co-pilot', manual: 'Manual Recipe' },
    common: { cancel: 'Cancel', close: 'Close', remove: 'Remove', change: 'Change', copy: 'Copy', copied: 'Copied', random: 'Random', clear: 'Clear', collapse: 'Collapse', expand: 'Expand', rename: 'Rename', delete: 'Delete' },
    carried: {
      label: 'Carried over',
      kinds: { params: 'Full settings', lora: 'LoRA', character: 'Character', workflow: 'Workflow' },
      remapped: (from, to) => `${from} mapped to ${to}`,
      undo: 'Undo',
      undone: 'Recipe restored',
      dismiss: 'Dismiss',
    },
    brief: {
      character: 'Character',
      pickCharacter: 'Choose a character',
      workflow: 'Workflow',
      refs: 'Reference images',
      influence: 'Influence',
      assistant: 'AI assistant',
      connected: 'Connected',
      notSet: 'Not set up',
      setup: 'Connection',
      via: { cli: 'Local CLI', api: 'API' },
    },
    slots: {
      names: { style: 'Style reference', pose: 'Pose reference', character: 'Character image', outfit: 'Outfit image', source: 'Source image', attach: 'Attached reference' },
      pick: 'Choose image',
      mask: 'Mask',
    },
    picker: {
      title: (slot) => `Choose ${slot.toLowerCase()}`,
      tabs: { refs: 'References', assets: 'Training assets', outputs: 'My outputs', upload: 'Upload' },
      search: 'Search file, folder, prompt',
      count: (n) => `${n} image${n === 1 ? '' : 's'}`,
      use: 'Use this image',
      empty: 'No images match',
      uploadTitle: 'Drop an image here',
      uploadPick: 'Choose file',
      uploaded: 'Just uploaded',
      info: { size: 'Size', from: 'Source', prompt: 'Prompt', noPrompt: 'No embedded prompt' },
    },
    characters: {
      title: 'Choose a character',
      search: 'Search name, trigger, tags',
      count: (n, total) => `${n} / ${total}`,
      empty: 'No characters match',
      unset: 'No character',
      selected: 'In use',
    },
    setup: {
      title: (name) => `${name} connection`,
      name: 'Name',
      via: 'Connect via',
      model: 'Assistant model',
      effort: 'Reasoning effort',
      defaultModel: 'Use default',
      command: 'Command',
      endpoint: 'Endpoint',
      test: 'Test connection',
      testing: 'Testing',
      ok: 'Connection OK',
      save: 'Save and use',
    },
    chat: {
      talkingTo: (name) => `Talking to ${name}`,
      reset: 'New chat',
      placeholder: 'Describe the scene, or say what to change',
      send: 'Send',
      attach: 'Attach reference',
      hint: 'Enter to send · Shift+Enter for a new line · paste images',
      thinking: (name) => `${name} is thinking`,
      startTitle: 'Start with one line',
      starters: ['Looking back with a smile at a night market, yukata', 'Standing on a train platform with an umbrella in the rain, full body', 'Reading by the cafe window, afternoon sun', 'Beach at dusk, wind in her hair, profile close-up', 'Stargazing on a rooftop, from behind', 'Dozing off on a classroom desk'],
      quick: { retry: 'Try again', keep: 'Keep composition, new expression', batch: 'Batch 8 in this direction' },
      notes: {
        restored: (v) => `Restored v${v}`,
        manualSaved: (v) => `Manual edits saved as v${v}`,
        assistant: (name) => `${name} takes over`,
        setup: 'Chat settings updated',
      },
    },
    proposal: {
      title: 'Prompt proposal',
      first: 'First draft',
      versus: (v) => `vs v${v}`,
      current: 'In use',
      manual: 'Manual',
      added: 'Added',
      removed: 'Removed',
      params: 'Parameter changes',
      one: 'Generate 1',
      batch: 'Batch',
      toManual: 'Apply to manual recipe',
      adopt: 'Use this version',
    },
    round: {
      title: (n) => `Round ${n}`,
      manual: 'Manual recipe',
      progress: (done, total) => `${done} / ${total}`,
      images: (n) => `${n} image${n === 1 ? '' : 's'}`,
      like: 'Good',
      dislike: 'Not good',
      zoom: 'Enlarge',
      keep: 'Add to my outputs',
      kept: 'Added to my outputs',
      feedback: 'What is off',
      target: { round: 'Whole round', images: (list) => `Image ${list}` },
      reasons: { face: 'Face off-model', hands: 'Broken hands', composition: 'Wrong composition', outfit: 'Wrong outfit', dark: 'Too dark', style: 'Style drifted', expression: 'Wrong expression' },
      note: 'Anything else',
      send: 'Ask AI to revise',
      sent: 'Feedback sent',
    },
    side: {
      recipe: 'Current recipe',
      empty: 'The prompt will show up here',
      edited: 'Edited manually',
      viewing: (v) => `Viewing v${v}`,
      backToCurrent: 'Back to current',
      history: 'Versions',
      restore: 'Restore',
      params: 'Key parameters',
      toManual: 'Fine-tune in manual recipe',
      outputs: 'This session',
      queue: { busy: (running, waiting) => `${running} running · ${waiting} waiting`, idle: 'Queue idle', link: 'Open job monitor', back: 'Back to image generation' },
    },
    manual: {
      model: 'Model',
      mode: 'Mode',
      modes: { text: 'Text to image', reference: 'Reference', img2img: 'Image to image', inpaint: 'Inpaint' },
      stage2: 'Second stage',
      prompt: 'Prompt',
      negativeOff: 'Single stage ignores the negative prompt',
      version: (v) => `v${v}`,
      images: 'Image inputs',
      loras: 'LoRA stack',
      addLora: 'Add LoRA',
      kreaPreset: 'Apply 5-LoRA preset',
      kreaPresetDone: '5-LoRA preset applied',
      insertTrigger: 'Insert trigger',
      baseMismatch: 'Different base',
      sampling: 'Sampling & size',
      ratio: 'Ratio',
      swap: 'Swap width and height',
      width: 'Width',
      height: 'Height',
      batch: 'Images per task',
      poseDenoise: 'Pose redraw',
      variants: 'Batch variants',
      variantPlaceholder: 'Extra prompt, e.g. smile, summer dress',
      addVariant: 'Add variant',
      tasks: 'Tasks',
      results: 'Outputs',
      submit: 'Generate',
      summary: (images, tasks) => `${images} image${images === 1 ? '' : 's'} · ${tasks} task${tasks === 1 ? '' : 's'}`,
      submitted: (tasks) => `${tasks} task${tasks === 1 ? '' : 's'} queued`,
      askAi: 'Discuss with AI',
      draft: 'Draft recipe',
    },
    builder: {
      applyCore: 'Apply character core',
      coreApplied: 'Character core filled in',
      needCharacter: 'Choose a character first',
      compose: 'Compose prompt',
      composed: 'Main prompt overwritten',
      templates: 'Templates',
      templateName: 'Template name',
      saveTemplate: 'Save as template',
      templateSaved: (name) => `Template "${name}" saved`,
      templateLoaded: (name) => `Loaded "${name}"`,
      fields: {
        quality: 'Quality tags',
        identity: 'Who it is',
        appearance: 'Looks',
        outfit: 'Clothing',
        expression: 'Face',
        action: 'Pose and action',
        environment: 'Setting',
        camera: 'Angle',
        shot: 'Framing',
        lighting: 'Light',
        style: 'Art style',
        negative: 'Avoid',
      },
    },
    loraPicker: {
      title: 'Add LoRA',
      search: 'Search name, trigger, tags',
      type: 'Type',
      base: 'Base',
      added: 'Added',
      add: 'Add',
      count: (n, total) => `${n} / ${total}`,
      empty: 'No LoRAs match',
      addedToast: (name) => `Added ${name}`,
      removedToast: (name) => `Removed ${name}`,
    },
    tasks: {
      character: { title: 'Generate a character', desc: 'Pick a character and workflow, describe the scene', opener: 'Write a first prompt for this character and choose the scene yourself' },
      style: { title: 'Match a style', desc: 'Follow the look and palette of an image', opener: 'Draw one in the style of this image' },
      pose: { title: 'Match a pose', desc: 'Follow the pose and composition of an image', opener: 'Draw one with the pose and composition of this image' },
      text: { title: 'Describe in words', desc: 'Say what you want and the AI writes the prompt', opener: 'Write a general first version and I will adjust it' },
      edit: { title: 'Rework an image', desc: 'Start from an image and change parts or mood', opener: 'Redraw this image and keep its composition' },
    },
    newChat: { presets: 'Or start from a task', ideas: 'Ideas', setup: 'Current setup', carriedParams: 'Carried settings' },
    sessions: {
      title: 'Chats',
      search: 'Search chats',
      groups: { today: 'Today', yesterday: 'Yesterday', earlier: 'Earlier' },
      empty: 'No chats match',
      busy: 'Running',
      confirmTitle: 'Delete this chat?',
      confirmNote: (versions, images) => `Its ${versions} prompt version${versions === 1 ? '' : 's'} and ${images} output${images === 1 ? '' : 's'} go with it.`,
      deleted: 'Chat deleted',
    },
    compose: { fill: 'Fill in the message box', review: (n) => `Round ${n} · full review`, feedback: (n) => `Round ${n} · revision feedback`, attached: 'Attached', remove: 'Remove attached context' },
    dialog: {
      start: 'Start chat',
      apply: 'Apply',
      recommended: 'Recommended',
      more: 'More settings',
      note: 'Extra notes',
      notePlaceholder: 'Scene, action, mood. Can be left blank',
      settings: 'Chat settings',
      applied: 'Settings updated',
      none: 'Not set',
      cast: 'Characters',
      castHint: 'Add several characters for a group scene. They are equals; describe their roles and placement in the extra notes. Outputs of characters from the same work are filed under that work; mixed works go to the shared group cell.',
      addCharacter: 'Add character',
      change: 'Change character',
      refs: 'References',
      generation: 'Generation',
      castCount: (n) => `${n} characters`,
    },
    lightbox: { prev: 'Previous', next: 'Next' },
    attachments: { full: 'Attachments are full. Remove an image before pasting another reference.', gone: 'This attachment was removed from the draft.', apply: 'Apply to attachment' },
    maskEditor: { title: 'Paint inpaint mask', hint: 'Paint over the area to regenerate. The checkered area is written to the PNG alpha channel.', brush: 'Brush', reset: 'Reset', cancel: 'Cancel', apply: 'Apply mask', encodeFailed: 'Could not encode the mask' },
    annotate: {
      canvas: 'Image markup canvas',
      tools: 'Image markup tools',
      toolNames: { pen: 'Pen', ellipse: 'Circle', text: 'Text' },
      label: 'Markup text',
      labelPlaceholder: 'Type text, then click the image',
      width: 'Width',
      widthLabel: 'Stroke width',
      undo: 'Undo',
      redo: 'Redo',
      toMask: 'Inpaint marked area',
      toMaskHint: 'Turn pen and circle marks into a mask and open the manual recipe for Anima inpainting',
      handoff: 'Send marks to Gemini',
      handoffHint: 'Hand the marked copy and a prompt template to Gemini for editing',
      cancel: 'Cancel',
      saving: 'Saving…',
      readFailed: 'Could not read the original image. Open it again.',
      transparent: 'This spot is fully transparent. Click a colored area.',
      pixelsFailed: 'Could not read this image’s pixels. Pick a color manually.',
      needText: 'Type the text first, then click where to place it.',
      maskFailed: 'Could not export the mask',
      markedFailed: 'Could not export the marked image',
    },
    toast: {
      applied: (v) => `v${v} applied to the manual recipe`,
      restored: (v) => `Restored v${v}`,
      assistantReady: (name) => `${name} connected`,
      needAssistant: 'Set up the assistant connection first',
    },
    ai: {
      introCharacter: (name) => `Built on the core prompt of ${name}.`,
      introGeneric: 'No character chosen yet, so I started from a generic subject.',
      introManual: (v) => `Continuing from your manual v${v}.`,
      scene: (tags) => `From your description: ${tags}.`,
      fallback: 'Nothing in the description mapped to a specific scene, so I added general composition and lighting.',
      styleRef: (file, tags) => `Style reference ${file}: added ${tags}.`,
      poseRef: (file, tags) => `Pose reference ${file}: added ${tags} and wired it to the pose input.`,
      attachRef: (file) => `Checked against your attachment ${file}.`,
      lead: (v) => `v${v} is ready. Generate it, or tell me what to change.`,
      revised: (v) => `Revised to v${v} from your feedback.`,
      fix: {
        face: 'Face off-model: stronger face and character cues, off-model excluded in the negative, character weight raised.',
        hands: 'Broken hands: bad hands and extra fingers added to the negative, detailed hands to the positive, Steps +4.',
        composition: 'Wrong composition: camera tags swapped for rule of thirds and a dynamic angle, seed re-rolled.',
        outfit: 'Wrong outfit: conflicting clothing tags dropped, the original outfit re-emphasised.',
        dark: 'Too dark: night tags removed in favour of bright soft light, underexposure excluded.',
        style: 'Style drifted: art style tags restored, realistic and 3D excluded, CFG −0.5.',
        expression: 'Wrong expression: the expression tags replaced with clearer ones.',
      },
      noteTags: (tags) => `From your note: added ${tags}.`,
      reseed: 'Nothing mapped to a tag change, so I re-rolled the seed and nudged the composition.',
      retry: (v) => `Running v${v} once more with a new seed.`,
      batch: (v, n) => `Batch of ${n} with v${v}.`,
      keep: (seed, tags) => `Seed locked at ${seed} to keep the composition; expression changed to ${tags}.`,
      needPrompt: 'Tell me the scene first and I will write the first prompt.',
      swapCharacter: (name) => `Character changed to ${name}; the core prompt was swapped with it.`,
      sourceRef: (file) => `Using ${file} as the base image, image to image to keep the composition.`,
    },
  },

  ja: {
    deepReview: { label: '詳細レビュー', hint: 'このターンの生成案のみ、プロンプトと参照画像をもう一度確認します。' },
    delegate: { label: 'AIに任せる', request: '合意済みの条件を保ち、残りの詳細はそちらで決めて、確認用の生成案を一つ提示してください。' },
    referencePresets: { style: '画風を保って場面を変更', camera: '場面を保ってカメラを変更', light: '構図を保って光を変更', discuss: '参考画像をもとに、テーマが明確なら画面案を提示してください。カメラと光はお任せします。' },
    swap: { title: '構図を保ってキャラクターを変更', outfit: '衣装', reference: '参考画像の衣装', character: 'キャラクター本来の衣装', gallery: '衣装ライブラリから選択', insert: '入力欄に挿入', request: (character, outfit) => `参考画像の構図、ポーズ、カメラ、背景、光を維持し、人物を「${character}」に変更。${outfit}を使う。` },
    ways: { label: '作り方', ai: 'AI と作る', manual: '手動レシピ' },
    common: { cancel: 'キャンセル', close: '閉じる', remove: '外す', change: '変更', copy: 'コピー', copied: 'コピーしました', random: 'ランダム', clear: 'クリア', collapse: '折りたたむ', expand: '開く', rename: '名前を変更', delete: '削除' },
    carried: {
      label: '引き継ぎ',
      kinds: { params: 'パラメータ一式', lora: 'LoRA', character: 'キャラクター', workflow: 'ワークフロー' },
      remapped: (from, to) => `${from} は ${to} に置き換え`,
      undo: '元に戻す',
      undone: '引き継ぎ前のレシピに戻しました',
      dismiss: '閉じる',
    },
    brief: {
      character: 'キャラクター',
      pickCharacter: 'キャラクターを選ぶ',
      workflow: 'ワークフロー',
      refs: '参考画像',
      influence: '影響度',
      assistant: 'AI アシスタント',
      connected: '接続済み',
      notSet: '未設定',
      setup: '接続設定',
      via: { cli: 'ローカル CLI', api: 'API' },
    },
    slots: {
      names: { style: 'スタイル参考', pose: 'ポーズ参考', character: 'キャラクター画像', outfit: '衣装画像', source: '元画像', attach: '添付の参考画像' },
      pick: '画像を選ぶ',
      mask: 'マスク',
    },
    picker: {
      title: (slot) => `${slot}を選ぶ`,
      tabs: { refs: '参考リソース', assets: '学習素材', outputs: '自分の生成物', upload: 'アップロード' },
      search: 'ファイル名・フォルダ・プロンプトで検索',
      count: (n) => `${n} 枚`,
      use: 'この画像を使う',
      empty: '条件に合う画像がありません',
      uploadTitle: 'ここに画像をドロップ',
      uploadPick: 'ファイルを選ぶ',
      uploaded: 'アップロード済み',
      info: { size: 'サイズ', from: '出どころ', prompt: 'プロンプト', noPrompt: '埋め込みプロンプトなし' },
    },
    characters: {
      title: 'キャラクターを選ぶ',
      search: '名前・Trigger・タグで検索',
      count: (n, total) => `${n} / ${total}`,
      empty: '条件に合うキャラクターがいません',
      unset: 'キャラクターを指定しない',
      selected: '使用中',
    },
    setup: {
      title: (name) => `${name} の接続設定`,
      name: '名前',
      via: '接続方法',
      model: 'アシスタントモデル',
      effort: '推論の強度',
      defaultModel: '既定値を使用',
      command: 'コマンド',
      endpoint: 'エンドポイント',
      test: '接続テスト',
      testing: 'テスト中',
      ok: '接続できました',
      save: '保存して使う',
    },
    chat: {
      talkingTo: (name) => `${name} と会話中`,
      reset: '新しい会話',
      placeholder: '作りたい場面や、直したい点を書いてください',
      send: '送信',
      attach: '参考画像を添付',
      hint: 'Enter で送信・Shift+Enter で改行・画像を貼り付け可',
      thinking: (name) => `${name} が考えています`,
      startTitle: 'ひとことから始める',
      starters: ['夜店で振り返って微笑む、浴衣', '雨の日に傘をさして駅のホームに立つ、全身', 'カフェの窓際で本を読む、午後の日差し', '夕暮れの海辺、風になびく髪、横顔のアップ', '屋上で星空を見上げる、後ろ姿', '教室の机でうたた寝'],
      quick: { retry: 'もう一度', keep: '構図そのまま表情だけ変える', batch: 'この方向で 8 枚まとめて' },
      notes: {
        restored: (v) => `v${v} に戻しました`,
        manualSaved: (v) => `手動レシピの変更を v${v} として記録`,
        assistant: (name) => `${name} に交代`,
        setup: 'この会話の設定を更新しました',
      },
    },
    proposal: {
      title: 'プロンプト案',
      first: '初版',
      versus: (v) => `v${v} との差分`,
      current: '採用中',
      manual: '手動',
      added: '追加',
      removed: '削除',
      params: 'パラメータの変更',
      one: '1 枚生成',
      batch: 'まとめて生成',
      toManual: '手動レシピに反映',
      adopt: 'この版を使う',
    },
    round: {
      title: (n) => `第 ${n} ラウンド`,
      manual: '手動レシピ',
      progress: (done, total) => `${done} / ${total}`,
      images: (n) => `${n} 枚`,
      like: '良い',
      dislike: 'いまいち',
      zoom: '拡大',
      keep: '自分の生成物に追加',
      kept: '追加しました',
      feedback: '気になる点',
      target: { round: 'ラウンド全体', images: (list) => `${list} 枚目` },
      reasons: { face: '顔が似ていない', hands: '手が崩れている', composition: '構図が違う', outfit: '衣装が違う', dark: '暗すぎる', style: '画風がずれた', expression: '表情が違う' },
      note: '補足',
      send: 'AI に調整を頼む',
      sent: 'フィードバックを送りました',
    },
    side: {
      recipe: '現在のレシピ',
      empty: 'プロンプトはここに表示されます',
      edited: '手動で調整済み',
      viewing: (v) => `v${v} を表示中`,
      backToCurrent: '現在の版へ',
      history: 'バージョン履歴',
      restore: '戻す',
      params: '主なパラメータ',
      toManual: '手動レシピで微調整',
      outputs: '今回の生成物',
      queue: { busy: (running, waiting) => `生成中 ${running}・待機 ${waiting}`, idle: 'キューは空です', link: 'ジョブモニターで見る', back: '画像生成に戻る' },
    },
    manual: {
      model: 'モデル',
      mode: 'モード',
      modes: { text: 'テキストから', reference: '参考画像から', img2img: '画像から', inpaint: '部分描き直し' },
      stage2: '第 2 ステージ',
      prompt: 'プロンプト',
      negativeOff: '1 ステージではネガティブを使いません',
      version: (v) => `v${v}`,
      images: '画像素材',
      loras: 'LoRA の組み合わせ',
      addLora: 'LoRA を追加',
      kreaPreset: '5 つのプリセットを適用',
      kreaPresetDone: 'LoRA プリセットを適用しました',
      insertTrigger: 'トリガーを挿入',
      baseMismatch: 'ベースが違う',
      sampling: 'サンプリングとサイズ',
      ratio: '比率',
      swap: '縦横を入れ替え',
      width: '幅',
      height: '高さ',
      batch: 'タスクごとの枚数',
      poseDenoise: 'ポーズの描き直し量',
      variants: 'バッチ変種',
      variantPlaceholder: '追加プロンプト（例：smile, summer dress）',
      addVariant: '1 組追加',
      tasks: 'タスク数',
      results: '生成物',
      submit: '生成を開始',
      summary: (images, tasks) => `${images} 枚・${tasks} タスク`,
      submitted: (tasks) => `${tasks} 件のタスクを送信しました`,
      askAi: 'AI と相談する',
      draft: '下書きレシピ',
    },
    builder: {
      applyCore: 'キャラクターの核を適用',
      coreApplied: 'キャラクターの核を入力しました',
      needCharacter: '先にキャラクターを選んでください',
      compose: 'プロンプトを組み立てる',
      composed: 'メインプロンプトを上書きしました',
      templates: 'テンプレート',
      templateName: 'テンプレート名',
      saveTemplate: 'テンプレートとして保存',
      templateSaved: (name) => `テンプレート「${name}」を保存しました`,
      templateLoaded: (name) => `「${name}」を読み込みました`,
      fields: {
        quality: '品質',
        identity: '人物',
        appearance: '外見',
        outfit: '衣装',
        expression: '表情',
        action: '動作',
        environment: '環境',
        camera: 'アングル',
        shot: 'ショット',
        lighting: '光',
        style: '画風',
        negative: 'ネガティブ',
      },
    },
    loraPicker: {
      title: 'LoRA を追加',
      search: '名前・トリガー・タグで検索',
      type: '種類',
      base: 'ベース',
      added: '追加済み',
      add: '追加',
      count: (n, total) => `${n} / ${total}`,
      empty: '条件に合う LoRA がありません',
      addedToast: (name) => `${name} を追加しました`,
      removedToast: (name) => `${name} を外しました`,
    },
    tasks: {
      character: { title: 'キャラクターを指定', desc: 'キャラクターとワークフローを選び、場面を説明', opener: 'このキャラクターでまず 1 案、場面はおまかせで' },
      style: { title: '画風をまねる', desc: '1 枚の絵の画風と配色に合わせる', opener: 'この画像の画風で 1 枚' },
      pose: { title: 'ポーズをまねる', desc: '1 枚の絵のポーズと構図に合わせる', opener: 'この画像のポーズと構図で 1 枚' },
      text: { title: '文章だけで説明', desc: '描きたい場面を伝えて、AI がプロンプトを書く', opener: 'まず汎用の案を書いてください。あとで調整します' },
      edit: { title: '既存の画像を直す', desc: '1 枚を下地にして、部分や雰囲気を変える', opener: 'この画像を下地に、構図を保って描き直し' },
    },
    newChat: { presets: '作業内容から始める', ideas: 'ヒント', setup: '現在の設定', carriedParams: '引き継いだパラメータ' },
    sessions: {
      title: '会話履歴',
      search: '会話を検索',
      groups: { today: '今日', yesterday: '昨日', earlier: 'それ以前' },
      empty: '条件に合う会話がありません',
      busy: '進行中',
      confirmTitle: 'この会話を削除しますか？',
      confirmNote: (versions, images) => `プロンプト ${versions} 版と生成物 ${images} 枚の記録も一緒に消えます。`,
      deleted: '会話を削除しました',
    },
    compose: { fill: '入力欄に入れる', review: (n) => `第 ${n} ラウンド・全体レビュー`, feedback: (n) => `第 ${n} ラウンド・調整の要望`, attached: '添付', remove: '添付内容を外す' },
    dialog: {
      start: '会話を始める',
      apply: '設定を反映',
      recommended: 'おすすめ',
      more: 'その他の設定',
      note: '補足説明',
      notePlaceholder: '場面・動作・雰囲気など。空欄でもかまいません',
      settings: '会話の設定',
      applied: '設定を更新しました',
      none: '未指定',
      cast: '登場キャラクター',
      castHint: '複数のキャラクターを追加すると集合シーンになります。主従はなく、関係や配置は補足説明に書きます。同じ作品のキャラクターだけなら生成物はその作品の枠に、作品をまたぐ場合は「多人構圖」の枠に入ります',
      addCharacter: 'キャラクターを追加',
      change: 'キャラクターを変更',
      refs: '参考画像',
      generation: '生成設定',
      castCount: (n) => `${n} 人`,
    },
    lightbox: { prev: '前へ', next: '次へ' },
    attachments: { full: '添付がいっぱいです。画像を 1 枚外してから参考資料を貼り付けてください。', gone: 'この添付は下書きから削除されています。', apply: '添付に適用' },
    maskEditor: { title: 'インペイント用マスクを描く', hint: '再生成したい範囲を塗ります。市松模様の部分は PNG の透明チャンネルに書き込まれます。', brush: 'ブラシ', reset: 'リセット', cancel: 'キャンセル', apply: 'マスクを適用', encodeFailed: 'マスクをエンコードできません' },
    annotate: {
      canvas: '画像マークアップのキャンバス',
      tools: '画像マークアップツール',
      toolNames: { pen: 'ペン', ellipse: '円', text: 'テキスト' },
      label: 'マークの文字',
      labelPlaceholder: '文字を入力して画像をクリック',
      width: '太さ',
      widthLabel: '線の太さ',
      undo: '元に戻す',
      redo: 'やり直す',
      toMask: 'マスクにしてインペイント',
      toMaskHint: 'ペンと円の範囲をマスクにし、手動レシピで Anima のインペイントを開きます',
      handoff: 'マークを Gemini に渡す',
      handoffHint: 'マーク付きのコピーとプロンプトのテンプレートを Gemini に渡して修正します',
      cancel: 'キャンセル',
      saving: '保存中…',
      readFailed: '元画像を読み込めません。画像を開き直してください。',
      transparent: 'この位置は完全に透明です。色のある場所をクリックしてください。',
      pixelsFailed: 'この画像のピクセルを読み取れません。手動で色を選んでください。',
      needText: '文字を入力してから、画像上の位置をクリックしてください。',
      maskFailed: 'マスクを書き出せません',
      markedFailed: 'マーク付き画像を書き出せません',
    },
    toast: {
      applied: (v) => `v${v} を手動レシピに反映しました`,
      restored: (v) => `v${v} に戻しました`,
      assistantReady: (name) => `${name} を接続しました`,
      needAssistant: '先にアシスタントの接続設定をしてください',
    },
    ai: {
      introCharacter: (name) => `「${name}」のコア設定をベースにしました。`,
      introGeneric: 'キャラクターが未指定なので、汎用の人物描写から始めます。',
      introManual: (v) => `手動で調整した v${v} の続きです。`,
      scene: (tags) => `説明から ${tags} を選びました。`,
      fallback: '場面を特定できる言葉が見つからなかったので、汎用の構図とライティングを補いました。',
      styleRef: (file, tags) => `スタイル参考 ${file}：${tags} を追加。`,
      poseRef: (file, tags) => `ポーズ参考 ${file}：${tags} を追加し、ポーズ画像に接続。`,
      attachRef: (file) => `添付の ${file} も確認しました。`,
      lead: (v) => `v${v} ができました。そのまま生成するか、直したい点を教えてください。`,
      revised: (v) => `フィードバックに合わせて v${v} に調整しました。`,
      fix: {
        face: '顔が似ていない：顔とキャラクター設定の記述を強め、ネガティブで崩れを除外し、キャラクターの重みを上げました。',
        hands: '手の崩れ：ネガティブに bad hands と extra fingers、ポジティブに detailed hands を追加し、Steps を 4 増やしました。',
        composition: '構図：カメラ関連のタグを三分割法とダイナミックなアングルに入れ替え、seed を振り直しました。',
        outfit: '衣装：設定と食い違う衣装タグを外し、元の衣装を強調し直しました。',
        dark: '暗すぎる：夜系のタグを外して明るい柔らかな光に変え、露出不足を除外しました。',
        style: '画風のずれ：画風タグを戻し、ネガティブでリアル調と 3D を除外、CFG を 0.5 下げました。',
        expression: '表情：元の表情タグを入れ替えて、はっきりさせました。',
      },
      noteTags: (tags) => `補足に合わせて ${tags} を追加。`,
      reseed: '変更に当たるタグが見つからなかったので、seed を変えて構図を少し調整しました。',
      retry: (v) => `v${v} のまま seed を変えてもう 1 枚。`,
      batch: (v, n) => `v${v} で ${n} 枚まとめて生成します。`,
      keep: (seed, tags) => `seed ${seed} を固定して構図を保ち、表情を ${tags} に変更。`,
      needPrompt: 'まず作りたい場面を教えてください。最初のプロンプトを書きます。',
      swapCharacter: (name) => `キャラクターを「${name}」に変更し、コア設定も入れ替えました。`,
      sourceRef: (file) => `${file} を下地に、画像から生成して構図を保ちます。`,
    },
  },
})
