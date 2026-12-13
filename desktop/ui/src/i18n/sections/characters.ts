/**
 * 角色管理的文字（四種語言）。
 * 素材來源、審核狀態這些其他功能已經有的字，畫面直接從全站語言檔取，不在這裡重複。
 */
import type { AppearanceKey } from '../../data/charactersStore'
import { defineSection } from '../section'

export interface CharactersText {
  roster: {
    label: string
    previous: string
    next: string
    search: string
    favOnly: string
    games: string
    filters: {
      allWorks: string
      selected: (n: number) => string
      more: string
      findWork: string
      findCharacter: string
      findTag: string
      noOptions: string
      clearWorks: string
      favorites: string
      training: string
      assets: string
      versions: string
      updated: string
      anyTime: string
      recent: (n: number) => string
      clearAdvanced: string
      collapse: string
    }
    tags: string
    count: (shown: number, total: number) => string
    clear: string
    empty: string
    add: string
    addHint: string
    open: (name: string) => string
    /** 作品格（多人場景產出的歸屬）上的標記與說明 */
    work: string
    workHint: string
    mixed: string
    mixedHint: string
    addFav: string
    removeFav: string
    stats: { works: string; assets: string; versions: string; snapshots: string }
  }
  file: {
    newTitle: string
    generate: string
    delete: string
    /** 收藏鈕右側「⋯」選單的名稱（刪除角色收在裡面） */
    more: string
    addFav: string
    removeFav: string
    jumps: Record<'assets' | 'lora' | 'train', { label: string; go: string }>
    lora: { title: string; none: string; missing: string; strength: string; clip: string }
    outfits: { title: string; selected: string; none: string; add: string; remove: string; name: string; prompt: string; required: string }
    sections: { basic: string; appearance: string; source: string }
    works: string
    emptyWorks: string
    filled: (n: number, total: number) => string
    fields: { game: string; name: string; trigger: string; tags: string; corePrompt: string; negative: string }
    required: string
    appearance: Record<AppearanceKey, string>
    sourceHint: string
    tagAdd: string
    tagExisting: string
    tagRemove: (tag: string) => string
    viewer: {
      label: string
      portrait: string
      addPortrait: string
      prev: string
      next: string
      setPortrait: string
      portraitSet: string
      adjust: string
      apply: string
      framer: { title: string; hint: string; stage: string; roster: string; reset: string }
      show: (n: number) => string
    }
    save: {
      dirty: string
      unsaved: string
      updated: (date: string) => string
      missing: (fields: string[]) => string
      triggerTaken: string
      revert: string
      submit: string
      saved: string
      created: string
    }
  }
  /** AI 填寫：上傳角色圖交給助手整理角色資料 */
  autofill: {
    open: string
    title: string
    hint: string
    addImages: string
    uploading: string
    imagesHint: (max: number) => string
    remove: (label: string) => string
    tooMany: (max: number) => string
    note: string
    notePlaceholder: string
    language: string
    assistant: string
    mode: string
    modes: { blank: string; all: string }
    noAssistant: string
    run: string
    rerun: string
    running: string
    apply: string
    willFill: string
    kept: string
    applied: string
  }
  /** 試產對照：用表單提示詞排三個固定視角，和原作圖並排比對 */
  confirm: {
    discardTitle: string
    discardNote: string
    discard: string
    keepEditing: string
    deleteTitle: (name: string) => string
    deleteNote: string
    deleteLinked: (assets: number, versions: number) => string
    delete: string
    cancel: string
    deleted: string
  }
}

