---
category: 04-assets-and-refs
summary: 管理角色外觀、作品與預設權重
keywords: [角色管理, 立繪, 顯示範圍, Trigger, LoRA預設]
---

# 角色管理

保存角色識別詞、外觀、服裝、素材關聯及生成用 LoRA 預設。

## 入口

桌面 `/desktop/#/characters` → 角色卡 → `/desktop/#/characters/<id>`。

在「基本設定」的[角色造型](character-outfits.md)管理造型名稱與提示詞，切換後可直接帶入生成。

## 瀏覽角色陣容

收合的立繪條固定寬 208 px，陣容寬度在 900 px 以下時為 144 px。滑過或鍵盤聚焦只展開一條，其餘維持原寬。陣容依可用空間決定完整顯示的條數，並載入可見及相鄰的立繪顯示版。

角色放不下時，左右兩側會顯示逐漸淡出的相鄰立繪。滑鼠停在立繪列最右緣會持續往右，停在左緣則反向，移開後停在整格。也可點兩側箭頭、用滾輪、觸控板、拖曳或左右方向鍵。首尾相接，只在[目前篩選結果](roster-filters.md)中移動。點角色後返回時，該角色仍在可見區。

## 使用流程

1. 新增角色，填作品名稱、角色名及唯一的 LoRA Trigger Word，再儲存。也可按「基本設定」右側的「AI 填寫」：加入 1 至 6 張角色圖（點選、拖放或貼上），填作品名稱與角色名稱、補充說明，選外觀描述語言（English／繁體中文）、助手、助手模型、推理強度與填入方式（只填空白欄位或覆寫所有欄位），按「開始分析」。Claude 預設 `claude-opus-5-5`、Codex 預設 `gpt-6.2-sol`，推理強度皆預設 high；其他助手沿用連線設定。模型可改填其他 ID，推理強度依助手與模型提供可用選項。助手整理出 Trigger、標籤、核心 Prompt（20 至 40 個具體標籤）、負向 Prompt（8 至 20 個針對這個角色的易錯特徵）及十個外觀欄位（每欄二至四句，含顏色、材質、形狀、數量與左右位置），先在視窗預覽並標示將填入或保留原內容；按「填入表單」才寫進表單，標籤會併入既有標籤，仍需按「儲存角色」才存檔。
   「基本設定」與「AI 填寫」的「作品名稱」都可直接輸入動畫、遊戲或其他作品的名稱。有相符的既有名稱時會顯示建議，沒有相符項目時清單收起並保留輸入。點欄位右側箭頭可查看全部既有名稱。
   已儲存的角色可切到「試產對照」分頁（只從分頁列進入，「基本設定」裡沒有另外的按鈕），用表單目前的提示詞試產三個固定視角、和原作圖比對，並請 AI 檢查你提出的疑點、給出可勾選套用的修改，詳見[試產對照](character-test.md)。從清單開啟角色，可編輯核心及負向 Prompt、分項外觀、封面和服裝描述。
