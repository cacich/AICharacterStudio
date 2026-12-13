---
category: 01-architecture
summary: 查資料表、目錄、檔名與清理機制
keywords: [SQLite, 資料表, 儲存路徑, 檔名]
---

# 資料表、磁碟與命名

以下路徑相對於 AICharacterStudio 專案根目錄。SQLite 目錄和磁碟檔案共同構成一份作品或快照。`records.data.path` 多為相對 `workspace/` 的路徑；已安裝 LoRA 的檔名則相對 `shared_models/loras/`。

完整圖庫文字索引位於 `configs/reference-galleries/*.json`，擴充索引讀取 `workspace/reference-catalogs/*.json`。本機姿勢與服裝圖片寫入 `workspace/references/`，由全域參考紀錄的 `data.galleryKeys` 對應目錄項。[圖庫格式](../04-assets-and-refs/reference-galleries.md)

## 桌面外觀

桌面[首頁背景](../02-interfaces/lobby-background.md)另存在同來源 WebView2 的 IndexedDB。資料庫 `studio-lobby-background` 的 `settings` 以 `album` 保存模式、順序、各圖取景、播放參數與卡片材質。以布林值 `tinted` 和 `frosted` 個別保存效果，預設兩者皆開啟。`tintRatio` 與 `frostTransparency` 以 0～100 的整數百分比保存，舊資料缺少數值時分別採用 45 與 40。滑桿拖曳時先在分頁內預覽，放開後才寫入。讀取舊 `material` 時保留取色，舊值為 `frosted` 也保留霧面。下次儲存時改用新欄位。`images` 依圖片識別碼保存 Blob。加入、替換或移除時，清單與圖片副本在同一筆交易更新。圖片代表色只快取在分頁記憶體。清除該來源的網站資料會清除背景。

## SQLite

`workspace/database/studio.sqlite` 使用 WAL。`records` 的欄位為 `id TEXT PRIMARY KEY, kind TEXT, character TEXT, data TEXT, created REAL, status TEXT`，`data` 為 JSON 字串。角色與分類查詢分別使用 `character,kind,created` 與 `kind,created` 索引，排隊及活動任務另有按建立時間排序的部分索引。服務、worker 與隔離測試透過[共用資料庫結構](../../backend/catalog_schema.py)初始化，`PRAGMA user_version` 記錄遷移版本。關聯使用 ID、JSON 欄位及應用層檢查。[Go 服務](../../backend/main.go) · [業務資料層](../../backend/studio.py)

| 表 | 鍵及資料 | 寫入者／讀者 |
| --- | --- | --- |
| `records` | ID、角色擁有者、種類、資料、建立時間、狀態 | Studio 操作及 worker 寫；桌面介面由 `/api/records` 讀。 |
| `desktop_meta` | `(kind,id)` 複合主鍵、`data` | 桌面 API 合併對話、模板、助手清單、作品收藏、指紋群名與 LoRA 覆寫；`kind=studio, id=modelMemory` 存[模型記憶體](../06-operations/model-memory.md)的閒置自動釋放設定，Studio（Go）直接讀；`kind=characterTest` 存各角色的試產原作圖與各輪比對紀錄（見[試產對照](../04-assets-and-refs/character-test.md)）。 |
| `desktop_art` | 相對檔名 `id`、`stamp,payload` | 外部作品掃描寫，全文搜尋、Civitai 來源查詢及 K2 安裝讀。作品有記錄 LoRA 雜湊時，解析結果存於 `payload.loras[].hash`。縮圖做好後，下次掃描把縮圖平均色存進 `payload.color`。stamp 含解析版本、mtime 與大小。重新掃描及關鍵字搜尋時會清除已失效路徑的索引列。 |
| `record_changes`、`catalog_identity` | 異動序號、紀錄 ID、種類、角色；資料庫識別值 | 每次新增、更新或刪除紀錄都在同一交易寫入，保留最近 4,096 項。所屬角色或種類改變時同時記錄原歸屬及新歸屬。識別值及序號共同組成同步游標。 |
| `catalog_revision` | `domain,version` | 由 SQLite 觸發器在紀錄或桌面文件寫入交易中累加，供桌面介面發現異動。圖片的挑片版本另存於 `data.cullVersion`。 |
| `desktop_hash` | `path` 主鍵、`size,mtime,digest` | 桌面枚舉無已知雜湊的 LoRA 時快取檔案摘要。 |
| `model_family` | 路徑、大小、修改時間、種類與判斷出的家族 | 從檔頭判斷模型與 LoRA 家族的快取，用到時才建立。[已下載的模型與模型家族](../03-generation/checkpoint-models.md) |
| `downloaded_k2` | `name` 主鍵、`profile` | 以實體相對檔名登錄 K2 權重，Studio 和 worker 讀取同一份資料。同名同雜湊重裝會保留既有別名與自訂強度。 |
| `verified_models` | `path` 主鍵、`size,mtime,sha256` | worker 依絕對路徑、大小與奈秒修改時間重用雜湊，仍比對這次預期的 SHA-256。整批新檔通過後才更新。 |
| `image_cleanup` | `(root,path)` 複合主鍵 | 刪除操作交易內排入路徑，涵蓋圖片、顯示版快取、標註副本、任務目錄與取消旗標。提交後清理，成功才移除。Go 每分鐘重試。 |

