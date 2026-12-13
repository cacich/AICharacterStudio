---
category: 02-interfaces
summary: 調整桌面偏好、分頁與圖片檢視
keywords: [桌面設定, 切換工作區, 啟動畫面, 圖片檢視, 錯誤訊息]
---

# 桌面設定、導覽與圖片檢視

集中調整桌面版外觀，並提供各展示頁共用的圖片操作、錯誤詳情與分頁導覽。

## 入口

桌面首頁與 `/desktop/#/<feature>` 的右上齒輪；顯示圖片的詳情頁內可開檢視器。設定及檢視器沒有獨立網址。

原生選單的「設計原型預覽」使用獨立建置的示範介面。正式與示範介面都按需載入功能頁。繁體中文是預設語言，切換其他語言時載入對應的主要字典。

## 使用流程

面板左側邊線與大廳卡片共用 `--studio-slant` 的 −10°。桌面寬視窗的面板頂部寬 820px（左側目錄 156px＋內容 664px），底部隨斜邊展寬。標題下方左邊是直列目錄，整欄沿面板斜邊傾斜，項目越往下越靠左；右邊是獨立捲動的內容區，色票外框、鍵盤焦點與捲軸各有留白。目錄分兩群：「個人化」（介面外觀、首頁背景、通知，存在這台電腦的瀏覽器）與「工作站」（記憶體、Civitai，存在 Studio，只在正式介面顯示）。換頁時新內容沿 −10° 斜邊擦入：往目錄下方從左擦向右，往上則從右擦回左，精簡動態直接換頁。面板寬度不足 720px（小視窗）時，目錄改回標題下一排橫向頁籤、不顯示群組標題。

| 頁籤 | 可調整的項目 |
| --- | --- |
| 介面外觀 | 語言、外觀模式（黑夜、白天、跟隨系統、自訂）、介面主色調、動態效果與背景格線。選「自訂」時多出「自訂配色」：背景與前景（主要文字）各一個色塊與色碼，點開是和主色調相同的調色盤；前景與背景對比低於 4.5:1 時提醒，「恢復預設配色」回到預設的米白底、深綠灰字。 |
| [首頁背景](lobby-background.md) | 預覽大廳、開關卡片取色與霧面、拖曳調整兩者比例、整理播放清單、調整圖片顯示與試播幻燈片。 |
| [通知](notifications.md) | 應用程式內、Windows 與各類任務的完成通知。 |
| [記憶體](../06-operations/model-memory.md) | 查看 ComfyUI 佔用的 RAM 與顯示記憶體、立即釋放模型，設定閒置自動釋放（預設不釋放）。只在正式介面顯示，設定存在 Studio。 |
| Civitai | 儲存、更新或移除本機 API Key，供參考圖的模型與 LoRA 來源查詢及下載使用。「🛈 如何取得 API Key」以共用彈窗動畫開啟三步教學，可逐步翻閱並開啟 Civitai 帳號設定。 |

目錄支援上下（橫排時左右，兩組都接受）方向鍵與 Home、End，跨群組連續移動。頁尾「重設全部」涵蓋外觀、背景與通知偏好。Civitai 金鑰按「儲存」後生效，並可用「移除金鑰」單獨清除。「完成」或 Esc 關閉面板，焦點回到齒輪鈕。

1. 開設定調整語言、亮暗或跟隨系統、強調色、動態效果、格線與完成通知（應用程式內、Windows 通知與各類任務的開關，見[任務完成通知](notifications.md)）。動態效果可選完整、精簡或跟隨系統，新偏好預設跟隨系統，影響範圍見[轉場與動態效果](motion.md)。桌面 Vue 會更新全域樣式並保存偏好。可見的垂直與水平捲軸會配合明暗背景及強調色，滑鼠移到滑塊或拖曳時會加強對比。
2. 頂列可回首頁或重新載入介面，這兩顆按鈕只在正式介面 `/desktop/` 顯示。子頁頂列右側的功能按鈕依右上角實際顯示的圓鈕數量預留空間；左側的導覽見下方「子頁頂列與跨工作區導覽」。F11 可切換[全螢幕](lobby-presentation.md)。原生視窗支援 Ctrl+T 新分頁、Ctrl+W 關閉、Ctrl+Tab 切換。
3. 在有標記的展示圖上點擊以檢視，群組內可切換；對可辨識的本機圖片按右鍵可複製圖像或用檔案總管選取原檔。左下角錯誤提示會依視窗寬度換行，每則顯示 10 秒。點開會收起該提示，詳情保留到手動關閉，可閱讀及複製全文。同一則錯誤再次出現時重新計時。

