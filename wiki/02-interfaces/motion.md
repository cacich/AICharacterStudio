---
category: 02-interfaces
summary: 調整轉場節奏與精簡動態
keywords: [轉場, 動畫, 動態效果, 精簡動態, 跟隨系統]
---

# 轉場與動態效果

桌面版的換頁、展開與收回共用一組時長和緩動曲線。調整節奏或關閉動畫時，從這一頁找對應的設定與程式。

## 入口

右上齒輪 → 介面外觀 → 動態效果，可選「完整」、「精簡」或「跟隨系統」。全站的轉場數值集中在 [motion.ts](../../desktop/ui/src/composables/motion.ts)。

## 各畫面的轉場

| 位置 | 動作 |
| --- | --- |
| [首頁背景](lobby-background.md) | 啟用背景取色時，圖片與入口卡片底色共用 `base` 時長線性淡換。精簡動態下兩者直接切換，停留時間仍依背景設定。拖曳材質滑桿時卡面即時更新。 |
| [首頁只看背景](lobby-presentation.md) | 標題故障消失、工具列淡出，入口卡片收成一條線再收成一點，最後背景蓋層淡去；返回時倒放。精簡動態直接切換。 |
| 功能大廳 → 功能 | 滑鼠移入卡片時，其他入口淡至 55% 不透明度。點選後，卡片四條邊線延伸到整個畫面，平行四邊形放大蓋滿畫面，功能名稱同時移到頂列標題的位置，接著子頁內容依序浮上。回首頁時整段倒放。同一個分頁第二次以後進入同一個功能，邊線改用 `fast`、放大改用 `slide`（第一次是 `base`＋`move`）。不是用滑鼠點進來（例如直接改網址）而入口排在畫面外時，先把入口捲到畫面中間再開始轉場。 |
| 功能大廳的入口列 | 入口放不下時，按兩端的箭頭、左右方向鍵或滾輪，入口列以平滑捲動移動一張卡的距離；精簡動態直接跳到定位。 |
| 功能之間直接跳轉（例如「帶入圖片生成」） | 舊內容往上淡出，新內容由下浮上。 |
| 進出第三層 | 頂列標題換成項目名稱：舊字往上淡出，新字由下浮上。 |
| [角色陣容](../04-assets-and-refs/characters.md) | 角色放不下時兩側立繪漸淡。滑鼠停留在任一側邊緣，每 460 毫秒往該方向移動一格，移開後完成當格就停。精簡動態直接換格。 |
| 角色陣容 ↔ 角色檔案 | 被點的立繪條展開成檔案左側的立繪欄，其餘立繪條往兩邊滑出，右側表單晚一拍浮上。返回時反向播放。 |
| [角色陣容篩選](../04-assets-and-refs/roster-filters.md) | 「全部作品」與「更多篩選」面板展開約 360 毫秒、收合約 260 毫秒，立繪列隨高度移動，箭頭同步轉向。精簡動態時立即切換。 |
| LoRA、工作流的一覽 ↔ 詳情 | 卡片封面放大成詳情頁封面，其餘畫面先淡出再淡入；返回時縮回得比展開快。工作流詳情切換「流程」分頁時沿用同一寫法。工作流的主視覺是顯示版（長寬不超過 4K 的 JPEG），指標移到卡片上時先解碼，點開時最多等 250 毫秒再開始轉場；卡片與作品牆用縮圖。 |
| LoRA 一覽 ↔ 訓練工作台 | 收線再展開：畫面上的每張卡片依序上下收成一條主色線，線往左收掉；換頁後工作台的步驟、各段設定與摘要欄各自先拉出一條線，再上下張開。和彈窗「一條線張開成視窗」是同一個語彙。返回一覽時倒過來做，節奏較快（進入約 0.9 秒，返回約 0.7 秒）。從 LoRA 詳情按「接續訓練」進工作台時，詳情頁整頁淡出，再展開工作台。捲到畫面外的區塊不動；轉場期間再按一次不會重複觸發；結束後動畫全部放掉，元件上不留 `clip-path`。精簡動態直接換頁。直接改網址或從其他功能跳進工作台時不播。 |
| 素材整理入口 → 四個子頁 | 區塊從角落擴大到整頁，背景圖不放大而是露出更多張；子頁圖格先浮現成空位，每張背景圖再飛進子頁同一張圖的圖格；子頁工具列由上往下、底部列由下往上展開。進入用 3 × `move`，返回用 3 × `slide`，倒放並稍快。[素材整理入口](../04-assets-and-refs/assets.md) |
| 彈窗（AI 填寫、選擇立繪顯示範圍、作品大圖、換角、匯入作品、錯誤詳情等以 `<dialog>` 開啟的視窗） | 先出現一個點，往左右延伸成一條主色線，再上下張開成視窗，內容在後段浮現；關閉時上下收回成一條線再消失。 |
| 下拉選單 | 清單從欄位下方（放不下時上方）淡入滑出。 |
| 設定面板換頁 | 新內容的左緣是一條 −10° 斜線，`slide` 時長內從一側擦到另一側並微微滑入：往目錄下方的頁從左擦向右，往上的頁從右擦回左。舊內容立即移除，播完不留 `clip-path`。精簡動態直接換頁。[桌面設定](settings.md) |
| 生成頁的選圖面板與「這次要做什麼」視窗 | 從被點的按鈕放大成面板，關閉時縮回原處。 |

