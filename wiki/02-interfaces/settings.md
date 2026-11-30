---
category: 02-interfaces
summary: 調整桌面偏好、分頁與圖片檢視
keywords: [桌面設定, 分頁, 右鍵, 圖片檢視, 錯誤訊息]
---

# 桌面設定、導覽與圖片檢視

集中調整桌面版外觀，並提供各展示頁共用的圖片操作、錯誤詳情與分頁導覽。

## 入口

桌面首頁與 `/desktop/#/<feature>` 的右上齒輪；顯示圖片的詳情頁內可開檢視器。設定及檢視器沒有獨立網址。

原生選單的「設計原型預覽」使用獨立建置的示範介面。正式與示範介面都按需載入功能頁。繁體中文是預設語言，切換其他語言時載入對應的主要字典。

## 使用流程

面板左側邊線與大廳卡片共用 `--studio-slant` 的 −10°。桌面寬視窗的面板頂部寬 664px，底部隨斜邊展寬。固定頁首和頁尾之間是獨立捲動區，色票外框、鍵盤焦點與捲軸各有留白。

| 頁籤 | 可調整的項目 |
| --- | --- |
| 介面外觀 | 語言、外觀模式、介面主色調、動態效果與背景格線。 |
| [首頁背景](lobby-background.md) | 預覽大廳、開關卡片取色與霧面、拖曳調整兩者比例、整理播放清單、調整圖片顯示與試播幻燈片。 |
| [通知](notifications.md) | 應用程式內、Windows 與各類任務的完成通知。 |

頁籤支援左右方向鍵與 Home、End。頁尾左側可「重設全部」，作用涵蓋所有分類。右側顯示首頁背景摘要，點選可跳到背景頁籤。「完成」關閉面板；各設定調整時即套用。

1. 開設定調整語言、亮暗或跟隨系統、強調色、動態效果、格線與完成通知（應用程式內、Windows 通知與各類任務的開關，見[任務完成通知](notifications.md)）。動態效果可選完整、精簡或跟隨系統，新偏好預設跟隨系統，影響範圍見[轉場與動態效果](motion.md)。桌面 Vue 會更新全域樣式並保存偏好。可見的垂直與水平捲軸會配合明暗背景及強調色，滑鼠移到滑塊或拖曳時會加強對比。
2. 頂列可回首頁或重新載入介面，這兩顆按鈕只在正式介面 `/desktop/` 顯示。子頁頂列右側的功能按鈕依右上角實際顯示的圓鈕數量預留空間。F11 可切換[全螢幕](lobby-presentation.md)。原生視窗支援 Ctrl+T 新分頁、Ctrl+W 關閉、Ctrl+Tab 切換。
3. 在有標記的展示圖上點擊以檢視，群組內可切換；對可辨識的本機圖片按右鍵可複製圖像或用檔案總管選取原檔。左下角錯誤提示會依視窗寬度換行，每則顯示 10 秒。點開會收起該提示，詳情保留到手動關閉，可閱讀及複製全文。同一則錯誤再次出現時重新計時。

Windows 視窗最上方的選單、分頁與「＋」用來導覽、切換與新增分頁。右側可最小化、最大化／還原及關閉視窗。滑鼠在同一顆按鈕內按下並放開才會執行，按住後移出按鈕放開可取消。按 F11 退出全螢幕後即可再次操作這些按鈕。

錯誤詳情的「關閉」與 Esc 使用[共用退場流程](motion.md)。再次開啟詳情時，可以繼續閱讀與複製新訊息。

## 資料與其他功能的關聯

在圖片生成對話點選已送出的附件，會開啟半透明黑色背景的檢視器。多圖可用圖片兩側的箭頭、左右方向鍵或 A、D 切換同一則訊息的附件，Esc 關閉。點選細節可放大，再點回到初始大小，也可用滾輪縮放及按住拖曳。[大圖縮放與拖曳](image-zoom.md)

使用共用檢視器時，底部「標記」可編輯圖片副本，「放大 ×2／×4」排入[只放大不重畫](../03-generation/upscale.md)，「交給 Gemini」開啟[Gemini 精修](../03-generation/gemini-handoff.md)。[圖片標記](../04-assets-and-refs/image-annotations.md)列出各入口的儲存方式。

偏好存 `localStorage` 的 `character-studio-ui:settings`，多個分頁即時同步；WebView2 使用自己的資料目錄。共用檢視入口辨識 `data-image-zoom`／`data-image-gallery`，部分功能另用專屬 viewer。右鍵複製寫入 PNG，開位置走 `POST /api/desktop` 的 `revealImage`。

## 限制與已知問題

背景導覽卡與實際圖片展示用途不同。檔案位置只處理後端能解析的作品相對路徑、圖片紀錄或任務預覽；瀏覽器剪貼簿操作失敗會進錯誤提示。

## 程式入口

[SettingsPanel.vue](../../desktop/ui/src/components/SettingsPanel.vue)、[useSettings.ts](../../desktop/ui/src/composables/useSettings.ts)、[ImagePreview.vue](../../desktop/ui/src/components/ImagePreview.vue)、[ImageContextMenu.vue](../../desktop/ui/src/components/ImageContextMenu.vue)、[OutputViewer.vue](../../desktop/ui/src/components/OutputViewer.vue)、[ErrorDetails.vue](../../desktop/ui/src/components/ErrorDetails.vue)、[Program.cs](../../desktop/host/Program.cs)、[desktop_api.py](../../backend/desktop_api.py)。
