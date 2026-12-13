---
category: changelog
summary: 按日期查閱變更原因及受影響頁面
keywords: [歷史, 變更紀錄, 更新]
---

# 變更紀錄

最新的一筆放在最上方。每次工作記一筆，包含日期、使用者或維護者可觀察到的改變、原因，以及更新頁面的連結。功能現況請讀[總索引](README.md)。

## 2026-12-13｜工作站後端更新與驗收

工作站已套用支援任務摘要、排程喚醒與常駐程序調整的後端。為了避免更新時中斷下載，補上[單獨啟停 Studio 與驗收步驟](06-operations/operations.md)，並釐清[服務狀態 API](02-interfaces/api.md) 計入哪些任務，以及如何另查下載狀態。

## 2026-12-13｜大量圖片換圖、歷史清理與模型載入

圖片與任務增加後，載入整面卡片及反覆重建對話和歷史會拖慢換圖。圖庫、挑片列與歷史清單改成按可見範圍繪製，提前載入鄰近列的縮圖，快速切換時先顯示縮圖。標記支援版本核對、整批回報與失敗重試。失效立繪可重新指定，快照分頁仍檢查完整選取。啟動先取任務摘要，對話按文件同步。模型校驗與服務啟動並行，排程與完成事件可即時喚醒等待中的程序。

永久刪圖同步清理相關歷史，避免空任務與檔案持續累積。同一批仍有作品時保留配方，最後一張刪除時才清掉已完成的任務、空結果與可確認歸屬的檔案。訓練快照、對話文字與其他作品保留。新增舊歷史盤點及隔離測試。

- 架構與流程　[架構](01-architecture/architecture.md)、[跨功能資料流](01-architecture/flows.md)、[儲存](01-architecture/storage.md)、[原始碼導覽](01-architecture/source-map.md)
- 桌面與介面　[API](02-interfaces/api.md)、[啟動與設定](02-interfaces/settings.md)、[完成通知](02-interfaces/notifications.md)、[大圖檢視](02-interfaces/image-zoom.md)、[背景選圖](02-interfaces/background-picker.md)
- 生成　[圖片生成](03-generation/generation.md)、[手動配方](03-generation/manual-recipe.md)、[協作](03-generation/collaborative-generation.md)、[生成檢查](03-generation/generation-capabilities.md)、[已下載模型](03-generation/checkpoint-models.md)、[LoRA 提案](03-generation/lora-proposals.md)
- 角色與素材　[角色管理](04-assets-and-refs/characters.md)、[試產對照](04-assets-and-refs/character-test.md)、[素材整理](04-assets-and-refs/assets.md)、[我的產出](04-assets-and-refs/outputs.md)、[參考資源](04-assets-and-refs/references.md)、[參考作品討論](04-assets-and-refs/reference-discussion.md)
- 訓練　[訓練素材](05-training/training-assets.md)、[資料集快照](05-training/datasets.md)、[LoRA](05-training/loras.md)
- 維護與驗證　[任務歷史](06-operations/jobs.md)、[跨頁同步](06-operations/catalog-sync.md)、[模型記憶體](06-operations/model-memory.md)、[桌面效能驗證](06-operations/desktop-performance.md)、[建置與操作](06-operations/operations.md)、[待確認事項](06-operations/issues.md)、[總索引](README.md)

## 2026-12-13｜角色立繪固定寬度並左右循環，挑片納入已整理的產出

為避免角色增加時立繪越來越窄，[角色陣容](04-assets-and-refs/characters.md)改為固定寬度，兩側顯示漸淡的相鄰立繪，滑鼠停在邊緣即可連續移動。循環沿用[篩選結果](04-assets-and-refs/roster-filters.md)，箭頭與[功能大廳](02-interfaces/lobby.md)共用。詳見[動態效果](02-interfaces/motion.md)與[原始碼導覽](01-architecture/source-map.md)。

[我的產出與挑片](04-assets-and-refs/outputs.md)取消預設只挑未整理的限制，讓已保留的產出也能重新查看。挑片列依瀏覽位置載入縮圖，避免一次讀取整列。同步核對[縮圖與顯示版](01-architecture/storage.md)、[立繪設定待確認事項](06-operations/issues.md)與[桌面驗證腳本](06-operations/operations.md)。

## 2026-12-12｜移除 NAG，Krea 2 在 CFG 1 時只用正向提示詞

為避免預設負向詞改變構圖，以及舊配方再次啟用 NAG，移除安裝、啟動與生成接線，停用 ComfyUI 的相關節點。手動配方、AI 協作與角色試產同步調整。舊工作流在預覽、匯出與執行時略過這些節點，歷史版本與成品保持原樣。

- 生成與操作更新涵蓋[圖片生成](03-generation/generation.md)、[模型能力表](03-generation/generation-capabilities.md)、[手動配方](03-generation/manual-recipe.md)、[已下載的模型](03-generation/checkpoint-models.md)、[工作流管理](03-generation/workflows.md)、[助手上下文](03-generation/assistant-context.md)、[試產對照](04-assets-and-refs/character-test.md)。
- 服務與資料更新涵蓋[系統架構](01-architecture/architecture.md)、[原始碼索引](01-architecture/source-map.md)、[跨功能流程](01-architecture/flows.md)、[儲存結構](01-architecture/storage.md)、[API](02-interfaces/api.md)、[建置與驗證](06-operations/operations.md)、[待確認事項](06-operations/issues.md)。

## 2026-12-06｜匯入的 Krea 2 工作流也套用負向提示詞

