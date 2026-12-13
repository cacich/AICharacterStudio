---
category: 05-training
summary: 審核訓練圖、修訂標註與驗證分割
keywords: [訓練素材, caption, 匯入, 移動素材, 驗證集]
---

# 訓練素材與標註

整理每個角色的原圖、來源與 caption，決定哪些圖片能進資料集。

## 入口

`/desktop/#/assets/training`，或從角色檔案的訓練素材入口。從[我的產出](../04-assets-and-refs/outputs.md)按「在訓練素材查看」進來時，會切到該角色並選中由那張產出加入的素材（實際模式等目錄同步到該圖後才選中），返回鈕顯示「回到我的產出」。

## 使用流程

1. 在上方切換角色。角色不超過五個時全部排成分頁；更多時只留最近用過的四個分頁，其餘按「全部角色」打開搜尋面板，可依角色名、作品或 Trigger 搜尋，清單先列最近使用，其餘依作品分組，方向鍵與 Enter 可直接選。主區寬度在 760px 以下（窄視窗，或右側審核面板開著）且有「全部角色」時，分頁只留目前的角色，其餘從「全部角色」切換。
2. 角色分頁右邊是「準備訓練」區塊（`.ta__prep`）：已核准、可選用、缺 Caption、驗證集四個數字，加上「補齊 caption」與「建立快照」，整組靠右、一起換行。有可選用的圖（已核准、沒有核心特徵錯誤且有 caption）時「建立快照」是主要按鈕、工具列的「匯入圖片」為次要；沒有時相反，「建立快照」停用，下方說明「還沒有已核准且有 caption 的圖」。按「建立快照」會到[訓練工作台](training.md)直接開啟[快照建立器](datasets.md)並預選目前的角色，返回鈕顯示「回到訓練素材」。
3. 一個角色都沒有時顯示「還沒有角色」與「去角色管理」；目前角色沒有素材時顯示「這個角色還沒有訓練素材」與「匯入圖片」；篩選後沒有結果時顯示「清除篩選」。
4. 匯入：按「匯入圖片」、把圖片拖進畫面任何位置，或在畫面上按 Ctrl+V 貼上，都會打開匯入視窗。視窗中可再拖入、貼上或加入圖片、移除個別檔案，選擇要歸檔的角色（預設為目前角色）、來源（官方、他人作品、自產、修正；他人作品另選手繪或 AI）與來源說明、授權，按「匯入 N 張」才寫入。來源選擇會記住到下次。匯入到其他角色時，完成後切到該角色。從生成產出提升的素材會歸入自產，並自動送出 WD14 標註，完成後直接填入 caption。從大圖[交給 Gemini](../03-generation/gemini-handoff.md)修好貼回的圖歸入修正，同樣自動填 caption。
5. 桌面只建立可視列和鄰近列，換頁捲動後仍保留勾選。超過 64 張時，方格會提早讀取可視區與前後緩衝列的本機縮圖。缺少可用縮圖時仍按需讀取原圖。點一下素材會選取並打開右側審核面板；再點同一張或點面板上方的圖，開啟放大檢視，可用圖片兩側的箭頭、左右方向鍵或 A、D 切換目前篩選出的圖。逐張或批次檢視來源、評分、標籤、caption、核心特徵與審核狀態。可送出自動標註（WD14），完成時建議會直接填進還是空白的 caption，已有內容的 caption 只更新建議、不覆蓋，可在審核面板確認後再採用。一次補齊：準備狀況旁的「補齊 caption（N 張）」會處理這個角色所有還沒有 caption、未淘汰的圖，已有 WD14 建議的直接填入，其餘送出一個 WD14 任務，完成後自動填入；標註進行中按鈕會停用；標註任務完成後，下一次自動同步（約 8 秒內）畫面就會顯示填入的 caption，不必重新整理。勾選圖片後，批次列的「填入建議 N」把已有的建議填進勾選圖中空白的 caption。「全選」會勾選目前篩選出的圖並變成填滿狀態，再按一次清除全部勾選。
6. 放錯角色或來源時，從審核面板的「移動」或批次列的「移動」打開移動視窗，選擇目標角色與來源分類（可維持原分類）。審核狀態、評分、標籤與 caption 保留，caption 與標註建議中原角色的 Trigger Word 換成新角色的，資料集勾選清除。Trigger 以完整標籤比對，忽略大小寫，支援半形逗號、全形逗號及換行。搬移會保留原來的分隔與其他標籤。
7. 核准可用的圖並指定驗證用途，在建立快照時選圖、確認分割。

