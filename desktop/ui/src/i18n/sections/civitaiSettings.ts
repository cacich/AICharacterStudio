import { defineSection } from '../section'

export const text = defineSection({
  'zh-TW': {
    guide: '如何取得 API Key', none: '尚未設定', saved: '已儲存於本機', environment: '使用環境變數',
    hint: '參考圖的模型與 LoRA 來源查詢與下載會自動使用這組金鑰。', save: '儲存', replace: '更新金鑰', clear: '移除金鑰',
    account: '開啟 Civitai 帳號設定', back: '上一步', next: '下一步', done: '返回設定',
    steps: [
      ['登入 Civitai', '開啟帳號設定，登入你平常用來下載模型的帳號。'],
      ['建立個人金鑰', '在帳號設定中找到 API Keys，選擇新增金鑰。可命名為 AI Character Studio，建立後複製金鑰。'],
      ['回到工作室儲存', '把金鑰貼進 Civitai API Key 欄位並按「儲存」。回到參考圖後即可重試下載。'],
    ],
  },
  'zh-CN': {
    guide: '如何获取 API Key', none: '尚未设置', saved: '已保存在本机', environment: '使用环境变量',
    hint: '参考图的模型与 LoRA 来源查询和下载会自动使用这组密钥。', save: '保存', replace: '更新密钥', clear: '移除密钥',
    account: '打开 Civitai 账号设置', back: '上一步', next: '下一步', done: '返回设置',
    steps: [
      ['登录 Civitai', '打开账号设置，登录平时用于下载模型的账号。'],
      ['创建个人密钥', '在账号设置中找到 API Keys，选择新增密钥。可命名为 AI Character Studio，创建后复制密钥。'],
      ['回到工作室保存', '将密钥粘贴到 Civitai API Key 栏并点击“保存”。回到参考图后即可重试下载。'],
    ],
  },
  en: {
    guide: 'How to get an API key', none: 'No key set', saved: 'Saved on this PC', environment: 'Using environment variable',
    hint: 'Reference model and LoRA lookups and downloads use this key automatically.', save: 'Save', replace: 'Update key', clear: 'Remove key',
    account: 'Open Civitai account settings', back: 'Back', next: 'Next', done: 'Return to settings',
    steps: [
      ['Sign in to Civitai', 'Open account settings and sign in with the account you use to download models.'],
      ['Create a personal key', 'Find API Keys in account settings and add a key. You can name it AI Character Studio. Copy the generated key.'],
      ['Save it in the studio', 'Paste the key into the Civitai API Key field and select Save. Return to the reference image to retry your download.'],
    ],
  },
  ja: {
    guide: 'API キーの取得方法', none: '未設定', saved: 'この PC に保存済み', environment: '環境変数を使用中',
    hint: '参照画像のモデルと LoRA の配布元検索とダウンロードにこのキーを自動で使用します。', save: '保存', replace: 'キーを更新', clear: 'キーを削除',
    account: 'Civitai のアカウント設定を開く', back: '前へ', next: '次へ', done: '設定に戻る',
    steps: [
      ['Civitai にログイン', 'アカウント設定を開き、モデルのダウンロードに使うアカウントでログインしてください。'],
      ['個人キーを作成', 'アカウント設定の API Keys でキーを追加します。AI Character Studio などの名前を付け、作成されたキーをコピーしてください。'],
      ['スタジオで保存', 'Civitai API Key 欄に貼り付けて「保存」を選びます。参照画像に戻ってダウンロードを再試行できます。'],
    ],
  },
})
