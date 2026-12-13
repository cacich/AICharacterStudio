---
category: 02-interfaces
summary: 查後端端點、桌面操作與事件
keywords: [API, HTTP, 端點, 事件, ComfyUI]
---

# 後端 API 一覽

Studio 的網址是 `http://127.0.0.1:8190`。Go 檢查 Host；帶 Origin 的請求須為相同 Host 的 HTTP。下表中的 ID 均指工作站紀錄；外部作品以相對檔名識別。實際請求入口見 [main.go](../../backend/main.go) 與 [artworks.go](../../backend/artworks.go)。

## 讀取、媒體及事件

| 方法及路徑 | 傳入 | 回傳或作用 |
| --- | --- | --- |
| `GET /api/status` | 無 | 服務名 `service`（`AICharacterStudio`）與所有 `kind=job` 中狀態為 `queued` 或 `running` 的筆數 `active`，包含生成、訓練與標註。服務啟動與桌面外殼關閉前會查詢此端點。模型與 LoRA 下載另記為 `kind=download`，重啟前須[分開檢查](../06-operations/operations.md)。 |
| `GET /api/records` | `character`、`scope=all` 或 `scope=activeJobs` | 依建立時間倒序的 `id/kind/character/data/created/status` 陣列。`scope=all` 可重複傳入 `kind` 篩選分類。`activeJobs` 回傳等待與執行中的任務，可用 `previous=<jobId>` 一併取得上一次執行中任務的終態。指定角色時也含全域角色與參考紀錄；未指定時角色條件為空字串。 |
| `GET /api/records?scope=job` | `id=<jobId>` | 只查指定任務，回傳含完整參數的單筆陣列。已移除或 ID 不是任務時回空陣列。 |
| `GET /api/records?sync=1` | `scope=all` 或 `scope=project&character=<characterId>`；`scope=all` 可加 `jobs=summary`，後續帶 `since=<cursor>` | 回傳 `{cursor,reset,records,deleted}`。第一次、游標過期或資料庫更換時以完整可見清單取代本機資料；其餘依 ID 合併及刪除。摘要模式只在重設清單時縮減已結束生成任務，以 `data._catalogSummary=true` 標示。進行中任務、缺少自身參數的舊圖所需任務與後續增量保留完整資料。游標僅供同一查詢範圍使用。 |
| `GET /files/{id}` | `field` 預設 `path` | image/reference 可取 `path/thumb/display`，`display` 是長寬不超過 3840 × 2160 的 JPEG 顯示版，第一次由原圖產生並存進 `runtime/cache/display/`，原圖已是不超過上限的 JPEG 時直接回原圖，轉檔失敗也退回原圖；job 可取 `log/preview`；snapshot 可取 `path/archive`；model/workflow 可取 `path`。無該 ID 或欄位回 404。 |
| `GET /api/desktop-lora` | `file` 為 LoRA 目錄內相對檔名 | 下載已安裝的 `.safetensors`，子目錄用斜線。 |
| `GET /api/artworks` | 無 | `external_artworks` 的資料夾與作品清單；每項有相對檔名及由修改時間與大小產生的版本。 |
| `GET /api/artworks/groups` | 無 | 外部作品依工作圖及設定的分組。 |
| `GET /api/artworks/image`、`GET /api/artworks/thumb`、`GET /api/artworks/display`、`GET /api/artworks/metadata` | `name` 相對檔名，可選 `v` 版本 | 分別取原圖、JPEG 縮圖、長寬不超過 3840 × 2160 的 JPEG 顯示版、解析出的 JSON。顯示版同樣第一次產生後存進 `runtime/cache/artwork-thumbs/<key>-display.jpg`。支援 ETag；名稱無效或檔案不存在回 404。縮圖第一次由原圖產生並存進 `runtime/cache/artwork-thumbs/`，之後直接讀快取。原圖與縮圖的 `v` 和檔案目前的修改時間、大小相符時回 `max-age=31536000, immutable`，瀏覽器不必再確認；生成資訊一律 `no-cache`。 |
| `POST /api/artworks/open-folder` | JSON 請求 | 開啟作品資料夾；成功回 JSON `true`。 |
| `GET /events` | WebSocket upgrade | 約每兩秒回傳 `active`、`time` 及可讀取的 `versions`。active 為等待與執行中任務合計，versions 為資料庫分類版本。 |
| `GET /desktop/`、`GET /` | 靜態路徑 | `/desktop/` 提供 `Windows版/web` 的桌面 Vue 封裝；`/` 以 302 轉址到 `/desktop/`，其他非 API 的根路徑回 404。 |

