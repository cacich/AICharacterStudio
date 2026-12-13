---
category: 03-generation
summary: 管理工作流匯入、版本與生成接線
keywords: [工作流, ComfyUI, 版本, LoRA載入節點, 移除LoRA]
---

# 工作流管理

匯入 ComfyUI 工作圖、管理版本，從圖的結構與作品找到可使用的配方。

## 入口

`/desktop/#/workflows` → 工作流卡 → `/desktop/#/workflows/<groupId>`。

## 使用流程

1. 選 JSON 匯入，或在參考作品詳情選另存工作流。`inspectFlow` 解析 canvas/API 圖並辨識節點、技術與圖結構指紋，並算出圖片輸入節點（`LoadImage`）的數量。選用這個工作流生成時，要送的圖比圖片節點多就會在排入前被擋下並說明，見[模型能力表與生成前檢查](generation-capabilities.md)。一個工作流都沒有時，工作流庫顯示「還沒有工作流」與「匯入工作流」；篩選後沒有結果時有「清除篩選」。
2. 填名稱、版本並儲存。從參考作品另存時，表單下方列出圖中的 LoRA，取消勾選的會從存下的工作流移除；LoRA 一覽分類為「角色」的權重預設不勾選，只保留畫風。詳情可看產出、流程、版本、參數、編輯備註、指定預設或匯出 JSON。
3. 在「產出」分頁點圖可檢視，選同工作流的參考作品可跳參考庫。按「用這個工作流生成」帶入生成配方。這兩個入口以 `travel()` 跳轉，圖片生成或參考資源的返回鈕顯示「回到〈工作流名稱〉」，按下回到這個工作流詳情。

已存的版本不就地修改，因為方案卡與任務以檔案雜湊對照版本。要拿掉某個 LoRA 時，在詳情的「參數」分頁按 LoRA 插槽旁的「移除 LoRA」，取消勾選要移除的權重、確認新版本名稱後「存成新版本」。原版本與已生成的圖片不受影響，畫面切到新版本。

移除時，`LoraLoader`／`LoraLoaderModelOnly` 節點會被跳過：讀它模型與 CLIP 輸出的節點改接它的輸入，再刪掉該節點（API 與 canvas 格式都支援）。rgthree Power Lora Loader 的列改為關閉，rgthree Lora Loader Stack 的列名稱改為 `None`，LoRA Manager 清單的項目改為停用，LoRA Studio（canvas 格式）的清單項目改為停用。名稱只出現在圖片中繼資料、不在節點圖裡的 LoRA 本來就不會存入，不影響儲存。

工作流配方可從連至正向或負向條件的 `K2EditorialBuilder` 節點讀取已組好的提示詞。從圖片查看配方時也可使用 PNG 內嵌的文字紀錄，詳見[參考資源](../04-assets-and-refs/references.md)。

重建公開作品的 LoRA 配方時，先核對作品使用的權重版本，再從連到採樣器的載入節點讀取已啟用的模型強度及 CLIP 強度。若只有提示詞中的 `<lora:名稱:強度>`，只能確認該行公開的一個強度值。可在版本備註記下來源作品連結、原底模，以及本機採用的 CLIP 強度、取樣器、排程器與尺寸。從版本詳情按「用這個工作流生成」時，這些備註可用來核對與原作的差異。

工作流卡片封面、詳情的「產出」與參考作品牆用縮圖，詳情主視覺用顯示版（長寬不超過 3840 × 2160 的 JPEG：產出圖讀 `/files/<imageId>?field=display`，參考作品讀 `/api/artworks/display`），點圖開啟的檢視器才讀原圖。原圖多是 4K PNG，先前每格都讀原圖，產出多的工作流打開詳情時要解碼數十張、合計約 2 秒，畫面會停住。指標移到卡片上或鍵盤聚焦時，桌面版會先解碼主視覺；點開時最多再等 250 毫秒讓解碼完成，才開始封面放大轉場。[轉場與動態效果](../02-interfaces/motion.md)

桌面刪除版本或整組工作流時，確認框預設聚焦「取消」。Esc 或點擊框外可回到目前版本，按下刪除則在確認框收起後執行一次。[桌面彈窗退場](../02-interfaces/motion.md)