2. 在 LoRA 組合選檔、切換啟用、調整模型與 CLIP 強度；可加入五組預設，然後按「儲存角色」。儲存狀態（更新日期或有未儲存的變更）、「復原」與「儲存角色」在角色檔案上方捷徑列的右側；`Ctrl+S` 儲存，游標不在輸入框時 `Ctrl+Z` 等同「復原」，在輸入框裡則是一般的逐字復原。角色資料以 `POST /api/character` 寫入。
3. 角色陣容裡，每部有多人場景產出的作品會多一格「作品格」，排在該作品角色的最前面。不同作品的角色同框時，產出歸到「多人構圖」格，排在整個陣容最前面，展開時標「跨作品」。展開時以「作品」標記取代 Trigger，只列作品數；收合時頂端多一條主色。打開後只有「角色產出」分頁，列出同作品多人場景的產出，不顯示訓練素材、捷徑與「用這個角色生成」，也不會出現在生成的角色選擇面板。作品格可收藏、設定立繪或刪除，刪除時與一般角色相同，會連同其產出一起處理。[多人場景](../03-generation/generation.md)
4. 角色陣容上方提供單行作品列，可展開「全部作品」或「更多篩選」尋找角色，操作詳見[角色陣容篩選](roster-filters.md)。角色陣容的立繪條滑過或聚焦時展開，底部列出角色產出、訓練素材、LoRA 版本與資料集快照數量；角色產出與角色檔案「角色產出」分頁的張數相同。在角色檔案的「角色產出」看相關產出，或經訓練素材、快照與 LoRA 入口追蹤訓練資料。右側整欄沿著立繪欄的斜邊排版：上方捷徑與分頁列依所在高度往左退，「基本設定」與「角色產出」的捲動區整塊斜切 10 度（切到「試產對照」分頁時立繪欄以動畫往左推窄，內容同樣沿斜邊排版），欄位、標題與每一列作品依自己的高度貼著斜邊，捲動時也一樣；文字與輸入內容保持正立。輸入框外框與作品圖格都是同樣傾斜的平行四邊形，外框內縮在欄位裡、不會凸出到相鄰欄位。多行欄位（核心 Prompt、Negative、外觀細節、版權與來源）的每一行文字沿兩側斜邊縮排，框隨內容長高；字數上限（核心 Prompt 1200 字、外觀欄位 600 字）只擋住超出的輸入，既有的較長內容不會被截斷。設定區塊撐滿右側寬度，寬螢幕時不會留下大片空白。右側沿斜邊排版後在右下空出的三角形，放進立繪原圖最右側的一條（整張圖縮放到同高、靠右對齊），三角形的斜邊與捲動區右緣貼齊；左側主色線直接壓在立繪的斜邊上。窄畫面（立繪在上、表單在下）不套用。選「用這個角色生成」帶入角色到配方。上方捷徑（訓練素材、LoRA、訓練）與「用這個角色生成」以 `travel()` 跳轉，目的頁的返回鈕顯示「回到〈角色名稱〉」，按下回到這個角色檔案；可以再從目的頁往下跳（例如訓練素材 → 建立快照），之後逐層回來。有未儲存的變更時，跳轉前先問是否放棄變更。
5. 設定立繪：在「角色產出」點產出或訓練素材，開啟和我的產出相同的全螢幕檢視器（可左右切換同一區的圖）→ 底部「設為立繪」，在「選擇立繪顯示範圍」點選或拖曳要保留在畫面中央的位置（方向鍵可微調，「置中」還原）。整張圖依原比例顯示；白框是角色檔案立繪欄（右緣斜切）看得到的範圍，虛線斜框是角色陣容收合立繪條看得到的範圍，右側預覽是兩處的實際形狀，兩張預覽一樣高，高度依側欄寬度縮放，視窗再高也不會一大一小。陣容的尺寸取自上次顯示陣容時量到的立繪條，從未開過陣容時依視窗大小估算。按「設為立繪」後既有角色立即寫入，不必再按「儲存角色」；新角色隨第一次儲存寫入。之後要改位置，按立繪欄左下的「調整顯示範圍」。
6. 刪除角色：在角色檔案收藏鈕右邊的「更多操作」（⋯）選單選「刪除角色」，作品格同樣從這裡刪除；新角色存檔前沒有這個選單。選單是原生 Popover，展開後焦點在第一項，可用上下方向鍵、Home、End 移動，Esc、點選單外或 Tab 離開時收起。後端檢查等待中／執行中任務及其他角色的資料引用，整理共用對話，再排入檔案清理。

桌面刪除角色與放棄未儲存變更共用確認框。預設聚焦「取消」，按 Esc 或點擊框外會回到角色檔案，保留正在編輯的內容；取消刪除後焦點回到 ⋯ 按鈕。在角色檔案按 Esc 會由內而外收起，收完後回角色陣容，有未儲存的變更時先開出「放棄未儲存的變更？」確認框（由 Esc 開出的確認框會等這一下按鍵處理完才顯示，不會一閃就消失）。返回鈕、切換工作區、任務捷徑與首頁鈕同樣先經過這個確認。[桌面彈窗退場](../02-interfaces/motion.md)

角色陣容一個角色都沒有時顯示「還沒有角色」與「新增第一個角色」；篩選後沒有結果時有「清除篩選」。

角色檔案的「我的產出」依縮圖比例排成等高列，只建立可視範圍及附近的列。改變面板寬度後會重排列，也能直接捲到最後一張。點圖仍可檢視完整清單。[角色產出](../../desktop/ui/src/components/characters/CharacterWorks.vue)

## 資料與其他功能的關聯