export const text = defineSection<CharactersText>({
  'zh-TW': {
    roster: {
      label: '角色陣容',
      previous: '上一個角色',
      next: '下一個角色',
      search: '搜尋名稱、作品、Trigger、標籤',
      favOnly: '只看收藏',
      games: '作品',
      filters: {
        allWorks: '全部作品',
        selected: (n) => `已選 ${n} 部`,
        more: '更多篩選',
        findWork: '找作品',
        findCharacter: '角色搜尋',
        findTag: '搜尋標籤',
        noOptions: '沒有相符選項',
        clearWorks: '清除作品選取',
        favorites: '個人收藏',
        training: '素材與訓練',
        assets: '有訓練素材',
        versions: '有 LoRA 版本',
        updated: '更新時間',
        anyTime: '不限',
        recent: (n) => `近 ${n} 天`,
        clearAdvanced: '清除進階條件',
        collapse: '收合篩選',
      },
      tags: '標籤',
      count: (shown, total) => (shown === total ? `${total} 個角色` : `${shown} / ${total} 個角色`),
      clear: '清除篩選',
      empty: '沒有符合條件的角色',
      add: '新增角色',
      addHint: '從空白設定開始',
      open: (name) => `開啟 ${name}`,
      work: '作品',
      workHint: '同作品多人場景的產出',
      mixed: '跨作品',
      mixedHint: '不同作品的角色同框的產出',
      addFav: '加入收藏',
      removeFav: '取消收藏',
      stats: { works: '角色產出', assets: '訓練素材', versions: 'LoRA 版本', snapshots: '資料集快照' },
    },
    file: {
      newTitle: '新增角色',
      generate: '用這個角色生成',
      delete: '刪除角色',
      more: '更多操作',
      addFav: '加入收藏',
      removeFav: '取消收藏',
      jumps: {
        assets: { label: '訓練素材', go: '整理' },
        lora: { label: 'LoRA 版本', go: '查看' },
        train: { label: '資料集快照', go: '訓練' },
      },
      works: '角色產出',
      emptyWorks: '這個角色還沒有產出。',
      lora: { title: '生成時自動帶入的 LoRA', none: '不自動帶入', missing: '未安裝', strength: '模型強度', clip: 'CLIP 強度' },
      sections: { basic: '基本設定', appearance: '外觀細節', source: '版權與來源' },
      outfits: { title: '角色造型', selected: '目前造型', none: '不指定造型', add: '新增造型', remove: '移除這個造型', name: '造型名稱', prompt: '造型提示詞', required: '請填寫造型名稱與提示詞' },
      filled: (n, total) => `已填 ${n} / ${total}`,
      fields: { game: '作品名稱', name: '角色名稱', trigger: 'LoRA Trigger Word', tags: '標籤', corePrompt: '角色核心 Prompt', negative: 'Negative Prompt' },
      required: '必填',
      appearance: {
        hair: '髮型與髮色',
        eyes: '眼型與瞳色',
        face: '五官特徵',
        body: '身材比例',
        outfit: '服裝設定',
        items: '標誌性物件',
        mood: '氣質與表情',
        core: '核心辨識特徵',
        variable: '可變特徵',
        pending: '待確認設定',
      },
      sourceHint: '素材出處、授權範圍、使用限制',
      tagAdd: '輸入後按 Enter',
      tagExisting: '既有標籤',
      tagRemove: (tag) => `移除 ${tag}`,
      viewer: {
        label: '角色圖片',
        portrait: '立繪',
      addPortrait: '匯入角色圖片',
        prev: '上一張',
        next: '下一張',
        setPortrait: '設為立繪',
        portraitSet: '已設為立繪',
        adjust: '調整顯示範圍',
        apply: '套用',
        framer: { title: '選擇立繪顯示範圍', hint: '點選或拖曳要保留在畫面中央的位置，方向鍵可微調', stage: '角色檔案', roster: '角色陣容', reset: '置中' },
        show: (n) => `第 ${n} 張`,
      },
      save: {
        dirty: '有未儲存的變更',
        unsaved: '尚未儲存',
        updated: (date) => `更新於 ${date}`,
        missing: (fields) => `還沒填：${fields.join('、')}`,
        triggerTaken: '這個 Trigger 已經有角色在用',
        revert: '復原',
        submit: '儲存角色',
        saved: '已儲存角色',
        created: '已建立角色',
      },
    },
    autofill: {
      open: 'AI 填寫',
      title: 'AI 填寫角色資料',
      hint: '上傳角色圖並填作品與角色名稱，助手會整理 Trigger、標籤、核心與負向 Prompt 及外觀細節。先預覽，確認後再填入表單；仍需按「儲存角色」才會存檔。',
      addImages: '加入角色圖',
      uploading: '上傳中…',
      imagesHint: (n) => `點選、拖放或貼上，最多 ${n} 張`,
      remove: (label) => `移除 ${label}`,
      tooMany: (n) => `最多 ${n} 張角色圖`,
      note: '補充說明',
      notePlaceholder: '例如：以第一張為準、這是第二套服裝、髮飾左右不能反',
      language: '外觀描述語言',
      assistant: '助手',
      mode: '填入方式',
      modes: { blank: '只填空白欄位', all: '覆寫所有欄位' },
      noAssistant: '尚未連線任何助手，請先到圖片生成的助手設定完成連線。',
      run: '開始分析',
      rerun: '重新分析',
      running: '分析中…',
      apply: '填入表單',
      willFill: '將填入',
      kept: '保留原內容',
      applied: '已填入表單，確認後按「儲存角色」',
    },
    confirm: {
      discardTitle: '放棄未儲存的變更？',
      discardNote: '這次修改的內容不會保留。',
      discard: '放棄變更',
      keepEditing: '繼續編輯',
      deleteTitle: (name) => `刪除「${name}」？`,
      deleteNote: '將一併刪除角色專屬的圖片、任務、快照與設定，無法復原。',
      deleteLinked: (assets, versions) => `${assets} 張訓練素材與 ${versions} 個 LoRA 版本紀錄將移除。`,
      delete: '刪除角色',
      cancel: '取消',
      deleted: '已刪除角色',
    },
  },

  'zh-CN': {
    roster: {
      label: '角色阵容',
      previous: '上一个角色',
      next: '下一个角色',
      search: '搜索名称、作品、Trigger、标签',
      favOnly: '只看收藏',
      games: '作品',
      filters: {
        allWorks: '全部作品',
        selected: (n) => `已选 ${n} 部`,
        more: '更多筛选',
        findWork: '查找作品',
        findCharacter: '角色搜索',
        findTag: '搜索标签',
        noOptions: '没有匹配选项',
        clearWorks: '清除作品选择',
        favorites: '个人收藏',
        training: '素材与训练',
        assets: '有训练素材',
        versions: '有 LoRA 版本',
        updated: '更新时间',
        anyTime: '不限',
        recent: (n) => `近 ${n} 天`,
        clearAdvanced: '清除高级条件',
        collapse: '收起筛选',
      },
      tags: '标签',
      count: (shown, total) => (shown === total ? `${total} 个角色` : `${shown} / ${total} 个角色`),
      clear: '清除筛选',
      empty: '没有符合条件的角色',
      add: '新增角色',
      addHint: '从空白设定开始',
      open: (name) => `打开 ${name}`,
      work: '作品',
      workHint: '同作品多人场景的产出',
      mixed: '跨作品',
      mixedHint: '不同作品的角色同框的产出',
      addFav: '加入收藏',
      removeFav: '取消收藏',
      stats: { works: '角色产出', assets: '训练素材', versions: 'LoRA 版本', snapshots: '数据集快照' },
    },
    file: {
      newTitle: '新增角色',
      generate: '用这个角色生成',
      delete: '删除角色',
      more: '更多操作',
      addFav: '加入收藏',
      removeFav: '取消收藏',
      jumps: {
        assets: { label: '训练素材', go: '整理' },
        lora: { label: 'LoRA 版本', go: '查看' },
        train: { label: '数据集快照', go: '训练' },
      },
      works: '角色产出',
      emptyWorks: '这个角色还没有产出。',
      lora: { title: '生成时自动带入的 LoRA', none: '不自动带入', missing: '未安装', strength: '模型强度', clip: 'CLIP 强度' },
      sections: { basic: '基本设定', appearance: '外观细节', source: '版权与来源' },
      outfits: { title: '角色造型', selected: '当前造型', none: '不指定造型', add: '新增造型', remove: '移除这个造型', name: '造型名称', prompt: '造型提示词', required: '请填写造型名称与提示词' },
      filled: (n, total) => `已填 ${n} / ${total}`,
      fields: { game: '作品名称', name: '角色名称', trigger: 'LoRA Trigger Word', tags: '标签', corePrompt: '角色核心 Prompt', negative: 'Negative Prompt' },
      required: '必填',
      appearance: {
        hair: '发型与发色',
        eyes: '眼型与瞳色',
        face: '五官特征',
        body: '身材比例',
        outfit: '服装设定',
        items: '标志性物件',
        mood: '气质与表情',
        core: '核心辨识特征',
        variable: '可变特征',
        pending: '待确认设定',
      },
      sourceHint: '素材出处、授权范围、使用限制',
      tagAdd: '输入后按 Enter',
      tagExisting: '已有标签',
      tagRemove: (tag) => `移除 ${tag}`,
      viewer: {
        label: '角色图片',
        portrait: '立绘',
      addPortrait: '导入角色图片',
        prev: '上一张',
        next: '下一张',
        setPortrait: '设为立绘',
        portraitSet: '已设为立绘',
        adjust: '调整显示范围',
        apply: '应用',
        framer: { title: '选择立绘显示范围', hint: '点选或拖动要保留在画面中央的位置，方向键可微调', stage: '角色档案', roster: '角色阵容', reset: '居中' },
        show: (n) => `第 ${n} 张`,
      },
      save: {
        dirty: '有未保存的更改',
        unsaved: '尚未保存',
        updated: (date) => `更新于 ${date}`,
        missing: (fields) => `还没填：${fields.join('、')}`,
        triggerTaken: '这个 Trigger 已经有角色在用',
        revert: '还原',
        submit: '保存角色',
        saved: '已保存角色',
        created: '已创建角色',
      },
    },
    autofill: {
      open: 'AI 填写',
      title: 'AI 填写角色资料',
      hint: '上传角色图并填写作品与角色名称，助手会整理 Trigger、标签、核心与负向 Prompt 及外观细节。先预览，确认后再填入表单；仍需按「保存角色」才会存档。',
      addImages: '加入角色图',
      uploading: '上传中…',
      imagesHint: (n) => `点选、拖放或粘贴，最多 ${n} 张`,
      remove: (label) => `移除 ${label}`,
      tooMany: (n) => `最多 ${n} 张角色图`,
      note: '补充说明',
      notePlaceholder: '例如：以第一张为准、这是第二套服装、发饰左右不能反',
      language: '外观描述语言',
      assistant: '助手',
      mode: '填入方式',
      modes: { blank: '只填空白栏位', all: '覆写所有栏位' },
      noAssistant: '尚未连线任何助手，请先到图片生成的助手设置完成连线。',
      run: '开始分析',
      rerun: '重新分析',
      running: '分析中…',
      apply: '填入表单',
      willFill: '将填入',
      kept: '保留原内容',
      applied: '已填入表单，确认后按「保存角色」',
    },
    confirm: {
      discardTitle: '放弃未保存的更改？',
      discardNote: '这次修改的内容不会保留。',
      discard: '放弃更改',
      keepEditing: '继续编辑',
      deleteTitle: (name) => `删除“${name}”？`,
      deleteNote: '将一并删除角色专属的图片、任务、快照和设置，无法恢复。',
      deleteLinked: (assets, versions) => `${assets} 张训练素材与 ${versions} 个 LoRA 版本记录将移除。`,
      delete: '删除角色',
      cancel: '取消',
      deleted: '已删除角色',
    },
  },

  en: {
    roster: {
      label: 'Character roster',
      previous: 'Previous character',
      next: 'Next character',
      search: 'Search name, work title, trigger, tag',
      favOnly: 'Favorites only',
      games: 'Work',
      filters: {
        allWorks: 'All works',
        selected: (n) => `${n} selected`,
        more: 'More filters',
        findWork: 'Find a work',
        findCharacter: 'Character search',
        findTag: 'Search tags',
        noOptions: 'No matches',
        clearWorks: 'Clear work selection',
        favorites: 'Favorites',
        training: 'Assets and training',
        assets: 'Has training assets',
        versions: 'Has LoRA versions',
        updated: 'Last updated',
        anyTime: 'Any time',
        recent: (n) => `Last ${n} days`,
        clearAdvanced: 'Clear advanced filters',
        collapse: 'Collapse filters',
      },
      tags: 'Tags',
      count: (shown, total) => (shown === total ? `${total} characters` : `${shown} / ${total} characters`),
      clear: 'Clear filters',
      empty: 'No characters match',
      add: 'New character',
      addHint: 'Start from a blank sheet',
      open: (name) => `Open ${name}`,
      work: 'Work',
      workHint: 'Group scenes from this work',
      mixed: 'Cross-work',
      mixedHint: 'Group scenes with characters from different works',
      addFav: 'Add to favorites',
      removeFav: 'Remove from favorites',
      stats: { works: 'Outputs', assets: 'Training assets', versions: 'LoRA versions', snapshots: 'Snapshots' },
    },
    file: {
      newTitle: 'New character',
      generate: 'Generate with this character',
      delete: 'Delete character',
      more: 'More actions',
      addFav: 'Add to favorites',
      removeFav: 'Remove from favorites',
      jumps: {
        assets: { label: 'Training assets', go: 'Organize' },
        lora: { label: 'LoRA versions', go: 'View' },
        train: { label: 'Dataset snapshots', go: 'Train' },
      },
      works: 'Character outputs',
      emptyWorks: 'No images generated for this character yet.',
      lora: { title: 'Default generation LoRA', none: 'None', missing: 'Not installed', strength: 'Model strength', clip: 'CLIP strength' },
      sections: { basic: 'Basics', appearance: 'Appearance', source: 'Rights & sources' },
      outfits: { title: 'Character outfits', selected: 'Selected outfit', none: 'No outfit preset', add: 'Add outfit', remove: 'Remove this outfit', name: 'Outfit name', prompt: 'Outfit prompt', required: 'Enter an outfit name and prompt' },
      filled: (n, total) => `${n} / ${total} filled`,
      fields: { game: 'Work title', name: 'Character name', trigger: 'LoRA Trigger Word', tags: 'Tags', corePrompt: 'Core prompt', negative: 'Negative prompt' },
      required: 'Required',
      appearance: {
        hair: 'Hair style & color',
        eyes: 'Eye shape & color',
        face: 'Facial features',
        body: 'Body proportions',
        outfit: 'Outfit',
        items: 'Signature items',
        mood: 'Demeanor & expression',
        core: 'Core identifiers',
        variable: 'Variable traits',
        pending: 'To be confirmed',
      },
      sourceHint: 'Where the assets come from, license scope, usage limits',
      tagAdd: 'Type and press Enter',
      tagExisting: 'Existing tags',
      tagRemove: (tag) => `Remove ${tag}`,
      viewer: {
        label: 'Character images',
        portrait: 'Portrait',
      addPortrait: 'Import character image',
        prev: 'Previous',
        next: 'Next',
        setPortrait: 'Set as portrait',
        portraitSet: 'Portrait set',
        adjust: 'Adjust framing',
        apply: 'Apply',
        framer: { title: 'Choose portrait framing', hint: 'Click or drag the point to keep centered; arrow keys nudge it', stage: 'Character file', roster: 'Roster', reset: 'Center' },
        show: (n) => `Image ${n}`,
      },
      save: {
        dirty: 'Unsaved changes',
        unsaved: 'Not saved yet',
        updated: (date) => `Updated ${date}`,
        missing: (fields) => `Still missing: ${fields.join(', ')}`,
        triggerTaken: 'Another character already uses this trigger',
        revert: 'Revert',
        submit: 'Save character',
        saved: 'Character saved',
        created: 'Character created',
      },
    },
    autofill: {
      open: 'AI fill',
      title: 'Fill character with AI',
      hint: 'Add character images with the work and character name. The assistant drafts the trigger, tags, core and negative prompts and appearance details. Review the result before filling the form; save the character to keep it.',
      addImages: 'Add character images',
      uploading: 'Uploading…',
      imagesHint: (n) => `Click, drop or paste, up to ${n}`,
      remove: (label) => `Remove ${label}`,
      tooMany: (n) => `Up to ${n} character images`,
      note: 'Notes',
      notePlaceholder: 'e.g. use the first image as canonical; this is the second outfit',
      language: 'Description language',
      assistant: 'Assistant',
      mode: 'Fill mode',
      modes: { blank: 'Only empty fields', all: 'Overwrite all fields' },
      noAssistant: 'No assistant is connected. Connect one in the image generation assistant settings first.',
      run: 'Analyze',
      rerun: 'Analyze again',
      running: 'Analyzing…',
      apply: 'Fill the form',
      willFill: 'will fill',
      kept: 'keeps current',
      applied: 'Filled the form. Review it, then save the character.',
    },
    confirm: {
      discardTitle: 'Discard unsaved changes?',
      discardNote: 'Your edits will not be kept.',
      discard: 'Discard',
      keepEditing: 'Keep editing',
      deleteTitle: (name) => `Delete “${name}”?`,
      deleteNote: 'This permanently deletes the character’s images, jobs, snapshots, and settings.',
      deleteLinked: (assets, versions) => `${assets} training assets and ${versions} LoRA version records will be removed.`,
      delete: 'Delete character',
      cancel: 'Cancel',
      deleted: 'Character deleted',
    },
  },

  ja: {
    roster: {
      label: 'キャラクター一覧',
      previous: '前のキャラクター',
      next: '次のキャラクター',
      search: '名前・作品・Trigger・タグで検索',
      favOnly: 'お気に入りのみ',
      games: '作品',
      filters: {
        allWorks: 'すべての作品',
        selected: (n) => `${n} 作品を選択中`,
        more: '詳細フィルター',
        findWork: '作品を検索',
        findCharacter: 'キャラクター検索',
        findTag: 'タグを検索',
        noOptions: '該当する項目はありません',
        clearWorks: '作品の選択を解除',
        favorites: 'お気に入り',
        training: '素材と学習',
        assets: '学習素材あり',
        versions: 'LoRA バージョンあり',
        updated: '更新日時',
        anyTime: '指定なし',
        recent: (n) => `過去 ${n} 日間`,
        clearAdvanced: '詳細条件を解除',
        collapse: '閉じる',
      },
      tags: 'タグ',
      count: (shown, total) => (shown === total ? `${total} キャラクター` : `${shown} / ${total} キャラクター`),
      clear: '絞り込みを解除',
      empty: '条件に合うキャラクターがありません',
      add: 'キャラクターを追加',
      addHint: '空の設定から始める',
      open: (name) => `${name} を開く`,
      work: '作品',
      workHint: '同じ作品の集合シーン',
      mixed: '作品横断',
      mixedHint: '別作品のキャラクターが並ぶ集合シーン',
      addFav: 'お気に入りに追加',
      removeFav: 'お気に入りから外す',
      stats: { works: '生成物', assets: '学習素材', versions: 'LoRA バージョン', snapshots: 'スナップショット' },
    },
    file: {
      newTitle: 'キャラクターを追加',
      generate: 'このキャラクターで生成',
      delete: 'キャラクターを削除',
      more: 'その他の操作',
      addFav: 'お気に入りに追加',
      removeFav: 'お気に入りから外す',
      jumps: {
        assets: { label: '学習素材', go: '整理' },
        lora: { label: 'LoRA バージョン', go: '見る' },
        train: { label: 'データセットスナップショット', go: '学習' },
      },
      works: 'キャラクターの生成物',
      emptyWorks: 'このキャラクターの生成物はまだありません。',
      lora: { title: '生成時のデフォルト LoRA', none: '使用しない', missing: '未インストール', strength: 'モデル強度', clip: 'CLIP 強度' },
      sections: { basic: '基本設定', appearance: '外見の詳細', source: '権利と出典' },
      outfits: { title: 'キャラクターの衣装', selected: '現在の衣装', none: '衣装を指定しない', add: '衣装を追加', remove: 'この衣装を削除', name: '衣装名', prompt: '衣装プロンプト', required: '衣装名とプロンプトを入力してください' },
      filled: (n, total) => `${n} / ${total} 入力済み`,
      fields: { game: '作品名', name: 'キャラクター名', trigger: 'LoRA Trigger Word', tags: 'タグ', corePrompt: 'コア Prompt', negative: 'Negative Prompt' },
      required: '必須',
      appearance: {
        hair: '髪型と髪色',
        eyes: '目の形と瞳の色',
        face: '顔立ち',
        body: '体型',
        outfit: '衣装',
        items: 'トレードマーク',
        mood: '雰囲気と表情',
        core: '識別の要となる特徴',
        variable: '変えてよい特徴',
        pending: '確認待ちの設定',
      },
      sourceHint: '素材の出典、ライセンスの範囲、利用上の制限',
      tagAdd: '入力して Enter',
      tagExisting: '既存のタグ',
      tagRemove: (tag) => `${tag} を外す`,
      viewer: {
        label: 'キャラクター画像',
        portrait: '立ち絵',
      addPortrait: 'キャラクター画像を追加',
        prev: '前へ',
        next: '次へ',
        setPortrait: '立ち絵にする',
        portraitSet: '立ち絵に設定しました',
        adjust: '表示範囲を調整',
        apply: '適用',
        framer: { title: '立ち絵の表示範囲', hint: '中央に残したい位置をクリックまたはドラッグ。矢印キーで微調整', stage: 'キャラクター詳細', roster: 'キャラクター一覧', reset: '中央' },
        show: (n) => `${n} 枚目`,
      },
      save: {
        dirty: '未保存の変更があります',
        unsaved: '未保存',
        updated: (date) => `更新日 ${date}`,
        missing: (fields) => `未入力：${fields.join('、')}`,
        triggerTaken: 'この Trigger は別のキャラクターが使用中です',
        revert: '元に戻す',
        submit: 'キャラクターを保存',
        saved: 'キャラクターを保存しました',
        created: 'キャラクターを作成しました',
      },
    },
    autofill: {
      open: 'AI 入力',
      title: 'AI でキャラクター情報を入力',
      hint: 'キャラクター画像と作品名・キャラクター名を渡すと、アシスタントが Trigger、タグ、コア／ネガティブ Prompt、外見の詳細をまとめます。確認してからフォームに入れ、保存すると反映されます。',
      addImages: 'キャラクター画像を追加',
      uploading: 'アップロード中…',
      imagesHint: (n) => `クリック、ドロップ、貼り付けで最大 ${n} 枚`,
      remove: (label) => `${label} を外す`,
      tooMany: (n) => `キャラクター画像は最大 ${n} 枚です`,
      note: '補足',
      notePlaceholder: '例：1 枚目を基準にする、これは 2 着目の衣装',
      language: '外見の記述言語',
      assistant: 'アシスタント',
      mode: '入力方法',
      modes: { blank: '空欄のみ', all: 'すべて上書き' },
      noAssistant: '接続済みのアシスタントがありません。画像生成のアシスタント設定で接続してください。',
      run: '分析する',
      rerun: 'もう一度分析',
      running: '分析中…',
      apply: 'フォームに入れる',
      willFill: '入力する',
      kept: '現在の内容を残す',
      applied: 'フォームに入れました。確認して保存してください。',
    },
    confirm: {
      discardTitle: '未保存の変更を破棄しますか？',
      discardNote: '今回の編集内容は保存されません。',
      discard: '破棄する',
      keepEditing: '編集を続ける',
      deleteTitle: (name) => `「${name}」を削除しますか？`,
      deleteNote: 'キャラクター専用の画像、タスク、スナップショット、設定も削除されます。元に戻せません。',
      deleteLinked: (assets, versions) => `学習素材 ${assets} 枚と LoRA ${versions} バージョンの記録が削除されます。`,
      delete: 'キャラクターを削除',
      cancel: 'キャンセル',
      deleted: 'キャラクターを削除しました',
    },
  },
})
