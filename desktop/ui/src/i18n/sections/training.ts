/**
 * 訓練素材新增功能的文字（四種語言）：角色切換、移動素材、拖放匯入。
 * 來源、狀態、匯入欄位這些既有的字仍從全站語言檔取。
 */
import { defineSection } from '../section'

export interface TrainingText {
  picker: {
    all: (n: number) => string
    search: string
    recent: string
    none: string
    images: (n: number) => string
    current: string
  }
  selectAll: { on: string; off: string }
  move: {
    open: string
    title: (n: number) => string
    character: string
    source: string
    keepSource: string
    note: string
    generated: (n: number) => string
    triggerNote: string
    confirm: string
    cancel: string
    done: (n: number, name: string) => string
    nothing: string
    /** 我的產出：把整批生成產出移到其他角色 */
    outputsOpen: string
    outputsNote: (n: number) => string
  }
  /** 批次補齊 caption：已有 WD14 建議的直接填入，其餘送出 WD14 標註，完成後自動填入 */
  caption: {
    fillAll: (n: number) => string
    fillHint: string
    adopt: (n: number) => string
    adoptHint: string
    adopted: (n: number) => string
    queued: (n: number) => string
    nothing: string
  }
  importer: {
    title: string
    hint: string
    character: string
    files: (n: number) => string
    add: string
    remove: string
    empty: string
    confirm: (n: number) => string
    cancel: string
    working: (done: number, total: number) => string
    dropHere: (name: string) => string
    dropHint: string
    skipped: (n: number) => string
    target: string
  }
}