Windows 視窗最上方的選單、分頁與「＋」用來導覽、切換與新增分頁。右側可最小化、最大化／還原及關閉視窗。關閉視窗（或關掉最後一個分頁）時，外殼先存好各分頁，再停止本機服務（Studio 與 ComfyUI，和 `Stop.cmd` 相同）才結束程式。還有生成任務在排隊或執行時會先詢問：選「是」會隱藏視窗，等任務全部完成後自動停止服務並結束，等待期間系統匣圖示會顯示剩餘任務數，點它可叫回工作室並取消這次關閉；選「否」回到工作室。停止失敗時跳出原因，可稍後再執行 `Stop.cmd`。Windows 關機時不走這個流程。滑鼠在同一顆按鈕內按下並放開才會執行，按住後移出按鈕放開可取消。按 F11 退出全螢幕後即可再次操作這些按鈕。

錯誤詳情的「關閉」與 Esc 使用[共用退場流程](motion.md)。再次開啟詳情時，可以繼續閱讀與複製新訊息。

### 子頁頂列與跨工作區導覽

子頁頂列左側依序是返回鈕、「切換工作區」與任務捷徑（`SubPage.vue`）：

- **返回鈕**：預設回功能大廳，第三層畫面可改寫成回上一層（`subBar.back`、`subBar.backLabel`）。從別的畫面以 `travel()` 跳過來時，返回鈕顯示「回到〈來源〉」（`nav.backTo`），按下回到來源網址；來源名稱過長會截斷，完整名稱在滑鼠提示。來源以堆疊保存，可以連續跳再逐層回來；離開抵達頁（回首頁、換功能）就清掉，往下進到抵達頁的子頁時先保留。交接細節見[跨功能流程](../01-architecture/flows.md)。
- **切換工作區**：原生 Popover 選單，列出「功能大廳」與七個工作區，目前所在的一項有標記。可用上下方向鍵、Home、End 移動，Esc 或點選單外關閉。
- **任務捷徑**：有任務執行中或等待中時顯示「執行中 n · 等待 n」，視窗寬 1240px 以下只顯示數字。點下到[任務監控](../06-operations/jobs.md)，返回鈕回到原本那一頁。在任務監控頁不顯示。

有未送出內容的畫面會註冊 `subBar.guardLeave`。返回鈕、回到來源、切換工作區、任務捷徑與右上首頁鈕都會先經過它，例如訓練工作台設定到一半會先問「放棄這次的訓練設定？」。Esc 不離開工作區，只由內而外逐層收起，收到該功能的清單頁為止；規則見[轉場與動態效果](motion.md)。

### 啟動載入畫面

開啟 Windows 版時，外殼會先檢查並啟動本機服務、建立瀏覽元件，這段時間網頁還沒載入，由外殼自己畫啟動畫面（[BootSplash.cs](../../desktop/host/BootSplash.cs)）：品牌、來回掃過的進度條、目前步驟，以及四個步驟「檢查本機服務」「啟動本機服務」「準備介面元件」「開啟工作室」。服務已經在執行時，前兩步會標示「已在執行」「不需要」。版面、顏色與位置對齊下面的網頁端載入畫面，第一個分頁的文件載入後外殼的畫面收起，由網頁端接手，品牌與進度條停在同一個位置。啟動失敗時把卡住的步驟標成紅色並顯示原因，再跳出原本的錯誤視窗。外殼把上次使用的深淺色存在 `%LOCALAPPDATA%\AICharacterStudio\host-theme.txt`，啟動畫面、分頁列與新分頁載入前的底色先照它顯示；Windows 的「動畫效果」關閉時不播動畫。

正式介面啟動或重新整理時，`index.html` 的 `#boot` 先顯示載入畫面，不依賴 Vue，並依保存的偏好套用深淺色與精簡動態。畫面有品牌、進度條、目前步驟與百分比，以及步驟清單：

1. 載入介面程式
2. 連線到本機工作站
3. 同時讀取角色、圖片與任務摘要，對話與設定，LoRA 清單，checkpoint 清單，參考作品及工作流。部分已結束的生成任務在展開歷史時才讀取完整參數。
4. 準備介面

每一步完成時打勾，算得出筆數時一併顯示。進度由 `catalog.ts` 的 `initialize(report)` 回報（`BootStep`、`BootReport`），只在啟動期間回報。連不上時標題改為「連不上本機工作站」，說明請確認已執行 `Start.cmd`（或 `scripts\start.ps1`），列出錯誤內容與「重新連線」，卡住的那一步標成紅色；每 8 秒自動重試，重試時從第一步重新走一次。示範介面（原型模式）不顯示載入畫面。

### 執行中斷線

