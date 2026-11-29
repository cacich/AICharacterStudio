---
category: 03-generation
summary: 在相同採樣條件下比較版本成效
keywords: [版本比較, 評估, 比較矩陣, seed]
---

# 版本比較與評估

以相同採樣條件比較不同模型版本、提示情境及強度，並保存人工評估。

## 入口

一般網頁側欄 `/#/compare`。桌面 LoRA 詳情另有單一檔案的[效果預覽](../05-training/loras.md)。

## 使用流程

1. 選角色已訓練的模型版本、情境、逗號分隔的強度與是否搭配 AniFrame v1.1。
2. 送出比較矩陣。前端以 seed 42、512 × 512、30 steps、CFG 4.5、er_sde／simple 建立生成任務，結果按情境及版本排列，點選格中圖片放大。
3. 填版本評估、已知問題、建議強度，儲存到角色。

## 資料與其他功能的關聯

`frontend/src/workspace.ts` 組合 `enqueue` 請求並從輸出對應矩陣；`POST /api/evaluation` 保存模型版本 ID 與評語至 `records(kind=evaluation)`。生成與歷史共用同一批 `job/image`。

## 限制與已知問題

格子要等對應任務產圖才會顯示內容；變更情境、強度與選定版本會改變任務數量。

## 程式入口

[CompareView.vue](../../frontend/src/views/CompareView.vue)、[workspace.ts](../../frontend/src/workspace.ts)、[studio.py](../../backend/studio.py)。
