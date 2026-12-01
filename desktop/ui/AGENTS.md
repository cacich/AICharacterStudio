# 桌面前端工作規則

新增或修改模態彈窗時，先看[轉場與動態效果](../../wiki/02-interfaces/motion.md)。刪除、放棄變更等確認操作直接使用 [ConfirmationDialog.vue](src/components/ConfirmationDialog.vue)。自訂內容使用原生 `<dialog>` 與 `showModal()`，比照[背景選圖](src/components/BackgroundLibraryPicker.vue)。

所有能結束彈窗的入口（按鈕、Esc、支援的框外點擊、成功套用或儲存）都交給 [closeDialog(dialog, done)](src/composables/motion.ts)。元件用 `@cancel.prevent` 接住原生取消事件，在 `done` 中交回結果或通知父層卸載。不要直接呼叫原生 `dialog.close()`、先切掉 `v-if`、自訂關閉動畫或用計時器猜退場時間。共用效果需要調整時，修改共用函式。

由 Esc 觸發的確認（按 Esc 離開、有未送出的內容先問）不必另外處理：`ConfirmationDialog` 會等那一下按鍵處理完才開啟。頁面層的 Esc 一律先問 [escapeOwnedByOverlay()](src/composables/escape.ts)，只收起東西、不離開工作區。

每個功能（`src/views/*.vue`）是各自延遲載入的區塊。跨功能共用的 class 放在 `src/style.css`，或放進 `src/shared/*.css` 並由用到的元件自己 import；`npm run check:styles` 會擋下「用了只定義在別的功能裡的 class」。清單沒有內容時用 [EmptyState.vue](src/shared/components/EmptyState.vue)，分開「還沒有資料」與「篩選後沒有結果」。跨工作區跳轉用 [travel()](src/composables/subRoute.ts)，目的頁的返回鈕才回得來。

修改彈窗後執行 `npm run check:dialogs`。驗收時，從實際畫面操作每個關閉入口，確認完整動態先收攏再交回結果、精簡動態立即關閉、連按只處理一次。有非同步寫入時，也要驗證失敗後仍能重試。可沿用[既有 Edge 測試](../../scripts/test-desktop-modal-exits.py)。
