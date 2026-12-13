---
category: 04-assets-and-refs
summary: 從參考作品讀取配方並帶入對話
keywords: [參考資源, 參考圖庫, 配方, 外部作品]
---

# 參考資源與外部作品

瀏覽外部作品的原圖和內嵌生成資料，找到相關工作流、資源來源、提示詞並交給生成流程。

## 入口

桌面 `/desktop/#/references`，點縮圖看詳情。生成表單另有服裝／姿勢選圖器。從 [LoRA 詳情](../05-training/loras.md)按「找使用這個 LoRA 的參考圖」進來時，返回鈕顯示「回到〈LoRA 名稱〉」。

## 使用流程

1. 瀏覽資料夾、篩選及搜尋作品。可加入圖片，儲存前解析中繼資料；已置於 `external_artworks` 的符合格式圖片也會被掃描。一張參考作品都沒有時顯示「還沒有參考作品」，附「新增參考」（正式介面）與「來源資料夾」。篩選後沒有結果時，空狀態的「清除篩選」會一併回到「全部」資料夾；篩選列上原有的「清除篩選」不重設資料夾。
   作品牆每列等高、塞滿寬度，透過[列座標](../../desktop/ui/src/components/refs/wallRows.ts)二分搜尋可見範圍，只畫畫面上下約 600px 內的縮圖。每張縮圖依算好的座標擺放並以作品 ID 為鍵，詳情欄開關或調整寬度讓牆重新分列時，畫面內的縮圖只移動位置、不重新載入。換圖（點選、← →）時只捲最少的距離讓選中的那列進入畫面。縮圖載入前以該圖的平均色當底色（縮圖還沒做過時用淡灰），載入後淡入；捲回來重新顯示、已在瀏覽器快取裡的縮圖直接顯示。縮圖第一次由原圖產生後存成快取，之後幾乎不用等；每次掃描後 Studio 也會在背景先把還沒做的縮圖做好。原圖被刪、換檔或搬走時，對應的縮圖在下次掃描清掉。
   詳情欄可拖曳分隔條調整寬度，最小 320px；視窗窄時詳情欄會讓出寬度，讓作品牆至少保有約 620px。分隔條以鍵盤聚焦時那條線加粗成主色。資料夾路徑列的按鈕至少 24px 高。
2. 點詳情圖片可開啟[大圖縮放與拖曳](../02-interfaces/image-zoom.md)。在詳情查看配方、提示詞、流程及原始紀錄。依結構指紋查看同工作流圖片、另存工作流、匯出可用 JSON 或複製改編內容。另存工作流時可取消勾選不要的 LoRA（角色 LoRA 預設已取消），只把畫風存進[工作流管理](../03-generation/workflows.md)。
3. 需要重用時選「帶入圖片生成」，配方包含作品 ID、可辨識的工作流、LoRA、採樣與提示詞，生成方式一律從文生圖開始，原圖放在風格參考供助手觀察；圖片生成的返回鈕顯示「回到參考資源」。需要指定 LoRA 時，可查看安裝狀態與可用的 K2 來源，近似來源要確認。參考圖記錄的 LoRA 名稱常帶作者自己的資料夾與檔名前的中文分類（如 `k2\风格\电影质感m87_lora_v1`），比對已安裝檔案、K2 索引與帶入生成時都會去掉資料夾與中文前綴，用原始檔名比對。
   模型列可點名稱篩選，點安裝狀態展開本機路徑、來源與下載。[從參考圖下載模型](reference-model-install.md)

   LoRA 列顯示名稱、本機安裝狀態及原圖內嵌的模型／CLIP 強度。缺少的強度顯示「—」。點名稱可篩選使用該 LoRA 的作品；點「已安裝」或「未安裝」可展開來源及可用操作，已安裝項目也會顯示本機路徑。下載中的列顯示進度與「取消」，完成後自動變成已安裝；模型另有「已安裝發布檔」這個狀態，見[下載進度與下載紀錄](download-tasks.md)。「已安裝」只代表檔案已下載。本機沒有任何模型（內建的或已下載的）能搭配這個 LoRA 的家族時，旁邊另有提醒色的標示「〈家族〉的 LoRA・沒有相容的模型」；有能搭配的模型就不標示。帶入圖片生成時，和選到的模型家族不合的 LoRA 會自動停用。[已下載的模型與模型家族](../03-generation/checkpoint-models.md)
   展開時，依 LoRA 雜湊、圖片內嵌的 Civitai 版本、名稱依序查來源。查到後可開啟來源頁，核對正式名稱、版本、基底與比對方式。配方強度取自原圖。連線錯誤時可再次查詢。
   有已核對的來源檔案時，可在該列直接下載。工作站依基底放置權重，並將作者、版本和觸發詞等資料填入 LoRA 一覽。查詢與下載會自動使用本機設定的金鑰。遇到授權不足，可從提示開啟設定，儲存金鑰後返回該列重試。[從參考圖下載 Civitai LoRA](civitai-install.md)