## 業務操作

以下名稱接在 **`POST /api/`** 後面。Content-Type 為 `application/json`，Go 讀取上限為 80 MiB。一般成功回 `{"result": …}`，並行欄位或文件編輯衝突回 HTTP 409，其他驗證錯誤多為 HTTP 400 純文字，非 JSON 請求回 415。常駐 Python 操作在等候名額或執行時逾時回 HTTP 504。若是寫入，可先讀回目前狀態再決定是否重送。欄位列舉主要輸入，完整分支見 [studio.py](../../backend/studio.py)。

| 操作 | 主要輸入 | 作用／結果 |
| --- | --- | --- |
| `character` | `game`（作品名稱）、`name`、`trigger`，編輯時附 `id`，另可附外觀、`generationLoras` 與[造型設定 `outfitPresets`](../04-assets-and-refs/character-outfits.md) | 建立／更新角色，回 ID。新指定的 `portraitId` 必須指向同一角色的圖片，可用 `expectedFields` 比對原設定。 |
| `import` | `character,name,bytes,source`；可附 `origin,parent,license,referenceType` | 驗證 Base64 圖片，建立角色圖或姿勢／服裝參考，回 ID。 |
| `review` | `character,ids`、要改的審核欄位 | 更新一批圖片狀態、caption、評分、標記等，回受影響 ID。 |
| `deleteImages` | `character,ids`，清空待刪除時另附 `trashVersions`（圖片 ID 對版本） | 驗證歸屬及使用中的任務，交易內解除圖片引用並清掉最後一張作品所屬的已完成任務。回 `deleted,pendingFiles`，有版本核對時另回 `skipped`。詳見[清理範圍](../01-architecture/flows.md)。 |
| `pickReference` | `character,referenceType` | 開互動式 Edge 姿勢／服裝圖庫，選取後儲存參考。一次只容許一個視窗，重入回 409。 |
| `snapshot` | `character,name`、各來源重複次數；指定選圖時附 `imageIds,validationIds,trigger` | 複製圖檔與標註，回快照 ID。 |
| `export` | `character,id` | 驗證快照並準備或重建 ZIP，回快照 ID；再讀 `field=archive`。 |
| `template` | `character` 與提示詞模板內容 | 保存 `template` 並回 ID。 |
| `workflow` | `character,name,version,json`（物件） | 判別 canvas/API，移除停用的引導節點後存角色工作流及 SHA-256，回版本 ID。目前沒有介面呼叫。 |
| `register` | `character,file,version,source,license` 及類別 | 檢查 Anima 權重後寫 `lora`，回 ID。 |
| `enqueue` | `character,task` 與該任務參數 | 驗證後建立 `queued` 的 generate/train/tag 工作，回 job ID。生成會忽略舊版負向強度欄位。Krea 2 在 CFG 1 時若帶有負向文字，會清空該欄並記錄 `negative-ignored`。 |
| `retry` | `character,id` | 取原 job，移除執行結果與進度等欄位，依原參數建新 job，不重套角色預設。 |
| `cancel` | `character,id` | 等待中直接取消；執行中寫 `.cancel`，回原 ID。 |
| `checkpoint` | `character,id`（訓練 job） | 對 trainer 送 `save`、`save_state`，回控制命令結果。 |
| `checkpointModel` | `character,id`（父 model）、`file` | 將列在父模型中的 checkpoint 登錄成可生成的子版本，回 ID。 |
| `evaluation` | `character,versions,note,issues,strength` 等 | 新增角色的版本評估，回 ID。目前沒有介面呼叫。 |
| `desktop` | `op` 與下列各操作欄位 | 桌面功能分派。 |

## 桌面子操作