正式介面執行中與本機工作站斷線時，頂列下方出現「與本機工作站失去連線，正在重試…」與「立即重試」，恢復後自動消失（`ConnectionBanner.vue`）。判定方式與[任務監控](../06-operations/jobs.md)的連線指示共用 `data/connection.ts`，見[跨頁資料同步與驗收](../06-operations/catalog-sync.md)。

### 清單的空狀態

各清單用共用的 `EmptyState.vue`（`title`、`hint`、`compact`、`level`，按鈕放預設插槽），文案在 `i18n/sections/empty.ts`。清單以「總數為 0」判斷還沒有資料，顯示說明與下一步按鈕（例如「新增第一個角色」「去圖片生成」「訓練新 LoRA」）；總數不為 0 但篩選後沒有結果時，顯示「清除篩選」或「清除搜尋」。各清單的文字與按鈕記在各功能頁。

## 資料與其他功能的關聯

在圖片生成對話點選已送出的附件，會開啟半透明黑色背景的檢視器。多圖可用圖片兩側的箭頭、左右方向鍵或 A、D 切換同一則訊息的附件，Esc 關閉。點選細節可放大，再點回到初始大小，也可用滾輪縮放及按住拖曳。[大圖縮放與拖曳](image-zoom.md)

使用共用檢視器時，底部「標記」可編輯圖片副本，「放大 ×2／×4」排入[只放大不重畫](../03-generation/upscale.md)，「交給 Gemini」開啟[Gemini 精修](../03-generation/gemini-handoff.md)。[圖片標記](../04-assets-and-refs/image-annotations.md)列出各入口的儲存方式。

偏好存 `localStorage` 的 `character-studio-ui:settings`，多個分頁即時同步；自訂配色另把推算好的底色與文字色寫進 `character-studio-ui:custom-colors`，讓啟動畫面在 Vue 載入前就用對顏色。白天、黑夜各維持 `style.css` 的一種配色；自訂模式由 [palette.ts](../../desktop/ui/src/composables/palette.ts) 從背景與前景推算 `--bg`、`--bg-raise`、`--card`、`--card-hover`、`--text`、`--text-2`、`--text-3`、線條與格線，寫成 `:root` 的行內變數：淺色背景的層次往白色提亮、深色背景往前景色提亮；次要文字對三層底色至少 6:1、小字至少 4.5:1，不夠時往前景色拉回。背景亮度決定以白天或黑夜為基底（狀態色、陰影、主色調用哪一版）。切回其他模式時行內變數全部移除。WebView2 使用自己的資料目錄。共用檢視入口辨識 `data-image-zoom`／`data-image-gallery`，部分功能另用專屬 viewer。右鍵複製寫入 PNG，開位置走 `POST /api/desktop` 的 `revealImage`。

## 限制與已知問題

背景導覽卡與實際圖片展示用途不同。檔案位置只處理後端能解析的作品相對路徑、圖片紀錄或任務預覽；瀏覽器剪貼簿操作失敗會進錯誤提示。

## 程式入口

[SettingsPanel.vue](../../desktop/ui/src/components/SettingsPanel.vue)、[CustomColors.vue](../../desktop/ui/src/components/CustomColors.vue)、[ColorPicker.vue](../../desktop/ui/src/components/ColorPicker.vue)、[palette.ts](../../desktop/ui/src/composables/palette.ts)、[MemorySettings.vue](../../desktop/ui/src/components/MemorySettings.vue)、[useSettings.ts](../../desktop/ui/src/composables/useSettings.ts)、[ImagePreview.vue](../../desktop/ui/src/components/ImagePreview.vue)、[ImageContextMenu.vue](../../desktop/ui/src/components/ImageContextMenu.vue)、[OutputViewer.vue](../../desktop/ui/src/components/OutputViewer.vue)、[ErrorDetails.vue](../../desktop/ui/src/components/ErrorDetails.vue)、[SubPage.vue](../../desktop/ui/src/components/SubPage.vue)、[subRoute.ts](../../desktop/ui/src/composables/subRoute.ts)、[nav.ts](../../desktop/ui/src/i18n/sections/nav.ts)、[index.html](../../desktop/ui/index.html)、[main.ts](../../desktop/ui/src/main.ts)、[ConnectionBanner.vue](../../desktop/ui/src/components/ConnectionBanner.vue)、[connection.ts](../../desktop/ui/src/data/connection.ts)、[EmptyState.vue](../../desktop/ui/src/shared/components/EmptyState.vue)、[empty.ts](../../desktop/ui/src/i18n/sections/empty.ts)、[Program.cs](../../desktop/host/Program.cs)、[desktop_api.py](../../backend/desktop_api.py)。