帶入後可在對話輸入框底部選擇[參考圖改編預設](reference-discussion.md)，編輯草稿後再送給助手討論。

「查看其他相同設定的 x 張」只計算目前作品以外、設定指紋相同的作品。按鈕在零張時仍可使用，點選後沿用原有篩選，保留目前這張。作品沒有設定指紋時顯示零張，點選會清除其他篩選。

帶入時若有結構與設定都吻合的已存工作流，工作流欄會顯示該版本；其餘作品可顯示原圖的結構描述，例如「1 段採樣・條件歸零」。此時工作流下方顯示配方採用的本機模型。來源是可辨識的 Krea 2 模型時會顯示 Krea 2 Turbo。

「提示詞」分頁的「標籤」依半形或全形逗號拆開正向提示詞，點選標籤可搜尋。長標籤會在詳情欄內換行。「文字」保留原文換行，「複製」可取得完整提示詞。

「新增參考」視窗的版面比照匯入工作流：第一步是一塊拖放區，可以把圖片拖進來、按 Ctrl+V 貼上，或點區塊選檔（PNG、JPEG、WebP，59 MiB 以內），下方標示會存到 `external_artworks/` 的哪個資料夾。選好後換成預覽與資訊兩欄：左邊是圖，右邊是檔名欄、格式與尺寸，以及讀取結果，讀到內嵌生成資訊時以綠色標示並列出各欄位，沒讀到時以提醒色說明可換成原始檔重試或直接儲存。「換一張」回到拖放區；選好之後也可以直接把另一張拖進視窗或貼上來換掉。讀取期間預覽圖上有一道光掃過，讀完才能按「儲存參考圖」。拖放區的樣式放在 [dropZone.css](../../desktop/ui/src/shared/dropZone.css)，和[匯入工作流](../03-generation/workflows.md)共用。

桌面匯入作品時，取消會收起視窗。儲存成功後先播完退場，再將作品 ID 交給參考資源頁。儲存失敗時保留預覽與錯誤訊息。[桌面彈窗退場](../02-interfaces/motion.md)

要從作品提取構圖手法而不照抄提示詞、構圖或標題，可參考[人物主導的構圖描述](../07-prompt-writing/character-led-composition.md)。

## 資料與其他功能的關聯

在桌面[背景選圖視窗](../02-interfaces/background-picker.md)的「參考圖片」可依資料夾或檔名搜尋這些作品，確認後使用原圖建立本機背景副本。

