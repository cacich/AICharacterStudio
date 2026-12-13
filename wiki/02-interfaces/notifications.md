---
category: 02-interfaces
summary: 背景任務完成時跳出通知
keywords: [完成通知, Windows 通知, 右下角通知, 通知設定, 背景任務]
---

# 任務完成通知

生成、訓練、標註任務，以及 AI 比對、AI 填寫、生成對話的助手回覆在背景完成時，桌面版右下角會跳出通知，幾秒後淡出；Windows 版另外從系統通知區跳出 Windows 通知。各類通知都可在設定面板關閉。

## 入口

自動觸發，不需要開哪一頁。開關在右上齒輪 →「通知」頁籤的「完成通知」。

## 使用流程

1. 任務從排隊或執行中變成完成或失敗時，右下角跳出通知，例如「圖片生成完成／<角色> · 3 項任務」。同一次更新內完成的任務，依類型、結果與角色合併成一則。失敗的通知用警示色。
2. 通知停留約 6 秒後淡出，滑鼠停在上面時暫停計時；按 × 立即關閉，點內容前往相關頁面：生成完成到我的產出，訓練完成到 LoRA 一覽，標註完成到訓練素材，失敗到任務監控，AI 比對到該角色檔案，助手回覆到圖片生成。最多同時顯示 4 則。
3. AI 類通知：
   - 試產對照的「請 AI 比對」完成或失敗時通知，內容包含角色、輪次與相似度；離開分頁也會跳。
   - AI 填寫完成或失敗時通知；視窗正在前景時不跳應用程式內通知（結果已在視窗裡）。
   - 圖片生成對話的助手回覆完成時通知；正在看著該對話時不跳應用程式內通知。
4. 設定面板「完成通知」：
   - 「應用程式內通知」：右下角通知的總開關。
   - 「Windows 通知」：系統通知的總開關；底下「只在工作室不在前景時跳出 Windows 通知」預設勾選，工作室最小化或切到其他程式時才跳。
   - 「通知的任務」：圖片生成、LoRA 訓練、自動標註、AI 回覆與比對，可個別關閉。

## 資料與其他功能的關聯

- 任務完成的判斷讀桌面任務清單（正式模式由 [catalog.ts](../../desktop/ui/src/data/catalog.ts) 每 8 秒及收到事件時更新）。之前看到在排隊或執行中、後來變成完成或失敗的任務才通知；開啟工作室之後才建立、在兩次更新之間就跑完的任務也會通知。取消或停止的任務不通知，開啟前就已結束的任務不通知。 工作進度改變時沿用已結束的任務清單，只有執行中任務、排隊名單或歷史狀態變化才重查通知。刪除歷史後會清掉相應的通知去重紀錄。
- Windows 通知由頁面以 `chrome.webview.postMessage('notify:' + JSON)` 交給 [Windows 外殼](../../desktop/host/Program.cs)，內容為 `keys`、`title`、`body`、`error`、`backgroundOnly`。多個分頁都會偵測到同一件事，外殼依 `keys`（例如 `job:<jobId>`）去重，只跳一次。第一次通知時會在系統匣建立工作室圖示，點通知或圖示會把視窗帶到前景。
- 設定存在 `localStorage` 的 `character-studio-ui:settings`（`notify` 欄位），多個分頁共用並即時同步。

## 限制與已知問題

- 一般瀏覽器開啟 `/desktop/` 時沒有 Windows 通知，只有應用程式內通知。
- Windows 的「勿擾」或專注模式開啟時，系統可能不顯示通知。
- 重新整理頁面時進行中的 AI 比對仍會在後端完成，但這次不會跳通知；回到試產對照分頁可看到結果。

## 程式入口

[taskNotify.ts](../../desktop/ui/src/data/taskNotify.ts)、[TaskToasts.vue](../../desktop/ui/src/components/TaskToasts.vue)、[notify.ts](../../desktop/ui/src/i18n/sections/notify.ts)、[SettingsPanel.vue](../../desktop/ui/src/components/SettingsPanel.vue)、[useSettings.ts](../../desktop/ui/src/composables/useSettings.ts)、[characterTest.ts](../../desktop/ui/src/data/characterTest.ts)、[CharacterAutofill.vue](../../desktop/ui/src/components/characters/CharacterAutofill.vue)、[Program.cs](../../desktop/host/Program.cs)。