## 節奏

| 名稱 | 時長 | 用途 |
| --- | --- | --- |
| `fast` | 150ms | 退場、淡出 |
| `base` | 260ms | 淡入、浮層開關、頂列換字、提示訊息 |
| `slide` | 360ms | 抽屜、對話框、收回卡片 |
| `move` | 460ms | 入口放大、封面放大、立繪飛行、版面滑動 |

緩動曲線有兩條：`out` 快速起步、停下前減速，用於進場；`io` 起步和收尾都放慢，用於從一處移到另一處。`motion.ts` 載入時把這些值寫成 `:root` 的 `--dur-*` 與 `--ease-*`，CSS 和 `<Transition :duration>` 讀取同一組數值，改一處即可整體調快或調慢。按鈕滑過、配色切換這類細小回饋，以及設定面板的故障特效，仍寫在各自的元件裡。

## 精簡動態

- 「完整」播放全部轉場。「精簡」把 CSS 轉場與動畫縮到幾乎為零，大廳入口改為短暫淡入淡出，其餘換畫面直接切換。「跟隨系統」依 Windows 的「動畫效果」設定（瀏覽器的 `prefers-reduced-motion`）決定。
- 新的偏好預設為「跟隨系統」，已保存的選擇照舊。偏好存在 `localStorage` 的 `character-studio-ui:settings`。
- 程式一律透過 `isReducedMotion()`、`motionMs()` 與 `<html data-motion>` 判斷，不直接讀系統設定。

## 彈窗與 Esc

桌面以 `showModal()` 開啟的視窗統一由 [closeDialog()](../../desktop/ui/src/composables/motion.ts) 關閉，涵蓋背景選圖、錯誤詳情、大圖檢視、換角、匯入參考作品、試產選圖、AI 填寫、立繪取景、匯入素材及移動素材或產出。完整動態會從當前畫面收攏並淡出 260 毫秒，期間仍是模態視窗，會擋住後方操作。退場中的重複關閉只採用第一次。收攏完成後才呼叫原生 `close()`、回傳結果或卸載元件。精簡動態立即完成這些步驟。

進場樣式在 [style.css](../../desktop/ui/src/style.css) 的 `dialog:modal`。元件攔截原生 `cancel` 事件，再依目前操作決定要返回內層或呼叫 `closeDialog()`。例如在服裝庫按 Esc 會回到換角表單，在大圖標記中按 Esc 會回到檢視器。[背景選圖](background-picker.md)的遮罩、Esc、取消與成功套用都交給同一個關閉入口。

頁面層的 Esc 依 [escape.ts](../../desktop/ui/src/composables/escape.ts) 的順序讓出：

1. 彈窗（`dialog:modal`）或已展開的 Popover 自己處理。
2. 游標在輸入欄位（input、textarea、select、contenteditable，且不在 `[aria-modal="true"]` 的自繪模態面板裡）時，`escapeInField()` 成立，Esc 只離開欄位。App 在冒泡階段呼叫 `leaveFieldOnEscape()` 讓欄位失焦；欄位自己處理過（`defaultPrevented`，例如取消改名）就不動它；搜尋框有內容時先由瀏覽器清空並保留游標。
3. 其餘情況才交給頁面。各功能以 `escapeOwnedByOverlay()` 判斷前兩種情況，由內而外逐層收起（關詳情、收起展開的列、回上一層），收到該功能的清單頁為止。