Civitai 安裝使用 `desktop_meta(kind=lora)` 保存來源資料、`sourceVersion` 與參考圖中使用的檔名別名 `sourceAliases`。Krea 2 與 Anima 的位置沿用各自的生成入口；其他基底的收藏放在 `shared_models/loras/Civitai/<sha256>/`。[下載與存放](../04-assets-and-refs/civitai-install.md)

結構版本 4 在初始化時建立 `desktop_hash`。版本 3 升級時會保留既有檔案摘要，尚未枚舉過 LoRA 的資料庫則會建立空表。生成 worker 使用的 `verified_models` 仍在驗證模型時建立。[桌面資料](../../backend/desktop_api.py) · [模型驗證](../../backend/worker.py) · [清理](../../backend/image_deletion.py)

## 核心紀錄種類

| `kind` | 關聯與重要欄位 |
| --- | --- |
| `character` | 自己的 ID 作為擁有者；`game`（作品名稱）、`name`、`trigger`、外觀、`generationLoras` 與[造型清單及選擇 `outfitPresets`](../04-assets-and-refs/character-outfits.md)。`desktopGeneral` 標記自由創作，`desktopWork` 標記作品格（多人場景產出的歸屬），跨作品的「多人構圖」格另加 `desktopMixed`。 |
| `image` | `character` 指向角色；`name,path,thumb,source,sha256,dhash,lineage`、caption／審核；生成圖另帶 `job,parameters,recipePath`。 |
| `reference` | 全域的服裝、姿勢或對話附件；以自身 ID 引用，服裝／姿勢用來源類別及 SHA-256 去重。與外部作品索引分開。 |
| `snapshot` | 指向 manifest／ZIP；保存 trigger、權重、圖片／驗證 ID 和摘要。 |
| `job` | `task` 為 generate/train/tag；`result` 的內容依工作而異，分別對應圖片清單、訓練結果或被標註圖片。失敗原因在 `error`。最後一張關聯圖永久刪除時同步移除已完成的生成或標註任務。 |
| `download` | 參考資源的模型或 LoRA 下載，`character` 為空。`resource`（model 或 lora）、`art`、`name`、`file`、`target`、`partial`（暫存檔，相對於 `shared_models`）、`source`（來源網頁或主機，不含下載網址與金鑰）、`received`、`total`、`speed`、`started`、`updated`，失敗時有 `error`。狀態為 `running`、`cancelling`、`done`、`failed`、`cancelled`。[下載進度與下載紀錄](../04-assets-and-refs/download-tasks.md) |
| `model`、`lora` | 訓練版本有 `job,snapshot,parent,registered,state`；登錄的外部 Anima LoRA 有 `registered,architecture,version,source,license,sha256`。 |
| `workflow` | 名稱、版本、格式、路徑、SHA-256；桌面版本另記結構、來源與備註。新版本先移除停用的引導節點再寫入並計算雜湊。既有版本保留原檔與雜湊，[工作流管理](../03-generation/workflows.md)使用清理後的副本。 |
| `template`、`evaluation` | 角色提示詞模板（`studio-character-shot` 技能經 `POST /api/template` 寫入）、版本評估（`POST /api/evaluation`，目前沒有介面呼叫）。桌面模板放在 `desktop_meta`。 |

