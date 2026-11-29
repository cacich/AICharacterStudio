/**
 * LoRA「編輯資料」從來源網址自動填入（四種語言）。
 */
import { defineSection } from '../section'

export interface LoraSourceText {
  fill: string
  filling: string
  hint: string
  done: (site: string, n: number) => string
  nothing: string
  unknownBase: (base: string) => string
  license: { commercial: string; noCommercial: string; derivatives: string; noDerivatives: string; noCredit: string; credit: string }
}

export const text = defineSection<LoraSourceText>({
  'zh-TW': {
    fill: '從網址填入',
    filling: '讀取中…',
    hint: '貼上 Civitai 或 Hugging Face 的模型網址，會自動填入名稱、作者、授權、類型、基底模型、觸發詞與標籤',
    done: (site, n) => `已從 ${site} 填入 ${n} 個欄位，確認後按「儲存」`,
    nothing: '這個網址沒有可以填入的資訊',
    unknownBase: (base) => `來源標示的基底模型是「${base}」，不在可選清單中，請自行確認`,
    license: { commercial: '可商用', noCommercial: '禁止商用', derivatives: '可衍生', noDerivatives: '禁止衍生', noCredit: '免署名', credit: '需署名' },
  },
  'zh-CN': {
    fill: '从网址填入',
    filling: '读取中…',
    hint: '粘贴 Civitai 或 Hugging Face 的模型网址，会自动填入名称、作者、授权、类型、基底模型、触发词与标签',
    done: (site, n) => `已从 ${site} 填入 ${n} 个字段，确认后按「保存」`,
    nothing: '这个网址没有可以填入的信息',
    unknownBase: (base) => `来源标示的基底模型是「${base}」，不在可选列表中，请自行确认`,
    license: { commercial: '可商用', noCommercial: '禁止商用', derivatives: '可衍生', noDerivatives: '禁止衍生', noCredit: '免署名', credit: '需署名' },
  },
  en: {
    fill: 'Fill from URL',
    filling: 'Reading…',
    hint: 'Paste a Civitai or Hugging Face model URL to fill in the name, author, license, type, base model, trigger words and tags',
    done: (site, n) => `Filled ${n} field${n === 1 ? '' : 's'} from ${site}. Check them, then press Save`,
    nothing: 'Nothing to fill from this URL',
    unknownBase: (base) => `The source lists the base model as “${base}”, which is not in the list. Please check it yourself`,
    license: { commercial: 'Commercial OK', noCommercial: 'No commercial use', derivatives: 'Derivatives OK', noDerivatives: 'No derivatives', noCredit: 'No credit needed', credit: 'Credit required' },
  },
  ja: {
    fill: 'URL から入力',
    filling: '読み込み中…',
    hint: 'Civitai または Hugging Face のモデル URL を貼ると、名前・作者・ライセンス・種類・ベースモデル・トリガーワード・タグを自動入力します',
    done: (site, n) => `${site} から ${n} 項目を入力しました。確認して「保存」を押してください`,
    nothing: 'この URL から入力できる情報はありません',
    unknownBase: (base) => `配布元のベースモデルは「${base}」で、選択肢にありません。ご自身で確認してください`,
    license: { commercial: '商用可', noCommercial: '商用不可', derivatives: '派生可', noDerivatives: '派生不可', noCredit: 'クレジット不要', credit: 'クレジット必要' },
  },
})