先前的 NAG 只接在內建 Krea 2 Turbo 配方與下載的 Krea 2 檔案。匯入的自訂工作流以 CFG 1 採樣、負向接 `ConditioningZeroOut`，配方雖然記了負向文字與強度，實際執行的節點圖沒有 NAG，負向完全沒有作用（此前用這些工作流生成的圖都是如此）。現在 worker 綁定工作流時，在補接的 LoRA 之後、CFG 1 的採樣器或 `BasicGuider` 前自動插入 NAG，同一模型來源的多段採樣共用一個；工作流本身已有 NAG 節點時只填入文字與強度；ComfyUI 缺少 NAG 節點時任務直接失敗。工作流檔案不修改，之後新匯入的 Krea 2 工作流也自動套用。現有 7 個 Krea 2 工作流都確認每個採樣器接上 NAG，並實際出圖驗證單階段與兩段採樣加放大。新增 `scripts/test-workflow-nag.py`。另修正生成頁 Krea 2 負向段落把模型表格截斷的排版。[圖片生成](03-generation/generation.md) · [工作流管理](03-generation/workflows.md) · [維運](06-operations/operations.md) · [原始碼地圖](01-architecture/source-map.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-06｜移除生成選角卡片內的標籤

為避免多個外觀標籤超出卡片、遮到下一列角色，移除卡片內的標籤列。選角與換角仍可用上方的標籤篩選或搜尋。[圖片生成](03-generation/generation.md)

## 2026-12-06｜圖片生成可直接選出場角色的造型

為了在選角時完成換裝，生成設定與手動配方都在角色卡提供造型選單。每位角色的選擇各自存在配方，可繼續使用角色檔的預設。[圖片生成](03-generation/generation.md) · [角色造型](04-assets-and-refs/character-outfits.md) · [手動配方](03-generation/manual-recipe.md) · [對話方案](03-generation/collaborative-generation.md) · [跨功能流程](01-architecture/flows.md) · [資料表](01-architecture/storage.md) · [建置與驗證](06-operations/operations.md)

## 2026-12-06｜在角色檔選造型並帶入提示詞

為免換裝時逐段複製提示詞，同一個角色現在可管理多套造型，選好即可帶入新配方或試產。[角色造型](04-assets-and-refs/character-outfits.md) · [角色管理](04-assets-and-refs/characters.md) · [試產對照](04-assets-and-refs/character-test.md) · [圖片生成](03-generation/generation.md) · [手動配方](03-generation/manual-recipe.md) · [跨功能流程](01-architecture/flows.md) · [資料表](01-architecture/storage.md) · [API](02-interfaces/api.md) · [建置與驗證](06-operations/operations.md) · [總索引](README.md)

## 2026-12-06｜新增提示詞寫法參考

把參考作品中的動作、道具、鏡位、視線、裁切與留白整理成可選用的描述手法，供無字人物插畫查閱。不新增固定模板，也不改生成行為。[人物主導的構圖描述](07-prompt-writing/character-led-composition.md) · [參考資源與外部作品](04-assets-and-refs/references.md) · [總索引](README.md)

## 2026-12-06｜只看背景時幻燈片繼續換圖

按眼睛進入「只看背景」後，幻燈片原本會停在當下那張，與「觀看期間繼續播放」的設計不符。原因是大廳把「介面收起」也算成鎖定，換圖計時器跟著停掉。現在 App 另外傳 `slidesActive` 給大廳，只在進出功能頁或開設定時暫停換圖，只看背景與其收起、展開轉場期間照常播放。[首頁背景測試](../scripts/test-desktop-lobby-background.py)改用蓋層透明度判斷收起，原本失敗的兩個斷言已通過，並從待確認事項移除。[首頁背景](02-interfaces/lobby-background.md) · [首頁只看背景與全螢幕](02-interfaces/lobby-presentation.md) · [建置與驗證腳本](06-operations/operations.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-05｜關閉桌面版會一併停止本機服務

過去關閉桌面版只存好分頁就結束，Studio 與 ComfyUI 留在背景；下次開啟時沿用舊的服務，改了後端程式也要另外執行 `Stop.cmd` 才會生效。現在關閉視窗（或關掉最後一個分頁）時，外殼存好分頁後依序停止 Studio 與 ComfyUI（和 `Stop.cmd` 相同）才結束。還有任務在排隊或執行時先詢問：選「是」隱藏視窗，等任務全部完成後自動停止並結束，等待期間系統匣圖示顯示剩餘任務數，點它可叫回工作室並取消關閉；選「否」回到工作室。`GET /api/status` 多回傳排隊與執行中的任務數 `active` 供外殼判斷。實測開啟後關閉，App 結束且 8189、8190 都已釋放；有任務時的等待流程尚未實測。[桌面設定、導覽與圖片檢視](02-interfaces/settings.md) · [第一次使用](06-operations/getting-started.md) · [後端 API 一覽](02-interfaces/api.md) · [整體架構與服務邊界](01-architecture/architecture.md) · [換機重建](06-operations/migration.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-05｜Krea 2 可以使用負向提示詞（NAG）

Krea 2 Turbo 蒸餾成 CFG 1，CFG 1 時 KSampler 不算負向分支，所以過去 Krea 2 的負向提示詞實際上沒有作用；原本「開第二階段才用負向提示詞」的規則也一樣無效，因為第二階段沿用同一個 CFG 1。現在 ComfyUI 加裝 [ComfyUI-Krea2-NAG](https://github.com/iljung1106/ComfyUI-Krea2-NAG)：CFG 1 且有負向文字時，在 LoRA 串之後插入 `Krea2NormalizedAttentionGuidance`，在注意力層把畫面推離負向文字，兩個階段都套用；CFG 不是 1 時改照一般 CFG 使用負向文字。內建 Krea 2 Turbo 與已下載的 Krea 2 家族檔案共用這個規則。

手動配方的 Krea 2 不再隱藏負向框，CFG 1 時多一個「負向強度」滑桿（NAG 的 `phi`，預設 4，範圍 0–20，參數 `negativeStrength`，帶回圖片生成時沿用）。能力表把 Krea 2 的 `negative` 改為 `always`，預設負向字串改為解剖、手部與臉部常見錯誤的一組標籤；換到 Krea 2 而負向框是空的時自動填入，助手也從這組開始寫。生成前檢查不再對 Krea 2 的負向提示詞發出「不會生效」的提醒，並檢查負向強度的範圍。角色試產的負向 Prompt 也因此開始實際生效。同種子實測：負向「big wings」讓翅膀明顯縮小，「black hair, brown hair」讓髮色變淺；每張多花約 50% 時間。尚未實際出圖的組合列入待確認。[圖片生成](03-generation/generation.md) · [手動配方](03-generation/manual-recipe.md) · [模型能力表與生成前檢查](03-generation/generation-capabilities.md) · [試產對照](04-assets-and-refs/character-test.md) · [安裝、建置、啟停與診斷](06-operations/operations.md) · [整體架構與服務邊界](01-architecture/architecture.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-05｜從 Civitai 下載 LoRA 時重新抓得到封面

從參考圖下載 Civitai LoRA 後，資料卡一直沒有封面（`coverStatus` 為 `unavailable`）。原因是 Civitai 的圖片 CDN 現在把 `image.civitai.com` 的原圖 301 轉到 `blobs-b2.civitai.com`，而封面下載不跟隨轉址，只接受第一次就回 200。現在逐次跟隨轉址，最多 3 次，每一跳都要是 https 的 `civitai.com` 或其子網域，轉到其他主機或轉址次數過多就放棄；下載封面仍不帶金鑰。`scripts/check-k2-download.py` 補上轉到子網域、轉到外部主機與轉址過多三種情況。[從參考圖下載 Civitai LoRA](04-assets-and-refs/civitai-install.md)

## 2026-12-05｜工作流可使用 MKL 配色與 Ultimate SD 分塊放大

為執行帶有原版配色與分塊重繪的參考工作流，在 ComfyUI 啟動清單加入 KJNodes 與 UltimateSDUpscale，並記錄對應的套件版本與重建方式。[整體架構與服務邊界](01-architecture/architecture.md) · [安裝、建置、啟停與診斷](06-operations/operations.md) · [換機重建](06-operations/migration.md)

## 2026-12-05｜參考作品的配方讀得到 rgthree Lora Loader Stack 與 LoRA Studio 的 LoRA

參考資源有幾張 ComfyUI 作品的配方只列模型與放大模型，沒有 LoRA。原圖其實有接到採樣器的 LoRA 節點，只是解析程式不認得：一種是 rgthree「Lora Loader Stack」，欄位是 `lora_01`／`strength_01` 這種扁平字串，不是 Power Lora Loader 的 `{on, lora, strength}` 物件；另一種是「LoRAStudio_Manager」，LoRA 清單只存在畫布 `workflow` 的節點屬性，API `prompt` 裡只有總開關。現在兩種都會讀出名稱與模型／CLIP 強度（Stack 名稱為 `None` 或強度 0 的列不列入，LoRA Studio 依節點 ID 從畫布補回，總開關關閉時整組不算），解析版本跟著升級，重新整理參考資源即重讀。另存工作流取消勾選 LoRA 時，Stack 的列改為 `None`、LoRA Studio 的畫布清單改為停用。整個參考庫重掃後，有接上 LoRA 節點卻讀不到 LoRA 的作品從 4 張降為 0 張。`scripts/test-workflow-loras.py` 補上兩種節點的解析與移除測試。從參考作品另存時只送 API 圖、不帶 LoRA Studio 清單的影響列入待確認。[參考資源與外部作品](04-assets-and-refs/references.md) · [工作流管理](03-generation/workflows.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-05｜打開工作流不再停頓，各處小圖改用縮圖

從工作流管理打開產出多的工作流時，畫面會停住半秒以上。追查發現詳情的「產出」牆每格（172px 高）、卡片封面與主視覺都直接讀 4K PNG 原圖，打開一次要解碼三十多張、合計約 2.2 秒。卡片與作品牆改用縮圖，主視覺改用顯示版；參考作品新增 `/api/artworks/display`（存在縮圖快取旁，參考資源掃描時一併清理）。實測打開詳情時停格合計從約 1750 ms 降到約 70 ms，工作流庫從約 300 ms 降到 0。

順帶檢查其他工作區，同樣把小格子的原圖換成縮圖：圖片生成的對話列表角色頭像（只畫 14 × 18px，原本 33 個都讀原圖）、角色與 LoRA 選擇器、方案摘要、生成結果與右欄縮圖、訊息與輸入框的附件，LoRA 一覽卡片封面、詳情的效果圖與參考作品格、資料集快照與訓練面板，篩片底部列、刪除確認框與工作流確認框。共用函式為 `tileArt()` 與 `smallUrl()`，規則寫進開發規範。檢視器、篩片大圖、參考作品與 LoRA 詳情的單張大圖仍讀原圖。[工作流管理](03-generation/workflows.md) · [專案開發規範](01-architecture/development-standards.md) · [LoRA 一覽與效果預覽](05-training/loras.md) · [轉場與動態效果](02-interfaces/motion.md) · [資料表、磁碟與命名](01-architecture/storage.md) · [後端 API 一覽](02-interfaces/api.md)

## 2026-12-05｜補上公開 LoRA 配比的工作流重建說明

公開作品有時只附一個 LoRA 強度，也可能保存完整節點圖。補上核對啟用節點與權重版本的方法，以及如何在工作流備註記錄來源和本機替代設定，方便再次生成時比對。[工作流管理](03-generation/workflows.md)

## 2026-12-04｜從角色檔案返回角色陣容不再停頓

從角色檔案返回陣容時，畫面會在轉場中途與結尾各停一下。效能追蹤顯示主執行緒並不忙，是立繪原圖（多為 4K、十幾 MB 的 PNG）在轉場縮放時被瀏覽器反覆重新解碼，每次約 70 ms，合成器等圖解完才能出下一幀；實測每次返回掉 5 幀、最長 83 ms。後端新增圖片顯示版 `/files/<id>?field=display`：長寬不超過 3840 × 2160 的 JPEG，第一次由原圖產生並存進 `runtime/cache/display/`，Studio 啟動時清掉已失效的檔案。角色陣容、角色檔案立繪欄、模糊底圖、右下三角形與轉場分身改讀顯示版，同樣操作實測不再掉幀；「選擇立繪顯示範圍」與檢視器仍讀原圖。新增 `display_images_test.go` 驗證轉檔、快取與清理。[角色管理](04-assets-and-refs/characters.md) · [資料表、磁碟與命名](01-architecture/storage.md) · [後端 API 一覽](02-interfaces/api.md)

## 2026-12-03｜外觀模式新增「自訂」，可自選背景與文字顏色；移除頁尾的首頁背景摘要

原本只有白天與黑夜兩種固定配色。「外觀模式」新增「自訂」，白天、黑夜維持原本的一種配色；選自訂時可自選背景與前景（主要文字）顏色，卡片、浮起層、次要文字、小字、線條與格線都由這兩個顏色推算，次要文字與小字自動維持至少 6:1 與 4.5:1 的對比，前景與背景對比不足 4.5:1 時提醒。背景夠亮時以白天為基底、否則以黑夜為基底。啟動畫面也會用自訂的顏色。主色調原本的調色盤抽成共用的 `ColorPicker`，主色調、背景與前景共用。

設定目錄已有「首頁背景」分頁，頁尾右側的背景摘要（顯示檔名的縮圖捷徑）重複且檔名很長，已移除，頁尾只留「重設全部」與「完成」。首頁背景測試改為點分頁切換。[桌面設定、導覽與圖片檢視](02-interfaces/settings.md) · [首頁背景](02-interfaces/lobby-background.md) · [資料表、磁碟與命名](01-architecture/storage.md) · [安裝、建置、啟停與診斷](06-operations/operations.md)

## 2026-12-03｜設定面板改成左側分組目錄，換頁沿斜邊擦入

設定頁籤加到五個後，橫排頁籤越來越擠。改成標題下方左側直列目錄，分「個人化」（介面外觀、首頁背景、通知）與「工作站」（記憶體、Civitai，只在正式介面顯示）兩群；整欄沿面板 −10° 斜邊傾斜，面板加寬 156px，內容區維持原本寬度。換頁時新內容沿斜邊擦入，方向依目錄上下而定，精簡動態直接換頁。目錄可用上下或左右方向鍵與 Home、End 操作；面板窄於 720px 時改回橫向頁籤。首頁背景測試的鍵盤斷言原本期待 End 停在「通知」，但正式介面自 Civitai 頁籤加入後最後一頁就不是通知，已改成 End 到 Civitai、再按兩次 ↑ 回到通知。[桌面設定、導覽與圖片檢視](02-interfaces/settings.md) · [轉場與動態效果](02-interfaces/motion.md)

## 2026-12-03｜參考縮圖存成快取並以平均色佔位，可查看與釋放模型記憶體

參考資源的縮圖原本每張都要現場開一個 Python 行程從原圖縮小、沒有存下來（實測每張 600～800 ms，最多同時 3 張），瀏覽器每次顯示還要回伺服器確認，捲動時就會先看到一塊塊白色。現在縮圖第一次產生後存在 `runtime/cache/artwork-thumbs/`（之後約 10～20 ms），參考資源掃描後在背景先補做；帶版本的原圖與縮圖網址改成長期快取；作品牆在縮圖載入前用該圖的平均色當底色，載入後淡入。原圖被刪、換檔或搬走時，下次掃描會清掉對應的縮圖。順帶核對了其他刪除入口：刪除角色圖片會把原圖與縮圖一起排入清理，刪除角色整個資料夾移除，縮圖都會跟著刪；全域參考（服裝、姿勢、LoRA 封面）目前沒有刪除操作。

另外，ComfyUI 生成完會把模型留在記憶體（以 SDXL 系實測載入後從 2.8 GB 增加到約 11 GB），之前只有重開才會放掉。設定新增「記憶體」頁籤，可查看用量、立即釋放，並設定閒置自動釋放（預設不釋放，維持 ComfyUI 原本行為）。[模型記憶體](06-operations/model-memory.md) · [參考資源與外部作品](04-assets-and-refs/references.md) · [資料表、磁碟與命名](01-architecture/storage.md) · [後端 API 一覽](02-interfaces/api.md) · [桌面設定、導覽與圖片檢視](02-interfaces/settings.md)

## 2026-12-03｜參考資源點圖時作品牆不再整面閃白

作品多時，在參考資源點一張圖打開詳情欄，作品牆在詳情欄展開的動畫期間逐格變窄、重新分列，每次分列都把整排縮圖拆掉重建，縮圖要重新畫上，白底下看起來就是整面閃爍；點同一張收起時更嚴重（實測約 900 張縮圖被重建）。現在每張縮圖依算好的座標擺放、以作品 ID 為鍵，分列改變只移動位置，畫面內的縮圖不再重建，只補上捲進範圍的縮圖。[參考資源與外部作品](04-assets-and-refs/references.md)

## 2026-12-03｜帶入的種子不再被接成另一個數字，已下載的模型實際跑過一張

從參考資源帶入、中繼資料把種子記成文字的作品（A1111 一類的格式）時，配方裡的種子是字串，排入時加上張數序號會變成字串相接：原圖的種子 7 會送成 70，所以「照原配方生成」其實不是用原本的種子。這個問題在圖片生成重構之前就存在。現在帶入時轉成數字，先前存下的草稿與對話在排入時也會轉換。

另外在實際的服務與 ComfyUI 上，從手動配方選一個 SDXL 系的已下載模型，不帶 LoRA 跑完一張文生圖，確認這條路徑可以出圖；SDXL 系搭配 LoRA 與局部重繪仍待實測。[圖片生成](03-generation/generation.md) · [已下載的模型與模型家族](03-generation/checkpoint-models.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-03｜修改原圖沿用原任務的模型和工作流

修正選來源圖時切回 Anima 的問題。「修改既有的圖」現在依原任務辨認工作流，保留手動選擇。內建 Krea 2 支援圖生圖，可辨認採樣入口的工作流也能使用原 VAE 編碼來源圖。[圖片生成](03-generation/generation.md) · [模型能力與檢查](03-generation/generation-capabilities.md) · [工作流庫](03-generation/workflows.md) · [我的產出](04-assets-and-refs/outputs.md) · [跨功能資料流](01-architecture/flows.md) · [入門指南](06-operations/getting-started.md)

## 2026-12-02｜生成方案卡可點來源圖與助手參考圖看原圖

「這次怎麼生成」原先只列出圖片。現在可點該版方案的縮圖或檔名檢查細節；舊方案原圖失效時，可開啟同版任務實際使用的輸入副本。[對話方案、生成與成品檢視](03-generation/collaborative-generation.md) · [大圖縮放與拖曳](02-interfaces/image-zoom.md)

## 2026-12-02｜重現原圖時為下載的 Krea 2 模型接上文字編碼器與 VAE

原本工作站會向只含擴散權重的模型檔取文字編碼器，導致生成在採樣前失敗。現在依檔頭辨認 Krea 2，沿用選到的權重與 LoRA，並補載所需的獨立元件。排入前會提示缺少的配套檔。[圖片生成](03-generation/generation.md) · [已下載的模型與模型家族](03-generation/checkpoint-models.md) · [待確認事項](06-operations/issues.md)

## 2026-12-02｜參考圖配方補讀 LoRA 雜湊及 Civitai 模型版本

部分 PNG 將 LoRA 放在 `Hashes`，並用 AIR 識別碼標記 checkpoint 版本，舊版會漏列 LoRA，也可能用本機別名找不到模型。重新整理參考資源後，既有圖片會補上可辨識的 LoRA 和模型來源。[參考資源與外部作品](04-assets-and-refs/references.md) · [從參考圖下載模型](04-assets-and-refs/reference-model-install.md)

## 2026-12-02｜下載的模型可以直接選來生成，LoRA 相容改依模型家族判斷

原本能生成的模型只有 Anima、Krea 2、MOSS 三個寫好的定義，從參考資源下載的模型只是收進本機，選不到也用不了；LoRA 能不能用也只看這三個模型各自的登錄清單。現在放在 `shared_models/checkpoints` 的模型會出現在手動配方的模型清單，可以做文生圖、圖生圖與局部重繪，步數、CFG、採樣器、尺寸與 CLIP 跳過層數採用該模型家族的官方建議值。

模型與 LoRA 各有家族（SD 1.5、SDXL 與它的 Illustrious、Pony、NoobAI 變體等），直接從檔頭判斷，所以自己放進資料夾的檔案也認得；LoRA 的家族和模型的架構相同就能用，不必另外登錄。任一邊判斷不出來時放行，交給實際執行決定。三個內建模型的規則沒有改。

從參考資源帶入時，原圖的模型已安裝就直接選用它，不再一律改用 Anima。參考資源的 LoRA 標示改為：本機沒有能搭配的模型時才提醒。助手會依模型的家族撰寫提示詞。這項功能還沒有在實際的 ComfyUI 上跑過，已列入待確認事項。[已下載的模型與模型家族](03-generation/checkpoint-models.md) · [模型能力表與生成前檢查](03-generation/generation-capabilities.md) · [圖片生成](03-generation/generation.md) · [手動配方、提示詞模板與批次變體](03-generation/manual-recipe.md) · [助手用量與方案複核](03-generation/assistant-context.md) · [參考資源與外部作品](04-assets-and-refs/references.md) · [從參考圖下載模型](04-assets-and-refs/reference-model-install.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-02｜重構前能跑的請求不再被新的檢查擋下

把圖片生成重構前後兩個版本的後端各自取出，用同一批約九千筆請求（各模型、生成方式、圖片與 LoRA 的組合、數值的邊界）跑過一遍，找出「以前能排入並執行、現在被拒絕」的情況並逐項修掉。原則改為：排程前的檢查只擋 worker 一定會失敗的請求。

修正的項目：Krea 2 的 LoRA 強度改回用每個 LoRA 自己的範圍（原本被統一限制在 ±3，強度範圍較大的滑桿類 LoRA 與存了這類預設的角色會排不進去）；Anima 的文生圖、圖生圖、局部重繪可以附帶服裝圖，文生圖附帶的參考圖會被忽略，這些以前就能跑；整數欄位給小數、布林，以及 LoRA 的啟用欄位給 `null` 或 `0`，都照 worker 原本的轉換處理；空白的提示詞後端照樣執行，改由桌面自己在排入前擋；舊請求的服裝文字引導欄位恢復作用；沒帶角色時送過大的來源圖，沿用那張圖原本的角色。

桌面前端另有兩處：模型清單裡的 Anima LoRA 不在前端的可用清單而被誤判成沒安裝，以及目錄上的基底被改過或記錯時把後端收得下的 LoRA 判成不相容。現在 Anima 的 LoRA 以後端回報的清單為準，清單裡有就放行。帶入參考作品時，原圖小於 1 的重繪幅度也恢復帶進配方。

局部重繪的來源圖沒有透明像素時仍然擋下：舊版會執行，但遮罩是空的，成品等於原圖。[模型能力表與生成前檢查](03-generation/generation-capabilities.md) · [圖片生成](03-generation/generation.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-02｜模型與 LoRA 的下載有進度、可取消，離開畫面再回來仍看得到

從參考資源下載模型或 LoRA 時，畫面原本只有一顆寫著「下載中…」的按鈕，沒有進度，離開再回來就像沒在下載一樣，也看不出是完成還是失敗。下載其實一直在背景執行，只是沒有地方顯示。現在每筆下載都有自己的紀錄：參考資源的那一列直接顯示進度條、已下載與總量、速度、剩餘時間與「取消」，任務監控多一區「下載」，頂列的任務捷徑也會顯示下載中的數量。下載完成後不論停在哪個畫面，安裝狀態都會自動更新。失敗、取消或中斷時顯示原因並可重試。

原圖記錄的雜湊和 Civitai 發布檔不同時，下載發布檔後那一列仍顯示「未安裝」，容易被當成下載失敗。現在多一種狀態「已安裝發布檔」，說明這是同名模型的發布版本。先前已經下載好的發布檔，把那一列展開一次就會補上關聯。[下載進度與下載紀錄](04-assets-and-refs/download-tasks.md) · [從參考圖下載模型](04-assets-and-refs/reference-model-install.md) · [從參考圖下載 Civitai LoRA](04-assets-and-refs/civitai-install.md) · [參考資源與外部作品](04-assets-and-refs/references.md) · [任務監控、即時預覽與歷史](06-operations/jobs.md) · [資料表、磁碟與命名](01-architecture/storage.md) · [後端 API 一覽](02-interfaces/api.md)

## 2026-12-02｜輸入框下方收成一行摘要與一個視窗，帶入時停用不能用的 LoRA，斜框裡的圖鋪滿

圖片生成重構後，新對話的輸入框下方疊了設定標籤、重現原圖、預設提示詞、起頭方式卡片與靈感五層按鈕，帶入參考作品時比重構前還多。現在只留一行「這次要做」摘要，只列出有設定的項目；點它開啟「這次要做什麼」視窗，左欄選用途、角色與參考圖，右欄即時顯示會怎麼生成，按「套用」才生效。重現原圖成為其中一個用途，選了之後直接排入，可勾「換一個種子」。進行中的對話頂部換成同一行摘要，輸入框的換角與三個改編方向收成一顆「改編方向」。靈感改成輸入框空著時輪替的例句；視窗裡的額外說明與 AI 助手選擇移除，因為輸入框與對話頂部已經有。

從參考資源帶入用別的基礎模型畫的作品時，配方換成工作站的模型，卻把原模型的 LoRA 原樣帶進來，按下生成才被後端擋下，訊息還讓人以為沒裝好。現在帶入時就把不能用的 LoRA（基礎模型不同，或沒有安裝）關掉並說明數量；排入前的檢查新增這兩種情況並可一鍵停用；後端的訊息會說明這是哪一種基礎模型的 LoRA；參考資源頁在「已安裝」旁標出生成用不上的基礎模型。

固定大小的斜切圖框（設定視窗與手動配方的圖片格、角色與 LoRA 選擇卡、任務監控的預覽等七處）原本把圖完整縮進框裡，比例不合時兩側留白，現在一律鋪滿。[圖片生成](03-generation/generation.md) · [模型能力表與生成前檢查](03-generation/generation-capabilities.md) · [參考資源與外部作品](04-assets-and-refs/references.md) · [參考圖改編預設](04-assets-and-refs/reference-discussion.md) · [原始碼導覽](01-architecture/source-map.md) · [專案開發規範](01-architecture/development-standards.md) · [安裝、建置、啟停與診斷](06-operations/operations.md)

## 2026-12-02｜圖片生成的介面文字隨語言切換，自己切換生成方式後不再顯示對不上的用途

以英文、日文、簡體中文在 1366 與 1024 兩種寬度操作圖片生成重構過的畫面並逐張檢查：版面沒有溢出或互相擠壓，但方案卡、輪次、對話串、手動配方、配方側欄、選圖器等約 45 處文字，以及資料層的 19 則錯誤與提示訊息寫死成繁體中文，切換語言後仍顯示中文。現在都搬進 `i18n/sections/generateExtra.ts`，四種語言各有對應文字。

設定列最前面的「模型與生成方式」標籤原本和其他標籤一樣截斷在固定寬度，英文、日文會看不到生成方式；改為不截斷，放不下時整顆換到下一列。使用者自己在手動配方切換生成方式後，和先前用途對不上時用途會被拿掉，避免方案卡寫著「保留構圖」實際卻是文生圖。

還不會跟著語言換的文字記在待確認事項：後端依節點結構產生的工作流標籤（例如「N 段採樣」）、後端的錯誤訊息，以及其他工作區尚未搬移的元件。[圖片生成](03-generation/generation.md) · [原始碼導覽](01-architecture/source-map.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-02｜來源圖過大先縮小，自訂工作流檢查圖片節點，成品可一鍵調整接近程度

圖生圖是用來源圖的原尺寸去編碼。選「保留構圖」時參考作品會原樣當來源圖，尺寸超過模型上限時可能很慢或顯存不足。現在來源圖的長邊超過模型尺寸上限時，後端先等比縮小一份再使用，原圖不動，遮罩一併保留。

選用自訂工作流時，要送的圖比工作流的圖片輸入節點多，原本要等任務開跑才失敗，現在排入前就擋下並說明。以來源圖為底的輪次完成後多了「更接近原圖」「差異更大」，以同一份配方調整重繪幅度再生成一張。

設定視窗在確認前標示圖片用途的推算，改用資料層和套用時同一段邏輯，先前記在待確認事項的不一致已解決。移除後端舊網頁版留下的服裝引導參數。待確認事項新增兩項：自訂工作流的提示詞擴寫節點沒有偵測；生成流程的修改還沒有實際跑過任務。[圖片生成](03-generation/generation.md) · [模型能力表與生成前檢查](03-generation/generation-capabilities.md) · [工作流管理](03-generation/workflows.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-02｜助手取得模型能力、用途與提示詞寫法，回覆不合規時局部修正

助手原本不知道哪些模型只能文生圖、各生成方式需要哪張圖、尺寸上限是多少，也沒有各模型的提示詞寫法。現在每次協作請求都附上目前模型的能力摘要與使用者選的用途，指示補上對應的規則：只支援文生圖的模型把構圖寫進文字、依模型的寫法與前綴撰寫、跨模型時轉寫而不沿用原模型的品質詞與 LoRA 觸發詞。Anima、Krea 2 Turbo、MOSS Image Heal 的寫法記在能力表，字串已對官方原頁核對。

助手的方案可以用圖片標籤指定來源圖、調整重繪幅度與參考強度、回報它判斷的用途。回覆不合規時不再整份退回：選了需要圖的生成方式卻沒給圖就改回文生圖，LoRA 建議只略過不合規的項目，三項創作說明沒寫齊只是不顯示，數值超出範圍會請助手重出一次，查完資料又要求查詢時請它依手上的資料作答。工作站調整過的事列在方案卡上。[助手用量與方案複核](03-generation/assistant-context.md) · [對話方案、生成與成品檢視](03-generation/collaborative-generation.md) · [模型能力表與生成前檢查](03-generation/generation-capabilities.md) · [對話中的 LoRA 建議與確認](03-generation/lora-proposals.md) · [安裝、建置、啟停與診斷](06-operations/operations.md)

## 2026-12-02｜新對話改為一份預設提示詞清單，選用途決定生成方式，可直接重現原圖

新對話畫面原本有工作內容卡、改編預設、靈感三組做的事相近的按鈕，起頭還要在設定視窗逐欄填寫。現在整併成一份「預設提示詞」清單：選一筆就填入提示詞並設定用途，缺什麼才問什麼（例如還沒選角色才開角色選擇）。

用途決定生成方式，不再由原圖的參數推測：保留構圖的方向（替換角色、重設光影）在 Anima 會把參考作品放進來源圖並切成圖生圖，重繪幅度起始值分別是 0.6 與 0.4；借風格的方向維持文生圖；借姿勢把作品放進動作參考。帶入參考作品而沒有另外選擇時是借風格。只支援文生圖的模型做不到以原圖為底，會留在文生圖並在方案卡標示保真度為「近似」。方案卡新增用途與保真度兩列。

帶入參考作品後可按「照原配方生成」或「同配方換種子」，不經過助手直接排入一張。新增 `test-generation-intents.py`。以原圖為底時來源圖不會縮放的風險記在待確認事項。[圖片生成](03-generation/generation.md) · [參考圖改編預設](04-assets-and-refs/reference-discussion.md) · [對話方案、生成與成品檢視](03-generation/collaborative-generation.md) · [安裝、建置、啟停與診斷](06-operations/operations.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-02｜方案卡與手動配方顯示還不能生成的原因與一鍵修正，圖片標示用途

方案卡新增「這次怎麼生成」區塊，列出生成方式、送進生成的圖與只給助手看的圖。方案或手動配方還不能生成時，生成按鈕上方逐項列出原因並停用按鈕，可以一鍵修正：用參考圖當來源圖、改成文生圖、調整到範圍內、停用 LoRA。原本只在按下生成後才以錯誤訊息呈現。

風格參考、來源圖、服裝圖、動作參考在設定列、設定視窗、方案卡與手動配方都標示是「送進生成」還是「給助手看」；設定列新增「模型・生成方式」與「來源圖」標籤。設定視窗移除風格參考的強度滑桿（它不進採樣器，滑桿沒有作用），來源圖的格子在生成方式需要時也會出現。手動配方的比例按鈕不再超過模型尺寸上限，基底不同的 LoRA 不能開啟。

沒有選角色的對話用來源圖生成時，原本會被「使用來源圖時請先選角色」擋下，現在來源圖掛在「自由創作」那一格名下。新增 `test-generation-roles.py`。設定視窗推算生成方式的已知不一致記在待確認事項。[圖片生成](03-generation/generation.md) · [對話方案、生成與成品檢視](03-generation/collaborative-generation.md) · [手動配方](03-generation/manual-recipe.md) · [模型能力表與生成前檢查](03-generation/generation-capabilities.md) · [安裝、建置、啟停與診斷](06-operations/operations.md) · [已知問題與待確認事項](06-operations/issues.md)

## 2026-12-02｜模型能力表，排入前的檢查改為前後端共用一套規則

「模型支援哪些生成方式、每種方式需要哪些圖」原本分散寫在前端的模型定義、兩份圖片格規則與後端排程裡，彼此不一致時介面允許的狀態會被後端拒絕。現在集中到 `configs/generation-capabilities.json`，前端與後端各有一份逐條對應的檢查，由 `test-generation-check.py` 對三千多筆請求比對結果一致，並確認實際排程只接受沒有問題的請求。

排入前會擋下並說明原因的情況增加：模型不支援的生成方式或圖片輸入、超出範圍的數值、不支援 LoRA 的模型、Anima 清單裡找不到的 LoRA、還沒畫遮罩的局部重繪。這些原本要等任務開跑才失敗。排程時查不到圖或工作流的訊息改為說明查的是什麼，一輪多張時指出是第幾張。前端的訊息有四種語言。[模型能力表與生成前檢查](03-generation/generation-capabilities.md) · [圖片生成](03-generation/generation.md) · [安裝、建置、啟停與診斷](06-operations/operations.md) · [原始碼導覽](01-architecture/source-map.md)

## 2026-12-02｜生成前檢查必要的圖，帶入參考作品不再誤判成圖生圖

從參考資源帶入一張作品後按生成，會只看到「找不到指定的專案項目」。原因是帶入時只要原圖記錄的 denoise 小於 1 就把生成方式設成圖生圖，卻沒有來源圖。現在帶入一律從文生圖開始；圖生圖、局部重繪、參考圖生成缺少必要的圖時，前端在排入前就擋下並說明缺哪一張，後端也改回報具體訊息。手動配方的送出鈕在送出期間停用，連按不會排入兩輪。新增 `test-generation-inputs.py`。已保存的對話若仍是圖生圖而沒有來源圖，按生成時會看到新的說明，到手動配方補圖或改成文生圖即可。[圖片生成](03-generation/generation.md) · [手動配方](03-generation/manual-recipe.md) · [參考資源與外部作品](04-assets-and-refs/references.md) · [安裝、建置、啟停與診斷](06-operations/operations.md)

## 2026-12-02｜MOSS Image Heal 預設步數改為官方建議值

MOSS Image Heal 的預設步數由 16 調為 25，對齊 ComfyUI 官方範本（`er_sde` 配 25 步）；原本的 16 只是模型說明比較圖使用的設定，不是建議值。Anima（30 步）與 Krea 2 Turbo（8 步）核對後已符合官方建議，沒有變動。只影響之後新開的對話與配方。圖片生成頁補上各模型預設值的依據。[圖片生成](03-generation/generation.md)

## 2026-12-01｜重新建置後不再載入舊版介面

`/desktop/` 的 `index.html` 等未帶雜湊的檔案改回 `Cache-Control: no-cache`，`assets/` 下帶內容雜湊的檔案才長期快取。原本沒有快取標頭，WebView2 會依推估快取舊的 `index.html`，重新建置後開 App 仍載入舊區塊，延遲載入的功能因舊 CSS 已刪除而出現「Unable to preload CSS」。更新前已快取的舊頁面，在 App 按一次重新整理即會換成新版。[架構](01-architecture/architecture.md) · [建置與啟停](06-operations/operations.md)

## 2026-12-01｜原圖模型雜湊不同時可另行下載發布檔

模型候選會顯示原圖與發布檔的雜湊及差異說明，讓使用者可明確選擇另一個可核對的檔案。下載後獨立顯示候選的安裝狀態。[模型下載](04-assets-and-refs/reference-model-install.md) · [資料流](01-architecture/flows.md) · [API](02-interfaces/api.md) · [儲存](01-architecture/storage.md)

## 2026-12-01｜參考圖的模型可從安裝狀態核對來源與下載

模型列整合狀態、來源、雜湊比對與下載，可在原處安裝相符的 Civitai checkpoint 或清單模型。舊參考圖重新整理即套用。[模型下載](04-assets-and-refs/reference-model-install.md) · [參考資源](04-assets-and-refs/references.md) · [設定](02-interfaces/settings.md) · [API](02-interfaces/api.md) · [資料流](01-architecture/flows.md) · [儲存](01-architecture/storage.md) · [索引](README.md)

## 2026-12-01｜Civitai LoRA 安裝時自動取得首頁封面

為讓下載的 LoRA 在一覽中容易辨認，安裝後會儲存模型首頁的首張靜態展示圖與縮圖，保留既有封面選擇。[安裝流程](04-assets-and-refs/civitai-install.md) · [LoRA 一覽](05-training/loras.md) · [資料流](01-architecture/flows.md) · [儲存](01-architecture/storage.md) · [API](02-interfaces/api.md)

## 2026-12-01｜在桌面設定儲存 Civitai 金鑰

參考圖的 LoRA 查詢與下載會自動使用本機金鑰，省去每次輸入的步驟。授權不足時可直接開啟設定，透過三步教學取得金鑰。Windows 將金鑰加密儲存在 Git 專案外。[桌面設定](02-interfaces/settings.md) · [安裝與授權](04-assets-and-refs/civitai-install.md) · [參考資源](04-assets-and-refs/references.md) · [API](02-interfaces/api.md) · [儲存](01-architecture/storage.md) · [搬移](06-operations/migration.md)

## 2026-12-01｜從參考圖下載權重並自動整理 LoRA

為省去手動下載、搬檔與填卡的步驟，安裝狀態可下載已辨識的 Civitai LoRA，自動驗證、分類存放並整理來源資料。需要帳號權限時可在原處使用 API Key。[安裝與授權](04-assets-and-refs/civitai-install.md) · [參考資源](04-assets-and-refs/references.md) · [LoRA 一覽](05-training/loras.md) · [資料流](01-architecture/flows.md) · [儲存](01-architecture/storage.md) · [API](02-interfaces/api.md) · [索引](README.md)

## 2026-12-01｜參考圖 LoRA 收合來源，同設定張數排除目前作品

點 LoRA 安裝狀態即可查看來源及下載操作，平常保留名稱、狀態與模型／CLIP 強度。「查看其他相同設定的 x 張」只計算其他作品，篩選仍保留目前作品。[參考資源](04-assets-and-refs/references.md)

## 2026-12-01｜參考圖 LoRA 優先以雜湊查 Civitai 來源

作品內嵌的 LoRA 名稱可能經過改名。桌面來源查詢先用每個 LoRA 的雜湊定位版本，缺少雜湊或查無版本時才搜尋名稱。各種基底均可查看來源，下載仍限相容的 Krea 2 檔案。[參考資源](04-assets-and-refs/references.md) · [後端 API](02-interfaces/api.md) · [資料表、磁碟與命名](01-architecture/storage.md)

## 2026-12-01｜生圖可獨立於 LoRA 訓練環境執行

只安裝生成環境時，worker 原先會因缺少訓練控制工具而在出圖前退出。現在只有 LoRA 訓練任務會載入該工具，缺少時會在該筆任務顯示原因。[圖片生成](03-generation/generation.md) · [LoRA 訓練與 checkpoint](05-training/training.md)

## 2026-12-01｜LoRA 一覽與訓練工作台的轉場，新增參考視窗改版

LoRA 一覽按「訓練新 LoRA」原本直接換畫面，和一覽進詳情的封面放大落差很大。現在以「收線再展開」銜接：卡片依序收成主色線，工作台的各區塊再從線張開；返回一覽時倒過來做且較快，從詳情按「接續訓練」則是詳情淡出後展開工作台。精簡動態直接換頁。[轉場與動態效果](02-interfaces/motion.md) · [LoRA 訓練](05-training/training.md)

參考資源的「新增參考」視窗原本只有一行說明和瀏覽器預設的選檔按鈕。版面改成和匯入工作流一致：斜體標題、拖放區（可拖放、貼上或選檔）、預覽與讀取結果兩欄、以顏色標示有沒有讀到內嵌生成資訊，並可「換一張」。拖放區樣式搬到共用的 `shared/dropZone.css`，匯入工作流改用同一份。介面字串新增 `refs.dropTitle`、`dropAccepts`、`browse`、`another`、`embedded`、`noEmbeddedTitle`、`saveTo`，移除 `pasteHint`。[參考資源與外部作品](04-assets-and-refs/references.md) · [原始碼導覽](01-architecture/source-map.md)

## 2026-12-01｜Windows 版開啟時的啟動畫面，大廳箭頭與窄視窗入口

第一次開啟 Windows 版時，外殼在檢查並啟動本機服務、建立瀏覽元件的期間原本是一片空白；現在由外殼畫出和網頁端載入畫面同樣設計的啟動畫面，列出正在做的步驟，網頁載入後原地接手。外殼也會記住上次的深淺色，啟動時不再先閃一下淺色。網頁端載入畫面的背景格線原本會撐出捲軸，一併修正。[桌面設定、導覽與圖片檢視](02-interfaces/settings.md) · [原始碼導覽](01-architecture/source-map.md)

功能大廳兩端的箭頭拿掉外框與底色，只留符號。視窗寬度 760px 以下時入口原本會放大到幾乎佔滿畫面，改為和其他寬度一樣維持一般卡寬、橫向捲動。[功能大廳](02-interfaces/lobby.md)

原生視窗測試在頁面網址一出現就點選單鈕，但選單鈕要到頁面載入完成才啟用，兩者相差約 0.3 至 0.6 秒，測試因此在第一下點擊就失敗（改動前的外殼也一樣）。測試輔助程式改為先等按鈕啟用再點。[跨頁驗收](06-operations/catalog-sync.md)

服務尚未啟動時的啟動畫面還沒有實機確認，記在[已知問題與待確認事項](06-operations/issues.md)。

## 2026-12-01｜依介面評估修正導覽、訓練路徑、空狀態與窄視窗版面

依一次完整的介面排佈評估，修正了工作區之間的接縫、沒有資料與出錯時的回饋，以及窄或矮視窗下的版面。原因是主流程「訓練素材 → 建快照 → 訓練」會斷掉或繞路，Esc 會把人一路退回大廳並遺失輸入，新使用者看到的空畫面沒有下一步。

- **導覽**：Esc 只逐層收起，不再離開工作區；游標在輸入欄位時 Esc 只離開欄位。跨工作區跳轉會記住來源，目的頁的返回鈕顯示「回到〈來源〉」。子頁頂列新增「切換工作區」選單與任務捷徑。功能大廳的七個入口在約 1366 寬以上全部看得到，放不下時兩端有箭頭。訓練工作台設定到一半要離開會先確認。由 Esc 開出的確認框原本會一閃就消失，已修正。圖片生成還沒送出的輸入在離開後會保留。[轉場與動態效果](02-interfaces/motion.md) · [功能大廳](02-interfaces/lobby.md) · [桌面設定、導覽與圖片檢視](02-interfaces/settings.md) · [跨功能流程](01-architecture/flows.md) · [圖片生成](03-generation/generation.md)
- **訓練路徑**：直接從 LoRA 一覽進快照建立器時圖格沒有樣式的問題已修正，同類的跨功能樣式依賴一併搬到共用樣式檔，並新增建置前檢查 `npm run check:styles`。訓練素材的「建立快照」會直接開啟建立器並預選目前的角色。訓練素材頂部把準備狀況與「建立快照」排成一組。產出加入訓練素材後可以直接前往查看該素材。快照建立器在矮或窄的視窗下，「建立快照」一直看得到。[訓練素材與標註](05-training/training-assets.md) · [資料集快照與匯出](05-training/datasets.md) · [LoRA 訓練與 checkpoint](05-training/training.md) · [我的產出與挑片](04-assets-and-refs/outputs.md) · [建置與驗證腳本](06-operations/operations.md)
- **狀態回饋**：各清單分開顯示「還沒有資料」（附下一步按鈕）與「篩選後沒有結果」（附清除篩選）。啟動與重新整理時有載入畫面，逐步顯示正在讀取什麼、讀到幾筆與整體進度；連不上時說明該怎麼做並可重新連線。執行中斷線時頂列下方出現提示。[桌面設定、導覽與圖片檢視](02-interfaces/settings.md) · [任務監控](06-operations/jobs.md) · [跨頁資料同步與驗收](06-operations/catalog-sync.md)
- **危險操作與可讀性**：刪除對話、刪除 LoRA 改用共用確認框；刪除角色收進「更多操作」選單；危險按鈕平常就以紅色標示。次要小字與紅底文字的對比調到 4.5:1 以上。我的產出的「清空待刪除」移到篩選列，不再蓋在圖上。[角色管理](04-assets-and-refs/characters.md) · [LoRA 一覽與效果預覽](05-training/loras.md)
- **窄視窗**：訓練素材、參考資源、圖片生成與任務監控在 1024 寬下讓出更多空間給內容；任務監控閒置時把寬度讓給歷史紀錄。[參考資源與外部作品](04-assets-and-refs/references.md)
- **一致性**：動作一覽與服飾一覽的工具列改用全站共用的搜尋、切換鈕與按鈕。介面用語統一並新增用語表。篩選下拉與提示訊息的重複實作收斂到共用元件。[動作一覽與服飾一覽](04-assets-and-refs/reference-galleries.md) · [介面用語](02-interfaces/glossary.md) · [原始碼導覽](01-architecture/source-map.md) · [專案開發規範](01-architecture/development-standards.md)

尚未確認的項目（大廳背景測試的兩個斷言、WebView2 外殼內的實機操作、其他語言的版面等）記在[已知問題與待確認事項](06-operations/issues.md)。

## 2026-12-01｜移除一般網頁版，桌面介面成為唯一入口

工作站原本有兩套介面：`desktop/ui` 的桌面版，以及 `frontend/` 的一般網頁版（`http://127.0.0.1:8190/`）。兩套功能重疊，使用者容易開到舊介面，因此移除網頁版，只保留桌面介面。

- **入口**：`http://127.0.0.1:8190/` 會轉址到 `/desktop/`，`Start.cmd` 也直接以瀏覽器開啟 `/desktop/`。WebView2 外殼不變。
- **建置**：`build-studio.ps1` 改為建置 `desktop/ui`（含型別檢查），再把產物放到 `Windows版/web`。沒有 .NET SDK 也能用瀏覽器開啟完整介面；WebView2 外殼仍由 `desktop\build.ps1` 建置。
- **共用程式**：桌面版原本引用 `frontend/src` 的 HTTP 傳輸、跨頁同步、表單比對、模型清單、捲軸樣式及 `UiSelect`、`ReferenceGallery`、`ImageZoomStage` 元件。這些檔案已搬到 `desktop/ui/src/shared/`，其餘網頁版檔案全部刪除。
- **移除的功能**：網頁版獨有的版本比較矩陣與評估（`/#/compare`）、網頁模型與工作流頁、網頁批次匯圖與專案切換一併移除。後端 `POST /api/evaluation` 仍保留，但目前沒有介面呼叫。桌面 LoRA 詳情仍提供單一檔案的效果預覽。
- **測試**：刪除只測網頁版的 `check-ui.py`、`check-artwork-copy.py`；`test-catalog-sync.py` 與 `check-catalog-performance.py` 移除操作網頁版的段落，桌面版的同步測試保留。

刪除頁面：一般網頁版入口、模型與工作流（網頁版）、版本比較與評估。更新頁面：[總索引](README.md)、[整體架構](01-architecture/architecture.md)、[開發規範](01-architecture/development-standards.md)、[跨功能流程](01-architecture/flows.md)、[原始碼導覽](01-architecture/source-map.md)、[資料表與磁碟](01-architecture/storage.md)、[後端 API](02-interfaces/api.md)、[大圖縮放](02-interfaces/image-zoom.md)、[轉場與動態](02-interfaces/motion.md)、[圖片生成](03-generation/generation.md)、[手動配方](03-generation/manual-recipe.md)、[工作流管理](03-generation/workflows.md)、[角色管理](04-assets-and-refs/characters.md)、[動作與服飾一覽](04-assets-and-refs/reference-galleries.md)、[參考資源](04-assets-and-refs/references.md)、[生成用視覺參考](04-assets-and-refs/visual-references.md)、[資料集快照](05-training/datasets.md)、[LoRA 一覽](05-training/loras.md)、[中斷快照](05-training/snapshot-recovery.md)、[訓練素材](05-training/training-assets.md)、[LoRA 訓練](05-training/training.md)、[跨頁資料同步](06-operations/catalog-sync.md)、[快速開始](06-operations/getting-started.md)、[任務監控](06-operations/jobs.md)、[重建工作站](06-operations/migration.md)、[安裝與建置](06-operations/operations.md)、[已知問題](06-operations/issues.md)

## 2026-12-01｜全新安裝時模型下載與桌面套件安裝失敗

在只有 Windows PowerShell 5.1 的電腦執行 `download-models.ps1` 會立即失敗，`Join-Path` 回報無法轉換陣列。原因是 5.1 的 `ConvertFrom-Json` 會把整個 JSON 陣列當成單一物件輸出，腳本因此把整份清單當作一筆項目。現在逐筆展開後再處理，5.1 與 PowerShell 7 都能正常下載與驗證。

`desktop/ui/package-lock.json` 缺少 `@emnapi/core`、`@emnapi/runtime` 兩個選用套件的項目，npm 11 會因此拒絕 `npm ci`，桌面建置在第一步就停止。已補齊，套件版本不變。[安裝、建置、啟停與診斷](06-operations/operations.md)

## 2026-12-01｜剛完成的圖誤判成已移除、舊失敗反覆跳提示

圖片生成完成後，該張會短暫變成錯誤「成品已移除」，但圖其實已正常產出。原因是只讀進度的輪詢先看到任務完成，成品圖片紀錄要等下一次同步才進目錄，期間就被判成成品已刪除；這也可能讓等待全部完成的 AI 檢討提早開始。現在輪詢看到的成品 ID 會先記為匯入中，讀過圖片紀錄後還找不到才標成已移除。

另外，每次開啟工具或重新整理，左下角都會重跳舊對話裡失敗任務的錯誤（例如已取消生成、工作流 LoRA 載入節點不足）。這是因為失敗訊息不隨對話保存，每次載入都被當成新失敗。現在只有在畫面上看著任務從排隊或執行中轉為失敗時才跳提示，舊失敗只標在該張圖上。[圖片生成](03-generation/generation.md)

## 2026-12-01｜Gemini CLI 模式改由 Antigravity CLI（`agy`）呼叫

原本的個人版 Gemini CLI（Code Assist）已停止支援，使用者無法透過舊 `gemini` 指令連線。將 Gemini 助手的本機 CLI 模式改為呼叫 Antigravity CLI（`agy`）：

- **自動探索與相容性**：後端自動搜尋 PATH 與 `%LOCALAPPDATA%\agy\bin\agy.exe`，並相容既有資料庫中尚未更新的 `target="gemini"` 設定；設定視窗的 CLI 預設指令改為 `agy`。
- **呼叫協定與權限隔離**：改以 `agy --input-format stream-json --output-format stream-json --disable-slash-commands` 傳送長提示詞與解析結果，並透過 `--settings` 禁止指令執行、寫檔與存取暫存目錄外檔案，有附圖時僅允許以 `read_file` 讀取暫存參考圖。
- **模型與推理強度**：CLI 模型清單更新為 `gemini-4-neon`、`gemini-4-carbon`、`gemini-4-hydrogen` 與 Orchestrator 系列，角色 AI 填寫與試產比對預設帶入 `gemini-4-neon`（`high`），支援 `low`／`medium`／`high`／`xhigh`，並在選擇 Orchestrator 或已固定強度的模型 slug 時避免傳送衝突的 `--effort`。

[AI 協作助手](03-generation/assistants.md) · [快速開始](06-operations/getting-started.md)

## 2026-11-30｜只放大、標記轉遮罩重繪與交給 Gemini

冷門角色沒有 LoRA，產出常和原作有落差，需要能精修再收進訓練資料。這次在桌面共用檢視器加入三項功能：

- **放大 ×2／×4**：新增 `baseModel=upscale` 的生成任務，用 4x-AnimeSharp 放大，不經過擴散採樣，畫風不變；成品進我的產出。放大後超過 50 MP 會被拒絕。ComfyUI 的放大節點在動態顯存載入下一張 832 × 1216 要 6 分多鐘，所以改由 worker 直接以 spandrel 分塊放大，同一張約 5 秒。新增 `configs/upscale-models.json`，`paths.yaml` 登記 `upscale_models`。
- **標記轉遮罩重繪**：標記工具的「轉成遮罩重繪」把畫筆與畫圈轉成透明遮罩，開到手動配方的 Anima 局部重繪，並帶入原圖提示詞與角色。內建局部重繪改為遮罩外擴後重繪，再用柔邊遮罩貼回原圖，遮罩外的像素不再被 VAE 重新編碼。
- **交給 Gemini**：視窗列出圖片、角色原作與四種提示詞範本（依原作修正、依標記修改、三視圖設定稿、元素拆解設定集），複製後貼到本機 Gemini；修好的圖貼回後存成同角色的修正素材，記住來源圖並自動填 caption。剪貼簿無法寫入時改為下載圖片或選取提示詞。

生成 worker 的模型核對與成品登錄抽成共用函式，放大與一般生成共用。另外修正新對話草稿重設時，多人場景的其他出場角色與工作流 ID 沒有清掉，帶入的新對話會殘留上一次的角色。[只放大不重畫](03-generation/upscale.md) · [交給 Gemini 精修](03-generation/gemini-handoff.md) · [圖片標記](04-assets-and-refs/image-annotations.md) · [手動配方](03-generation/manual-recipe.md) · [圖片生成](03-generation/generation.md) · [大圖縮放](02-interfaces/image-zoom.md) · [桌面設定與圖片檢視](02-interfaces/settings.md) · [後端 API](02-interfaces/api.md) · [資料表與儲存](01-architecture/storage.md) · [原始碼導覽](01-architecture/source-map.md) · [訓練素材](05-training/training-assets.md) · [快速開始](06-operations/getting-started.md) · [待確認事項](06-operations/issues.md) · [總索引](README.md)

## 2026-11-30｜加入訓練素材時自動填 caption

從我的產出按「加入訓練素材」原本只複製圖片，caption 要再到訓練素材手動補齊。現在新建素材時，後端同時排入一個帶 `fillEmpty` 的 WD14 標註任務，完成後直接把建議寫進空白的 caption；同一張產出重複加入不會再排任務。提示文字改為「已加入訓練素材，正在自動填 caption」。原因是精修後的產出要能更快收進訓練資料。[我的產出與挑片](04-assets-and-refs/outputs.md) · [訓練素材與標註](05-training/training-assets.md) · [跨功能流程](01-architecture/flows.md) · [後端 API 一覽](02-interfaces/api.md)

## 2026-11-30｜以 GPL-3.0 開源，模型可只裝單一組

專案以 GPL-3.0 授權開源，根目錄新增 `LICENSE`，README 與快速開始都說明授權範圍不含模型權重。安裝說明原本把 Anima 列為必裝。實際上三組生成模型的安裝與驗證彼此獨立，所以改成至少安裝一組即可，並列出各組的安裝指令、大小與可用功能。只裝 Krea 2 Turbo 時，參考圖、圖生圖、遮罩重繪、LoRA 訓練與 WD14 標註都無法使用。[快速開始](06-operations/getting-started.md) · [專案 README](../README.md)

## 2026-11-30｜新增給新使用者的快速開始

工作站要開源給其他人使用，原有的安裝說明以本機與換電腦為前提。新增快速開始頁，涵蓋電腦條件、從 clone 到建置的步驟、選用元件、模型授權、啟動方式、從建立角色到訓練 LoRA 的上手流程、AI 助手設定、資料位置、更新方式與排錯入口。README 與總索引都加上連結。[快速開始](06-operations/getting-started.md) · [專案 README](../README.md) · [總索引](README.md)

## 2026-11-30｜重寫專案 README

GitHub 首頁顯示的 README 還停在早期只有網頁版與 Anima 的內容。改寫為目前的功能概覽、桌面版與網頁版架構、系統需求、安裝與啟動步驟，以及從 Releases 下載 Windows 版的方式。另外註明 `docs/` 是專案初期文件，現行說明以 wiki 為準。[專案 README](../README.md) · [在另一台電腦重建工作站](06-operations/migration.md)

## 2026-11-30｜工作站納入 Git 版本庫與換電腦重建說明

使用者要把工作站上傳到 GitHub，並能在另一台電腦重建。專案根目錄新增 `.gitignore`，版本庫只收程式、設定範本、腳本、內建工作流與 wiki。執行環境、模型權重、建置產物、`workspace/`、`external_artworks/`、`work/`、`review/`、含作品截圖的 `docs/*.docx`、日誌與金鑰類檔案都排除在外。新增換電腦頁，說明系統需求、clone 後的環境重建與建置順序，以及要從舊電腦搬移的資料庫、圖片、權重、桌面外觀設定與助手憑證。Windows 版可另從 GitHub Releases 下載。

上傳前，桌面預覽假資料、AI 填寫示意結果與測試腳本裡有取自真實角色的名稱和外觀描述，已改成虛構的示範角色與通用測試名稱。助手提示詞中的外觀舉例也一併替換，功能不變。[在另一台電腦重建工作站](06-operations/migration.md) · [安裝、建置、啟停與診斷](06-operations/operations.md) · [總索引](README.md)

## 2026-11-30｜跨作品多人場景改歸「多人構圖」格

使用者希望不同作品的角色同框時有專屬的一格，不混進自由創作。這類產出改歸到全工作站共用的「多人構圖」格，第一次需要時建立。這一格排在角色陣容最前面，展開時標「跨作品」。[圖片生成](03-generation/generation.md) · [角色管理](04-assets-and-refs/characters.md) · [跨功能資料流](01-architecture/flows.md) · [後端 API](02-interfaces/api.md) · [資料表與儲存](01-architecture/storage.md)

## 2026-11-30｜多人場景取消主角，產出歸到作品格

使用者表示多人畫面常是共同出場、沒有主次，應以提示詞說明角色關係。出場角色改為平等列出，移除「主角」標記與「設為主角」。助手改收 `characters` 清單，並被告知彼此沒有主角。同一部作品的角色一起生成時，產出歸到角色陣容新增的「作品格」；跨作品則歸到「自由創作」。作品格排在該作品角色最前面，只顯示作品分頁，不出現在角色選擇面板。[圖片生成](03-generation/generation.md) · [角色管理](04-assets-and-refs/characters.md) · [角色陣容篩選](04-assets-and-refs/roster-filters.md) · [助手用量](03-generation/assistant-context.md) · [跨功能資料流](01-architecture/flows.md) · [後端 API](02-interfaces/api.md) · [資料表與儲存](01-architecture/storage.md)

## 2026-11-30｜多人場景角色、設定視窗改版與工作流移除 LoRA

使用者需要在同一張圖安排多位角色，原本的工作內容設定視窗只能選一位，版面也不整齊。設定視窗加寬為兩欄，左欄是出場角色、參考圖與額外說明，右欄是助手與工作流，不再收合「更多設定」。出場角色可加入最多 6 位並指定主角，手動配方也能增減同場角色。助手會收到每位角色的身分與外觀，Krea 2 Turbo 配方帶入每位角色的預設 LoRA。

另外，從參考作品另存工作流時，常會把為特定角色做的角色 LoRA 一起存進去，已存的版本也無法修改。現在另存表單可勾選要保留的 LoRA，角色 LoRA 預設不勾選。工作流詳情的「參數」分頁新增「移除 LoRA」，移除後存成同名新版本，原版本不變。LoRA Manager 節點的實際效果列入待確認。[圖片生成](03-generation/generation.md) · [工作流管理](03-generation/workflows.md) · [參考資源](04-assets-and-refs/references.md) · [角色管理](04-assets-and-refs/characters.md) · [助手用量](03-generation/assistant-context.md) · [跨功能資料流](01-architecture/flows.md) · [後端 API](02-interfaces/api.md) · [原始碼導覽](01-architecture/source-map.md) · [驗證腳本](06-operations/operations.md) · [待確認事項](06-operations/issues.md)

## 2026-11-30｜工作流詳情轉場前先解碼主視覺

使用者回報工作流管理從工作流庫進入詳情時卡頓。量測發現主視覺是 4K PNG 原圖，第一次開啟時約 70 毫秒的解碼與 GPU 上傳落在封面放大途中。現在指標移到卡片上或鍵盤聚焦時就先解碼，點開時最多等 250 毫秒再開始轉場；同一台機器冷開啟的掉格由 6–8 格降為 1–3 格。生成成品沒有縮圖一事列入待確認。[工作流管理](03-generation/workflows.md) · [轉場與動態效果](02-interfaces/motion.md) · [待確認事項](06-operations/issues.md)

## 2026-11-30｜只看背景轉場加快並改為合成器動畫

使用者回報轉場卡頓、介面消失到背景轉色之間等太久。整段收起由約 1.5 秒縮短為約 0.8 秒，背景在最後的點消失前就開始轉色。卡片收起改為只動 `transform` 與 `opacity`，主色線改由卡片內的主色層淡入，避免霧面卡片逐格重繪。[觀看與返回方式](02-interfaces/lobby-presentation.md)

## 2026-11-30｜首頁只看背景加入收起與展開轉場

按眼睛後介面不再瞬間消失：品牌與「功能大廳」標題故障消失、右上工具列淡出，入口卡片依序左右收成主色線再收成一點後消失，介面消失後背景蓋層才淡去露出原色。返回時整段倒放。轉場期間不接受操作，精簡動態仍直接切換。[觀看與返回方式](02-interfaces/lobby-presentation.md) · [轉場與動態效果](02-interfaces/motion.md) · [原始碼導覽](01-architecture/source-map.md)

## 2026-11-30｜修復 Windows 標題列點擊

桌面外殼可收到滑鼠按下及放開，卻漏掉點擊動作，連帶影響左右兩側的分頁與視窗按鈕。共用按鈕現在以同一次按放執行操作，並新增一般視窗、最大化及 F11 返回後的原生按鈕回歸測試。[桌面導覽](02-interfaces/settings.md) · [驗證腳本](06-operations/operations.md)

## 2026-11-30｜首頁只看背景與 F11 全螢幕

首頁新增眼睛按鈕，可收起介面觀看圖片與幻燈片。桌面外殼支援 F11 隱藏分頁列並填滿螢幕，方便連續播放。[觀看與返回方式](02-interfaces/lobby-presentation.md) · [功能大廳](02-interfaces/lobby.md) · [首頁背景](02-interfaces/lobby-background.md) · [桌面導覽](02-interfaces/settings.md) · [總索引](README.md)

## 2026-11-30｜首頁入口卡片預設開啟霧面

為讓單張背景和幻燈片預設透出底圖，初次使用與「重設全部」都會將霧面半透明設為開啟、透明度設為 40%。已儲存的個人設定優先套用。[入口卡片材質](02-interfaces/lobby-card-materials.md) · [背景設定儲存](01-architecture/storage.md)

## 2026-11-29｜正式桌面啟動與常駐目錄請求逾時

正式桌面載入角色與 LoRA 時只建立實際目錄需要的資料。常駐 Python 請求增設等候與回應期限，以免卡住的操作持續占用兩個名額。模型設定讀取隔離每位呼叫者的修改，LoRA 雜湊表改由資料庫遷移統一建立並保留既有摘要。[整體架構](01-architecture/architecture.md) · [資料表與儲存](01-architecture/storage.md) · [後端 API](02-interfaces/api.md) · [封裝驗證](06-operations/operations.md)

## 2026-11-29｜修正多行標註、K2 權重與目錄失敗恢復

素材搬移與快照匯出採用相同的標籤邊界，解決多行 caption 遺留舊角色或重複加入 Trigger。K2 跨來源重裝沿用同雜湊權重的別名與強度，刪除前核對路徑及使用者。網頁目錄暫時讀取失敗會沿用游標重試，重新連線時也核對資料庫身分。修正 LoRA 使用次數更新、參考作品群組重算、網頁初始模型參數及正式桌面打包預覽詞庫的問題。

[跨功能流程](01-architecture/flows.md) · [儲存結構](01-architecture/storage.md) · [API](02-interfaces/api.md) · 網頁操作 · [圖片生成](03-generation/generation.md) · [參考資源](04-assets-and-refs/references.md) · [訓練素材](05-training/training-assets.md) · [資料集快照](05-training/datasets.md) · [LoRA 一覽](05-training/loras.md) · [跨頁同步](06-operations/catalog-sync.md) · [建置與驗證](06-operations/operations.md)

## 2026-11-29｜大目錄逐筆更新與實機出圖驗收

桌面與網頁按同步游標取回異動的紀錄。跨角色搬移會在兩邊更新，斷線超過保留窗口可自動重新建立清單。角色陣容共用依 ID 彙總的數量，單張素材異動時保留其他素材的監看。常用 API 重用 Python 程序，減少啟動耗時。八個正式資料模組改用 Store 命名並修正相關連結。新增隔離資料庫、封裝介面及 GPU 端到端測試，以實際傳輸量和可讀成品驗收。

本機隔離實測使用 100 個角色、9,900 張素材。完整 HTTP 回應為 4,888,740 bytes，單筆異動的中位數為 570 bytes。外部寫入到兩個前景測試頁都顯示更新約 2.30 秒。RTX 4070 SUPER 的 Anima 512×512、8 步兩次測量，從 HTTP 排程至取回並解碼成品分別為 6.40 秒、3.20 秒。

[整體架構與服務邊界](01-architecture/architecture.md) · [跨功能流程與資料交接](01-architecture/flows.md) · [資料表、磁碟與命名](01-architecture/storage.md) · [原始碼導覽](01-architecture/source-map.md) · [後端 API 一覽](02-interfaces/api.md) · 一般網頁版入口 · [助手用量與方案複核](03-generation/assistant-context.md) · [對話方案、生成與成品檢視](03-generation/collaborative-generation.md) · [圖片生成](03-generation/generation.md) · [對話中的 LoRA 建議與確認](03-generation/lora-proposals.md) · [手動配方、提示詞模板與批次變體](03-generation/manual-recipe.md) · [工作流管理](03-generation/workflows.md) · [素材整理入口](04-assets-and-refs/assets.md) · [圖片標記](04-assets-and-refs/image-annotations.md) · [參考圖改編預設](04-assets-and-refs/reference-discussion.md) · [參考資源與外部作品](04-assets-and-refs/references.md) · [角色陣容篩選](04-assets-and-refs/roster-filters.md) · [資料集快照與匯出](05-training/datasets.md) · [LoRA 一覽與效果預覽](05-training/loras.md) · [任務監控、即時預覽與歷史](06-operations/jobs.md) · [跨頁資料同步與驗收](06-operations/catalog-sync.md) · [已知問題與待確認事項](06-operations/issues.md) · [安裝、建置、啟停與診斷](06-operations/operations.md)

## 2026-11-29｜保留搬回原處的圖片，減少閒置目錄讀取

訓練素材與生成產出可在清理完成前搬回原處，舊佇列也會保留現用檔案。修正網頁整批匯圖及桌面同名角色的快照歸屬。快照複製與封裝期間可繼續寫入其他紀錄。桌面改按分類與活動任務更新，共用模型設定、標籤處理、權重下載驗證及前端傳輸。正式與原型預覽分開建置。

[整體架構](01-architecture/architecture.md) · [跨功能資料流](01-architecture/flows.md) · [資料儲存](01-architecture/storage.md) · [後端 API](02-interfaces/api.md) · 網頁入口 · [圖片生成](03-generation/generation.md) · [手動配方](03-generation/manual-recipe.md) · [我的產出](04-assets-and-refs/outputs.md) · [參考資源](04-assets-and-refs/references.md) · [訓練素材](05-training/training-assets.md) · [資料集快照](05-training/datasets.md) · [中斷快照](05-training/snapshot-recovery.md) · [任務監控](06-operations/jobs.md) · [跨頁同步](06-operations/catalog-sync.md) · [待量測事項](06-operations/issues.md) · [建置與驗證](06-operations/operations.md) · [原始碼導覽](01-architecture/source-map.md) · [桌面設定](02-interfaces/settings.md) · [LoRA 管理](05-training/loras.md)

## 2026-11-29｜材質比例即時預覽並恢復入口懸停淡化

桌面大廳的取色比例與霧面透明度可分別拖曳調整。滑桿預設沿用舊版視覺比例，放開即儲存。修正設定圖片背景後其他功能卡不再隨懸停淡化的問題。

[入口卡片材質](02-interfaces/lobby-card-materials.md) · [首頁背景](02-interfaces/lobby-background.md) · [功能大廳](02-interfaces/lobby.md) · [設定](02-interfaces/settings.md) · [動態效果](02-interfaces/motion.md) · [資料儲存](01-architecture/storage.md) · [操作測試](06-operations/operations.md)

## 2026-11-29｜改善多色背景的卡片取色並整理背景設定

改善插畫多色平均後卡面偏灰的問題。取色改用主要色系，霧面可獨立疊加。首頁背景設定分組呈現縮圖、取景與播放操作，可直接點選時間與順序。

[入口卡片材質](02-interfaces/lobby-card-materials.md) · [首頁背景](02-interfaces/lobby-background.md) · [功能大廳](02-interfaces/lobby.md) · [設定](02-interfaces/settings.md) · [動態效果](02-interfaces/motion.md) · [跨功能資料流](01-architecture/flows.md) · [資料儲存](01-architecture/storage.md) · [操作測試](06-operations/operations.md) · [總索引](README.md)

## 2026-11-29｜大廳入口卡片配合首頁背景取色

單張背景與幻燈片預設將圖片色混入七張卡片，減少大面積純色卡面與插畫的落差。可在齒輪改用霧面半透明，兩種材質都會在換圖時一起淡換。補上材質保存、跨分頁更新及換圖動畫的桌面測試。

[功能入口卡片材質](02-interfaces/lobby-card-materials.md) · [功能大廳](02-interfaces/lobby.md) · [首頁背景](02-interfaces/lobby-background.md) · [設定](02-interfaces/settings.md) · [動態效果](02-interfaces/motion.md) · [資料流](01-architecture/flows.md) · [資料儲存](01-architecture/storage.md) · [操作測試](06-operations/operations.md) · [總索引](README.md)

## 2026-11-29｜建立修改專案前必讀的開發規範

集中記錄共用元件、資料寫入、相容性與驗收要求，讓各功能能沿用同一套行為。根目錄工作規則要求修改前閱讀、交付前核對，桌面彈窗的實作細節仍由桌面規則維護。

[專案開發規範](01-architecture/development-standards.md) · [專案工作規則](../AGENTS.md) · [wiki 導覽索引](README.md)

## 2026-11-29｜把桌面彈窗共用退場納入開發規則與建置檢查

根目錄與桌面前端的工作規則明訂所有彈窗關閉入口共用 `closeDialog()`。桌面建置加入靜態檢查，用於提早發現直接關閉、漏接 Esc 或另建模態浮層的情況；實際退場時序與結果交接仍由操作測試驗證。

[專案規則](../AGENTS.md) · [桌面前端規則](../desktop/ui/AGENTS.md) · [轉場與動態效果](02-interfaces/motion.md) · [建置與驗證](06-operations/operations.md)

## 2026-11-29｜讓刪除確認框、資料集快照與重繪遮罩共用桌面退場

這五種原本直接消失的視窗改用原生模態與共用關閉流程。三種確認框共用取消及確認入口，避免連按刪除重複送出。快照和遮罩等待寫入成功才收起，失敗可留在原處重試。

[轉場](02-interfaces/motion.md) · [工作流](03-generation/workflows.md) · [角色](04-assets-and-refs/characters.md) · [我的產出](04-assets-and-refs/outputs.md) · [訓練素材](05-training/training-assets.md) · [資料集快照](05-training/datasets.md) · [手動配方](03-generation/manual-recipe.md) · [驗證腳本](06-operations/operations.md)

## 2026-11-29｜保護清空待刪除並同步桌面與網頁資料

清空待刪除逐張核對確認時的版本與角色，生成及素材共用保留狀態。補上跨分頁的表單、文件、素材與檔案目錄更新，避免回蓋編輯或繼續使用已移除的項目。新增隔離資料庫與原生宿主驗收。

[工作站知識庫導覽索引](README.md) · [跨頁資料同步與驗收](06-operations/catalog-sync.md) · [我的產出與挑片](04-assets-and-refs/outputs.md) · [已知問題與待確認事項](06-operations/issues.md) · [後端 API 一覽](02-interfaces/api.md) · [資料表、磁碟與命名](01-architecture/storage.md) · [跨功能流程與資料交接](01-architecture/flows.md) · [原始碼導覽](01-architecture/source-map.md) · 一般網頁版入口 · [對話方案、生成與成品檢視](03-generation/collaborative-generation.md) · [工作流管理](03-generation/workflows.md) · [手動配方、提示詞模板與批次變體](03-generation/manual-recipe.md) · [角色管理](04-assets-and-refs/characters.md) · [試產對照](04-assets-and-refs/character-test.md) · [參考資源與外部作品](04-assets-and-refs/references.md) · [動作一覽與服飾一覽](04-assets-and-refs/reference-galleries.md) · [生成用角色、服裝與姿勢參考](04-assets-and-refs/visual-references.md) · [訓練素材與標註](05-training/training-assets.md) · [資料集快照與匯出](05-training/datasets.md) · [中斷快照診斷與清理](05-training/snapshot-recovery.md) · [LoRA 一覽與效果預覽](05-training/loras.md) · [LoRA 訓練與 checkpoint](05-training/training.md) · [任務監控、即時預覽與歷史](06-operations/jobs.md) · [驗證腳本](06-operations/operations.md)

## 2026-11-29｜統一桌面原生彈窗的關閉流程

修正共用函式提前關閉原生視窗，讓背景選圖與其他模態彈窗在完整動態下先收攏淡出，再關閉一次並交回結果。精簡動態立即關閉。補上重複操作與重開同一視窗的回歸驗證。

[轉場](02-interfaces/motion.md) · [背景選圖](02-interfaces/background-picker.md) · [設定](02-interfaces/settings.md) · [大圖檢視](02-interfaces/image-zoom.md) · [參考圖討論](04-assets-and-refs/reference-discussion.md) · [試產對照](04-assets-and-refs/character-test.md) · [參考作品](04-assets-and-refs/references.md) · [我的產出](04-assets-and-refs/outputs.md) · [訓練素材](05-training/training-assets.md) · [驗證腳本](06-operations/operations.md)

## 2026-11-29｜修正背景選圖彈窗的關閉動畫

背景選圖視窗改在收攏淡出後移除，修正點遮罩、按 Esc、取消或套用成功時直接消失的問題。[背景選圖](02-interfaces/background-picker.md) · [動態效果](02-interfaces/motion.md) · [驗證說明](06-operations/operations.md)

## 2026-11-29｜點背景選圖視窗外側即可取消

為方便回到首頁背景設定，背景選圖視窗支援點外側遮罩關閉並捨棄尚未套用的選取。[背景選圖](02-interfaces/background-picker.md) · [驗證說明](06-operations/operations.md)

## 2026-11-29｜放大桌面背景選圖視窗

改善大螢幕上難以辨認圖片細節的問題，放大選圖視窗、縮圖、檔名與控制項，窄視窗自動減少欄數。[背景選圖](02-interfaces/background-picker.md) · [驗證說明](06-operations/operations.md)

## 2026-11-29｜盤點桌面及網頁跨頁更新落差

追查生成回合按保留後素材頁仍顯示未整理的原因，補上反向挑片、刪圖、表單、目錄與跨分頁寫回的已知限制及修正方案。這次交付為盤點文件。[完整盤點](06-operations/catalog-sync.md) · [我的產出](04-assets-and-refs/outputs.md) · [已知問題](06-operations/issues.md) · [總索引](README.md)

## 2026-11-29｜修正首頁背景預覽對位，新增工作室選圖

預覽改為將實際大廳置中等比縮放，為斜框兩側保留空間，修正標題與卡列靠邊。背景可直接選取生成與外部參考作品，幻燈片支援跨來源依勾選順序加入。[背景選圖](02-interfaces/background-picker.md) · [首頁背景](02-interfaces/lobby-background.md) · [我的產出](04-assets-and-refs/outputs.md) · [參考資源](04-assets-and-refs/references.md) · [資料流](01-architecture/flows.md) · [驗證說明](06-operations/operations.md) · [索引](README.md)

## 2026-11-29｜加寬桌面設定並依用途分頁

為了改善斜邊捲動區裁切控制項與設定混排的問題，擴大面板寬度，拆成介面外觀、首頁背景、通知三個頁籤。背景預覽採用與功能卡相同的斜邊，右下角新增背景摘要捷徑與完成按鈕。[桌面設定](02-interfaces/settings.md) · [首頁背景](02-interfaces/lobby-background.md) · [動態效果](02-interfaces/motion.md) · [任務完成通知](02-interfaces/notifications.md) · [驗證說明](06-operations/operations.md)

## 2026-11-29｜角色陣容改用單行作品列與摺疊篩選

為了保留立繪空間，作品捷徑固定一行，選取後維持原位。完整作品清單可搜尋與複選；角色搜尋、標籤、收藏及新增的素材、LoRA 版本與更新時間條件收在可展開的面板。[角色陣容篩選](04-assets-and-refs/roster-filters.md) · [角色管理](04-assets-and-refs/characters.md) · [轉場與動態效果](02-interfaces/motion.md) · [驗證腳本](06-operations/operations.md) · [總索引](README.md)

## 2026-11-29｜大廳自訂背景與斜邊設定面板

為了讓桌面大廳展示自選圖片，右上齒輪新增單張背景與幻燈片，支援逐圖取景、排序、淡化與試播。設定面板的左邊線與內部排列配合大廳的斜向卡片。[首頁背景](02-interfaces/lobby-background.md) · [功能大廳](02-interfaces/lobby.md) · [桌面設定](02-interfaces/settings.md) · [轉場與動態效果](02-interfaces/motion.md) · [資料儲存](01-architecture/storage.md) · [驗證腳本](06-operations/operations.md) · [總索引](README.md)

## 2026-11-29｜統一角色的作品名稱與篩選標籤

為了涵蓋動畫、遊戲及其他作品，桌面版與網頁版的角色欄位統一顯示「作品名稱」，角色陣容的搜尋提示與篩選標籤使用「作品」。既有角色沿用 `game` 欄位。[角色管理](04-assets-and-refs/characters.md) · [跨功能資料流](01-architecture/flows.md) · [資料表、磁碟與命名](01-architecture/storage.md) · [後端 API](02-interfaces/api.md) · [安裝、建置、啟停與診斷](06-operations/operations.md)

## 2026-11-29｜恢復圖片標記色盤配置與滴管游標

修正控制項超出色盤右框的問題，恢復漸層選色區、色相條與下方數值欄的配置。點圖取色時，游標以滴管尖端指向取樣像素。桌面回歸測試加入四種視窗寬度的版面及畫面像素檢查。[圖片標記](04-assets-and-refs/image-annotations.md) · [安裝、建置、啟停與診斷](06-operations/operations.md)

## 2026-11-29｜修正輸入新遊戲名稱時出現的空白列

桌面「基本設定」與「AI 填寫」在遊戲名稱沒有相符建議時會保留輸入並收起清單。原先延後執行的開啟動作可能重新顯示已收起的空清單，遮住下一個欄位的標籤。新增桌面回歸測試，涵蓋自由輸入及選取既有名稱。[角色管理](04-assets-and-refs/characters.md) · [安裝、建置、啟停與診斷](06-operations/operations.md)

## 2026-11-29｜參考圖帶入後的工作流顯示正確模型

工作內容設定與手動配方會從目前配方讀取參考圖工作流的模型。原先只看結構名稱，會把 Krea 2 顯示成 Anima，手動重選同一項時也可能切換模型。[參考資源](04-assets-and-refs/references.md) · [跨功能資料流](01-architecture/flows.md) · [圖片生成](03-generation/generation.md) · [手動配方](03-generation/manual-recipe.md)

## 2026-11-29｜參考資源讀取 K2 提示詞並顯示完整長標籤

參考資源原先漏讀 K2 Editorial Builder 已組好的提示詞，現在會依工作流接線讀取，重新整理後既有作品也會更新。桌面提示詞標籤支援全形逗號與欄內換行，解決長句被截斷的問題。[參考資源](04-assets-and-refs/references.md) · [工作流管理](03-generation/workflows.md) · [後端 API](02-interfaces/api.md)

## 2026-11-29｜修正圖片標記滴管取色

- 桌面版改由標記畫布直接讀取點選處的像素，解決原生色盤滴管無法帶回筆色的問題。縮小顯示的原圖與已畫的標記都能取色，手動調色可使用 RGB 滑桿或色碼。[圖片標記](04-assets-and-refs/image-annotations.md)

## 2026-11-29｜我的產出可整批移到其他角色

- **改了什麼**　我的產出右側「這一批」新增「移到其他角色」：同一批生成的圖與生成任務一起歸到選定角色，圖檔搬到新角色資料夾，生成參數、配方、挑片狀態與收藏保留。後端新增 `moveOutputs`（`backend/image_move.py`），並在 `scripts/check-image-move.py` 加入檢查。
- **為什麼改**　在「自由創作」用別人的提示詞與角色 LoRA 生成的圖，實際上屬於某個角色，原本無法改歸（`moveImages` 只接受訓練素材）。
- **更新頁面**　[我的產出與挑片](04-assets-and-refs/outputs.md)、[後端 API 一覽](02-interfaces/api.md)、[跨功能流程與資料交接](01-architecture/flows.md)。

## 2026-11-29｜LoRA 可刪除到資源回收筒、以雜湊辨識改過名的權重

- **改了什麼**　LoRA 詳情新增「刪除這個 LoRA」：檔案移到資源回收筒並清除登錄與自訂資料，任務或角色預設組合使用中、自己訓練的 LoRA 會拒絕。Krea 2 權重儲存資料或下載時，以 SHA-256 向 Civitai 查原始發布檔名存成別名，參考圖的安裝狀態與帶入生成會比對別名。後端新增 `backend/lora_delete.py`、`backend/lora_aliases.py` 與 `deleteLora`。
- **為什麼改**　原本無法從介面刪除重複的 LoRA；瀏覽器下載的中文檔名被編碼成另一個名稱，已下載的權重在參考圖仍顯示未安裝。
- **更新頁面**　[LoRA 一覽與效果預覽](05-training/loras.md)、[後端 API 一覽](02-interfaces/api.md)。

## 2026-11-29｜參考圖 LoRA 去掉中文分類比對、可從 Civitai 找同名來源下載

- **改了什麼**　參考圖 LoRA 比對已安裝檔案、K2 索引與帶入生成時，去掉資料夾與檔名前的中文分類，用原始檔名比對，許多原本「未安裝・搜尋」的變成可直接下載或已安裝。K2 索引也沒有的，新增「找 Civitai 來源」：列出檔名完全相同的 Krea 2 版本（多個時讓使用者選），下載時由後端核對檔名、基底與 SHA-256 後存到 `K2/`。需登入的模型使用環境變數 `CIVITAI_API_TOKEN`。後端新增 `backend/civitai_lora.py`、`findCivitaiLora`，`installReferenceLora` 支援 `civitaiVersion`。
- **為什麼改**　參考圖作者把 LoRA 改名加上中文分類並放在自己的資料夾，原本以完整檔名比對，找不到明明存在的來源；Civitai 頁面的「Resources used」只顯示模型標題，和檔名對不起來。
- **更新頁面**　[參考資源與外部作品](04-assets-and-refs/references.md)、[後端 API 一覽](02-interfaces/api.md)。

## 2026-11-29｜修正參考圖帶入的「Euler beta」採樣器造成生成失敗

- **改了什麼**　新增 `backend/samplers.py`，把 A1111／Civitai 風格的採樣器名稱拆成 ComfyUI 的採樣器與排程器。worker 送出生成前一律換算，排程器空白時用 `simple`；參考圖解析 A1111 參數時另外寫入 `sampler_name`、`scheduler`，帶入配方就是正確值。參考圖快取解析版本升為 6。
- **為什麼改**　A1111 參數把排程器接在採樣器後面（「Euler beta」），原樣送進 ComfyUI 會因採樣器不在清單、排程器空白而驗證失敗。
- **更新頁面**　[圖片生成](03-generation/generation.md)、[參考資源與外部作品](04-assets-and-refs/references.md)。

## 2026-11-29｜參考資源讀得到 Power Lora Loader 的 LoRA

- **改了什麼**　參考圖的 metadata 解析新增 rgthree「Power Lora Loader」節點（`lora_1`、`lora_2`… 的 `{on, lora, strength}`，關閉的列略過，API 與畫布格式都支援），LoRA 與強度會顯示在配方並可帶入生成。快取解析版本升為 5，既有參考圖重新整理時全部重讀。找不到來源的 LoRA，Civitai 搜尋連結在檔名前有中文分類時只用英數主體搜尋。
- **為什麼改**　這類工作流把 LoRA 放在 Power Lora Loader，原本只認 `LoraLoader` 與 LoRA Manager，配方裡看不到任何 LoRA。
- **更新頁面**　[參考資源與外部作品](04-assets-and-refs/references.md)。

## 2026-11-29｜LoRA 編輯資料可從來源網址自動填入

- **改了什麼**　LoRA「編輯資料」的來源網址移到最上方；貼上 Civitai 或 Hugging Face 模型網址（或按「從網址填入」）會讀取公開資訊，填入名稱、作者、授權、類型、基底模型、觸發詞、標籤與備註，確認後再儲存。後端新增 `loraSourceInfo`（`backend/lora_source.py`）。
- **為什麼改**　下載的 LoRA 要逐欄手抄來源頁的資訊。
- **更新頁面**　[LoRA 一覽與效果預覽](05-training/loras.md)、[後端 API 一覽](02-interfaces/api.md)。

## 2026-11-29｜修正 LoRA 訓練紀錄空白頁、手動放入的 Krea 2 權重無法儲存

- **改了什麼**　自製 LoRA 的「訓練紀錄」與任務監控的 loss 曲線改為讀取訓練器的 `[step, loss]` 格式；沒有 loss 時最終 loss 顯示「—」，不再整頁空白。LoRA「編輯資料」選 Krea 2 儲存時，改把檔案登錄到 `downloaded_k2`（和參考資源安裝相同），不再走只接受 Anima 的 `register`；檔案標示為 Anima 時提示改選 Anima，子資料夾內的 Anima 檔提示需放最上層。
- **為什麼改**　loss 被當成數字或 `{loss}` 解析而全部濾掉，讀最後一筆時出錯讓畫面空白。手動下載到 `K2/` 的 Krea 2 權重被當成 Anima 註冊，出現「請選擇本機 LoRA 檔名」。
- **更新頁面**　[LoRA 一覽與效果預覽](05-training/loras.md)。

## 2026-11-29｜LoRA 封面可自行指定，卡片圖片填滿封面

- **改了什麼**　LoRA 詳情的效果圖滑過可「設為封面」，封面下方可「上傳封面圖」或「改回自動封面」；指定的封面存在 `desktop_meta(lora)` 的 `cover`，生成新圖不會換掉。一覽卡片與詳情上方的封面改為等比例放大填滿，不再留空白條。
- **為什麼改**　封面原本固定取第一張效果圖，生成新圖就會被換掉，也無法自己選；圖片以完整顯示方式置中，比例不同時左右或上下留白。
- **更新頁面**　[LoRA 一覽與效果預覽](05-training/loras.md)。

## 2026-11-29｜WD14 完成後訓練素材自動顯示填入的 caption

- **改了什麼**　桌面同步在標註任務完成或失敗時也會重建訓練素材清單，WD14 寫進的 caption 在下一次同步（約 8 秒內）就出現在畫面上。標註任務排隊與執行中仍不觸發重建。
- **為什麼改**　原本同步只在任務或圖片狀態改變時重建素材，標註任務被整個排除；WD14 只改 caption、不改狀態，要手動重新整理才看得到。
- **更新頁面**　[訓練素材與標註](05-training/training-assets.md)。

## 2026-11-29｜訓練素材一次補齊 caption

- **改了什麼**　訓練素材的準備狀況旁新增「補齊 caption（N 張）」：這個角色所有還沒有 caption、未淘汰的圖，已有 WD14 建議的直接填入，其餘一次送出 WD14 標註，完成後由後端自動填進空白的 caption（已有內容的不覆蓋）。批次列新增「填入建議 N」，把已有建議填進勾選圖中空白的 caption。所有 WD14 標註任務改為帶 `fillEmpty`，完成時一併填入空白 caption；勾選多個角色的圖時，依角色分成多個任務。
- **為什麼改**　大量匯入後每張圖都缺 caption，原本 WD14 只產生建議，還要逐張按「採用建議」。
- **更新頁面**　[訓練素材與標註](05-training/training-assets.md)、[整體架構與服務邊界](01-architecture/architecture.md)。

## 2026-11-28｜背景任務完成通知

- **改了什麼**　生成、訓練、標註任務完成或失敗，以及 AI 比對、AI 填寫、生成對話的助手回覆完成時，右下角跳出通知，約 6 秒後淡出（滑過暫停、點擊前往相關頁面）；Windows 版另外跳出 Windows 通知，預設只在工作室不在前景時跳，點通知會把視窗帶到前景。設定面板新增「完成通知」：應用程式內通知、Windows 通知、只在背景時通知，以及四類任務的個別開關。設定在多個分頁之間即時同步。Windows 外殼接收頁面的 `notify:` 訊息，依任務 ID 去重，並在系統匣建立圖示。
- **為什麼改**　生成、訓練與 AI 比對都在背景執行，原本完成時沒有任何提示，要自己回頁面查看。
- **更新頁面**　新增[任務完成通知](02-interfaces/notifications.md)；更新[桌面設定、導覽與圖片檢視](02-interfaces/settings.md)、[整體架構與服務邊界](01-architecture/architecture.md)、[原始碼導覽](01-architecture/source-map.md)、[總索引](README.md)。

## 2026-11-28｜試產對照分頁加上立繪欄推移動畫，內容改回斜邊排版

- **改了什麼**　切到「試產對照」時，立繪欄以動畫往左推窄，切回其他分頁時再展開。分頁內容改為和「基本設定」「角色作品」相同的斜邊排版：圖格、卡片、清單底色與動作列跟著斜切，文字與控制項各自擺正；圖格加寬，反向擺正後的圖仍完整顯示。
- **為什麼改**　原本欄寬直接跳變，沒有銜接；內容是直式版面，和其他兩個分頁的斜邊風格不一致。欄寬原本寫成 `minmax()` 與 `clamp()` 兩種形式，瀏覽器無法補間，改成同為單一長度。
- **更新頁面**　[試產對照](04-assets-and-refs/character-test.md)、[角色管理](04-assets-and-refs/characters.md)。

## 2026-11-28｜試產對照改為角色檔案分頁，保存每輪結果並可勾選套用修改

- **改了什麼**　試產對照從彈窗改成角色檔案的第三個分頁，切過去時立繪欄收窄、內容不斜切。上方輪次列與「試產 → AI 比對 → 套用修改」三步驟標出目前進度，背景執行中會提示可以離開。每一輪的試產圖、相似度、疑點判斷與修改建議都存在後端（`desktop_meta(characterTest)`），離開或重新整理後讀回；AI 比對改由後端寫回該輪，途中離開也不會遺失。原作圖可從訓練素材挑選，新上傳、拖曳或貼上的圖存成該角色的訓練素材（官方或他人作品，同一張圖不重複建立）。使用者可逐點寫下覺得不對的地方，AI 會判斷屬實、部分屬實或不成立，再提出對應的修改。建議預設全勾，標籤欄位列出新增與移除的標籤，描述欄位逐字標出改動；「套用 N 項並再試產」先寫進表單再排入下一輪，並記下該輪套用了哪些修改。試產的身材描述改用表單目前的內容。後端新增 `character_test.py` 與 `characterTestCompare`，`characterTest` 改為多輪格式（舊資料自動轉成第 1 輪），移除 `CharacterTestRender.vue`。
- **為什麼改**　彈窗關閉後一般會被當成「結果就沒了」，看不出試產與比對進度、能不能離開；比對結果只給整段替換文字，看不出改了什麼，還要逐項套用；上傳的原作圖也沒有保存下來。
- **更新頁面**　新增[試產對照](04-assets-and-refs/character-test.md)；更新[角色管理](04-assets-and-refs/characters.md)、[後端 API 一覽](02-interfaces/api.md)、[資料表、磁碟與命名](01-architecture/storage.md)、[跨功能流程與資料交接](01-architecture/flows.md)、[原始碼導覽](01-architecture/source-map.md)、[安裝、建置、啟停與診斷](06-operations/operations.md)、[轉場與動態效果](02-interfaces/motion.md)、[總索引](README.md)。

## 2026-11-28｜修正試產對照完成後仍顯示「排隊中」

- **改了什麼**　試產對照改以任務狀態 `done` 判斷完成，三個視角生成完畢後會顯示成品，並可「請 AI 比對」。
- **為什麼改**　視窗原本等待 `completed` 狀態，但工作程序完成時寫入的是 `done`，成品已在我的產出，視窗卻一直停在排隊中。
- **更新頁面**　[角色管理](04-assets-and-refs/characters.md)。

## 2026-11-28｜試產對照可拖曳或貼上原作圖

- **改了什麼**　試產對照視窗可直接把圖片拖曳到視窗任一處，或貼上圖片，加入為原作圖；拖曳時原作欄顯示放置提示，已滿四張時改為顯示上限。「加入原作圖」按鈕下加註可拖曳或貼上。超過上限的圖片不加入並顯示提示，非 PNG、JPEG、WebP 的檔案略過。
- **為什麼改**　原本只能按按鈕開檔案選擇器加入原作圖，從檔案總管或瀏覽器拿圖不方便。
- **更新頁面**　[角色管理](04-assets-and-refs/characters.md)。

## 2026-11-28｜放大檢視統一：點兩下才放大、左右切換、角色作品改用全螢幕檢視器

- **改了什麼**　共用檢視器移除底部的上一張／下一張按鈕，改為圖片左右兩側淡色無外框的箭頭，並支援左右方向鍵與 A、D。我的產出與訓練素材改為第一下選取並打開右側資訊欄，再點同一張或點資訊欄的圖才放大；訓練素材、挑片模式、動作與服飾一覽的放大檢視都可左右切換（一覽切到其他頁時清單跟著翻頁並選取）。角色檔案「角色作品」的檢視窗改用同一個全螢幕檢視器，底部保留「設為立繪」。選擇立繪顯示範圍的兩張預覽改為同高，依側欄寬度縮放。共用的放大處理元件改在示意模式也掛載，示意素材在檢視器中以示意圖顯示。
- **為什麼改**　角色作品的檢視窗太小；各區點圖的行為不一致（產出點一下就放大、訓練素材只選取），訓練素材、挑片與圖庫的放大圖不能切換；立繪預覽在視窗較高時，陣容預覽依視窗高度撐寬，把角色檔案預覽擠得很小。
- **更新頁面**　[大圖縮放與拖曳](02-interfaces/image-zoom.md)、[我的產出與挑片](04-assets-and-refs/outputs.md)、[訓練素材與標註](05-training/training-assets.md)、[動作一覽與服飾一覽](04-assets-and-refs/reference-galleries.md)、[角色管理](04-assets-and-refs/characters.md)、[桌面設定、導覽與圖片檢視](02-interfaces/settings.md)。

## 2026-11-28｜訓練素材可移動到其他角色、拖放即匯入、角色切換支援大量角色

- **改了什麼**　訓練素材的審核面板與批次列新增「移動」，可把已匯入的圖改歸其他角色或來源分類，圖片檔一併搬到新資料夾，caption 中舊角色的 Trigger 換成新的；後端新增 `POST /api/desktop` 的 `moveImages` 與 `scripts/check-image-move.py`。圖片拖進畫面任何位置、在畫面上貼上或按「匯入圖片」，都改為打開匯入視窗，先列出待匯入的圖並選角色、來源（他人作品另選種類）、來源說明與授權，確認後才寫入；原本展開在頁面上的匯入區移除。上方角色切換在角色超過五個時只留最近用過的四個分頁，其餘從可搜尋、依作品分組的「全部角色」面板挑選。「全選」再按一次會清除勾選，全選時按鈕為填滿狀態。批次操作列改為依內容撐開寬度，不再被擠成兩行。
- **為什麼改**　放錯角色的圖原本只能刪掉重新匯入；拖放匯入要先展開匯入區且無法在匯入前確認歸屬；角色增加後分頁會排滿難以切換；全選無法一鍵取消。
- **更新頁面**　[訓練素材與標註](05-training/training-assets.md)、[API](02-interfaces/api.md)、[跨功能資料流](01-architecture/flows.md)、[原始碼導覽](01-architecture/source-map.md)、[安裝與驗證](06-operations/operations.md)、[轉場與動態效果](02-interfaces/motion.md)。

## 2026-11-28｜彈窗改為點、線、展開的開關效果，選單統一風格

- **改了什麼**　以彈窗開啟的視窗改為先出現一個點、往左右延伸成主色線、再上下張開，關閉時收回成線再消失。原生的輸入建議清單與下拉選單（角色與 AI 填寫的遊戲名稱、助手、模型、推理強度、描述語言、助手連線設定、動作與服飾圖庫的篩選）改用共用的 `UiSelect`，清單沿用生成頁選單的樣式，在彈窗中也顯示在最上層，可打字篩選並用方向鍵、Enter、Esc 操作。各頁的 Esc 快捷鍵在有彈窗或展開的選單時交給它們處理。
- **為什麼改**　彈窗原本突然出現；原生選單是系統深色樣式，和介面不一致。另修正在角色檔案的彈窗按 Esc 會整頁退回角色陣容的問題。
- **更新頁面**　[轉場與動態效果](02-interfaces/motion.md)、[原始碼導覽](01-architecture/source-map.md)。

## 2026-11-28｜AI 填寫與試產比對可指定模型與推理強度

「AI 填寫」與試產對照的「請 AI 比對」新增助手、助手模型與推理強度選項；Claude 預設 `claude-opus-5-5`、Codex 預設 `gpt-6.2-sol`，推理強度預設 high，只影響這次呼叫，不改助手的連線設定。「AI 填寫」的遊戲名稱可從其他角色用過的名稱選，也能自行輸入。各助手的模型與推理強度清單改為共用，助手連線設定沿用同一份。更新[角色管理](04-assets-and-refs/characters.md)與[原始碼導覽](01-architecture/source-map.md)。

## 2026-11-28｜角色檔案新增「試產對照」

- **改了什麼**　已儲存的角色可在「基本設定」按「試產對照」：用表單目前的提示詞與角色已儲存的 LoRA，以同一個 seed、白底生成正面半身、正面全身與斜側全身三張，與原作圖並排；之後重試沿用同一個 seed。「請 AI 比對」回傳相似度、差異與各欄位的修改建議，可逐項套用到表單。後端新增 `characterTest` 與 `characterCompare`，並加入 `scripts/check-character-assist.py`。
- **為什麼改**　寫好或 AI 填寫的提示詞需要快速確認生成結果和原作是否一致，原本只能另開對話手動生成比對。
- **更新頁面**　[角色管理](04-assets-and-refs/characters.md)、[API](02-interfaces/api.md)、[原始碼導覽](01-architecture/source-map.md)、[安裝與驗證](06-operations/operations.md)。

## 2026-11-28｜角色檔案新增「AI 填寫」

- **改了什麼**　角色檔案「基本設定」右側新增「AI 填寫」：上傳 1 至 6 張角色圖並填作品與角色名稱、補充說明，選擇描述語言、助手與填入方式後，由助手整理 Trigger、標籤、核心與負向 Prompt 及十個外觀欄位；要求核心 Prompt 寫 20 至 40 個具體標籤、外觀每欄二至四句詳細描述。核心 Prompt 與外觀欄位的字數上限分別放寬為 1200 與 600 字。結果先預覽，按「填入表單」才寫進草稿，仍需儲存角色。後端新增 `POST /api/desktop` 的 `characterProfile`，沿用既有助手連線與圖片上傳。
- **為什麼改**　新增角色時要逐欄手寫，提示詞容易過少；由助手看圖補齊外觀與識別特徵。
- **更新頁面**　[角色管理](04-assets-and-refs/characters.md)、[API](02-interfaces/api.md)、[原始碼導覽](01-architecture/source-map.md)。

## 2026-11-28｜修正角色多行欄位空白時游標落在框外

角色基本設定的多行欄位沒有文字時，瀏覽器不會套用沿斜邊的縮排，點進去的游標畫在斜框左側外面。空白時第一行改為先讓出斜邊在頂端的寬度，開始打字後回到沿斜邊縮排，文字位置不跳動。行為與[角色管理](04-assets-and-refs/characters.md)的說明一致，未改動其他頁面。

## 2026-11-28｜圖片生成只有送出與交給AI會送出訊息

- **改了什麼**　工作內容設定視窗的「開始對話」改為「填入對話框」：設定套到新對話、說明填進輸入框，不建立對話。對話中的「再試一次」「保持構圖換個表情」「這個方向批量 8 張」改為填入指令文字；「一起檢視這一輪」與「哪裡不滿意」的按鈕（改名「填入對話框」）改為填入要求，並在輸入框上方附帶該輪，按送出才一起送出。只剩輸入框右下的「送出／開始對話」與「交給AI」會送出訊息。
- **為什麼改**　原本這些按鈕會直接送出，使用者還沒補服裝、附件或說明就已開始對話，只能等助手回覆才能補充。
- **更新頁面**　[圖片生成](03-generation/generation.md)、[協作對話](03-generation/collaborative-generation.md)。另調整協作測試的整輪檢視步驟。

## 2026-11-28｜新對話畫面的改編按鈕改排在工具列下方

新對話畫面的「保留構圖、替換角色」與三個改編方向原本擠在輸入框工具列中間、上下疊成一欄，改為工具列下方水平一橫列。輸入框新增工具列下方的一列，供這類橫向按鈕使用。更新[參考圖改編預設](04-assets-and-refs/reference-discussion.md)。

## 2026-11-28｜所有帶入圖片生成都改開新對話

- **改了什麼**　參考資源、LoRA、我的產出、任務紀錄、工作流與角色帶進圖片生成時，一律清空新對話草稿、放入帶來的參考原圖、參數、工作流、角色或 LoRA，停在「從一句描述開始」畫面；按「開始對話」才建立對話，進行中的對話不受影響。從參考資源帶入時，新對話畫面也提供「保留構圖、替換角色」與三個改編方向，選定後可再編輯，開始對話時隨第一則訊息送出。改編預設與換角視窗抽成共用元件，換角視窗改掛在頁面最外層。
- **為什麼改**　原本只有參考資源會開新對話，其他入口會把內容帶進目前開著的對話，打亂進行中的討論。
- **更新頁面**　[圖片生成](03-generation/generation.md)、[參考圖改編預設](04-assets-and-refs/reference-discussion.md)、[跨功能資料流](01-architecture/flows.md)、[原始碼導覽](01-architecture/source-map.md)。

## 2026-11-28｜右下三角改放立繪原圖最右側，斜邊不留縫

右下三角形改為顯示立繪原圖最右側的一條，不再接續立繪欄被切掉的一角。三角形原本從畫面頂端起算斜邊，和從分頁列下方才開始斜的捲動區錯開，捲動條與圖片之間留下一條縫；現在兩者貼齊。左側沿斜邊的主色線原本往外偏 8px，改為直接壓在立繪斜邊上。更新[角色管理](04-assets-and-refs/characters.md)。

## 2026-11-28｜角色檔案儲存列移到上方，右下三角補上立繪

底部儲存列的更新日期、「復原」與「儲存角色」移到上方捷徑列右側，新角色也會顯示這一列。游標不在輸入框時 `Ctrl+Z` 等同「復原」，`Ctrl+S` 儲存照舊。右側沿斜邊排版後空出的右下三角形，補上立繪欄被斜邊切掉的同一角。設定區塊不再限制 900px 寬，寬螢幕時撐滿右側。原因是底部儲存列與右側空白讓斜邊版面不完整，寬螢幕時右邊留下大片空白。更新[角色管理](04-assets-and-refs/characters.md)。

## 2026-11-28｜角色基本設定的多行欄位沿斜邊排字

基本設定裡較高的文字框以中心斜切，越高凸出越多，會碰到相鄰欄位；框內文字仍是直排，上方幾行會超出左斜邊。外框改為內縮在欄位裡的平行四邊形，多行欄位改用沿斜邊排字的文字框，每一行跟著兩側斜邊縮排、字保持正立。字數上限沿用原本的數值，只擋住會超出的輸入，不截斷既有內容。更新[角色管理](04-assets-and-refs/characters.md)與[原始碼導覽](01-architecture/source-map.md)。

## 2026-11-28｜角色陣容展開時顯示作品數量

角色陣容的立繪條展開後，底部數字新增「角色作品」，和角色檔案「角色作品」分頁的張數相同，方便不必開啟角色就能看出產出量。更新[角色管理](04-assets-and-refs/characters.md)。

## 2026-11-28｜修正立繪顯示範圍的預覽比例與轉場跳動

「選擇立繪顯示範圍」的整張圖原本在寬圖時被壓扁，角色檔案預覽的斜邊也比實際陡；角色陣容的預覽以展開寬度估算，與平常看到的收合立繪條不同。現在整張圖固定原比例，框線改畫實際形狀（立繪欄右緣斜切、陣容為傾斜的細條），預覽框依實際比例與 10 度斜邊繪製，陣容尺寸取自實際立繪條。進出角色檔案的轉場原本以置中裁切飛行、落定後才跳到選定位置，現在轉場中也依選定位置擺放。更新[角色管理](04-assets-and-refs/characters.md)。

## 2026-11-28｜角色檔案右側沿著立繪欄斜邊排版

角色檔案右側的捷徑列、分頁列、基本設定與角色作品，改為依所在高度往左退、貼著立繪欄的斜邊；捲動區整塊斜切 10 度，欄位與作品列各自擺正，捲動時仍貼著斜邊。輸入框外框改為傾斜的平行四邊形，作品圖格直接成為平行四邊形（取代前一版以裁切模擬的做法）。原因是左側為斜邊，右側直排時越往下留白越大。更新[角色管理](04-assets-and-refs/characters.md)。

## 2026-11-28｜立繪可選顯示範圍且不再被新圖換掉，角色作品改為斜切圖格

- **改了什麼**　「設為立繪」會先開啟「選擇立繪顯示範圍」，選定要保留在畫面中央的位置；既有角色按下後立即寫入 `portraitId` 與 `portraitFocus`，不必再按儲存。立繪欄左下新增「調整顯示範圍」。角色檔案、角色陣容與轉場都依這個位置擺放立繪。未設定立繪的角色改取最早的一張圖。角色作品的圖格切成和立繪欄同樣傾斜的四邊形。
- **為什麼改**　原本選了立繪還要另外儲存，沒儲存或沒設定時會改用最新的圖，新圖一產生立繪就被換掉。立繪一律置中裁切，人物偏一側時在角色檔案與陣容都會被切掉。
- **更新頁面**　[角色管理](04-assets-and-refs/characters.md)、[原始碼導覽](01-architecture/source-map.md)。另調整協作測試的圖庫分頁檢查，配合每頁筆數依畫面決定。

## 2026-11-28｜圖庫一覽先填滿畫面再分頁

動作一覽、服飾一覽與選圖器原本固定每頁 36 筆，大視窗下留出大片空白卻仍分成數十頁。每頁筆數改依清單區域放得下的欄數與列數計算，視窗或詳情欄改變寬度時重新換算並停在原本的位置；桌面與一般網頁共用此元件。預覽假資料增加到 300 筆並混入只有文字索引的項目。更新[圖庫](04-assets-and-refs/reference-galleries.md)與[素材整理入口](04-assets-and-refs/assets.md)。

## 2026-11-28｜預覽模式提供動作與服飾圖庫假資料

在 `desktop/ui` 用 `npm run dev` 預覽時，動作一覽與服飾一覽原本因沒有後端而顯示錯誤。開發伺服器現在以 72 筆示意目錄與 SVG 圖回應，首頁背景也顯示這些圖，可直接檢查版面與轉場；正式建置不包含這組資料。更新[素材整理入口](04-assets-and-refs/assets.md)、[原始碼導覽](01-architecture/source-map.md)及[整體架構](01-architecture/architecture.md)。

## 2026-11-28｜素材整理入口改為露出更多圖片，背景圖飛到子頁圖格歸位

- **改了什麼**　四個入口展開時，背景圖片不再跟著放大，而是隨區塊擴大露出更多張圖。展開後子頁的圖格框與名稱先浮現成空位，每張背景圖飛進子頁裡同一張圖的圖格，落定時換成子頁的圖；背景沒有的圖在陸續落定時淡入。子頁的搜尋與篩選列像窗簾由上往下展開，底部操作列或頁碼列由下往上展開。進入約 1.4 秒，返回約 1.1 秒，倒放並稍快。轉場期間子頁的工具列與底部操作列不再浮到首頁上。首頁只先載入角落看得到的縮圖，滑過或聚焦區塊時再載入其餘圖格。
- **為什麼改**　背景圖本來就是子頁裡的圖。原本圖片放大兩倍後變得模糊，與子頁的圖互相溶接；展開完成時直接換成子頁，銜接突兀。子頁工具列在點選瞬間就蓋在首頁上，看起來像兩頁疊在一起。
- **更新頁面**　[素材整理入口](04-assets-and-refs/assets.md)、[轉場與動態效果](02-interfaces/motion.md)。

## 2026-11-28｜修正桌面建置腳本在 Windows PowerShell 無法執行

`desktop/build.ps1` 內含中文資料夾名，原本存成不帶 BOM 的 UTF-8，Windows PowerShell 5.1 會以系統字碼頁讀取而解析失敗。改存為帶 BOM 的 UTF-8 後，可直接用 `.\desktop\build.ps1` 建置並發布到 `Windows版/`。另註明建置前須關閉桌面 UI 的開發伺服器，否則 `npm ci` 會因檔案被占用而失敗。更新[安裝與驗證](06-operations/operations.md)。

## 2026-11-27｜統一桌面轉場節奏，動態效果可跟隨系統

- **改了什麼**　桌面各畫面的展開、收回與淡入淡出改用同一組四級時長與兩條緩動曲線，集中在 `motion.ts`。LoRA 與工作流的封面放大共用同一寫法，返回時縮回得比展開快。進出第三層時頂列標題以淡出淡入換字。子頁頂列右側依右上角實際顯示的圓鈕數量預留空間，預覽介面不再多空一段。動態效果新增「跟隨系統」並作為新偏好的預設，所有轉場改用同一個判斷。
- **為什麼改**　原本各頁的時長與曲線分散寫死，節奏不一致，也難以整體調整。只有部分畫面參考系統的減少動態效果設定，同一個偏好在不同頁面表現不同。
- **更新頁面**　新增[轉場與動態效果](02-interfaces/motion.md)；更新[導覽索引](README.md)、[功能大廳](02-interfaces/lobby.md)、[桌面設定](02-interfaces/settings.md)、[素材整理入口](04-assets-and-refs/assets.md)、[原始碼導覽](01-architecture/source-map.md)（補列既有但漏列的前端元件與測試腳本）及[安裝與驗證](06-operations/operations.md)（補列三個桌面與助手測試腳本）。

## 2026-11-27｜修正素材整理四個入口的展開與返回轉場

為避免展開時拼貼只停留在一角，四個入口的拼貼現在會跟著區塊放大，再淡出顯示子頁。返回時保留子頁直到拼貼淡入並收回原格，頂列返回與瀏覽紀錄導覽共用同一套轉場。更新[素材整理入口](04-assets-and-refs/assets.md)。

## 2026-11-27｜素材整理拼貼與清單改讀本機縮圖

為降低開啟多張高解析度素材時的檔案讀取與解碼負擔，首頁拼貼、產出及訓練素材方格共用已建立的縮圖。清單依瀏覽位置載入，點開仍可查看原圖，舊素材缺少可用縮圖時會回到原圖。更新[素材整理入口](04-assets-and-refs/assets.md)、[我的產出與挑片](04-assets-and-refs/outputs.md)及[訓練素材與標註](05-training/training-assets.md)。

## 2026-11-27｜生成方案的參考圖可點選放大

為了能在核對方案時查看構圖細節，點選生成方案卡的參考圖縮圖即可在共用檢視器開啟該版原圖。更新[協作對話](03-generation/collaborative-generation.md)與[大圖縮放與拖曳](02-interfaces/image-zoom.md)。

## 2026-11-27｜服裝圖隨草稿顯示，擴大角色與圖庫選擇介面

換角選用的服裝圖會顯示在草稿和送出的訊息，方便核對、換圖或移除。角色以可搜尋及篩選的大圖卡清單選取，方便管理數百個角色。圖庫擴大預覽與說明區，將翻頁置於底部中央、套用置於右下，長內容可持續捲動。桌面及一般網頁的可見捲軸套用主題色。

更新[參考圖改編預設](04-assets-and-refs/reference-discussion.md)、[圖庫](04-assets-and-refs/reference-galleries.md)、[視覺參考](04-assets-and-refs/visual-references.md)、[協作對話](03-generation/collaborative-generation.md)、[跨功能流程](01-architecture/flows.md)、[桌面設定](02-interfaces/settings.md)及一般網頁版。

## 2026-11-27｜換角時可從服裝庫選圖

為讓換角能指定原圖與角色原有服裝以外的造型，換角視窗加入服裝庫入口。選定服裝後可先編輯草稿，送出時提供參考圖給助手，方案卡保留服裝名稱和圖片來源。

更新[參考圖改編預設](04-assets-and-refs/reference-discussion.md)、[圖庫](04-assets-and-refs/reference-galleries.md)、[視覺參考](04-assets-and-refs/visual-references.md)、[圖片生成](03-generation/generation.md)、[助手用量與方案複核](03-generation/assistant-context.md)、[API](02-interfaces/api.md)及[跨功能流程](01-architecture/flows.md)。

## 2026-11-27｜參考圖改編預設移到輸入框，編輯後才送出

四個改編按鈕移到桌面生成對話的輸入框工具列。換角可先選角色和服裝，各預設都先填入草稿，方便補充、改寫或切換方向，省去為修改預設而多呼叫一次助手 CLI。

更新[參考圖改編預設](04-assets-and-refs/reference-discussion.md)、[參考資源](04-assets-and-refs/references.md)、[圖片生成](03-generation/generation.md)、[協作對話](03-generation/collaborative-generation.md)、[助手用量](03-generation/assistant-context.md)與[跨功能流程](01-architecture/flows.md)。

## 2026-11-27｜一般方案一次完成，依回合選擇助手資料

- **改了什麼**　AI 協作預設在同一回覆給出完整方案及設計說明。送出前可勾選「精細複核」加審本次方案；助手按需求取得圖片、目錄及原稿資訊，重複的長提示詞以引用共用。
- **為什麼改**　減少短對話反覆傳送原稿、圖片及重審完整草案的額度消耗，同時保留風格擴寫、查圖與比較能力。
- **更新頁面**　[總索引](README.md)、[助手用量與方案複核](03-generation/assistant-context.md)、[助手設定](03-generation/assistants.md)、[協作對話](03-generation/collaborative-generation.md)、[LoRA 建議](03-generation/lora-proposals.md)、[參考改編](04-assets-and-refs/reference-discussion.md)、[跨功能流程](01-architecture/flows.md)、[原始碼導覽](01-architecture/source-map.md)、[API](02-interfaces/api.md)。

## 2026-11-27｜大圖可點擊縮放、滾輪縮放與拖曳，標記支援快捷復原

- 桌面與一般網頁可對準局部放大查看細節，拖曳平移，再點擊回到全圖。標記時可用 Ctrl+Z 逐筆復原，方便連續修正。
- 新增[大圖縮放與拖曳](02-interfaces/image-zoom.md)，更新[導覽索引](README.md)、[桌面圖片檢視](02-interfaces/settings.md)、一般網頁版入口、[成品檢視](03-generation/collaborative-generation.md)、[參考資源](04-assets-and-refs/references.md)與[圖片標記](04-assets-and-refs/image-annotations.md)。

## 2026-11-27｜依任務分類知識庫並縮短閱讀路徑

- **改了什麼**　33 個主題頁分入六類，每頁可依關鍵字檢索。專案工作規則改為按任務閱讀，跨功能變更再追對應的資料流。
- **為什麼改**　讓維護者從問題直接找到相關頁面，減少每次修改前讀入的無關內容。
- **更新頁面**　[導覽索引](README.md)所列全部 33 個主題頁、索引與本頁，並同步更新[專案工作規則](../AGENTS.md)。

## 2026-11-27｜在圖片檢視器標出要修改的位置

- **改了什麼**　對話附件與生成結果可畫線、圈選及加文字，並將標記副本交給助手；共用檢視器也可下載標記圖。
- **為什麼改**　讓使用者能直接指出要調整的位置，同時保有可比對的原稿。
- **更新頁面**　[總索引](README.md)、[圖片標記](04-assets-and-refs/image-annotations.md)、[對話方案](03-generation/collaborative-generation.md)、[桌面設定與圖片檢視](02-interfaces/settings.md)。

## 2026-11-27｜對話附件移到泡泡上方並可放大

- **改了什麼**　已送出的圖片在文字上方按原比例排列。點擊以黑色半透明背景檢視原圖，底部可切換同一則訊息內的附件。
- **為什麼改**　讓多張參考圖在對話中容易辨認，並能直接放大比較細節。
- **更新頁面**　[對話方案](03-generation/collaborative-generation.md)、[桌面設定與圖片檢視](02-interfaces/settings.md)。

## 2026-11-27｜在輸入框委託 AI 完成提案

- **改了什麼**　新對話和既有對話在送出旁提供「交給AI」，取代參考預設專用的擴寫與結束按鈕。助手根據對話、草稿與附件提出一張可修訂的方案卡。
- **為什麼改**　使用者想把其餘創作細節一次交給助手決定，同時自行掌握生成時機。
- **更新頁面**　[對話方案](03-generation/collaborative-generation.md)、[參考圖改編預設](04-assets-and-refs/reference-discussion.md)、[跨功能流程](01-architecture/flows.md)、[後端 API](02-interfaces/api.md)。

## 2026-11-27｜依主題主動提案與長錯誤提示換行

- **改了什麼**　參考圖討論可依明確主題直接提出可修訂的生成方案。左下角錯誤提示依畫面換行，點開詳情或 10 秒後收起。
- **為什麼改**　讓助手代為決定一般分鏡細節，把出圖時機留給使用者，並讓長錯誤在窄視窗也容易閱讀。
- **更新頁面**　[參考圖改編預設](04-assets-and-refs/reference-discussion.md)、[對話方案](03-generation/collaborative-generation.md)、[跨功能流程](01-architecture/flows.md)、[後端 API](02-interfaces/api.md)、[桌面設定](02-interfaces/settings.md)。

## 2026-11-27｜匯入工作流依任務配方補接 LoRA

- **改了什麼**　手動生成、固定方案與歷史重現均可使用超過原有槽數的 LoRA。失敗時會說明缺少哪個節點或接線。
- **為什麼改**　舊方案可能完整保留權重，卻缺少角色或助手的擴充標記，使同一工作流因排程入口不同而中斷。
- **更新頁面**　[工作流管理](03-generation/workflows.md)、[對話中的 LoRA 建議](03-generation/lora-proposals.md)、[跨功能流程](01-architecture/flows.md)。

## 2026-11-27｜圖片生成對話支援 Markdown 排版

- **改了什麼**　助手回覆與方案卡的創作說明會呈現粗體、清單、表格等格式，重新開啟既有對話也適用。
- **為什麼改**　方便閱讀助手分段解釋和比較方案時標示的重點。
- **更新頁面**　[對話方案、生成與成品檢視](03-generation/collaborative-generation.md)。

## 2026-11-27｜工作站自動找到 Windows 版 Codex 隨附的 CLI

- **改了什麼**　Codex 的自動搜尋支援目前使用者已登錄的 Store 安裝位置。手動指定失效路徑時，助手會顯示需要更正的檔案位置。
- **為什麼改**　工作站獨立啟動時可能沒有 Codex 的搜尋路徑，導致已安裝的助手無法開始對話。
- **更新頁面**　[AI 協作助手](03-generation/assistants.md)。

## 2026-11-27｜從參考圖選擇改編方向並討論

- **改了什麼**　帶入圖片生成後，可選風格、鏡位與光影三種討論預設，確認方向後再擴寫成單張或批量生成方案。
- **為什麼改**　讓使用者用簡短想法與助手一起設計畫面，能自行決定何時從討論轉成提示詞。
- **更新頁面**　[總索引](README.md)、[參考圖改編預設](04-assets-and-refs/reference-discussion.md)、[參考資源](04-assets-and-refs/references.md)、[圖片生成](03-generation/generation.md)、[對話方案](03-generation/collaborative-generation.md)、[跨功能流程](01-architecture/flows.md)、[後端 API](02-interfaces/api.md)。

## 2026-11-27｜AI 協作沿用原稿風格並擴寫新場景

- **改了什麼**　分別傳遞原稿、工作流模板與先前方案。新方案由同一助手複核畫面與正負向提示詞，卡片顯示三項創作說明，採樣沿用已確認的原文。
- **為什麼改**　讓簡短的場景描述能形成完整分鏡，並保留選定的風格與局部修改範圍。
- **更新頁面**　[AI 協作助手](03-generation/assistants.md)、[對話方案](03-generation/collaborative-generation.md)、[跨功能流程](01-architecture/flows.md)、[後端 API](02-interfaces/api.md)。

## 2026-11-27｜修正原站單張取圖與操作回饋

- **改了什麼**　姿勢與服飾圖庫改用原站的單張下載按鈕取得所選編號，並在詳情顯示等待、儲存成功或失敗原因。
- **為什麼改**　兩個原站拒絕直接下載請求，使用者點擊後也難以辨識結果。
- **更新頁面**　[動作與服飾圖庫](04-assets-and-refs/reference-galleries.md)。

## 2026-11-27｜素材縮圖緊貼排列，入口背景依原站取圖

- **改了什麼**　素材整理入口、產出、訓練素材及動作與服飾一覽使用相鄰圖格。兩個圖庫入口只顯示各自原站的本機參考。
- **為什麼改**　減少縮圖間的空白，避免將其他時間另存的參考圖顯示為原站素材。
- **更新頁面**　[素材整理入口](04-assets-and-refs/assets.md)、[我的產出](04-assets-and-refs/outputs.md)、[訓練素材](05-training/training-assets.md)、[動作與服飾圖庫](04-assets-and-refs/reference-galleries.md)。

## 2026-11-27｜動作與服飾入口顯示本機縮圖

- **改了什麼**　動作一覽與服飾一覽各自以本機參考圖作背景，點選區塊可進入對應圖庫。
- **為什麼改**　讓使用者在素材整理入口即可看見已匯入的素材。
- **更新頁面**　[素材整理入口](04-assets-and-refs/assets.md)。

## 2026-11-27｜四區素材入口與本機動作、服飾圖庫

- **改了什麼**　素材整理四區可從點選位置展開。兩套產圖介面共用完整的姿勢與二次元服飾索引，桌面 AI 對話也可指定服飾。單張匯入後可離線預覽與套用，其他來源可匯入圖片或新增索引。
- **為什麼改**　讓使用者在選圖時可檢索整個來源，保留分類、關鍵詞與姿勢角度，並依原站的單張使用條件保存圖片。
- **更新頁面**　[總索引](README.md)、[素材整理](04-assets-and-refs/assets.md)、[圖庫](04-assets-and-refs/reference-galleries.md)、[生成用視覺參考](04-assets-and-refs/visual-references.md)、[圖片生成](03-generation/generation.md)、[跨功能流程](01-architecture/flows.md)、[API](02-interfaces/api.md)、[資料與儲存](01-architecture/storage.md)、[操作與驗證](06-operations/operations.md)、[原始碼導覽](01-architecture/source-map.md)。

## 2026-11-27｜對話內討論、查證、選方案生成與成品檢討

- **改了什麼**　生成對話可以只回答問題或查工作流、參考圖和任務。換角先顯示有單張與批量按鈕的方案卡；明確提交後，原對話可以開啟成品、檢討設定並繼續討論。
- **為什麼改**　讓使用者先確認構圖、圖片輸入與配方，再決定何時使用 GPU，並能依實際輸出追查問題。
- **更新頁面**　[總索引](README.md)、[AI 助手](03-generation/assistants.md)、[對話方案](03-generation/collaborative-generation.md)、[圖片生成](03-generation/generation.md)、[LoRA 提案](03-generation/lora-proposals.md)、[跨功能流程](01-architecture/flows.md)、[API](02-interfaces/api.md)、[資料與儲存](01-architecture/storage.md)。

## 2026-11-27｜清理工作流與參考索引、診斷中斷快照、確認 LoRA 建議

- **改了什麼**　刪除工作流連同版本 JSON 清理；參考庫會排除已移走的索引。資料集新增中斷診斷與逐筆清理。AI 協作回覆可檢視並確認相容的 LoRA、權重與選用理由。
- **為什麼改**　讓刪除反映到磁碟及搜尋結果，讓未完成快照可追查及回收，並讓使用者在使用新 LoRA 生成前核對配方。另說明桌面完整目錄同步的資料範圍。
- **更新頁面**　[總索引](README.md)、[工作流](03-generation/workflows.md)、[資料集快照](05-training/datasets.md)、[中斷快照診斷與清理](05-training/snapshot-recovery.md)、[參考資源](04-assets-and-refs/references.md)、[AI 協作助手](03-generation/assistants.md)、[對話中的 LoRA 建議與確認](03-generation/lora-proposals.md)、[原始碼導覽](01-architecture/source-map.md)、[圖片生成](03-generation/generation.md)、[跨功能流程](01-architecture/flows.md)、[API](02-interfaces/api.md)、[資料與儲存](01-architecture/storage.md)、[已知問題](06-operations/issues.md)及本頁。

## 2026-11-27｜依完整需求核對功能文件

- **改了什麼**　新增手動配方、模板與批次變體的操作頁，補齊功能頁的端點與資料位置，修正 LoRA 效果預覽的實際操作和命令列資料送出範圍，並釐清助手的連線方式。
- **為什麼改**　讓維護者能從個別功能頁找出實際呼叫的服務，也讓使用者能分辨自動帶入的預覽條件與自行設定的生成參數。
- **更新頁面**　[命令列](02-interfaces/cli.md)、[LoRA 一覽](05-training/loras.md)、[架構](01-architecture/architecture.md)、[功能大廳](02-interfaces/lobby.md)、[素材整理](04-assets-and-refs/assets.md)、[圖片生成](03-generation/generation.md)、[參考資源](04-assets-and-refs/references.md)、[我的產出](04-assets-and-refs/outputs.md)、[訓練素材](05-training/training-assets.md)、[LoRA 訓練](05-training/training.md)、[生成用視覺參考](04-assets-and-refs/visual-references.md)、[任務監控](06-operations/jobs.md)、[工作流管理](03-generation/workflows.md)、[跨功能流程](01-architecture/flows.md)、[手動配方](03-generation/manual-recipe.md)、[總索引](README.md)及本頁。

## 2026-11-27｜建立工作站知識庫與維護規則

- **改了什麼**　建立工作站首頁、各功能的入口與操作、跨功能資料流，以及 API、磁碟布局和程式導覽。專案根目錄的 [AGENTS.md](../AGENTS.md) 訂明修改前的閱讀順序、程式與文件不一致時的處理方式，以及同步更新與回報規則。
- **為什麼改**　讓不同時間接手的人能從同一份索引判斷變更會影響哪些介面、任務與資料，並把未決事項和現行行為分開查閱。
- **更新頁面**　[總索引](README.md)及本頁，另建立以下主題頁。

- **先了解工作站**　[架構、啟動與連線](01-architecture/architecture.md)、[跨功能資料流程](01-architecture/flows.md)、一般網頁版入口。
- **功能頁**　[功能大廳](02-interfaces/lobby.md)、[角色管理](04-assets-and-refs/characters.md)、[圖片生成](03-generation/generation.md)、[AI 協作助手](03-generation/assistants.md)、[生成用視覺參考](04-assets-and-refs/visual-references.md)、[工作流管理](03-generation/workflows.md)、[素材整理入口](04-assets-and-refs/assets.md)、[我的產出與挑片](04-assets-and-refs/outputs.md)、[訓練素材與標註](05-training/training-assets.md)、[資料集快照](05-training/datasets.md)、[LoRA 訓練與 checkpoint](05-training/training.md)、[LoRA 一覽與效果預覽](05-training/loras.md)、[參考資源與外部作品](04-assets-and-refs/references.md)、[任務監控與歷史](06-operations/jobs.md)、版本比較與評估、網頁版模型與工作流、[桌面設定與圖片檢視](02-interfaces/settings.md)、[角色建檔與分鏡命令列](02-interfaces/cli.md)。
- **維護與查詢**　[後端 API 一覽](02-interfaces/api.md)、[資料表與磁碟布局](01-architecture/storage.md)、[建置、設定與驗證腳本](06-operations/operations.md)、[原始碼導覽](01-architecture/source-map.md)、[已知問題與待確認事項](06-operations/issues.md)。