export const text = defineSection<TrainingText>({
  'zh-TW': {
    picker: {
      all: (n) => `全部角色 ${n}`,
      search: '搜尋角色、作品或 Trigger',
      recent: '最近使用',
      none: '沒有符合的角色',
      images: (n) => `${n} 張`,
      current: '目前',
    },
    selectAll: { on: '全選', off: '取消全選' },
    move: {
      open: '移動',
      title: (n) => `移動 ${n} 張素材`,
      character: '移到角色',
      source: '來源分類',
      keepSource: '維持原分類',
      note: '圖片檔會一併搬到該角色的資料夾，審核狀態、評分與 Caption 都保留；資料集勾選會清除，需要時再重新加入。',
      generated: (n) => `其中 ${n} 張是生成產出，請先從產出整理加入素材後再移動，這次會略過。`,
      triggerNote: 'Caption 裡原角色的 Trigger Word 會換成新角色的。',
      confirm: '移動',
      cancel: '取消',
      done: (n, name) => `已把 ${n} 張移到 ${name}`,
      nothing: '沒有可以移動的圖片',
      outputsOpen: '移到其他角色',
      outputsNote: (n) => `同一批生成的 ${n} 張會一起移動。生成參數、配方、挑片狀態與收藏都保留；已加入訓練素材的副本留在原角色。`,
    },
    caption: {
      fillAll: (n) => `補齊 caption（${n} 張）`,
      fillHint: '缺 caption 的圖：已有 WD14 建議的直接填入，其餘送出 WD14 標註，完成後自動填入。已有 caption 的不會被覆蓋。',
      adopt: (n) => `填入建議 ${n}`,
      adoptHint: '把 WD14 建議填進勾選圖中空白的 caption',
      adopted: (n) => `已填入 ${n} 張的 caption`,
      queued: (n) => `已送出 ${n} 張 WD14 標註，完成後自動填入空白的 caption`,
      nothing: '沒有需要補齊的圖',
    },
    importer: {
      title: '匯入訓練素材',
      hint: '確認要歸到哪個角色與來源，再匯入。可以繼續拖入、貼上或選擇更多圖片。',
      character: '歸檔到角色',
      files: (n) => `待匯入 ${n} 張`,
      add: '加入圖片',
      remove: '移除',
      empty: '把圖片拖到這裡、按 Ctrl+V 貼上，或按「加入圖片」',
      confirm: (n) => `匯入 ${n} 張`,
      cancel: '取消',
      working: (done, total) => `匯入中 ${done} / ${total}`,
      dropHere: (name) => `放開以匯入到「${name}」`,
      dropHint: '放開後可以再選擇角色與來源',
      skipped: (n) => `略過 ${n} 個不支援的檔案`,
      target: '存放位置',
    },
  },
  'zh-CN': {
    picker: {
      all: (n) => `全部角色 ${n}`,
      search: '搜索角色、作品或 Trigger',
      recent: '最近使用',
      none: '没有符合的角色',
      images: (n) => `${n} 张`,
      current: '当前',
    },
    selectAll: { on: '全选', off: '取消全选' },
    move: {
      open: '移动',
      title: (n) => `移动 ${n} 张素材`,
      character: '移到角色',
      source: '来源分类',
      keepSource: '保持原分类',
      note: '图片文件会一并移到该角色的文件夹，审核状态、评分与 Caption 都保留；数据集勾选会清除，需要时再重新加入。',
      generated: (n) => `其中 ${n} 张是生成产出，请先从产出整理加入素材后再移动，这次会跳过。`,
      triggerNote: 'Caption 里原角色的 Trigger Word 会换成新角色的。',
      confirm: '移动',
      cancel: '取消',
      done: (n, name) => `已把 ${n} 张移到 ${name}`,
      nothing: '没有可以移动的图片',
      outputsOpen: '移到其他角色',
      outputsNote: (n) => `同一批生成的 ${n} 张会一起移动。生成参数、配方、挑片状态与收藏都保留；已加入训练素材的副本留在原角色。`,
    },
    caption: {
      fillAll: (n) => `补齐 caption（${n} 张）`,
      fillHint: '缺 caption 的图：已有 WD14 建议的直接填入，其余送出 WD14 标注，完成后自动填入。已有 caption 的不会被覆盖。',
      adopt: (n) => `填入建议 ${n}`,
      adoptHint: '把 WD14 建议填进勾选图中空白的 caption',
      adopted: (n) => `已填入 ${n} 张的 caption`,
      queued: (n) => `已送出 ${n} 张 WD14 标注，完成后自动填入空白的 caption`,
      nothing: '没有需要补齐的图',
    },
    importer: {
      title: '导入训练素材',
      hint: '确认要归到哪个角色与来源，再导入。可以继续拖入、粘贴或选择更多图片。',
      character: '归档到角色',
      files: (n) => `待导入 ${n} 张`,
      add: '加入图片',
      remove: '移除',
      empty: '把图片拖到这里、按 Ctrl+V 粘贴，或点“加入图片”',
      confirm: (n) => `导入 ${n} 张`,
      cancel: '取消',
      working: (done, total) => `导入中 ${done} / ${total}`,
      dropHere: (name) => `松开以导入到“${name}”`,
      dropHint: '松开后可以再选择角色与来源',
      skipped: (n) => `跳过 ${n} 个不支持的文件`,
      target: '存放位置',
    },
  },
  en: {
    picker: {
      all: (n) => `All characters ${n}`,
      search: 'Search character, title or trigger',
      recent: 'Recent',
      none: 'No matching characters',
      images: (n) => `${n} images`,
      current: 'Current',
    },
    selectAll: { on: 'Select all', off: 'Deselect all' },
    move: {
      open: 'Move',
      title: (n) => `Move ${n} images`,
      character: 'Move to character',
      source: 'Source',
      keepSource: 'Keep current source',
      note: 'The files move to that character’s folder. Review status, ratings and captions are kept; dataset picks are cleared.',
      generated: (n) => `${n} of them are generated outputs. Add them to training assets from Outputs first; they are skipped this time.`,
      triggerNote: 'The old character’s trigger word in captions is replaced with the new one.',
      confirm: 'Move',
      cancel: 'Cancel',
      done: (n, name) => `Moved ${n} images to ${name}`,
      nothing: 'Nothing to move',
      outputsOpen: 'Move to another character',
      outputsNote: (n) => `All ${n} image(s) from this generation move together. Settings, recipe, cull state and favorites are kept; copies already added to training assets stay with the original character.`,
    },
    caption: {
      fillAll: (n) => `Fill captions (${n})`,
      fillHint: 'For images without a caption: use existing WD14 suggestions now, and run WD14 for the rest, filling their captions when it finishes. Existing captions are kept.',
      adopt: (n) => `Use suggestions ${n}`,
      adoptHint: 'Copy WD14 suggestions into the empty captions of the selected images',
      adopted: (n) => `Filled ${n} caption(s)`,
      queued: (n) => `Queued WD14 for ${n} image(s); empty captions are filled when it finishes`,
      nothing: 'No images need captions',
    },
    importer: {
      title: 'Import training images',
      hint: 'Choose the character and source, then import. You can keep dropping, pasting or picking more images.',
      character: 'File under character',
      files: (n) => `${n} to import`,
      add: 'Add images',
      remove: 'Remove',
      empty: 'Drop images here, paste with Ctrl+V, or use “Add images”',
      confirm: (n) => `Import ${n}`,
      cancel: 'Cancel',
      working: (done, total) => `Importing ${done} / ${total}`,
      dropHere: (name) => `Drop to import into “${name}”`,
      dropHint: 'You can change the character and source next',
      skipped: (n) => `Skipped ${n} unsupported files`,
      target: 'Saved to',
    },
  },
  ja: {
    picker: {
      all: (n) => `全キャラクター ${n}`,
      search: 'キャラクター・作品・トリガーで検索',
      recent: '最近使用',
      none: '該当するキャラクターがありません',
      images: (n) => `${n} 枚`,
      current: '現在',
    },
    selectAll: { on: 'すべて選択', off: '選択を解除' },
    move: {
      open: '移動',
      title: (n) => `${n} 枚の素材を移動`,
      character: '移動先キャラクター',
      source: 'ソース分類',
      keepSource: '分類はそのまま',
      note: '画像ファイルも移動先キャラクターのフォルダーへ移ります。審査状態・評価・キャプションは保持し、データセットの選択は解除されます。',
      generated: (n) => `うち ${n} 枚は生成結果です。先に生成物整理から素材に追加してください。今回はスキップします。`,
      triggerNote: 'キャプション内の元キャラクターのトリガーワードは新しいものに置き換えます。',
      confirm: '移動',
      cancel: 'キャンセル',
      done: (n, name) => `${n} 枚を ${name} に移動しました`,
      nothing: '移動できる画像がありません',
      outputsOpen: '別のキャラクターに移動',
      outputsNote: (n) => `同じ生成の ${n} 枚がまとめて移動します。生成パラメータ・レシピ・選別状態・お気に入りは保持され、学習素材に追加済みのコピーは元のキャラクターに残ります。`,
    },
    caption: {
      fillAll: (n) => `キャプションを補完（${n} 枚）`,
      fillHint: 'キャプションのない画像：WD14 の提案があるものはそのまま入力し、残りは WD14 タグ付けを送信して完了後に自動入力します。既存のキャプションは上書きしません。',
      adopt: (n) => `提案を入力 ${n}`,
      adoptHint: '選択した画像の空のキャプションに WD14 の提案を入力',
      adopted: (n) => `${n} 枚のキャプションを入力しました`,
      queued: (n) => `${n} 枚の WD14 タグ付けを送信しました。完了後に空のキャプションへ自動入力します`,
      nothing: '補完が必要な画像はありません',
    },
    importer: {
      title: '学習素材を取り込む',
      hint: 'キャラクターとソースを確認してから取り込みます。ドロップ・貼り付け・選択で追加もできます。',
      character: '保存先キャラクター',
      files: (n) => `取り込み待ち ${n} 枚`,
      add: '画像を追加',
      remove: '削除',
      empty: 'ここに画像をドロップ、Ctrl+V で貼り付け、または「画像を追加」',
      confirm: (n) => `${n} 枚を取り込む`,
      cancel: 'キャンセル',
      working: (done, total) => `取り込み中 ${done} / ${total}`,
      dropHere: (name) => `ドロップして「${name}」に取り込む`,
      dropHint: 'このあとキャラクターとソースを選べます',
      skipped: (n) => `未対応のファイル ${n} 件をスキップしました`,
      target: '保存先',
    },
  },
})