## 磁碟布局

| 路徑或名稱規則 | 內容 |
| --- | --- |
| `workspace/characters/<char>/<source>/<imageId>.<ext>` | 角色原圖，來源目錄為小寫 official、others、synthetic、corrected。圖片 ID 為 UUID 的 32 位十六進位字串；原檔名另記在 `data.name`。 |
| `workspace/characters/<char>/thumbs/<imageId>.jpg` | 匯入圖與生成產出皆由 [image_record](../../backend/studio.py) 建立經 EXIF 旋轉後的縮圖，最大 400 × 400。 |
| `workspace/references/<pose或outfit或attachment>/<id>.<ext>`、`workspace/references/thumbs/<id>.jpg` | 全域參考及縮圖；一般圖片上傳暫存位於 `workspace/incoming/`。 |
| `workspace/characters/<char>/datasets/<snapshot>/` | `train/<Source>/<imageId>.<ext>` 或 `validation/<Source>/…`、同名 `.txt`，以及 `manifest.json` 和 `dataset.zip`。 |
| `workspace/jobs/<jobId>/`、`workspace/jobs/<jobId>.cancel` | 生成／標註日誌、生成的 `recipe.json` 和 `preview.jpg`，或標註用 `tag-input/`；取消旗標獨立存放。任務清理限定 `job_tree` 的標準位置，若任務仍存在則不移除目錄。 |
| `runtime/comfyui/output/studio/<char>/<jobId>_<序號>_.png` | 工作站內建生成配方的 ComfyUI 輸出；收回後再登錄工作室圖片副本。 |
| `workspace/characters/<char>/training_runs/<jobId>/` | 訓練 TOML、命令、`console.log`、`character_run/status.json`、sample、權重與訓練 state。 |
| `workspace/workflows/<id>.json`、`workspace/characters/<char>/workflows/<id>.json` | 桌面全域版本／角色版本（`POST /api/workflow` 寫入，目前沒有介面呼叫）。專案根 `workflows/` 則放內建範例。 |
| `external_artworks/` | 外部作品原檔和子目錄；桌面新增依 `<整理後的原檔名>-<SHA256前16碼>.<ext>` 命名。索引使用相對路徑。 |
| `shared_models/` | `diffusion_models/`、`text_encoders/`、`vae/`、`loras/`、`taggers/`、`upscale_models/`（[只放大](../03-generation/upscale.md)用的放大模型，登記在 `configs/upscale-models.json`）。K2 權重使用 `loras/K2/`；訓練註冊名 `character-<jobId>.safetensors`，checkpoint 註冊名 `ckpt-<sha256>.safetensors`。 |
| `runtime/` | ComfyUI、trainer、個別 Python 環境、Go 執行檔、服務程序紀錄、鎖與日誌。 |
| `runtime/cache/artwork-thumbs/<key>.jpg`、`<key>-display.jpg` | 參考作品縮圖快取，最大 384 × 384；`-display` 是大面積顯示用的 JPEG（`/api/artworks/display`），長寬不超過 3840 × 2160，參考資源掃描清理縮圖時一併清掉。`key` 是「相對檔名、修改時間（ns）、大小」以換行串起的 SHA-256 前 40 碼，原圖換檔就是新的 key。可隨時整個刪掉，用到時會重做。 |
| `runtime/cache/display/<imageId>_<key>.jpg` | 圖片的顯示版快取（`/files/<id>?field=display`），長寬不超過 3840 × 2160、JPEG 品質 90，供[角色立繪](../04-assets-and-refs/characters.md)及[工作流詳情的產出主視覺](../03-generation/workflows.md)使用。`key` 算法與參考縮圖相同，但用的是圖片紀錄的 `path`；原圖本來就是不超過上限的 JPEG 時不另存。永久刪圖時，以圖片 ID 和 40 位十六進位版本鍵核對現有顯示版，提交後依清理表移除。Studio 啟動時也會清掉紀錄已刪除、原圖不見或已換檔的顯示版及中斷留下的暫存檔。可隨時整個刪掉，用到時會重做。 |
| WebView2 與 localStorage | Windows profile 位於 `%LOCALAPPDATA%/AICharacterStudio/DesktopWebView`；外觀鍵為 `character-studio-ui:settings`，自訂配色給啟動畫面用的顏色在 `character-studio-ui:custom-colors`。助手金鑰僅記設定方式，見[助手頁](../03-generation/assistants.md)。 |
| Civitai 個人 API Key | `%LOCALAPPDATA%/AICharacterStudio/Credentials/civitai.bin`，由 Windows DPAPI 以目前使用者身分加密。金鑰檔位於 Git 專案外，由[桌面設定](../02-interfaces/settings.md)管理。 |
| Civitai checkpoint | 權重存於 `shared_models/checkpoints/Civitai/<sha256>/<filename>`，相對路徑、雜湊、來源版本頁與相符的原圖別名存於 `desktop_meta(civitaiCheckpoint)`。使用者選擇不同發布檔時，以發布檔本身登錄，保留原圖別名給相符的安裝。[模型下載](../04-assets-and-refs/reference-model-install.md) |
| Civitai LoRA 封面 | 原圖在 `workspace/references/lora-covers/<imageId>.<ext>`，縮圖在 `workspace/references/thumbs/<imageId>.jpg`。資料卡的 `cover` 指向 `reference` 圖片紀錄。[下載與封面](../04-assets-and-refs/civitai-install.md) |

