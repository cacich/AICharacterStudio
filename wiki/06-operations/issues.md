---
category: 06-operations
summary: 查已知限制與仍待確認的行為
keywords: [已知問題, 待確認, 限制, 量測]
---

# 已知問題與待確認事項

## 目錄與生成效能的量測範圍

目錄同步已支援逐筆更新。初次讀取、游標過期或角色切換仍需載入對應範圍。可用隔離的 10,000 筆目錄測試比較回應大小、單筆異動耗時及外部寫入到畫面更新的延遲。前景視窗的心跳約每兩秒一次，背景瀏覽器可能延後排程。[跨頁同步](catalog-sync.md) · [重跑量測](operations.md)

實機出圖耗時受模型、步數、解析度、GPU 佇列及權重快取影響。附有從 HTTP 排程到取得可解碼成品的測試，供比較同一台工作站的結果。

## 交給 Gemini 的剪貼簿在 Windows 版是否可寫入

「交給 Gemini」用瀏覽器剪貼簿 API 複製 PNG 與提示詞。在開發用的預覽瀏覽器裡寫入被拒，已改為下載圖片、選取提示詞的退路；Windows 版的 WebView2 是否允許直接寫入，需要在 app 內實際按一次「複製」並貼到 Gemini 確認。若不允許，可考慮由桌面外殼提供原生剪貼簿。[交給 Gemini 精修](../03-generation/gemini-handoff.md)

## 生成成品沒有縮圖

上傳的角色圖與參考作品會建立最大 400 × 400 的縮圖，生成任務的成品目前沒有。工作流卡片、詳情主視覺與作品牆都直接載入原圖，4K PNG 第一次顯示約需 70 毫秒解碼。工作流詳情已改為點開前先解碼，以避免轉場掉格；作品很多時，作品牆仍會一次解碼多張原圖。需要決定是否在生成完成時建立較大尺寸的預覽圖，以及刪除、搬移時一併清理。[工作流管理](../03-generation/workflows.md) · [資料表與儲存](../01-architecture/storage.md)

## LoRA Manager 節點的移除結果

存工作流時移除 LoRA，對 LoRA Manager 節點是把 `loras` 清單中的項目設為停用，節點的文字欄位維持原樣。目前沒有實際的 LoRA Manager 工作流可驗證該節點執行時是否改依文字欄位重新載入權重。需要一份含 LoRA Manager 節點的參考作品，另存後在 ComfyUI 載入，確認被移除的權重沒有生效。[工作流管理](../03-generation/workflows.md)

工作流與快照的清理條件、參考索引更新及助手提案確認，分別見[工作流](../03-generation/workflows.md)、[資料集快照](../05-training/datasets.md)、[參考資源](../04-assets-and-refs/references.md)與[AI 協作助手](../03-generation/assistants.md)。
