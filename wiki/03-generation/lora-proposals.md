---
category: 03-generation
summary: 確認對話建議的權重、強度與理由
keywords: [LoRA, 方案卡, 建議強度, 權重]
---

# 對話中的 LoRA 建議與確認

讓使用者在調整後的助手回覆看到建議的權重檔、強度、原因及預期效果，並決定這一版配方要採用哪些設定。

## 入口

桌面圖片生成 `/desktop/#/generate` → AI 協作。可從新對話、進行中的對話或生成輪的調整回饋提出需求。

## 使用流程

1. 在對話中寫出想加入的 LoRA 名稱或希望加強的效果。助手會收到當前模型可選檔名、預設強度與允許範圍。
2. 回覆的「LoRA 調整建議」逐項列出檔名、理由與建議強度；已有的項目會顯示原值，Krea 另外顯示 CLIP 強度。
3. 在方案卡按「確認套用 LoRA」，或按「略過建議」保留原組合。這兩個按鈕作用於該次整組建議。再從回覆卡送出生成。

## 資料與其他功能的關聯

`POST /api/desktop` 的 `assistant` 接收 `context.availableLoras`，在討論 LoRA 或助手查詢時提供相容檔案清單，回傳 `loraSuggestions`。清單中登錄了觸發詞的項目會帶上 `trigger`。建議裡不在相容清單、重複、強度超出範圍或沒寫原因的項目只會被略過，方案卡會註明略過了幾項，其餘照常提出；按下確認時若清單裡的檔案已被移除或不再相容，整組建議不套用並請重新要求。前端比對已安裝且有設定或登錄的檔案及允許的強度，將提案與確認狀態存在 `desktop_meta` 的 `sessions`。確認後，同名檔更新現有設定，新增檔會進入該模型的配方清單及下一次生成請求。來源見 [LoRA 一覽](../05-training/loras.md)。

## 限制與已知問題

確認操作寫入該方案，生成依該版已確認的權重排程。專用換角流程沿用既定 LoRA。匯入工作流缺少載入槽時，worker 依任務已啟用的清單補接額外權重。方案卡會傳遞角色自動加入及助手新增權重的擴充標記；只有權重清單的舊方案和歷史任務也適用。[工作流管理](workflows.md)說明節點和接線條件。

## 程式入口

[助手回覆](../../backend/desktop_assistant.py)、[對話](../../desktop/ui/src/data/generateStore.ts)、[配方與 LoRA 對照](../../desktop/ui/src/data/generationRecipe.ts)、[回覆卡](../../desktop/ui/src/components/generate/GenProposal.vue)、[執行工作流](../../backend/desktop_workflow.py)。生成時的資料交接見[跨功能流程](../01-architecture/flows.md)。