全部使用 **`POST /api/desktop`**。例如讀實際執行圖的請求為 `{"op":"jobGraph","id":"<jobId>"}`。來源：[桌面操作分派](../../backend/desktop_api.py)、[助手](../../backend/desktop_assistant.py)、[K2 安裝](../../backend/reference_download.py)。

| `op` | 主要輸入 | 回傳／影響 |
| --- | --- | --- |
| `catalogVersions` | 可選 `files` | 讀各類資料的版本。啟用檔案檢查時另回作品、權重、圖庫與診斷目錄的摘要。 |
| `claimRoundReview` | `session,round` | 嘗試取得該輪的自動檢視權，回布林值。 |
| `state` | 選填 `kinds` 陣列、`knownSessions` 物件 | 預設回 reference、family、lora、sessions、assistants、templates，指定 `kinds` 只回所選類別。讀 sessions 時傳入上次的 `{<sessionId>:<hash>}` 或空物件，`sessions` 只含異動文件，`sessionHashes` 列出所有現存對話的 ID 與摘要，可據此辨認刪除。 |
| `meta` | `kind,id,patch`；必要時 `character` | 按種類檢查允許欄位，合併偏好、對話、模板、收藏、群名或 LoRA 發布資料。 |
| `removeSession` | `id`、可選 `base` | 刪除指定對話的桌面紀錄。 |
| `references` | 無 | 掃作品目錄、解析或使用快取，附上資源安裝狀態。與作品 metadata 及匯入預覽共用提示詞解析，支援 K2 Editorial Builder 的文字輸出。縮圖已做好的作品附 `color`（縮圖平均色）；不再對應現有作品的縮圖快取在此清掉。成功後 Studio 在背景補做還沒有快取的縮圖。[參考資源](../04-assets-and-refs/references.md) |
| `modelMemory`、`setModelMemory`、`freeModels` | `setModelMemory` 需 `idleUnloadMinutes`（0、5、15、30、60） | 讀 ComfyUI 記憶體用量、存閒置自動釋放設定、請 ComfyUI 立即卸下模型。都回傳 `idleUnloadMinutes`、`running`、`process`（`committed`、`workingSet`）與顯示記憶體用量。[模型記憶體](../06-operations/model-memory.md) |
| `searchReferences` | `q` | 清除失效路徑後，以所有關鍵字搜尋快取欄位，回相對檔名。 |
| `previewArtwork`、`saveArtwork` | `bytes`；儲存可附 `name,folder` | 預覽嵌入資料；儲存時寫入選定作品子目錄，回相對檔名。 |
| `installReferenceLora` | `art,name`，索引候選附 `acceptCandidate`，Civitai 候選附 `civitaiVersion`，可附舊版單次 `apiKey` | 重新核對版本與檔案、驗證完整 SHA-256，依基底放置並整理資料卡。回傳 `path,sha256`。Civitai 回應另含來源頁與 `coverStatus`（`saved`、`existing`、`unavailable`），只供收藏時 `catalogOnly=true`。需帳號權限時回 `{authRequired:true}` 供原處重試。[安裝流程](../04-assets-and-refs/civitai-install.md) |
| `civitaiCredential` | `action` 為 `get`、`set` 或 `clear`，僅 `set` 需 `apiKey` | 管理 Windows 本機加密金鑰。只回傳 `source`（`saved`、`environment` 或 `none`）。 |
| `findCivitaiModel` | `art,name` | 依雜湊、內嵌版本、名稱找 checkpoint，回傳候選及 `installable`。可另行下載的不同發布檔附 `hashMismatch,alternateSha256`，已安裝時附 `installedPath`。需授權時回 `{authRequired:true}`。 |
| `installReferenceModel` | `art,name`，Civitai 附 `civitaiVersion`，明確選擇不同發布檔時另附 `alternateSha256` | 重新核對版本與所選檔案的 SHA-256。發布檔有變動時需重新查詢。驗證後存放權重，回傳 `path,sha256`。省略版本時核對工作站模型清單。[模型下載](../04-assets-and-refs/reference-model-install.md) |
| `cancelDownload` | `id` | 把下載紀錄標成取消中；下載的行程在下一次寫進度時停止、刪除暫存檔並標成已取消。被取消的安裝操作回傳 `{cancelled:true}`。[下載進度與下載紀錄](../04-assets-and-refs/download-tasks.md) |
| `clearDownloads`、`downloadsSweep` | 無 | 前者先整理過期紀錄，再刪除所有不在進行中的下載紀錄；後者只把超過 60 秒沒更新的進行中紀錄改記為失敗（取消中的改記為已取消），並刪除它們留下的暫存檔。 |
| `findCivitaiLora` | `art,name`，可附舊版單次 `apiKey` | 依作品雜湊、內嵌版本、名稱順序找 Civitai 來源，最多五個候選。結果含 `modelName,versionId,versionName,baseModel,file,page,matchedBy,installable`，其中 `matchedBy` 為 `hash`、`version` 或 `name`。查詢與安裝預設由後端讀取本機金鑰，其次為服務環境變數。需要授權時回 `{authRequired:true}`。 |
| `loras` | 無 | 掃權重檔，回檔名、大小、雜湊、基底、強度資料、家族（`family`）與是否為排程收得下的 Anima LoRA（`animaReady`）。 |
| `checkpoints` | 無 | 列出 `shared_models/checkpoints` 底下可用來生成的模型：檔案、顯示名稱、家族、變體、大小、是否有 Civitai 紀錄。[已下載的模型與模型家族](../03-generation/checkpoint-models.md) |
| `loraFile` | `id`，可附 `reveal` | 回權重 SHA-256，或開檔案總管定位。 |
| `assistantLogin` | `assistant` | 開啟選定 CLI 的登入程序。 |
| `characterTest` | `character`、`action`：`get`；`queue`（`prompt`、`fields`、可選 `newSeed`、`applied`、`changes`）；`references`（`ids`）；`addReference`（`name`、`bytes`、`source`）；`applied`（`round`、`issues`） | [試產對照](../04-assets-and-refs/character-test.md)：讀取原作圖與各輪紀錄；排入新一輪三個白底固定視角（正面半身 768×1024、正面全身與斜側全身 832×1216）的 Krea 2 Turbo 任務，固定 CFG 1，忽略舊請求的 `negative`，沿用上一輪 seed，身材描述用 `fields.body`、LoRA 用角色已儲存的組合；設定原作圖；新原作圖存成該角色的訓練素材（同雜湊沿用）；標記已套用的建議。回傳 `{ references, rounds }`（`addReference` 另附 `id`、`existing`）。資料在 `desktop_meta(characterTest)`。 |
| `characterTestCompare` | `character`、`round`、`assistant`、`concerns`（最多 8 點）、`labels`、`context.language` | 試產對照的「請 AI 比對」：用該角色的原作圖與這一輪完成的試產圖比對，逐點判斷使用者的疑點並回傳各欄位修改建議，結果寫回這一輪後回傳完整狀態。在交易外執行，開始與結束各寫一次。 |
| `characterCompare` | `assistant`、`references`（1 至 4 張）、`renders`（1 至 4 張，附視角 `label`）、可選 `concerns`、`context`（`language`、`current`） | 不寫入資料的比對，`characterTestCompare` 也用同一個函式。回傳 `score`、`summary`、`issues`（`field`、`problem`、`change`、完整替換文字 `suggestion`、對應的疑點 `concerns`）與 `concerns`（每點的 `verdict`：confirmed／partly／rejected，及 `finding`）。 |
| `loraSourceInfo` | `url`（Civitai 或 Hugging Face 模型網址）、可選 `file`（本機檔名，用來比對 Civitai 版本） | LoRA「編輯資料」的「從網址填入」：讀取公開 API（`civitai.com/api/v1/models`、`huggingface.co/api/models`），回傳 `site`、`name`、`author`、`source`、`base`／`baseRaw`、`type`、`triggers`、`tags`、`note`、`license`；不寫入資料，需要登入的模型回報錯誤。 |
| `deleteLora` | `id`（LoRA 資料夾內的相對檔名） | 依解析後的相對路徑核對使用中與自訓權重，支援舊檔名的大小寫及斜線寫法。檔案移到資源回收筒，刪除 `downloaded_k2`、外部 `lora` 紀錄、`desktop_meta(lora)` 與雜湊快取；排隊／執行中任務或角色預設 LoRA 組合使用中、自己訓練的 LoRA 時拒絕。 |
| `characterProfile` | `assistant`、`images`（1 至 6 張已上傳圖片的 `id`）、`context`（`game`、`name`、`note`、`language`、`current`） | 角色檔案的「AI 填寫」。助手看圖整理並回傳 `trigger`、`tags`、`core`、`negative`、`appearance`（十個外觀欄位）與 `note`；不寫入資料，由前端預覽後填進表單。 |
| `assistant`、`testAssistant` | `assistant` 與呼叫內容，必要時附 `images` | 桌面對話使用 `context.protocol=studio-chat-v1`。從服裝庫換角時，`context.characterSwap.wardrobe=gallery`，`outfitImageId` 指向隨 `images` 傳入的本機服裝圖紀錄。參考改編可帶 `context.referenceDiscussion`，`preset` 為 `style`、`camera` 或 `light`，`stage=discuss` 可回文字或依明確主題提出方案，`stage=expand` 請助手擴寫方案。指定 `context.delegatePlan=true` 表示委託助手決定其餘細節，要求取得方案。若助手只回問題，後端再要求一次方案，仍未取得時回報錯誤。一般對話可回文字、申請一批唯讀查詢後回答或提供方案。方案預設直接回傳；明確指定 `context.deepReview=true` 才會進行第二次方案複核。`context.turnAttachments` 標識本次附圖，助手依需求取得其他資料。兩種方案均回傳正負提示詞及三行說明 `direction.{preserved,changed,expanded}`。生成由獨立排程入口處理。一般對話可傳 `context.availableLoras`，回覆的 `loraSuggestions` 含檔名、強度與建議原因。 |
| `jobGraph` | `id` | 回 job 儲存的 API 圖；尚無配方檔則回空物件。 |
| `hardware` | 無 | RAM、GPU、VRAM 用量與容量，讀 psutil 及 nvidia-smi。 |
| `revealImage` | `ref` 外部檔名，或 `id` 及選用的 `preview` | 驗證圖片存在，在檔案總管定位。 |
| `inspectFlow`、`flowList` | 單圖解析用 `json`（字串）；清單無參數 | 回結構、技術、圖與參數，或掃已存版本。移除停用引導節點時另回 `exportJson` 字串，供桌面匯出與複製使用。 |
| `referenceGallery` | `kind=pose/outfit` | 從本機取得所有來源的索引、已匯入圖片 ID 及尺寸。 |
| `referenceGalleryImport` | `kind,key`，或 `bytes,name,library,category,keywords` | 將單張檔案附到項目或新增本機素材；內建項目可按 ID 從固定原站取單張，返回全域參考 ID。 |
| `upscale` | `id,scale` | 為角色圖片建立只放大的生成任務（`baseModel=upscale`，倍率 2 或 4），回 job ID。 |
| `handoffContext` | `id` | 回圖片所屬角色的名稱、作品與試產對照的原作圖，供交給 Gemini 使用。 |
| `importRefined` | `id,bytes,name,tool,template` | 把外部工具修好的圖存成同角色的 Corrected 素材，記 `refinedFrom`，並排入 `fillEmpty` 的 WD14 任務。 |
| `upload`、`slot` | `slot,character` 與 `bytes`／`ref`／`id` | 由上傳、外部作品或既有圖片建立附件、角色、來源、服裝或姿勢參考，回可引用的 ID。 |
| `registerCheckpoint` | `parent,file` | 查既有子版本，必要時交給 `checkpointModel`。 |
| `cull` | `id,state`，選填 `character,version,returnVersion` | 將產出狀態設為 `new/keep/trash`。帶原歸屬、原版本時會核對，不符回 409。預設回圖片 ID，`returnVersion=true` 回新版本。 |
| `cullBatch` | `state`、非空 `items` 陣列，每筆含 `id,character,version`，尚無版本傳空字串 | 桌面單張及批次標記與重試都用這個操作。同一交易逐張核對，依序回 `{id,status,version?}`。`saved` 帶新版本，`missing`、`invalid`、`conflict` 分別代表找不到圖片、非生成產出、歸屬或版本不符。重複 ID、格式或狀態無效會拒絕整批。 |
| `promote` | `id` | 將產出複製為獨立的 Synthetic 訓練素材，回新或既有的素材 ID。新建素材時同時排入 `fillEmpty` 的 WD14 標註任務。 |
| `moveImages` | `character,ids,target`，可選 `source`（`Official/Others/Synthetic/Corrected`） | 把訓練素材移到 `target` 角色或另一個來源資料夾：複製原檔與縮圖、核對雜湊、更新紀錄，caption 中舊角色的 Trigger 換成新的並清除 `included`；舊檔排入清理，回 `moved,pendingFiles`。生成產出與有進行中任務使用的圖片整筆拒絕。 |
| `moveOutputs` | `ids`（生成產出圖片 ID）、`target`（角色 ID） | 把產出所屬的整個生成任務與其所有圖片歸到 `target`：圖檔複製到新角色資料夾並核對雜湊，舊檔排入 `image_cleanup`，任務紀錄改歸新角色；配方 `jobs/<任務>/recipe.json` 不動。拒絕非產出、排隊／執行中的任務與自由創作角色。回傳 `jobs`、`images`、`pendingFiles`。 |
| `removeCharacter` | `id` | 檢查跨角色引用、更新相關對話，回刪除狀態、受影響對話與待清理檔案數。 |
| `snapshotDiagnostics` | 可選 `character` | 回未登錄的快照目錄、已寫入組數及可用的診斷資訊。 |
| `cleanSnapshot` | `character,id` | 重新確認版本未登錄，清除該中斷目錄。 |
| `workflowSave` | `json`（字串）、`name,version,origin`，可附 `dropLoras` | 移除停用引導節點及 `dropLoras` 列出的 LoRA 後，新增全域工作流版本。回 ID。 |
| `workflowStripLoras` | `id,version,dropLoras` | 讀取既有版本，移除停用引導節點及選取的 LoRA 後以同名新版本儲存，原檔不變；回新 ID。 |
| `workflowEdit` | `id,action` 與改動值 | `rename/default/note/delete/deleteGroup`，依動作影響單一版本或同名群組。刪除時連同檔案排入清理，有進行中的引用時整筆拒絕。 |
| `preview` | `id,character,prompt`，可附 `seed,group` | 排五個強度對照，回 seed、jobs、prompt 與 strengths。 |
| `queueRound` | `items`（1–128）、可選 `character` | 為本輪逐項建立生成 job，回 ID 陣列。附 `submissionId`、`session` 的同一請求可安全重送；若識別碼相同但內容不同則拒絕。已刪除的任務不再列入回執，全部移除後重送仍回空陣列，不會重排。未選角色時建立或重用標有 `desktopGeneral` 的共用紀錄。多人場景由桌面先以 `workRecord` 取得作品格或多人構圖格的 ID，再傳入 `character`。 |
| `workRecord` | `game`，或 `mixed: true` | 依作品名稱找到或建立 `desktopWork` 作品格（角色紀錄）；`mixed` 時找到或建立唯一的「多人構圖」格（另標 `desktopMixed`）。回 ID。 |

## Worker 對 ComfyUI 的呼叫

位址為 `127.0.0.1:8189`。服務腳本以 `GET /system_stats` 探測、`GET /queue` 查工作；worker 以 `GET /object_info` 取得節點定義、`POST /upload/image` 上傳輸入、`POST /prompt` 送圖，從 `/ws?clientId=<jobId>` 收進度，再用 `GET /history/<prompt_id>`、`GET /view` 收回結果。中止流程使用 `POST /queue` 及 `POST /interrupt`。這組呼叫和 Studio 的 `8190` API 分屬兩個程序。 [Worker](../../backend/worker.py)

角色及審核寫入支援 `expectedFields`，批次審核可用 `expectedById` 提供各圖原值。桌面 `meta` 接受 `base` 核對編輯基準。挑片 `cull` 可用 `returnVersion` 取回新版本。清空待刪除呼叫 `deleteImages` 時傳入 `trashVersions`，以 `deleted`、`skipped` 及 `pendingFiles` 回報結果。[跨頁同步與刪除條件](../06-operations/catalog-sync.md)