`records(kind=character)` 的 `id` 也是角色所屬紀錄的 `character`。立繪存在角色資料的 `portraitId`，顯示位置存在 `portraitFocus`（`x`、`y` 為 0–1，相對於整張圖）。角色檔案、角色陣容與兩者之間的轉場都依這個位置把圖擺在中央（轉場中的立繪隨外框收放平順地移到對應範圍），貼邊時停在圖的邊緣，不露出空白。角色陣容、角色檔案的立繪欄、模糊底圖、右下三角形與轉場分身都讀立繪的顯示版 `/files/<imageId>?field=display`（長寬不超過 3840 × 2160 的 JPEG），不直接讀原圖：原圖多是十幾 MB 的 4K PNG，轉場時立繪一縮放，瀏覽器就要重新解碼一次（每次約 70 ms），從角色檔案返回陣容時畫面會停頓。「選擇立繪顯示範圍」與全螢幕檢視器仍讀原圖。使用者設定的立繪不會被新圖換掉；圖被刪除或從未設定時，才取該角色最早的一張圖（依序找非生成圖、收藏或保留的圖、其餘可見圖），新產生的圖不會改變這個選擇。`bodyPromptPosition` 控制身材描述放置位置。作品格也是 `records(kind=character)`，以 `desktopWork: true` 標記，`name` 與 `game` 都是作品名稱，Trigger 自動產生 `work_<亂碼>`；`workRecord` 依作品名稱找到或建立。「多人構圖」格另加 `desktopMixed: true`，Trigger 為 `group_<亂碼>`，全工作站只有一格。`generationLoras["krea2-turbo"]` 保存組合；排程時 `apply_character_defaults` 跳過停用列、保留配方已有的同名權重。舊資料的單一物件也能讀取。

立繪指定的圖片紀錄已不存在或不屬於該角色時，角色檔案會說明目前使用自動立繪或沒有替代圖。按「重新指定」即可選新圖，儲存時再次核對圖片歸屬與原設定。開啟角色檔案不會覆寫既有設定。移動或永久刪除指定圖片才會一起清除原角色的 `portraitId` 和 `portraitFocus`，略過刪除時不變。

## 限制與已知問題

角色預設 LoRA 目前只套用在 `krea2-turbo`。[多人場景](../03-generation/generation.md)時，桌面配方會帶入每位出場角色的預設並明確送出；任務歸在作品格或多人構圖格，排程時不再套用個別角色的預設與身材描述。後端檢查實際檔案、重複名稱，以及各檔 `strengthRange`（未指定時 −3 至 +3）；CLIP 範圍 −3 至 +3。未選角色便送出生成時，系統會建立或重用標有 `desktopGeneral` 的共用紀錄。

## 程式入口

[CharactersView.vue](../../desktop/ui/src/views/CharactersView.vue)（Esc、離開確認、捷徑跳轉）、[CharacterFile.vue](../../desktop/ui/src/components/characters/CharacterFile.vue)、[CharacterRoster.vue](../../desktop/ui/src/components/characters/CharacterRoster.vue)、[useRosterRail.ts](../../desktop/ui/src/components/characters/useRosterRail.ts)（循環、邊緣停留與按鍵）、[RailArrow.vue](../../desktop/ui/src/shared/components/RailArrow.vue)、[CharacterLoraStack.vue](../../desktop/ui/src/components/characters/CharacterLoraStack.vue)（樣式另見 [loraRows.css](../../desktop/ui/src/shared/loraRows.css)、[controls.css](../../desktop/ui/src/shared/controls.css)）、[CharacterWorks.vue](../../desktop/ui/src/components/characters/CharacterWorks.vue)、[PortraitFramer.vue](../../desktop/ui/src/components/characters/PortraitFramer.vue)、[CharacterAutofill.vue](../../desktop/ui/src/components/characters/CharacterAutofill.vue)、[CharacterTestTab.vue](../../desktop/ui/src/components/characters/CharacterTestTab.vue)、[desktop_assistant.py](../../backend/desktop_assistant.py)、[catalog.ts](../../desktop/ui/src/data/catalog.ts)、[display_images.go](../../backend/display_images.go)（立繪顯示版）、[studio.py](../../backend/studio.py)、[image_deletion.py](../../backend/image_deletion.py)。

角色名稱、收藏、作品歸屬及立繪會在已開的陣容與選擇器更新。編輯角色只送出變動欄位，欄位已被其他分頁更改時會提示衝突。
