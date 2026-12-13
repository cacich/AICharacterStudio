---
category: 06-operations
summary: 模型載入、驗證與記憶體釋放
keywords: [記憶體, 釋放模型, 閒置釋放, RAM, 顯示記憶體]
---

# 模型記憶體

ComfyUI 生成完會把模型留在 RAM 和顯示記憶體裡，下一張不必重新從硬碟載入，所以比較快；不再生成時，這些記憶體要到重開 ComfyUI 或請它釋放才會放掉。這一頁說明怎麼查看用量、立即釋放，以及設定閒置自動釋放。

## 入口

桌面設定（齒輪）→「記憶體」頁籤，只在正式介面顯示。

## 使用流程

1. 「模型記憶體」列出 ComfyUI 行程的佔用量與「實際在 RAM 裡」的量，以及顯示記憶體用量。佔用量是行程向系統要走的總量，含已被 Windows 壓縮或移到分頁檔的部分；ComfyUI 沒有執行時顯示沒有佔用。
2. 「立即釋放」請 ComfyUI 卸下所有模型並清掉節點快取；正在生成時會等那張完成才卸下。按下後約 2.5 秒自動重讀一次用量，「重新整理」可再讀。
3. 「閒置自動釋放」可選不釋放（預設，等同 ComfyUI 原本的行為）、5、15、30 或 60 分鐘。工作站的任務佇列沒有任務排隊或執行超過這段時間，就自動釋放一次；之後再跑任務、模型重新載入，下次閒置會再釋放。

釋放後的下一張要重新從硬碟載入模型，會多等幾秒到幾十秒，視模型大小與硬碟速度而定。以 SDXL 系 checkpoint 實測：ComfyUI 未載入模型時約佔 2.8 GB，載入後約 11 GB（實際在 RAM 約 7 GB，顯示記憶體多約 1.6 GB），釋放後回到約 2.8 GB。未載入模型時的佔用是 Python、PyTorch 與 CUDA 本身。

## 模型載入與校驗

一般生成在既有 GPU 排程鎖內啟動 ComfyUI，同時準備配方並核對模型。服務啟動與模型驗證都完成後才提交工作圖。這不會增加同時執行的 GPU 任務。「只放大不重畫」沿用自己的載入程序。

[生成 worker](../../backend/worker.py) 只重算尚未驗證或大小、修改時間已變的權重，最多兩個檔案同時讀取。重複路徑只算一次，仍須符合這次預期的 SHA-256。檔案在計算中改變或任一雜湊不符，這批新結果都不寫入 `verified_models`。自行放入且沒有預期雜湊的 checkpoint 依原有檔案檢查處理。

任務結束事件會喚醒 worker，以 ComfyUI 的歷史結果確認成敗。若事件先到會短暫重查，事件中斷時維持輪詢。移除工作站歷史可減少目錄載入量與磁碟占用，顯示記憶體仍由模型載入及下列釋放設定管理。[效能測試](desktop-performance.md)

## 資料與其他功能的關聯

設定存在 `desktop_meta(kind=studio, id=modelMemory)` 的 `idleUnloadMinutes`。桌面以 `POST /api/desktop` 的 `modelMemory` 讀用量、`setModelMemory` 存設定、`freeModels` 立即釋放，三者都回傳最新用量與設定。用量取自 ComfyUI 的 `/system_stats` 與 `runtime/comfy-process.json` 記錄的行程（含子行程）。

閒置計時在 Studio（Go）：任務執行迴圈每跑一個任務前後記下時間，背景每 20 秒檢查一次佇列與設定，到時間就呼叫 ComfyUI 的 `POST /free`（`unload_models`、`free_memory`），並在 `runtime/studio.log` 記一行「Released ComfyUI models」。ComfyUI 沒開時視為已處理，不會一直重試。直接在 ComfyUI 網頁送出的生成不經過工作站佇列，不算在閒置計時裡。

「只放大不重畫」在顯示記憶體剩不到 3 GB 時，也會先請 ComfyUI 釋放模型。[只放大不重畫](../03-generation/upscale.md)

## 程式入口

[MemorySettings.vue](../../desktop/ui/src/components/MemorySettings.vue)、[memorySettings.ts](../../desktop/ui/src/i18n/sections/memorySettings.ts)、[model_memory.py](../../backend/model_memory.py)、[model_memory.go](../../backend/model_memory.go)、[desktop_api.py](../../backend/desktop_api.py)。