## 刪除後的生命週期

`cull=trash` 仍保留實體檔。`deleteImages` 只接受目前角色的圖片，檢查進行中的引用，刪除目錄列並從其生成任務的 `result` 移除 ID。原圖、縮圖、顯示版及符合命名條件的 ComfyUI 輸出進清理表。檔案被鎖時會留待重試。清理工作區原圖或縮圖前會再次核對現用路徑，已搬回該處的檔案保留。刪角色另檢查其他專案引用，清除所屬資料與相關對話片段。工作流刪除也會將版本專屬 JSON 排入同一清理表。版本快照含獨立實體副本，建立期間在版本目錄用 `.build.json` 記錄進度或錯誤，成功時移除。未登錄的快照目錄可在資料集畫面逐筆清理。[刪除處理](../../backend/image_deletion.py)

參考作品沒有刪除操作，原圖由使用者在 `external_artworks/` 自行刪除、搬移或換檔。每次參考資源掃描（`references`）會刪掉不再對應任何現有作品（相對檔名、修改時間、大小）的縮圖快取，以及寫到一半、超過一小時的暫存檔；關鍵字搜尋只清索引列，縮圖留到下次掃描。

生成對話保存在 `desktop_meta(kind=sessions)`，包含方案快照、需求摘要、輪次與待提交的內容。配方的 `castOutfits` 依角色 ID 保存所選造型的 ID、名稱與提示詞，明確選擇不指定時保存 null。舊配方省略時沿用角色預設。帶提交識別碼的成功排程在同一筆交易寫入 `desktop_meta(kind=roundReceipt)`，保存來源對話、請求摘要與任務 ID。刪除對話會移除對應的提交紀錄。見[對話方案、生成與成品檢視](../03-generation/collaborative-generation.md)。
