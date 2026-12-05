/**
 * 生成任務的問題說明（四種語言）。問題代碼來自 shared/generationCheck.ts，後端有同一套代碼與自己的繁體中文訊息。
 */
import { computed } from 'vue'
import { defineSection } from '../section'
import type { Issue } from '../../shared/generationCheck'
import { generationModelLabel, type ModelKey } from '../../shared/generationModels'
import { text as checkpointText } from './checkpointModels'

type Mode = 'text' | 'reference' | 'img2img' | 'inpaint'

export interface GenerationIssueText {
  modes: Record<Mode, string>
  /** 圖片的稱呼：來源圖、角色參考圖、服裝圖、動作參考圖 */
  inputs: { source: string; character: string; reference: string; outfit: string; pose: string }
  fields: Record<string, string>
  /** 清單的分隔符號 */
  separator: string
  modelUnknown: string
  sourceWorkflowMissing: string
  modeUnsupported: (model: string, mode: string, modes: string) => string
  promptEmpty: string
  /** 缺少必要的圖；mode 是 reference、img2img 或 inpaint */
  inputMissing: Record<'reference' | 'img2img' | 'inpaint', string>
  inputTextOnly: (model: string) => string
  poseUnsupported: string
  inputUnsupported: (mode: string, input: string) => string
  workflowInputsShort: (have: number, need: number) => string
  loraUnsupported: (model: string) => string
  /** 啟用的 LoRA 屬於別的基礎模型；names、bases 已經用分隔符號接好 */
  loraIncompatible: (names: string, bases: string, model: string) => string
  loraMissing: (names: string, model: string) => string
  /** 把名稱括起來 */
  quote: (name: string) => string
  outOfRange: (field: string, min: number, max: number) => string
  loraOutOfRange: (name: string, field: string, min: number, max: number) => string
  refinementIgnored: (model: string) => string
  negativeIgnored: (model: string) => string
}

