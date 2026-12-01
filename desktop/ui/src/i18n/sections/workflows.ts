/**
 * 工作流管理的文字（四種語言）。
 * 技法名稱沿用參考資源的 messages.refs.techniques，節點與參數名稱維持 ComfyUI 的英文。
 */
import type { ImportCase, WfFormat, WfOrigin } from '../../data/workflowsStore'
import { defineSection } from '../section'

export type WfSort = 'recent' | 'name' | 'shots'
export type WfTab = 'works' | 'flow' | 'versions' | 'params'
export type WfParamSection = 'models' | 'sampling' | 'latent' | 'control' | 'images'

export interface WorkflowsText {
  search: string
  count: (shown: number, total: number) => string
  sortBy: string
  sorts: Record<WfSort, string>
  filters: { technique: string; base: string; format: string; origin: string }
  formats: Record<WfFormat, string>
  origins: Record<WfOrigin, string>
  clear: string
  empty: string
  emptyHint: string
  versions: (n: number) => string
  latest: (version: string) => string
  shots: (n: number) => string
  uses: (n: number) => string
  isDefault: string
  import: {
    open: string
    title: string
    drop: string
    browse: string
    accepts: string
    samples: string
    reading: string
    invalid: string
    another: string
    name: string
    version: string
    submit: string
    submitVersion: string
    cancel: string
    close: string
    done: (name: string) => string
    titles: Record<ImportCase, string>
    exactNote: (name: string) => string
    similarNote: (name: string) => string
    freshNote: string
    exact: string
    sameStructure: string
    skip: string
    anyway: string
    clash: (name: string) => string
  }
  tabs: Record<WfTab, string>
  actions: { generate: string; export: string; copyApi: string; more: string; rename: string; deleteVersion: string; deleteAll: string }
  facts: { base: string; nodes: string; format: string; origin: string; created: string; uses: string; file: string; fingerprint: string }
  note: { label: string; placeholder: string; edit: string; add: string; save: string; cancel: string; saved: string }
  rename: { clash: (name: string) => string; done: string }
  feedback: { exported: (file: string) => string; copied: string; defaultSet: (name: string) => string }
  works: {
    scope: string
    version: string
    all: string
    outputs: string
    refs: string
    viewInRefs: (n: number) => string
    showAll: (n: number) => string
  }
  history: {
    viewing: string
    view: string
    setDefault: string
    initial: string
    compare: (version: string) => string
    sameStructure: string
    structureChanged: string
    added: (n: number) => string
    removed: (n: number) => string
    changed: (n: number) => string
    identical: string
    delete: string
  }
  params: {
    sections: Record<WfParamSection, string>
    loras: string
    strength: string
    emptySlot: string
    prompts: string
    positive: string
    negative: string
    latent: string
    output: string
  }
  /** 存進工作流庫時選擇要保留的 LoRA；已存的版本移除 LoRA 後另存新版本 */
  loraChoice: {
    title: string
    hint: string
    keep: string
    character: string
    dropped: (n: number) => string
    strip: string
    stripHint: string
    version: string
    save: string
    cancel: string
    none: string
    clash: string
    done: (name: string) => string
  }
  confirm: {
    version: (name: string) => string
    group: (name: string, n: number) => string
    note: string
    last: string
    cancel: string
    delete: string
    deleted: (name: string) => string
  }
}

