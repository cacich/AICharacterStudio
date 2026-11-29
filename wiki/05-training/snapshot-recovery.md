---
category: 05-training
summary: 診斷並清理中斷的資料集快照
keywords: [快照中斷, 診斷, 清理, 失敗階段]
---

# 中斷快照診斷與清理

找出已在磁碟寫入、但未完成登錄的資料集版本，讓使用者逐筆檢視與回收。

## 入口

桌面 `/desktop/#/lora/train` 的快照建立器左欄、一般網頁 `/#/datasets` 的建立區下方。有中斷項目時才顯示。桌面列出各角色，網頁只列目前角色。

## 使用流程

1. 開啟建立器或資料集頁。建立快照發生錯誤時，畫面會再次檢查。
2. 檢視版本名或 ID、相對路徑、已寫入組數，以及可取得的失敗階段、圖片與錯誤訊息。
3. 按該筆「清除此中斷快照」。後端再次檢查版本與路徑，刪除該目錄，畫面重新查詢。

## 資料與其他功能的關聯

`POST /api/desktop` 的 `snapshotDiagnostics` 與 `cleanSnapshot` 對照 `records` 及 `workspace/characters/<characterId>/datasets/<snapshotId>/`。建立中的診斷存在版本目錄的 `.build.json`，`.builder` 記錄建置程序與建立時間。程序仍在建置時，診斷略過該版本，清理版本及刪除其所屬角色都會被拒絕。程序意外結束後可清理殘留目錄。清理只處理中斷版本的副本，來源素材和已登錄版本各自保存。

## 限制與已知問題

程序突然終止時可能只有最後記下的階段。既有目錄缺少診斷檔時，可確認位置與已寫入數量，無法還原當時的錯誤原因。尚未建立版本目錄的輸入驗證錯誤，直接在表單回報。

## 程式入口

[兩套介面共用的診斷元件](../../desktop/ui/src/components/lora/SnapshotRecovery.vue)、[快照建立](../../backend/studio.py)、[診斷及清理](../../backend/desktop_api.py)。前後步驟見[資料集快照](datasets.md)與[跨功能流程](../01-architecture/flows.md)。

已開的診斷面板會重讀清理後的結果，並透過目錄版本發現外部變更。