## 資料與其他功能的關聯

`inspectFlow` 與 `flowList` 的 `imageSlots` 是既有圖片節點數。`canEncodeSource` 表示沒有圖片節點時，能從 `SaveImage` 回溯到一個以標準空 latent 起始的 `KSampler` 和一組解碼 VAE 接線。圖生圖在該次任務接入 `LoadImage → VAEEncode`，沿用原 VAE、採樣器與後續流程，保留工作流庫原檔。

桌面以 `POST /api/desktop` 的 `inspectFlow` 解析、`workflowSave` 儲存（可附 `dropLoras`）、`workflowStripLoras` 移除 LoRA 另存新版本、`workflowEdit` 編輯版本。儲存時寫 `workspace/workflows/<id>.json` 與全域 `workflow` 列。後端另保留寫入 `workspace/characters/<id>/workflows/` 的 `POST /api/workflow`，目前沒有介面呼叫。生成排程保存版本 ID 與檔案 SHA-256，執行時再檢查並綁定實際參數。

## 限制與已知問題

執行匯入的工作流時，worker 先用原有的標準 LoRA 載入節點，再為配方裡超過槽數的權重補接節點。角色或助手標記的額外權重優先放在補接段；沒有標記的配方依清單順序分配。CLIP 強度為零時補接模型專用節點，其他強度需要模型及文字編碼器接線。共用同一來源的採樣階段重用補接節點。這些接線只用於該次任務，匯入的 JSON 保留原樣。無法補接時會列出檔名、啟用數、原有槽數與缺少的節點或接線。

Krea 2 在 CFG 1 時只使用正向提示詞，沿用工作流本來的條件接線。詳見[Krea 2 的負向提示詞](generation.md)。

[desktop_workflow.py](../../backend/desktop_workflow.py) 的 `strip_guidance()` 依[停用清單](../../configs/disabled-guidance.json)移除 API 圖與畫布中的 NAG 節點，將下游接回原模型，移除只供這些節點使用的 `CLIPTextEncode`，保留共用編碼。無法接回或有循環的模型連線會報錯。

新匯入或另存的版本在寫入前完成清理。舊版本的預覽、助手讀取、匯出 JSON、複製 API 與生成使用清理後的副本，原檔與 SHA-256 保留供歷史任務核對。

載入節點沒有可接回的模型輸入，或 LoRA 寫在其他自訂節點的 `lora_name` 欄位時，移除會被拒絕並指出節點編號，需在 ComfyUI 調整後重新匯入。工作流內嵌的正負提示詞不會隨 LoRA 一起移除；選用該工作流時，配方的提示詞會先填入這些文字，若原圖是為特定角色所做，請在對話或手動配方中改寫。

同名同版本的桌面匯入會被拒絕。成功存入目錄只表示可辨識此圖；生成時仍須有節點與檔案。刪除版本或整組會移除版本紀錄、備註與對應 JSON，並從工作流選單移除。使用該版本的排隊中或執行中任務會擋下整次刪除。完成的任務與圖片保有自己的歷史資料。若 JSON 被占用，清理佇列會再試。

## 程式入口

[WorkflowsView.vue](../../desktop/ui/src/views/WorkflowsView.vue)、[WflDetail.vue](../../desktop/ui/src/components/workflows/WflDetail.vue)、[WflLibrary.vue](../../desktop/ui/src/components/workflows/WflLibrary.vue)、[EmptyState.vue](../../desktop/ui/src/shared/components/EmptyState.vue)、[WflLoraChoice.vue](../../desktop/ui/src/components/workflows/WflLoraChoice.vue)、[workflowLoras.ts](../../desktop/ui/src/data/workflowLoras.ts)、[workflowsStore.ts](../../desktop/ui/src/data/workflowsStore.ts)、[desktop_api.py](../../backend/desktop_api.py)、[desktop_workflow.py](../../backend/desktop_workflow.py)、[workflow_loras.py](../../backend/workflow_loras.py)、[studio.py](../../backend/studio.py)。

可編輯配方以版本 ID 跟隨工作流改名。其他分頁的匯入、刪除或切換預設會更新版本列表，新增任務後重新計算使用次數。
