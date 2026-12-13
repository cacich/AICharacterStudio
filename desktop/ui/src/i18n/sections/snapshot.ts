/** 建立資料集快照（挑選圖片）的文字 */
import { defineSection } from '../section'

export interface SnapshotText {
  title: string
  note: string
  target: string
  kind: string
  subject: string
  subjectHint: string
  trigger: string
  filter: string
  rating: string
  ratingAny: string
  shown: (shown: number, total: number) => string
  selectShown: (n: number) => string
  clear: string
  selected: string
  prevPage: string
  nextPage: string
  noCaption: string
  asValidation: string
  empty: string
  repeats: string
  repeatsHint: string
  name: string
  nameHint: string
  need: { subject: string; trigger: string; images: string; train: string }
}

export const text = defineSection<SnapshotText>({
  'zh-TW': {
    prevPage: '上一頁', nextPage: '下一頁',
    title: '建立資料集快照',
    note: '已核准的訓練素材都可以選，挑出這次要用的圖',
    target: '訓練對象',
    kind: 'LoRA 類型',
    subject: '名稱',
    subjectHint: '角色或畫風的名稱',
    trigger: 'Trigger Word',
    filter: '篩選可選的圖',
    rating: '評分',
    ratingAny: '不限',
    shown: (shown, total) => (shown === total ? `${total} 張可選` : `顯示 ${shown} / ${total} 張可選`),
    selectShown: (n) => `全選顯示中的 ${n} 張`,
    clear: '清除選取',
    selected: '已選',
    noCaption: '缺 Caption，不能選',
    asValidation: '當驗證集',
    empty: '沒有符合條件的圖',
    repeats: '抽樣次數',
    repeatsHint: '依來源，1 – 100',
    name: '快照名稱',
    nameHint: '留白由系統產生',
    need: {
      subject: '還沒填訓練對象的名稱',
      trigger: '還沒填 Trigger Word',
      images: '還沒選任何圖',
      train: '至少要有一張分到訓練集',
    },
  },
  'zh-CN': {
    prevPage: '上一页', nextPage: '下一页',
    title: '新建数据集快照',
    note: '已核准的训练素材都可以选，挑出这次要用的图',
    target: '训练对象',
    kind: 'LoRA 类型',
    subject: '名称',
    subjectHint: '角色或画风的名称',
    trigger: 'Trigger Word',
    filter: '筛选可选的图',
    rating: '评分',
    ratingAny: '不限',
    shown: (shown, total) => (shown === total ? `${total} 张可选` : `显示 ${shown} / ${total} 张可选`),
    selectShown: (n) => `全选显示中的 ${n} 张`,
    clear: '清除选择',
    selected: '已选',
    noCaption: '缺 Caption，不能选',
    asValidation: '作为验证集',
    empty: '没有符合条件的图',
    repeats: '采样次数',
    repeatsHint: '按来源，1 – 100',
    name: '快照名称',
    nameHint: '留空由系统生成',
    need: {
      subject: '还没填训练对象的名称',
      trigger: '还没填 Trigger Word',
      images: '还没选任何图',
      train: '至少要有一张分到训练集',
    },
  },
  en: {
    prevPage: 'Previous page', nextPage: 'Next page',
    title: 'New dataset snapshot',
    note: 'Any approved training asset can be picked. Choose the images for this run.',
    target: 'Training target',
    kind: 'LoRA type',
    subject: 'Name',
    subjectHint: 'Character or style name',
    trigger: 'Trigger word',
    filter: 'Filter selectable images',
    rating: 'Rating',
    ratingAny: 'Any',
    shown: (shown, total) => (shown === total ? `${total} selectable` : `${shown} / ${total} selectable`),
    selectShown: (n) => `Select the ${n} shown`,
    clear: 'Clear selection',
    selected: 'Selected',
    noCaption: 'No caption, cannot be selected',
    asValidation: 'Use for validation',
    empty: 'No images match',
    repeats: 'Repeats',
    repeatsHint: 'Per source, 1 – 100',
    name: 'Snapshot name',
    nameHint: 'Leave empty to auto-generate',
    need: {
      subject: 'Target name is empty',
      trigger: 'Trigger word is empty',
      images: 'No images selected',
      train: 'At least one image must be in the training set',
    },
  },
  ja: {
    prevPage: '前のページ', nextPage: '次のページ',
    title: 'データセットスナップショットを作成',
    note: '承認済みの学習素材はすべて選べます。今回使う画像を選んでください。',
    target: '学習対象',
    kind: 'LoRA の種類',
    subject: '名前',
    subjectHint: 'キャラクターや画風の名前',
    trigger: 'Trigger Word',
    filter: '選べる画像を絞り込む',
    rating: '評価',
    ratingAny: '指定なし',
    shown: (shown, total) => (shown === total ? `選択可能 ${total} 枚` : `選択可能 ${total} 枚中 ${shown} 枚を表示`),
    selectShown: (n) => `表示中の ${n} 枚をすべて選択`,
    clear: '選択を解除',
    selected: '選択済み',
    noCaption: 'Caption がないため選べません',
    asValidation: '検証用にする',
    empty: '条件に合う画像がありません',
    repeats: 'サンプリング回数',
    repeatsHint: '出典ごと、1 – 100',
    name: 'スナップショット名',
    nameHint: '空欄の場合は自動生成',
    need: {
      subject: '学習対象の名前が未入力です',
      trigger: 'Trigger Word が未入力です',
      images: '画像が選ばれていません',
      train: '学習セットに少なくとも 1 枚必要です',
    },
  },
})