export const text = defineSection<GenerationIssueText>({
  'zh-TW': {
    modes: { text: '文生圖', reference: '參考圖生成', img2img: '圖生圖', inpaint: '局部重繪' },
    inputs: { source: '來源圖', character: '角色參考圖', reference: '來源圖', outfit: '服裝圖', pose: '動作參考圖' },
    fields: {
      steps: '步數', cfg: 'CFG', width: '寬度', height: '高度', batch: '每批張數', guidance: '參考引導強度',
      reference_strength: '參考強度', denoise: '重繪幅度', poseDenoise: '動作重繪幅度',
      'lora.strength': 'LoRA 強度', 'lora.clipStrength': 'LoRA 的 CLIP 強度',
      negativeStrength: '負向強度',
      'refinement.width': '第二階段寬度', 'refinement.height': '第二階段高度',
      'refinement.steps': '第二階段步數', 'refinement.denoise': '第二階段重繪幅度',
    },
    separator: '、',
    modelUnknown: '未知的生成模型。',
    sourceWorkflowMissing: '找不到原圖對應的工作流。請先將原圖的工作流存入工作流庫，或自行選擇這次要用的配方。',
    modeUnsupported: (model, mode, modes) => `${model} 不支援「${mode}」，可用的生成方式：${modes}。`,
    promptEmpty: '請填寫正向提示詞。',
    inputMissing: {
      img2img: '圖生圖需要來源圖，目前沒有放。請選一張來源圖，或把生成方式改成文生圖。',
      inpaint: '局部重繪需要來源圖，目前沒有放。請選一張來源圖並繪製遮罩。',
      reference: '參考圖生成需要角色參考圖，目前沒有放。請在手動配方選一張角色參考圖，或把生成方式改成文生圖。',
    },
    inputTextOnly: (model) => `${model} 目前只支援純文字生成，服裝和姿勢請用文字描述。`,
    poseUnsupported: '動作參考只能用在文生圖或參考圖生成。',
    inputUnsupported: (mode, input) => `${mode}不會用到${input}，請移除或改用參考圖生成。`,
    workflowInputsShort: (have, need) => `這個工作流只有 ${have} 個圖片輸入節點（LoadImage），這次生成要送 ${need} 張圖。請改用內建配方，或選用有足夠圖片節點的工作流。`,
    loraUnsupported: (model) => `${model} 不支援 LoRA，請停用所有 LoRA。`,
    loraIncompatible: (names, bases, model) => `${names}是 ${bases} 的 LoRA，${model} 無法載入。請停用，或改用同一種模型的 LoRA。`,
    loraMissing: (names, model) => `${names}不在 ${model} 已安裝的 LoRA 清單裡。請先安裝，或停用它。`,
    quote: (name) => `「${name}」`,
    outOfRange: (field, min, max) => `${field}超出範圍 ${min}–${max}。`,
    loraOutOfRange: (name, field, min, max) => `「${name}」的${field}超出範圍 ${min}–${max}。`,
    refinementIgnored: (model) => `${model} 沒有第二階段精修，這項設定不會生效。`,
    negativeIgnored: (model) => `${model} 沒有開啟第二階段時，負向提示詞不會生效。`,
  },
  'zh-CN': {
    modes: { text: '文生图', reference: '参考图生成', img2img: '图生图', inpaint: '局部重绘' },
    inputs: { source: '来源图', character: '角色参考图', reference: '来源图', outfit: '服装图', pose: '动作参考图' },
    fields: {
      steps: '步数', cfg: 'CFG', width: '宽度', height: '高度', batch: '每批张数', guidance: '参考引导强度',
      reference_strength: '参考强度', denoise: '重绘幅度', poseDenoise: '动作重绘幅度',
      'lora.strength': 'LoRA 强度', 'lora.clipStrength': 'LoRA 的 CLIP 强度',
      negativeStrength: '负向强度',
      'refinement.width': '第二阶段宽度', 'refinement.height': '第二阶段高度',
      'refinement.steps': '第二阶段步数', 'refinement.denoise': '第二阶段重绘幅度',
    },
    separator: '、',
    modelUnknown: '未知的生成模型。',
    sourceWorkflowMissing: '找不到原图对应的工作流。请先将原图的工作流存入工作流库，或自行选择这次要用的配方。',
    modeUnsupported: (model, mode, modes) => `${model} 不支持“${mode}”，可用的生成方式：${modes}。`,
    promptEmpty: '请填写正向提示词。',
    inputMissing: {
      img2img: '图生图需要来源图，目前没有放。请选一张来源图，或把生成方式改成文生图。',
      inpaint: '局部重绘需要来源图，目前没有放。请选一张来源图并绘制遮罩。',
      reference: '参考图生成需要角色参考图，目前没有放。请在手动配方选一张角色参考图，或把生成方式改成文生图。',
    },
    inputTextOnly: (model) => `${model} 目前只支持纯文字生成，服装和姿势请用文字描述。`,
    poseUnsupported: '动作参考只能用在文生图或参考图生成。',
    inputUnsupported: (mode, input) => `${mode}不会用到${input}，请移除或改用参考图生成。`,
    workflowInputsShort: (have, need) => `这个工作流只有 ${have} 个图片输入节点（LoadImage），这次生成要送 ${need} 张图。请改用内置配方，或选用有足够图片节点的工作流。`,
    loraUnsupported: (model) => `${model} 不支持 LoRA，请停用所有 LoRA。`,
    loraIncompatible: (names, bases, model) => `${names}是 ${bases} 的 LoRA，${model} 无法加载。请停用，或改用同一种模型的 LoRA。`,
    loraMissing: (names, model) => `${names}不在 ${model} 已安装的 LoRA 列表里。请先安装，或停用它。`,
    quote: (name) => `“${name}”`,
    outOfRange: (field, min, max) => `${field}超出范围 ${min}–${max}。`,
    loraOutOfRange: (name, field, min, max) => `“${name}”的${field}超出范围 ${min}–${max}。`,
    refinementIgnored: (model) => `${model} 没有第二阶段精修，这项设置不会生效。`,
    negativeIgnored: (model) => `${model} 没有开启第二阶段时，负向提示词不会生效。`,
  },
  en: {
    modes: { text: 'Text to image', reference: 'Reference image', img2img: 'Image to image', inpaint: 'Inpaint' },
    inputs: { source: 'source image', character: 'character reference', reference: 'source image', outfit: 'outfit image', pose: 'pose reference' },
    fields: {
      steps: 'Steps', cfg: 'CFG', width: 'Width', height: 'Height', batch: 'Batch size', guidance: 'Reference guidance',
      reference_strength: 'Reference strength', denoise: 'Denoise', poseDenoise: 'Pose denoise',
      'lora.strength': 'LoRA strength', 'lora.clipStrength': 'LoRA CLIP strength',
      negativeStrength: 'Negative strength',
      'refinement.width': 'Second-stage width', 'refinement.height': 'Second-stage height',
      'refinement.steps': 'Second-stage steps', 'refinement.denoise': 'Second-stage denoise',
    },
    separator: ', ',
    modelUnknown: 'Unknown generation model.',
    sourceWorkflowMissing: 'The source workflow is unavailable. Save it to the workflow library or choose a recipe for this edit.',
    modeUnsupported: (model, mode, modes) => `${model} does not support “${mode}”. Available modes: ${modes}.`,
    promptEmpty: 'Enter a positive prompt.',
    inputMissing: {
      img2img: 'Image to image needs a source image and none is set. Pick one, or switch to text to image.',
      inpaint: 'Inpaint needs a source image and none is set. Pick one and draw the mask.',
      reference: 'Reference image mode needs a character reference and none is set. Pick one in the manual recipe, or switch to text to image.',
    },
    inputTextOnly: (model) => `${model} only supports text to image for now. Describe outfits and poses in the prompt.`,
    poseUnsupported: 'A pose reference only works with text to image or reference image mode.',
    inputUnsupported: (mode, input) => `${mode} does not use the ${input}. Remove it or switch to reference image mode.`,
    workflowInputsShort: (have, need) => `This workflow has ${have} image input node(s) (LoadImage) and this request sends ${need} image(s). Use the built-in recipe, or a workflow with enough image nodes.`,
    loraUnsupported: (model) => `${model} does not support LoRAs. Turn off every LoRA.`,
    loraIncompatible: (names, bases, model) => `${names} was made for ${bases}, so ${model} can't load it. Turn it off, or use a LoRA made for this model.`,
    loraMissing: (names, model) => `${names} isn't among the LoRAs installed for ${model}. Install it first, or turn it off.`,
    quote: (name) => `"${name}"`,
    outOfRange: (field, min, max) => `${field} is outside ${min}–${max}.`,
    loraOutOfRange: (name, field, min, max) => `${field} of “${name}” is outside ${min}–${max}.`,
    refinementIgnored: (model) => `${model} has no second-stage refinement, so this setting has no effect.`,
    negativeIgnored: (model) => `${model} ignores the negative prompt unless the second stage is on.`,
  },
  ja: {
    modes: { text: 'テキストから生成', reference: '参照画像で生成', img2img: '画像から生成', inpaint: '部分描き直し' },
    inputs: { source: '元画像', character: 'キャラクター参照画像', reference: '元画像', outfit: '衣装画像', pose: 'ポーズ参照画像' },
    fields: {
      steps: 'ステップ数', cfg: 'CFG', width: '幅', height: '高さ', batch: 'バッチ枚数', guidance: '参照ガイダンス',
      reference_strength: '参照の強さ', denoise: '描き直しの強さ', poseDenoise: 'ポーズの描き直しの強さ',
      'lora.strength': 'LoRA の強さ', 'lora.clipStrength': 'LoRA の CLIP 強度',
      negativeStrength: 'ネガティブの強さ',
      'refinement.width': '第 2 段階の幅', 'refinement.height': '第 2 段階の高さ',
      'refinement.steps': '第 2 段階のステップ数', 'refinement.denoise': '第 2 段階の描き直しの強さ',
    },
    separator: '、',
    modelUnknown: '不明な生成モデルです。',
    sourceWorkflowMissing: '元画像のワークフローが見つかりません。ライブラリに保存するか、今回使うレシピを選んでください。',
    modeUnsupported: (model, mode, modes) => `${model} は「${mode}」に対応していません。使える生成方式：${modes}。`,
    promptEmpty: 'ポジティブプロンプトを入力してください。',
    inputMissing: {
      img2img: '画像から生成するには元画像が必要ですが、まだ設定されていません。元画像を選ぶか、テキストから生成に切り替えてください。',
      inpaint: '部分描き直しには元画像が必要ですが、まだ設定されていません。元画像を選び、マスクを描いてください。',
      reference: '参照画像で生成するにはキャラクター参照画像が必要ですが、まだ設定されていません。手動レシピで選ぶか、テキストから生成に切り替えてください。',
    },
    inputTextOnly: (model) => `${model} は今のところテキストからの生成のみです。衣装やポーズは文章で説明してください。`,
    poseUnsupported: 'ポーズ参照はテキストから生成、または参照画像で生成のときだけ使えます。',
    inputUnsupported: (mode, input) => `${mode}では${input}を使いません。外すか、参照画像で生成に切り替えてください。`,
    workflowInputsShort: (have, need) => `このワークフローの画像入力ノード（LoadImage）は ${have} 個ですが、今回は ${need} 枚の画像を送ります。内蔵レシピを使うか、画像ノードが足りるワークフローを選んでください。`,
    loraUnsupported: (model) => `${model} は LoRA に対応していません。LoRA をすべてオフにしてください。`,
    loraIncompatible: (names, bases, model) => `${names}は ${bases} 用の LoRA のため、${model} では読み込めません。オフにするか、同じモデル用の LoRA を使ってください。`,
    loraMissing: (names, model) => `${names}は ${model} にインストール済みの LoRA にありません。インストールするか、オフにしてください。`,
    quote: (name) => `「${name}」`,
    outOfRange: (field, min, max) => `${field}が範囲 ${min}–${max} を超えています。`,
    loraOutOfRange: (name, field, min, max) => `「${name}」の${field}が範囲 ${min}–${max} を超えています。`,
    refinementIgnored: (model) => `${model} には第 2 段階の仕上げがないため、この設定は反映されません。`,
    negativeIgnored: (model) => `${model} は第 2 段階がオフのとき、ネガティブプロンプトを使いません。`,
  },
})

