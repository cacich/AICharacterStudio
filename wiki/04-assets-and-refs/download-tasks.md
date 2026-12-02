---
category: 04-assets-and-refs
summary: 查看、取消模型與 LoRA 的下載進度
keywords: [下載進度, 下載中, 取消下載, 已安裝發布檔, 任務監控]
---

# 下載進度與下載紀錄

從參考資源下載模型或 LoRA 時，下載在背景執行，離開畫面不會中斷。每一筆下載都有自己的紀錄，進度顯示在參考資源的那一列與任務監控，下載完成後安裝狀態會自動更新。

## 入口

- **參考資源 → 作品詳情 → 配方**：模型列與 LoRA 列。下載中的列直接顯示進度條、百分比、已下載／總量、速度、剩餘時間與「取消」，不必展開。來源沒有回報檔案大小時，改成不定長度的進度條。
- **任務監控 → 下載**：有下載紀錄時才出現，位在執行中任務與節點圖之間。每列有類型（模型或 LoRA）、名稱、來源、進度或狀態、失敗原因、「取消」與「開啟參考圖」；右上角「清除已結束」移除所有不在進行中的紀錄。
- **頂列的任務捷徑**：有下載在進行時顯示「下載 N」，按下進任務監控。

## 使用流程

1. 在模型列或 LoRA 列按下載。送出後到收到第一筆進度之前，按鈕顯示「準備下載…」。
2. 下載期間可以離開畫面、切到別的工作區或重新整理，回來仍會看到同一筆進度。
3. 完成後不必手動重新整理：不論停在哪個畫面，目錄都會重新讀取一次，那一列變成「已安裝」。
4. 失敗、被取消或中斷時，列上顯示原因，原本的下載按鈕保留，可以重試。

## 狀態

| 狀態 | 意義 |
| --- | --- |
| 下載中 | 正在接收資料 |
| 已完成 | 檔案已驗證並登錄 |
| 失敗 | 雜湊不符、來源回應錯誤等，附原因；暫存檔已刪除 |
| 已取消 | 使用者按了取消；暫存檔已刪除 |
| 已中斷 | 超過 60 秒沒有更新（服務重新啟動或電腦休眠）。畫面先標示，後端下次整理時改記為失敗 |

同一個檔案已經在下載時，再按一次會被拒絕並提示先等它完成或取消。本機已有同名檔、只需要核對雜湊時不建立下載紀錄；需要 Civitai 金鑰而還沒設定時，只會出現金鑰提示，不留下失敗紀錄。已結束的紀錄保留 7 天，下次開始下載時清掉更舊的。

## 已安裝發布檔

原圖記錄的模型雜湊和 Civitai 目前的發布檔不同時，可以選「下載此發布檔」（見[從參考圖下載模型](reference-model-install.md)）。下載完成後，這個模型不是「已安裝」（那只算雜湊完全相符的檔案），也不再顯示「未安裝」，而是第三種狀態「已安裝發布檔」，提示說明這是同名模型的發布版本、雜湊和原圖記錄的不同；展開後列出檔案位置。

這個功能加入之前就下載好的發布檔沒有記下關聯，把那一列展開一次（會向 Civitai 查詢來源）就會補上，不必重新下載。

## 資料與其他功能的關聯

- 下載紀錄是 `records` 裡 `kind='download'` 的一筆，由執行下載的行程自己寫入，和其他紀錄一樣透過[跨頁資料同步](../06-operations/catalog-sync.md)送到每個開著的分頁。欄位見[資料表、磁碟與命名](../01-architecture/storage.md)。
- 下載不進生成任務的佇列，不會擋住出圖，出圖也不會擋住下載。
- 進度最多每秒寫入一次。另有一條心跳在來源暫停送資料、或下載後還在查詢資料時維持更新時間，避免被誤判成中斷。
- 發布檔的關聯記在 `desktop_meta(kind=civitaiCheckpoint)` 的 `alternateFor`，參考作品的安裝狀態另以 `alternates` 回報這些檔案，`paths` 仍只列雜湊完全相符的。

## 限制與已知問題

- 下載卡住沒有資料進來時，取消要等下一塊資料或讀取逾時（最長約 90 秒）才會生效。
- 中斷的下載不會續傳，重試會從頭開始。
- 下載紀錄不屬於任何角色，只在整體同步時看得到。

## 程式入口

[download_tasks.py](../../backend/download_tasks.py)、[reference_download.py](../../backend/reference_download.py)、[civitai_lora.py](../../backend/civitai_lora.py)、[reference_resources.py](../../backend/reference_resources.py)、[desktop_api.py](../../backend/desktop_api.py)（`cancelDownload`、`clearDownloads`、`downloadsSweep`）、[downloadTasks.ts](../../desktop/ui/src/data/downloadTasks.ts)、[DownloadProgress.vue](../../desktop/ui/src/shared/components/DownloadProgress.vue)、[RefResource.vue](../../desktop/ui/src/components/refs/RefResource.vue)、[JobsView.vue](../../desktop/ui/src/views/JobsView.vue)、[downloads.ts](../../desktop/ui/src/i18n/sections/downloads.ts)、[test-reference-downloads.py](../../scripts/test-reference-downloads.py)。
