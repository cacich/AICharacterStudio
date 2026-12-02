/**
 * 圖片生成裡「這次怎麼生成」的說明文字（四種語言）：生成方式、圖片是送進生成還是只給助手看、
 * 還不能生成時的提示與一鍵修正。方案卡、手動配方、目前的設定列與設定視窗共用。
 */
import { defineSection } from '../section'
import type { FixId } from '../../data/generateStore'

export interface GenerationRoleText {
  /** 區塊標題 */
  how: string
  mode: string
  /** 送進採樣器的圖 */
  inputs: string
  /** 只給助手觀察的圖 */
  observes: string
  /** 圖片格旁的短標籤 */
  inputTag: string
  observeTag: string
  observeHint: string
  none: string
  required: string
  /** 模型與生成方式合成一個標籤 */
  modelMode: (model: string, mode: string) => string
  slots: { source: string; character: string; outfit: string; pose: string; style: string }
  /** 還不能生成 */
  blocked: string
  /** 設定不會生效的提醒 */
  notice: string
  fixes: Record<FixId, string>
  /** 方案卡上記錄套用過的修正 */
  fixed: (list: string) => string
  /** 把給助手看的圖拿來生成 */
  useAs: string
  asSource: string
  asPose: string
}

export const text = defineSection<GenerationRoleText>({
  'zh-TW': {
    how: '這次怎麼生成',
    mode: '生成方式',
    inputs: '送進生成的圖',
    observes: '只給助手看的圖',
    inputTag: '送進生成',
    observeTag: '給助手看',
    observeHint: '這張圖只給助手觀察，不會送進採樣器',
    none: '沒有',
    required: '必要',
    modelMode: (model, mode) => `${model}・${mode}`,
    slots: { source: '來源圖', character: '角色參考', outfit: '服裝圖', pose: '動作參考', style: '風格參考' },
    blocked: '還不能生成',
    notice: '注意',
    fixes: { 'to-text': '改成文生圖', 'style-as-source': '用參考圖當來源圖', clamp: '調整到範圍內', 'disable-loras': '停用所有 LoRA', 'disable-unusable-loras': '停用不能用的 LoRA', 'remove-input': '移除這張圖' },
    fixed: (list) => `已調整：${list}`,
    useAs: '用這張圖生成',
    asSource: '當來源圖（圖生圖）',
    asPose: '當動作參考',
  },
  'zh-CN': {
    how: '这次怎么生成',
    mode: '生成方式',
    inputs: '送进生成的图',
    observes: '只给助手看的图',
    inputTag: '送进生成',
    observeTag: '给助手看',
    observeHint: '这张图只给助手观察，不会送进采样器',
    none: '没有',
    required: '必要',
    modelMode: (model, mode) => `${model}・${mode}`,
    slots: { source: '来源图', character: '角色参考', outfit: '服装图', pose: '动作参考', style: '风格参考' },
    blocked: '还不能生成',
    notice: '注意',
    fixes: { 'to-text': '改成文生图', 'style-as-source': '用参考图当来源图', clamp: '调整到范围内', 'disable-loras': '停用所有 LoRA', 'disable-unusable-loras': '停用不能用的 LoRA', 'remove-input': '移除这张图' },
    fixed: (list) => `已调整：${list}`,
    useAs: '用这张图生成',
    asSource: '当来源图（图生图）',
    asPose: '当动作参考',
  },
  en: {
    how: 'How this will generate',
    mode: 'Mode',
    inputs: 'Images used for generation',
    observes: 'Images only the assistant sees',
    inputTag: 'Used for generation',
    observeTag: 'Assistant only',
    observeHint: 'The assistant looks at this image; it is not sent to the sampler',
    none: 'None',
    required: 'Required',
    modelMode: (model, mode) => `${model} · ${mode}`,
    slots: { source: 'Source image', character: 'Character reference', outfit: 'Outfit image', pose: 'Pose reference', style: 'Style reference' },
    blocked: 'Not ready to generate',
    notice: 'Note',
    fixes: { 'to-text': 'Switch to text to image', 'style-as-source': 'Use the reference as the source', clamp: 'Fit into range', 'disable-loras': 'Turn off all LoRAs', 'disable-unusable-loras': 'Turn off the unusable LoRAs', 'remove-input': 'Remove this image' },
    fixed: (list) => `Adjusted: ${list}`,
    useAs: 'Generate from this image',
    asSource: 'As the source (image to image)',
    asPose: 'As the pose reference',
  },
  ja: {
    how: '今回の生成方法',
    mode: '生成方式',
    inputs: '生成に使う画像',
    observes: 'アシスタントだけが見る画像',
    inputTag: '生成に使用',
    observeTag: 'アシスタント用',
    observeHint: 'この画像はアシスタントが観察するだけで、サンプラーには送られません',
    none: 'なし',
    required: '必須',
    modelMode: (model, mode) => `${model}・${mode}`,
    slots: { source: '元画像', character: 'キャラクター参照', outfit: '衣装画像', pose: 'ポーズ参照', style: 'スタイル参照' },
    blocked: 'まだ生成できません',
    notice: '注意',
    fixes: { 'to-text': 'テキストから生成に切り替える', 'style-as-source': '参照画像を元画像にする', clamp: '範囲内に調整', 'disable-loras': 'LoRA をすべてオフ', 'disable-unusable-loras': '使えない LoRA をオフ', 'remove-input': 'この画像を外す' },
    fixed: (list) => `調整済み：${list}`,
    useAs: 'この画像から生成',
    asSource: '元画像にする（画像から生成）',
    asPose: 'ポーズ参照にする',
  },
})
