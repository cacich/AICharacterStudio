---
category: 03-generation
summary: 用下載的模型生成，LoRA 依家族判斷
keywords: [已下載的模型, 模型家族, checkpoint, LoRA 相容, CLIP 跳過層數]
---

# 已下載的模型與模型家族

放在 `shared_models/checkpoints` 的模型（從參考資源下載的，或自己放進去的 `.safetensors`、`.sft`）會出現在圖片生成的模型清單，可以直接選來做文生圖、圖生圖與局部重繪。這類模型能搭配哪些 LoRA，依模型與 LoRA 的「家族」判斷。Anima、Krea 2、MOSS 三個內建模型的規則不變。

## 入口

- **圖片生成 → 手動配方 → 模型**：三個內建模型下方有「已下載的模型」，每個檔案一顆，下方顯示家族的變體與建議的 CFG。
- **「這次要做什麼」視窗、摘要列、方案卡**：顯示的模型名稱與生成方式會跟著選到的模型。
- **參考資源 → 帶入圖片生成**：原圖的模型已安裝時，直接選用它。
- **LoRA 一覽 → 帶去生成**：LoRA 屬於某個家族、本機又有同家族的已下載模型時，改選那個模型。

## 家族

家族定義在 [model-families.json](../../configs/model-families.json)，前後端讀同一份。LoRA 相容與否看的是架構：SD 1.5、SD 2.x、SDXL、Flux.1、Anima 等。SDXL 另分變體（SDXL、Illustrious、Pony、NoobAI、NoobAI V-pred）：變體之間的 LoRA 可以互用，但提示詞寫法與建議的採樣設定不同。

家族怎麼判斷：

1. **讀檔頭**。只讀 safetensors 開頭的檔頭，不載入權重：依訓練工具寫入的資訊（例如 `ss_base_model_version`）與權重名稱的樣式判斷。結果依路徑、大小與修改時間快取在 `model_family` 表。
2. 檔頭判斷不出來時，才用 Civitai 記錄的基礎模型。
3. 變體依序看 Civitai 的基礎模型、檔名與名稱裡的關鍵字，都沒有就用該家族的預設變體。

**判斷不出來時一律放行**：模型或 LoRA 任一邊的家族未知，就不擋，交給實際執行決定。

## 使用流程

1. 在手動配方選一個已下載的模型。步數、CFG、採樣器、排程、尺寸與 CLIP 跳過層數換成這個家族（變體）的建議值；在同一個家族與變體的模型之間切換時，保留調過的值。
2. 加入 LoRA。挑選視窗可以只看和目前模型相容的 LoRA。這類模型的 LoRA 不必另外登錄，放在 `shared_models/loras` 底下就能用；模型強度與 CLIP 強度都可以調。
3. 生成方式可選文生圖、圖生圖、局部重繪。Krea 2 家族在 CFG 1 時只使用正向提示詞，其他 CFG 值可填一般負向文字。[Krea 2 的負向提示詞](generation.md)
4. 用 AI 協作時，助手會收到這個模型的家族與該家族的提示詞寫法（標籤的順序、品質詞、預設的負向提示詞），並被告知不要沿用別的家族的品質詞或 LoRA 觸發詞。助手不會自己把模型換成已下載的模型。

各家族的建議值與提示詞寫法取自官方模型卡，來源網址記在設定檔的 `source`。

## LoRA 相容的規則

| 目前的模型 | LoRA 能不能用 |
| --- | --- |
| Anima | 和以前相同：後端已登錄的 Anima LoRA |
| Krea 2 | 和以前相同：Krea 2 登錄表裡的 LoRA |
| MOSS | 不支援 LoRA |
| 已下載的模型 | 檔案在 `shared_models/loras` 底下，而且家族和模型的架構相同或其中一邊未知 |

家族不合時，手動配方與方案卡在排入前列出問題並可一鍵停用，訊息會說明 LoRA 與模型各是哪個家族。選用自訂工作流、而流程裡的模型被認成已下載的模型時，家族不合的 LoRA 只提醒不擋下：這種組合以前是照 Anima 的規則處理，不合的 LoRA 只是不生效，圖照樣出。

