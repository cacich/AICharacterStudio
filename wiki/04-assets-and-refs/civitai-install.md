---
category: 04-assets-and-refs
summary: 從參考圖下載並整理 LoRA
keywords: [參考資源, 安裝狀態, Civitai, API Key, LoRA 一覽]
---

# 從參考圖下載 Civitai LoRA

在參考作品的「配方」點 LoRA 名稱旁的「未安裝」，查看來源、版本及基底。候選檔案具備可核對的 SHA-256 時，按「下載」即可把權重放入工作站並建立資料卡。只有名稱相同而與原圖雜湊不合的候選，只提供來源連結。

## 下載與授權

公開權重可匿名下載。需要授權時，按「開啟 Civitai 設定」即可到金鑰欄位。「🛈 如何取得 API Key」會帶你登入 Civitai、建立個人金鑰並回到工作室儲存。關閉設定後，在原本的 LoRA 按「重試」。帳號須具備該版本的存取權限。[Civitai 帳號設定](https://civitai.com/user/account)

來源查詢與下載會自動使用已儲存的金鑰。重新啟動後仍有效；移除後，工作站會使用服務環境變數 `CIVITAI_API_TOKEN`（如有設定）。授權採用 Bearer 標頭，金鑰由 Windows 加密後保存在專案外。[桌面設定](../02-interfaces/settings.md) · [儲存位置](../01-architecture/storage.md)

## 下載後

下載期間的進度、取消與完成後的自動更新見[下載進度與下載紀錄](download-tasks.md)。

安裝完成後，工作站從模型首頁預設版本的展示圖依序取第一張靜態圖片。首頁版本缺少預覽清單時，改用此次下載版本的清單。原圖放在 `workspace/references/lora-covers/<imageId>.<ext>`，縮圖在 `workspace/references/thumbs/<imageId>.jpg`。相同內容共用圖片紀錄，已指定封面或明確選擇自動封面的 LoRA 保留原設定。展示圖網址在 `image.civitai.com`，Civitai 會把原圖轉址到 `blobs-b2.civitai.com` 等子網域；工作站逐次跟隨轉址（最多 3 次），每一跳都必須是 https 的 `civitai.com` 或其子網域，轉到其他主機就放棄，下載時不帶 Civitai 金鑰。取得圖片失敗時仍完成權重安裝並提示可自行指定封面。[civitai_cover.py](../../backend/civitai_cover.py)

- 工作站核對所選版本、檔案身分、完整 SHA-256 及 safetensors 內容；同名同內容的檔案可以沿用，同名異檔會提示衝突。
- [LoRA 一覽](../05-training/loras.md) 自動整理來源提供的名稱、版本、基底、作者、標籤、觸發詞、介紹與授權資訊。再下載時保留已編輯的資料。來源未提供的欄位可能留白。
- Krea 2 存入 `shared_models/loras/K2/` 並登錄。Anima 存入 LoRA 根目錄，檔案通過工作站的普通 Anima 權重檢查後登錄供生成。其他基底存入 `shared_models/loras/Civitai/<sha256>/`，保留來源標示的基底供收藏。完成提示會說明只供收藏的檔案。