桌面以 `POST /api/desktop` 的 `references` 掃描 `external_artworks/`，`searchReferences` 搜尋索引，`saveArtwork` 寫入作品。原圖由 `GET /api/artworks/image?name=<相對檔名>` 提供。LoRA 從 ComfyUI 的 `LoraLoader`、`LoraLoaderModelOnly`、LoRA Manager 節點，以及 rgthree「Power Lora Loader」（`lora_1`、`lora_2`…，關閉的列略過，畫布格式也可）、rgthree「Lora Loader Stack」（`lora_01`／`strength_01` 起四列，同一強度套在模型與 CLIP，名稱 `None` 或強度 0 的列節點不載入，所以略過）與「LoRAStudio_Manager」讀出。LoRA Studio 的清單（名稱、模型／CLIP 強度、啟用）只存在畫布 `workflow` 的節點屬性 `lora_studio_config`，API `prompt` 只有總開關 `enabled`，解析時依節點 ID 從畫布補回；總開關關閉時整組不算。只讀接到存圖節點的節點，沒接線的備用 LoRA 節點不列入。LoRA 名稱可帶子資料夾路徑，安裝狀態依檔名比對。A1111 參數的「Sampler: Euler beta」這類名稱會另外拆出 `sampler_name` 與 `scheduler`，帶入生成時直接可用。找不到來源時連到 Civitai 搜尋，檔名前面有中文分類時只搜英數主體。`desktop_art` 以相對檔名快取解析結果，快取鍵帶解析版本，解析規則更新後重新整理即全部重讀；收藏、工作流群名另放 `desktop_meta`。`artwork_metadata.py` 讀 PNG／EXIF 等內嵌資訊，`artwork_groups.py` 按圖連線及設定分組。索引來源及 Civitai 安裝共用路徑、SHA-256 與 safetensors 驗證。同名且內容一致時沿用檔案與既有別名、強度，同名異檔回報錯誤並保留原檔；通過驗證後寫 `shared_models/loras/K2/` 和 `downloaded_k2`。服裝、姿勢選圖器另外建立全域 `reference` 紀錄。

## 限制與已知問題

ComfyUI 工作流會沿正向與負向條件接線讀取提示詞。遇到 `K2EditorialBuilder` 的提示詞輸出時，讀取節點已組好的 `k2ed_提示词`。只有一個此類節點且缺少該欄位時，可沿接線使用 PNG 保存的 `k2ed_prompt`。只有這段文字的 PNG 也可顯示正向提示詞。負向條件接到 `ConditioningZeroOut` 時，該分支沒有負向文字。

有些 PNG 只保存 `parameters` 文字。配方可從 `<lora:名稱:強度>`、`Lora hashes` 或 `Hashes` JSON 中的 `LORA:<名稱>` 讀取 LoRA。同一項若另有強度會合併顯示，只有雜湊時強度顯示「—」。這個雜湊也供「找 Civitai 來源」查詢。更新後重新整理參考資源，就會重讀既有圖片。若原檔只有提示詞而缺少這些資源資訊，配方無法從提示詞確定使用了哪個 LoRA。

參考庫接受 PNG、JPEG、WebP；沒有嵌入 prompt 或圖資料時，可取得的配方欄位有限。生成附件與真正的圖生圖可用模式見[圖片生成](../03-generation/generation.md)。重新掃描或進行關鍵字搜尋會移除已不存在的作品索引。移動檔案後，重新掃描會以新相對路徑收錄。作品收藏屬於獨立的路徑偏好。

## 程式入口

[ReferencesView.vue](../../desktop/ui/src/views/ReferencesView.vue)、[RefDetail.vue](../../desktop/ui/src/components/refs/RefDetail.vue)、[RefWall.vue](../../desktop/ui/src/components/refs/RefWall.vue)、[AddArtwork.vue](../../desktop/ui/src/components/refs/AddArtwork.vue)、[EmptyState.vue](../../desktop/ui/src/shared/components/EmptyState.vue)、[FilterMenu.vue](../../desktop/ui/src/shared/components/FilterMenu.vue)、[referenceRemix.ts](../../desktop/ui/src/data/referenceRemix.ts)、[artworks.go](../../backend/artworks.go)、[artwork_thumbs.go](../../backend/artwork_thumbs.go)、[artwork_metadata.py](../../backend/artwork_metadata.py)、[artwork_groups.py](../../backend/artwork_groups.py)、[reference_resources.py](../../backend/reference_resources.py)、[reference_download.py](../../backend/reference_download.py)、[gallery_picker.py](../../backend/gallery_picker.py)。

同路徑作品換檔時，桌面以新檔案版本重讀詳情、縮圖與工作流。搜尋會重新比對目前目錄，包括作品總數相同的替換。 重新掃描時沿用本次已核對的檔案清單，只在寫入鎖內重查可能消失的項目。K2 檔案索引按 Git 提交快取，提交改變時重建。放大檢視會先用當張縮圖，再切換為原圖。

來源選單顯示目前作品數，設計原型預覽另標示示意資料。
