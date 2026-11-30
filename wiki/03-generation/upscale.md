---
category: 03-generation
summary: 用放大模型放大圖片，不重畫內容
keywords: [放大, 超解析, AnimeSharp, 不重畫, 解析度]
---

# 只放大不重畫

用放大模型把圖片放大 2 倍或 4 倍。不經過擴散採樣，所以畫風、構圖與角色細節都不會改變，適合放大 Krea 2 或外部精修後的圖。

## 入口

桌面共用檢視器底部的「放大 ×2」「放大 ×4」。我的產出、挑片、訓練素材、試產對照、角色作品、任務紀錄與生成結果的大圖都有這兩個按鈕；對話附件不屬於角色，不提供。

## 使用流程

1. 開啟大圖，按「放大 ×2」或「放大 ×4」。底部顯示「已排入放大」，任務進入一般生成佇列，可在任務監控查看進度。
2. 完成後，放大的圖出現在來源圖所屬角色的「我的產出」，模型欄顯示「放大（不重畫）」，工作流顯示「放大 ×N」。
3. 放大結果和其他產出一樣，可以挑片、加入訓練素材或當作局部重繪的來源圖。

## 資料與其他功能的關聯

- 桌面送 `POST /api/desktop` 的 `upscale`（`id`、`scale`），後端建立 `task=generate`、`baseModel=upscale`、`mode=upscale` 的任務，`reference` 指向來源圖。只接受角色的圖片紀錄（`records(kind=image)`）。
- 排程時由 [studio.py](../../backend/studio.py) 的 `upscale_request` 驗證倍率、來源圖與輸出尺寸，並把放大後的寬高寫進任務參數。
- [worker.py](../../backend/worker.py) 的 `upscale` 核對模型 SHA-256 後，**不送 ComfyUI**，直接在 worker 程序用 spandrel 載入放大模型，以 512 像素、重疊 32 像素的分塊在 GPU 上放大，重疊處用線性漸變權重合成，避免接縫；模型支援時用半精度。ComfyUI 的放大節點在動態顯存載入下每塊要一分鐘以上，直接執行一塊約一秒。顯存剩不到 3 GB 時先請 ComfyUI 卸載模型。
- 模型原生是 4 倍；選 2 倍時用 lanczos 縮回一半。成品檔名是來源檔名加 `-x2`／`-x4`，`origin` 為模型名稱。`recipe.json` 記錄放大模型、倍率、分塊設定與來源圖。
- 放大模型登記在 [upscale-models.json](../../configs/upscale-models.json)，檔案放在 `shared_models/upscale_models/`。[paths.yaml](../../configs/paths.yaml) 也登記了 `upscale_models`，在 ComfyUI 介面手動使用時讀得到。目前內建 4x-AnimeSharp（授權 CC BY-NC-SA 4.0，不可商用）。

## 限制與已知問題

- 放大後超過 50 MP（約 7071 × 7071）會被拒絕，和訓練素材匯入的上限相同。例如 3840 × 2160 只能放大 2 倍。
- 832 × 1216 放大 2 倍約 5 秒（RTX 4070 SUPER）。放大期間占用生成佇列。
- 需要 CUDA 顯示卡。缺少模型檔時任務失敗並提示下載網址。
- 放大不會修正畫面內容；要修細節請用[局部重繪](manual-recipe.md)或[交給 Gemini](gemini-handoff.md)。

## 程式入口

[OutputViewer.vue](../../desktop/ui/src/components/OutputViewer.vue)、[desktop_api.py](../../backend/desktop_api.py)（`upscale`）、[studio.py](../../backend/studio.py)、[worker.py](../../backend/worker.py)、[upscale-models.json](../../configs/upscale-models.json)、[check-desktop.py](../../scripts/check-desktop.py)。