移動素材期間會鎖定取消與確認。作業結束後，移動視窗依[共用退場流程](../02-interfaces/motion.md)收起。

桌面刪除選取素材時，按 Esc、取消或點擊框外會收起確認框並保留素材。確認刪除後會先收起視窗，再處理該次選取。[桌面彈窗退場](../02-interfaces/motion.md)

永久刪除時會清理該圖在標註任務的 `ids`、`result`、`tag-input` 圖檔和同名文字。批次仍有其他素材時保留共用日誌，沒有剩餘素材的已完成標註任務會一併刪除。已建立的訓練快照有獨立副本，不受影響。排隊中或執行中的任務正在用圖時會拒絕刪除。[刪除流程](../01-architecture/flows.md)

## 資料與其他功能的關聯

`POST /api/import` 寫入 `records(kind=image)`，原檔在 `workspace/characters/<characterId>/<source>/`，縮圖在同角色的 `thumbs/`。移動素材走 `POST /api/desktop` 的 `moveImages`：先把原檔與縮圖複製到新角色或新來源的資料夾並核對雜湊，再更新紀錄的角色、`path`、`thumb`、`source`，同一交易撤銷目的地的待清理項目，舊檔排入 `image_cleanup` 於提交後清除。舊角色的立繪若是被移走的圖會改回自動挑選，已結束標註任務的 `ids` 不再列出移走的圖。`POST /api/review` 寫 caption、評分、favorite、validation、included 與審核欄位。`POST /api/enqueue`（`task=tag`，每個角色一個任務）交 `worker.tag` 使用 WD14，回寫 `suggestedCaption`；帶 `fillEmpty: true` 時同一筆交易也把建議寫進 caption 仍為空白的圖，由後端完成，離開頁面也不影響。桌面版送出的標註都帶這個參數。來源對應 `Official`、`Others`、`Synthetic`、`Corrected`。

## 限制與已知問題

匯入接受 PNG、JPEG、WebP、BMP，單張上限 5,000 萬像素；拖入或貼上的其他檔案會略過並提示。生成產出（帶 `job` 的圖片）不能直接移動，需先加入訓練素材；有排隊或執行中任務使用的圖片也會拒絕移動。從生成產出提升、仍記著原產出 `promotedFrom` 的素材移到其他角色後，原角色因跨角色引用而無法刪除，需先處理這筆關聯。非 Approved 或標記核心錯誤會清除 `included`；進快照仍須有效 caption。外部參考作品的匯入格式與歸屬另見[參考資源](../04-assets-and-refs/references.md)。

## 程式入口

[TrainingAssets.vue](../../desktop/ui/src/components/assets/TrainingAssets.vue)、[AssetsView.vue](../../desktop/ui/src/views/AssetsView.vue)（「建立快照」的交接）、[CharacterSwitch.vue](../../desktop/ui/src/components/assets/CharacterSwitch.vue)、[CharacterPicker.vue](../../desktop/ui/src/components/assets/CharacterPicker.vue)、[AssetImportDialog.vue](../../desktop/ui/src/components/assets/AssetImportDialog.vue)、[AssetMoveDialog.vue](../../desktop/ui/src/components/assets/AssetMoveDialog.vue)、[training.ts](../../desktop/ui/src/i18n/sections/training.ts)、[nav.ts](../../desktop/ui/src/i18n/sections/nav.ts)、[EmptyState.vue](../../desktop/ui/src/shared/components/EmptyState.vue)、[assetTiles.css](../../desktop/ui/src/shared/assetTiles.css)、[image_move.py](../../backend/image_move.py)、[AssetDetailsPanel.vue](../../desktop/ui/src/components/assets/AssetDetailsPanel.vue)、[studio.py](../../backend/studio.py)、[worker.py](../../backend/worker.py)、[tagger.json](../../configs/tagger.json)。

跨頁審核時只寫入實際改動欄位並核對其原值；不同欄位可以各自儲存。桌面自動存檔遇到衝突會顯示錯誤，保留該圖仍在編輯的內容。