參考資源的 LoRA 列：本機沒有任何模型能搭配這個 LoRA 的家族時，「已安裝」旁標示「〈家族〉的 LoRA・沒有相容的模型」；有能搭配的模型就不標示。

## 從參考資源帶入

原圖的模型對得上本機的檔案（雜湊完全相符，或已安裝的發布檔）時，帶入會選用那個模型，沿用原圖的採樣設定，LoRA 依它的家族判斷，頂端提示寫「改用已下載的模型」。對不上時和以前一樣改用工作站的模型。

另存的自訂工作流只有一個模型載入節點、而且檔名對得上某個已安裝的檔案時，會被認成那個已下載的模型；認不出來的維持原本的歸類。

## 資料與其他功能的關聯

- 桌面操作 `checkpoints` 列出可用的模型（檔案、顯示名稱、家族、變體、大小、是否有 Civitai 紀錄）；`loras` 操作的每個檔案多了 `family`。下載完成後目錄會自動重新讀取，新模型不必手動重新整理。 手動新增、替換或移除 `shared_models/checkpoints` 內的 `.safetensors`、`.sft` 檔案，會由檔案版本檢查通知更新。
- 從 Civitai 下載時，`desktop_meta(kind=civitaiCheckpoint)` 另記 `base`、`name`、`family`、`variant`；舊紀錄在列出清單時補上。
- 生成任務的 `baseModel` 是 `checkpoint`，另帶 `checkpoint`（`shared_models/checkpoints` 底下的相對路徑）、`family`、`variant`、`clipSkip`。家族以後端從檔案重新判斷的為準，前端送來的只是參考。能力與數值範圍見[模型能力表與生成前檢查](generation-capabilities.md)。
- worker 載入選定的模型後，依序套用 CLIP 跳過層數、LoRA、正負提示詞、採樣與解碼。有 Civitai 雜湊的檔案第一次使用時核對一次，之後依大小與修改時間沿用結果。 命中快取仍會比對目前預期的摘要，檔案在計算期間被改動會中止。[模型載入與校驗](../06-operations/model-memory.md)
- Krea 2 下載檔有些只包含擴散權重。工作站從檔頭辨認 Krea 2，分別檢查文字編碼器和 VAE，缺哪一項就從本機 Krea 2 模型組載入並核對該檔案的 SHA-256。已內嵌的元件沿用模型本身；配套檔還沒安裝時，排入前會列出缺少的檔案。選用自訂工作流時由該工作流決定載入方式。

## 限制與已知問題

- 各家族的實機驗證範圍見[待確認事項](../06-operations/issues.md)。
- Krea 2 以外的家族仍需在模型檔內附帶文字編碼器與 VAE。其他需分開載入元件的模型（例如只有 UNet 的 Flux.1 檔）無法用通用配方生成。
- 只列出 `shared_models/checkpoints` 底下的 `.safetensors` 與 `.sft`。
- 不支援參考圖生成、服裝圖與動作參考，這些仍是 Anima 的功能。
- 所有已下載的模型共用一組設定（步數、尺寸等），不是每個檔案各記一組。

## 程式入口

[model-families.json](../../configs/model-families.json)、[model_families.py](../../backend/model_families.py)、[modelFamilies.ts](../../desktop/ui/src/shared/modelFamilies.ts)、[studio.py](../../backend/studio.py)（`checkpoint_model`、`checkpoint_lora`）、[worker.py](../../backend/worker.py)、[workflow.py](../../scripts/workflow.py)、[desktop_api.py](../../backend/desktop_api.py)、[desktop_assistant.py](../../backend/desktop_assistant.py)、[generationRecipe.ts](../../desktop/ui/src/data/generationRecipe.ts)、[GenManual.vue](../../desktop/ui/src/components/generate/GenManual.vue)、[GenLoraPicker.vue](../../desktop/ui/src/components/generate/GenLoraPicker.vue)、[RefResource.vue](../../desktop/ui/src/components/refs/RefResource.vue)、[checkpointModels.ts](../../desktop/ui/src/i18n/sections/checkpointModels.ts)、[test-checkpoint-models.py](../../scripts/test-checkpoint-models.py)。