export const text = defineSection<WorkflowsText>({
  'zh-TW': {
    search: '搜尋名稱、技法、模型或備註',
    count: (shown, total) => (shown === total ? `${total} 個工作流` : `${shown} / ${total} 個工作流`),
    sortBy: '排序',
    sorts: { recent: '最近', name: '名稱', shots: '產出最多' },
    filters: { technique: '技法', base: '基底模型', format: '格式', origin: '來源' },
    formats: { canvas: '畫布', api: 'API' },
    origins: { import: '匯入', refs: '參考資源另存' },
    clear: '清除篩選',
    empty: '沒有符合條件的工作流',
    emptyHint: '放寬篩選條件，或換一個關鍵字',
    versions: (n) => `${n} 個版本`,
    latest: (version) => `最新 ${version}`,
    shots: (n) => `${n} 張產出`,
    uses: (n) => `用過 ${n} 次`,
    isDefault: '預設',
    import: {
      open: '匯入工作流',
      title: '匯入工作流',
      drop: '把 ComfyUI 的 JSON 拖到這裡',
      browse: '選擇檔案',
      accepts: '畫布 JSON（nodes／links）或 API JSON（class_type／inputs）',
      samples: '示意檔案',
      reading: '正在比對節點與接線',
      invalid: '這不是 ComfyUI 的工作流 JSON',
      another: '換一個檔案',
      name: '名稱',
      version: '版本',
      submit: '匯入',
      submitVersion: '存成新版本',
      cancel: '取消',
      close: '關閉',
      done: (name) => `已匯入：${name}`,
      titles: { exact: '已經有完全相同的工作流', similar: '已經有相同結構的工作流', fresh: '工作流管理裡沒有相同的' },
      exactNote: (name) => `「${name}」的節點、接線與設定都和這個檔案一樣，不需要再匯入。`,
      similarNote: (name) => `節點與接線和「${name}」相同，只有模型、LoRA 或採樣設定不同，建議存成它的新版本。`,
      freshNote: '會存成一個新的工作流。',
      exact: '完全相同',
      sameStructure: '結構相同',
      skip: '不用匯入',
      anyway: '仍要存成新版本',
      clash: (name) => `「${name}」已經存在，請換一個名稱或版本。`,
    },
    tabs: { works: '產出', flow: '流程', versions: '版本', params: '參數' },
    actions: {
      generate: '用這個工作流生成',
      export: '匯出 JSON',
      copyApi: '複製 API JSON',
      more: '更多',
      rename: '重新命名',
      deleteVersion: '刪除這個版本',
      deleteAll: '刪除整個工作流',
    },
    facts: { base: '基底模型', nodes: '節點', format: '格式', origin: '來源', created: '建立時間', uses: '使用次數', file: '來源檔案', fingerprint: '結構指紋' },
    note: { label: '備註', placeholder: '這個版本改了什麼、適合用在哪裡', edit: '編輯備註', add: '加上備註', save: '儲存', cancel: '取消', saved: '備註已更新' },
    rename: { clash: (name) => `已經有叫「${name}」的工作流`, done: '已重新命名' },
    feedback: { exported: (file) => `已匯出 ${file}`, copied: '已複製 API JSON', defaultSet: (name) => `預設版本改為 ${name}` },
    works: {
      scope: '範圍',
      version: '這個版本',
      all: '所有版本',
      outputs: '我的產出',
      refs: '參考資源',
      viewInRefs: (n) => `在參考資源查看 ${n} 張`,
      showAll: (n) => `顯示全部 ${n} 張`,
    },
    history: {
      viewing: '檢視中',
      view: '檢視',
      setDefault: '設為預設',
      initial: '初始版本',
      compare: (version) => `和 ${version} 比較`,
      sameStructure: '結構相同',
      structureChanged: '結構變更',
      added: (n) => `新增 ${n} 個節點`,
      removed: (n) => `移除 ${n} 個節點`,
      changed: (n) => `${n} 項參數`,
      identical: '節點與參數都相同',
      delete: '刪除',
    },
    params: {
      sections: { models: '模型', sampling: '採樣', latent: 'Latent', control: '條件控制', images: '圖片輸入與輸出' },
      loras: 'LoRA 插槽',
      strength: '模型 / CLIP',
      emptySlot: '空插槽',
      prompts: '提示詞',
      positive: '正向',
      negative: '負向',
      latent: 'Latent 尺寸',
      output: '輸出尺寸',
    },
    loraChoice: {
      title: '要一起存的 LoRA',
      hint: '取消勾選的 LoRA 會從工作流移除。角色 LoRA 已預先取消，只保留畫風時不會帶進別的角色。',
      keep: '保留',
      character: '角色',
      dropped: (n) => `移除 ${n} 個`,
      strip: '移除 LoRA',
      stripHint: '取消勾選要移除的 LoRA，另存成新版本；原版本與已生成的圖片不受影響。',
      version: '新版本',
      save: '存成新版本',
      cancel: '取消',
      none: '請取消勾選至少一個要移除的 LoRA',
      clash: '這個版本名稱已經存在',
      done: (name) => `已另存 ${name}`,
    },
    confirm: {
      version: (name) => `刪除「${name}」？`,
      group: (name, n) => `刪除「${name}」的全部 ${n} 個版本？`,
      note: '只會移除保存的工作流，已經生成的圖片不受影響。',
      last: '這是最後一個版本，刪除後它會從工作流庫消失。',
      cancel: '取消',
      delete: '刪除',
      deleted: (name) => `已刪除 ${name}`,
    },
  },

  'zh-CN': {
    search: '搜索名称、技法、模型或备注',
    count: (shown, total) => (shown === total ? `${total} 个工作流` : `${shown} / ${total} 个工作流`),
    sortBy: '排序',
    sorts: { recent: '最近', name: '名称', shots: '产出最多' },
    filters: { technique: '技法', base: '基础模型', format: '格式', origin: '来源' },
    formats: { canvas: '画布', api: 'API' },
    origins: { import: '导入', refs: '参考资源另存' },
    clear: '清除筛选',
    empty: '没有符合条件的工作流',
    emptyHint: '放宽筛选条件，或换一个关键字',
    versions: (n) => `${n} 个版本`,
    latest: (version) => `最新 ${version}`,
    shots: (n) => `${n} 张产出`,
    uses: (n) => `用过 ${n} 次`,
    isDefault: '默认',
    import: {
      open: '导入工作流',
      title: '导入工作流',
      drop: '把 ComfyUI 的 JSON 拖到这里',
      browse: '选择文件',
      accepts: '画布 JSON（nodes／links）或 API JSON（class_type／inputs）',
      samples: '示例文件',
      reading: '正在比对节点与连线',
      invalid: '这不是 ComfyUI 的工作流 JSON',
      another: '换一个文件',
      name: '名称',
      version: '版本',
      submit: '导入',
      submitVersion: '存为新版本',
      cancel: '取消',
      close: '关闭',
      done: (name) => `已导入：${name}`,
      titles: { exact: '已经有完全相同的工作流', similar: '已经有相同结构的工作流', fresh: '工作流管理里没有相同的' },
      exactNote: (name) => `“${name}”的节点、连线与设置都和这个文件一样，不需要再导入。`,
      similarNote: (name) => `节点与连线和“${name}”相同，只有模型、LoRA 或采样设置不同，建议存为它的新版本。`,
      freshNote: '会存为一个新的工作流。',
      exact: '完全相同',
      sameStructure: '结构相同',
      skip: '不用导入',
      anyway: '仍要存为新版本',
      clash: (name) => `“${name}”已经存在，请换一个名称或版本。`,
    },
    tabs: { works: '产出', flow: '流程', versions: '版本', params: '参数' },
    actions: {
      generate: '用这个工作流生成',
      export: '导出 JSON',
      copyApi: '复制 API JSON',
      more: '更多',
      rename: '重命名',
      deleteVersion: '删除这个版本',
      deleteAll: '删除整个工作流',
    },
    facts: { base: '基础模型', nodes: '节点', format: '格式', origin: '来源', created: '创建时间', uses: '使用次数', file: '来源文件', fingerprint: '结构指纹' },
    note: { label: '备注', placeholder: '这个版本改了什么、适合用在哪里', edit: '编辑备注', add: '添加备注', save: '保存', cancel: '取消', saved: '备注已更新' },
    rename: { clash: (name) => `已经有叫“${name}”的工作流`, done: '已重命名' },
    feedback: { exported: (file) => `已导出 ${file}`, copied: '已复制 API JSON', defaultSet: (name) => `默认版本改为 ${name}` },
    works: {
      scope: '范围',
      version: '这个版本',
      all: '所有版本',
      outputs: '我的产出',
      refs: '参考资源',
      viewInRefs: (n) => `在参考资源查看 ${n} 张`,
      showAll: (n) => `显示全部 ${n} 张`,
    },
    history: {
      viewing: '查看中',
      view: '查看',
      setDefault: '设为默认',
      initial: '初始版本',
      compare: (version) => `和 ${version} 比较`,
      sameStructure: '结构相同',
      structureChanged: '结构变更',
      added: (n) => `新增 ${n} 个节点`,
      removed: (n) => `移除 ${n} 个节点`,
      changed: (n) => `${n} 项参数`,
      identical: '节点与参数都相同',
      delete: '删除',
    },
    params: {
      sections: { models: '模型', sampling: '采样', latent: 'Latent', control: '条件控制', images: '图片输入与输出' },
      loras: 'LoRA 插槽',
      strength: '模型 / CLIP',
      emptySlot: '空插槽',
      prompts: '提示词',
      positive: '正向',
      negative: '负向',
      latent: 'Latent 尺寸',
      output: '输出尺寸',
    },
    loraChoice: {
      title: '要一起保存的 LoRA',
      hint: '取消勾选的 LoRA 会从工作流移除。角色 LoRA 已预先取消，只保留画风时不会带进别的角色。',
      keep: '保留',
      character: '角色',
      dropped: (n) => `移除 ${n} 个`,
      strip: '移除 LoRA',
      stripHint: '取消勾选要移除的 LoRA，另存为新版本；原版本与已生成的图片不受影响。',
      version: '新版本',
      save: '存为新版本',
      cancel: '取消',
      none: '请取消勾选至少一个要移除的 LoRA',
      clash: '这个版本名称已经存在',
      done: (name) => `已另存 ${name}`,
    },
    confirm: {
      version: (name) => `删除“${name}”？`,
      group: (name, n) => `删除“${name}”的全部 ${n} 个版本？`,
      note: '只会移除保存的工作流，已经生成的图片不受影响。',
      last: '这是最后一个版本，删除后它会从工作流库消失。',
      cancel: '取消',
      delete: '删除',
      deleted: (name) => `已删除 ${name}`,
    },
  },

  en: {
    search: 'Search name, technique, model or notes',
    count: (shown, total) => (shown === total ? `${total} workflows` : `${shown} / ${total} workflows`),
    sortBy: 'Sort',
    sorts: { recent: 'Recent', name: 'Name', shots: 'Most outputs' },
    filters: { technique: 'Technique', base: 'Base model', format: 'Format', origin: 'Source' },
    formats: { canvas: 'Canvas', api: 'API' },
    origins: { import: 'Imported', refs: 'Saved from References' },
    clear: 'Clear filters',
    empty: 'No workflows match',
    emptyHint: 'Loosen the filters or try another keyword',
    versions: (n) => (n === 1 ? '1 version' : `${n} versions`),
    latest: (version) => `Latest ${version}`,
    shots: (n) => (n === 1 ? '1 output' : `${n} outputs`),
    uses: (n) => (n === 1 ? 'Used once' : `Used ${n} times`),
    isDefault: 'Default',
    import: {
      open: 'Import workflow',
      title: 'Import workflow',
      drop: 'Drop a ComfyUI JSON here',
      browse: 'Choose file',
      accepts: 'Canvas JSON (nodes / links) or API JSON (class_type / inputs)',
      samples: 'Sample files',
      reading: 'Comparing nodes and links',
      invalid: 'This is not a ComfyUI workflow JSON',
      another: 'Use another file',
      name: 'Name',
      version: 'Version',
      submit: 'Import',
      submitVersion: 'Save as new version',
      cancel: 'Cancel',
      close: 'Close',
      done: (name) => `Imported: ${name}`,
      titles: { exact: 'An identical workflow already exists', similar: 'A workflow with the same structure exists', fresh: 'Nothing like it in the library' },
      exactNote: (name) => `"${name}" has the same nodes, links and settings as this file. There is no need to import it again.`,
      similarNote: (name) => `Nodes and links match "${name}"; only the model, LoRA or sampling settings differ. Saving it as a new version is recommended.`,
      freshNote: 'It will be saved as a new workflow.',
      exact: 'Identical',
      sameStructure: 'Same structure',
      skip: 'Skip import',
      anyway: 'Save as new version anyway',
      clash: (name) => `"${name}" already exists. Pick another name or version.`,
    },
    tabs: { works: 'Outputs', flow: 'Graph', versions: 'Versions', params: 'Parameters' },
    actions: {
      generate: 'Generate with this workflow',
      export: 'Export JSON',
      copyApi: 'Copy API JSON',
      more: 'More',
      rename: 'Rename',
      deleteVersion: 'Delete this version',
      deleteAll: 'Delete entire workflow',
    },
    facts: { base: 'Base model', nodes: 'Nodes', format: 'Format', origin: 'Source', created: 'Created', uses: 'Uses', file: 'Source file', fingerprint: 'Fingerprint' },
    note: { label: 'Notes', placeholder: 'What changed in this version, and what it is good for', edit: 'Edit notes', add: 'Add notes', save: 'Save', cancel: 'Cancel', saved: 'Notes updated' },
    rename: { clash: (name) => `A workflow named "${name}" already exists`, done: 'Renamed' },
    feedback: { exported: (file) => `Exported ${file}`, copied: 'API JSON copied', defaultSet: (name) => `Default version is now ${name}` },
    works: {
      scope: 'Scope',
      version: 'This version',
      all: 'All versions',
      outputs: 'My outputs',
      refs: 'References',
      viewInRefs: (n) => `View ${n} in References`,
      showAll: (n) => `Show all ${n}`,
    },
    history: {
      viewing: 'Viewing',
      view: 'View',
      setDefault: 'Set as default',
      initial: 'First version',
      compare: (version) => `Compared with ${version}`,
      sameStructure: 'Same structure',
      structureChanged: 'Structure changed',
      added: (n) => (n === 1 ? '1 node added' : `${n} nodes added`),
      removed: (n) => (n === 1 ? '1 node removed' : `${n} nodes removed`),
      changed: (n) => (n === 1 ? '1 parameter' : `${n} parameters`),
      identical: 'Nodes and parameters are identical',
      delete: 'Delete',
    },
    params: {
      sections: { models: 'Models', sampling: 'Sampling', latent: 'Latent', control: 'Conditioning', images: 'Image input & output' },
      loras: 'LoRA slots',
      strength: 'Model / CLIP',
      emptySlot: 'Empty slot',
      prompts: 'Prompts',
      positive: 'Positive',
      negative: 'Negative',
      latent: 'Latent size',
      output: 'Output size',
    },
    loraChoice: {
      title: 'LoRAs to keep',
      hint: 'Unchecked LoRAs are removed from the workflow. Character LoRAs start unchecked so a style-only workflow does not bring another character along.',
      keep: 'Keep',
      character: 'Character',
      dropped: (n) => `${n} removed`,
      strip: 'Remove LoRAs',
      stripHint: 'Uncheck the LoRAs to remove and save the result as a new version. The original version and existing images stay unchanged.',
      version: 'New version',
      save: 'Save as new version',
      cancel: 'Cancel',
      none: 'Uncheck at least one LoRA to remove',
      clash: 'This version name already exists',
      done: (name) => `Saved ${name}`,
    },
    confirm: {
      version: (name) => `Delete "${name}"?`,
      group: (name, n) => `Delete all ${n} versions of "${name}"?`,
      note: 'Only the saved workflow is removed. Images already generated are not affected.',
      last: 'This is the last version; the workflow will disappear from the library.',
      cancel: 'Cancel',
      delete: 'Delete',
      deleted: (name) => `Deleted ${name}`,
    },
  },

  ja: {
    search: '名前・技法・モデル・メモを検索',
    count: (shown, total) => (shown === total ? `${total} 件のワークフロー` : `${shown} / ${total} 件のワークフロー`),
    sortBy: '並び順',
    sorts: { recent: '新しい順', name: '名前', shots: '生成物が多い順' },
    filters: { technique: '技法', base: 'ベースモデル', format: '形式', origin: '入手元' },
    formats: { canvas: 'キャンバス', api: 'API' },
    origins: { import: 'インポート', refs: '参考資料から保存' },
    clear: '絞り込みを解除',
    empty: '条件に合うワークフローがありません',
    emptyHint: '条件をゆるめるか、別のキーワードをお試しください',
    versions: (n) => `${n} バージョン`,
    latest: (version) => `最新 ${version}`,
    shots: (n) => `生成物 ${n} 枚`,
    uses: (n) => `${n} 回使用`,
    isDefault: '既定',
    import: {
      open: 'ワークフローをインポート',
      title: 'ワークフローをインポート',
      drop: 'ComfyUI の JSON をここにドロップ',
      browse: 'ファイルを選択',
      accepts: 'キャンバス JSON（nodes／links）または API JSON（class_type／inputs）',
      samples: 'サンプルファイル',
      reading: 'ノードと接続を照合しています',
      invalid: 'ComfyUI のワークフロー JSON ではありません',
      another: '別のファイルにする',
      name: '名前',
      version: 'バージョン',
      submit: 'インポート',
      submitVersion: '新しいバージョンとして保存',
      cancel: 'キャンセル',
      close: '閉じる',
      done: (name) => `インポートしました：${name}`,
      titles: { exact: 'まったく同じワークフローがあります', similar: '同じ構造のワークフローがあります', fresh: '同じものはまだありません' },
      exactNote: (name) => `「${name}」はノード・接続・設定がこのファイルと同じため、インポートし直す必要はありません。`,
      similarNote: (name) => `ノードと接続は「${name}」と同じで、モデル・LoRA・サンプリング設定だけが異なります。新しいバージョンとして保存するのがおすすめです。`,
      freshNote: '新しいワークフローとして保存されます。',
      exact: '完全一致',
      sameStructure: '同じ構造',
      skip: 'インポートしない',
      anyway: 'それでも新バージョンとして保存',
      clash: (name) => `「${name}」は既に存在します。名前かバージョンを変えてください。`,
    },
    tabs: { works: '生成物', flow: 'フロー', versions: 'バージョン', params: 'パラメータ' },
    actions: {
      generate: 'このワークフローで生成',
      export: 'JSON を書き出す',
      copyApi: 'API JSON をコピー',
      more: 'その他',
      rename: '名前を変更',
      deleteVersion: 'このバージョンを削除',
      deleteAll: 'ワークフローごと削除',
    },
    facts: { base: 'ベースモデル', nodes: 'ノード', format: '形式', origin: '入手元', created: '作成日', uses: '使用回数', file: '元ファイル', fingerprint: '構造フィンガープリント' },
    note: { label: 'メモ', placeholder: 'このバージョンの変更点や向いている用途', edit: 'メモを編集', add: 'メモを追加', save: '保存', cancel: 'キャンセル', saved: 'メモを更新しました' },
    rename: { clash: (name) => `「${name}」という名前は既に使われています`, done: '名前を変更しました' },
    feedback: { exported: (file) => `${file} を書き出しました`, copied: 'API JSON をコピーしました', defaultSet: (name) => `既定のバージョンを ${name} にしました` },
    works: {
      scope: '範囲',
      version: 'このバージョン',
      all: 'すべてのバージョン',
      outputs: '自分の生成物',
      refs: '参考資料',
      viewInRefs: (n) => `参考資料で ${n} 枚を見る`,
      showAll: (n) => `${n} 枚すべて表示`,
    },
    history: {
      viewing: '表示中',
      view: '表示',
      setDefault: '既定にする',
      initial: '最初のバージョン',
      compare: (version) => `${version} との比較`,
      sameStructure: '同じ構造',
      structureChanged: '構造を変更',
      added: (n) => `ノード ${n} 個を追加`,
      removed: (n) => `ノード ${n} 個を削除`,
      changed: (n) => `パラメータ ${n} 件`,
      identical: 'ノードもパラメータも同じ',
      delete: '削除',
    },
    params: {
      sections: { models: 'モデル', sampling: 'サンプリング', latent: 'Latent', control: '条件づけ', images: '画像の入出力' },
      loras: 'LoRA スロット',
      strength: 'モデル / CLIP',
      emptySlot: '空きスロット',
      prompts: 'プロンプト',
      positive: 'ポジティブ',
      negative: 'ネガティブ',
      latent: 'Latent サイズ',
      output: '出力サイズ',
    },
    loraChoice: {
      title: '一緒に保存する LoRA',
      hint: 'チェックを外した LoRA はワークフローから取り除かれます。キャラクター LoRA は最初から外してあり、画風だけを残せます。',
      keep: '残す',
      character: 'キャラ',
      dropped: (n) => `${n} 件を削除`,
      strip: 'LoRA を取り除く',
      stripHint: '取り除く LoRA のチェックを外し、新しいバージョンとして保存します。元のバージョンと生成済みの画像はそのままです。',
      version: '新しいバージョン',
      save: '新しいバージョンとして保存',
      cancel: 'キャンセル',
      none: '取り除く LoRA を 1 つ以上選んでください',
      clash: 'このバージョン名はすでにあります',
      done: (name) => `${name} として保存しました`,
    },
    confirm: {
      version: (name) => `「${name}」を削除しますか？`,
      group: (name, n) => `「${name}」の全 ${n} バージョンを削除しますか？`,
      note: '保存したワークフローだけが削除されます。生成済みの画像には影響しません。',
      last: '最後のバージョンのため、削除するとライブラリから消えます。',
      cancel: 'キャンセル',
      delete: '削除',
      deleted: (name) => `${name} を削除しました`,
    },
  },
})
