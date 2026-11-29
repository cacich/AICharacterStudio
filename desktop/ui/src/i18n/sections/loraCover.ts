/**
 * LoRA 封面（四種語言）：從效果圖指定、上傳或改回自動。
 */
import { defineSection } from '../section'

export interface LoraCoverText {
  set: string
  current: string
  upload: string
  auto: string
  hint: string
  done: string
  reset: string
}

export const text = defineSection<LoraCoverText>({
  'zh-TW': {
    set: '設為封面',
    current: '封面',
    upload: '上傳封面圖',
    auto: '改回自動封面',
    hint: '從下方效果圖點「設為封面」，或上傳一張圖。指定後生成新圖也不會換掉。',
    done: '已設為封面',
    reset: '已改回自動封面（第一張效果圖）',
  },
  'zh-CN': {
    set: '设为封面',
    current: '封面',
    upload: '上传封面图',
    auto: '改回自动封面',
    hint: '从下方效果图点「设为封面」，或上传一张图。指定后生成新图也不会换掉。',
    done: '已设为封面',
    reset: '已改回自动封面（第一张效果图）',
  },
  en: {
    set: 'Set as cover',
    current: 'Cover',
    upload: 'Upload cover',
    auto: 'Use automatic cover',
    hint: 'Pick “Set as cover” on a sample below, or upload an image. A chosen cover stays even when new images are generated.',
    done: 'Cover set',
    reset: 'Back to the automatic cover (first sample)',
  },
  ja: {
    set: 'カバーに設定',
    current: 'カバー',
    upload: 'カバー画像をアップロード',
    auto: '自動カバーに戻す',
    hint: '下のサンプルで「カバーに設定」を選ぶか、画像をアップロードします。指定したカバーは新しい画像を生成しても変わりません。',
    done: 'カバーに設定しました',
    reset: '自動カバー（最初のサンプル）に戻しました',
  },
})