/** 把一筆問題轉成目前語言的說明 */
export const issueText = computed(() => {
  const t = text.value
  const label = (key: unknown) => generationModelLabel(key as ModelKey)
  const mode = (key: unknown) => t.modes[key as Mode] ?? String(key)
  return (issue: Issue): string => {
    const p = issue.params
    switch (issue.code) {
      case 'model-unknown':
        return t.modelUnknown
      case 'source-workflow-missing':
        return t.sourceWorkflowMissing
      case 'mode-unsupported':
        return t.modeUnsupported(label(p.model), mode(p.mode), (p.modes as string[]).map(mode).join(t.separator))
      case 'prompt-empty':
        return t.promptEmpty
      case 'input-missing':
        return t.inputMissing[p.mode as 'reference' | 'img2img' | 'inpaint']
      case 'input-unsupported':
        if (p.textOnly) return t.inputTextOnly(label(p.model))
        if (p.input === 'pose') return t.poseUnsupported
        return t.inputUnsupported(mode(p.mode), t.inputs[p.input as 'outfit'])
      case 'workflow-inputs-short':
        return t.workflowInputsShort(p.have as number, p.need as number)
      case 'lora-unsupported':
        return t.loraUnsupported(label(p.model))
      case 'lora-incompatible':
        return t.loraIncompatible((p.names as string[]).map(t.quote).join(t.separator), (p.bases as string[]).join(t.separator), label(p.model))
      case 'lora-missing':
        return t.loraMissing((p.names as string[]).map(t.quote).join(t.separator), label(p.model))
      case 'out-of-range': {
        // CLIP 跳過層數只有已下載的模型有，名稱在 checkpointModels
        const field = t.fields[p.field as string] ?? (p.field === 'clipSkip' ? checkpointText.value.clipSkip : String(p.field))
        return p.name ? t.loraOutOfRange(String(p.name), field, p.min as number, p.max as number) : t.outOfRange(field, p.min as number, p.max as number)
      }
      case 'refinement-ignored':
        return t.refinementIgnored(label(p.model))
      case 'negative-ignored':
        return t.negativeIgnored(label(p.model))
    }
  }
})