Esc 不會離開工作區。App 的 `onKeydown` 只負責收起「只看背景」與設定面板；回大廳或換功能用頂列的返回鈕、切換工作區選單或首頁鈕。[桌面設定、導覽與圖片檢視](settings.md)

工作流、角色、素材、清空待刪除、刪除對話、刪除 LoRA 及離開訓練工作台使用同一個[確認框](../../desktop/ui/src/components/ConfirmationDialog.vue)，預設聚焦取消，由程式聚焦的按鈕也顯示焦點外框。危險操作的確認鈕使用實心的 `.btn--danger-solid`。Esc、取消、點擊框外及按下確認都經過 `closeDialog()`，只有確認會在退場後執行操作。確認框由 Esc 開出時（例如角色檔案有未儲存的變更時按 Esc 離開），會等這一下按鍵處理完才 `showModal()`（`escapeHeld()` 成立時晚一拍開啟），否則瀏覽器會把同一下 Esc 當成要關掉剛開的確認框。資料集快照與重繪遮罩也使用這個共用退場函式。送出期間會等待寫入，成功後才收起並交回結果，失敗時留在原視窗。設定抽屜、工作流匯入及生成頁選圖面板使用各自的 Vue 轉場。

## 新增桌面彈窗

依[桌面前端工作規則](../../desktop/ui/AGENTS.md)選擇共用確認框或原生彈窗。將功能自己的關閉入口指向 `closeDialog(dialog.value, () => emit('close'))`。如果父層要接收選取結果，可把回傳結果的事件放在完成回呼；寫入失敗時保留彈窗供重試。

在 `desktop/ui` 執行 `npm run check:dialogs` 可單獨執行[靜態檢查](../../desktop/ui/scripts/check-dialogs.mjs)。`npm run build` 也會先檢查。它可找出 Vue 元件中的常見旁路，包括直接關閉原生彈窗、以 `open` 屬性切換、漏接原生取消事件，以及新增標示為模態的自繪浮層。既有的特殊面板依元件路徑與樣式類別辨識。

父層提前卸載、寫入失敗時誤關、或額外播放自訂動畫，仍需從正常操作入口驗證。可參照[彈窗退場測試](../../scripts/test-desktop-modal-exits.py)在完整動態觀察退場中仍處於模態，並檢查精簡動態、連按及回傳結果。

## 背景分頁

分頁在背景時，瀏覽器不會推進動畫，也不會送出結束事件。WAAPI 轉場經 `play()` 播放，另有計時器保底。Vue `<Transition>` 一律明確指定 `:duration`，回到分頁時畫面不會停在半途。

## 限制

- 封面放大使用 View Transitions；瀏覽器不支援時直接換畫面。
- 寬度在 900px 以下時，角色頁不播放立繪飛行。

## 程式入口

[motion.ts](../../desktop/ui/src/composables/motion.ts)、[lobbyPresentation.ts](../../desktop/ui/src/composables/lobbyPresentation.ts)、[useSettings.ts](../../desktop/ui/src/composables/useSettings.ts)、[App.vue](../../desktop/ui/src/App.vue)、[LobbyView.vue](../../desktop/ui/src/components/LobbyView.vue)、[SubPage.vue](../../desktop/ui/src/components/SubPage.vue)、[ConfirmationDialog.vue](../../desktop/ui/src/components/ConfirmationDialog.vue)、[CharactersView.vue](../../desktop/ui/src/views/CharactersView.vue)、[LoraView.vue](../../desktop/ui/src/views/LoraView.vue)、[WorkflowsView.vue](../../desktop/ui/src/views/WorkflowsView.vue)、[AssetsView.vue](../../desktop/ui/src/views/AssetsView.vue)、[flip.ts](../../desktop/ui/src/components/generate/flip.ts)、[style.css](../../desktop/ui/src/style.css)、[escape.ts](../../desktop/ui/src/composables/escape.ts)、[UiSelect.vue](../../desktop/ui/src/shared/components/UiSelect.vue)。
