---
category: 03-generation
summary: 模型能力表與排入前的檢查規則
keywords: [能力表, 生成方式, 缺少來源圖, 超出範圍, 排程錯誤]
---

# 模型能力表與生成前檢查

每個生成模型支援哪些生成方式、每種方式需要哪些圖、數值的範圍，集中記在一份能力表。桌面介面與後端排程都讀這份表，用同一套規則判斷一份任務能不能排入。

## 入口

沒有獨立的畫面。[圖片生成](generation.md)的方案卡與[手動配方](manual-recipe.md)會即時列出目前還不能生成的原因與一鍵修正，生成按鈕停用到問題排除為止。按下生成時再檢查一次，後端排程時也檢查；這兩處擋下時，左下角顯示原因。

## 能力表

[generation-capabilities.json](../../configs/generation-capabilities.json) 以 [generation-models.json](../../configs/generation-models.json) 的模型 ID 為鍵。尺寸上限與預設採樣值留在後者，能力表不重複記錄。

| 欄位 | 內容 |
| --- | --- |
| `limits` | 步數、CFG、寬高、每批張數、參考引導強度、參考強度、重繪幅度、動作重繪幅度、Krea 2 負向強度（`negativeStrength`）的範圍。寬高上限寫 `"maxSize"`，取該模型在 `generation-models.json` 的值 |
| `refinementLimits` | 第二階段精修的寬高、步數與重繪幅度範圍 |
| `models.<id>.modes` | 支援的生成方式。每種方式的 `inputs` 列出會用到的圖，值是 `required`、`optional`、`accepted` 或 `ignored`（後兩者見下方「不擋住原本能跑的請求」）；`source` 說明 `reference` 參數在這個方式裡是角色參考圖（`character`）還是來源圖（`source`） |
| `models.checkpoint` | 已下載的模型共用的一份能力：文生圖、圖生圖、局部重繪，負向提示詞一律生效，LoRA 的兩種強度範圍較寬。尺寸上限與預設值依模型的家族與變體，取自 [model-families.json](../../configs/model-families.json)；`limits.clipSkip` 只對這類模型檢查。[已下載的模型與模型家族](checkpoint-models.md) |
| `models.<id>.lora` | LoRA 強度與 CLIP 強度的範圍；`null` 表示不支援 LoRA。Krea 2 只列 CLIP 強度，模型強度的範圍每個 LoRA 自己訂（記在 Krea 2 的 LoRA 登錄表），由 `studio.py` 排程時檢查 |
| `models.<id>.negative` | `always` 表示負向提示詞一律生效；`refinement` 表示只有開啟第二階段時才生效。目前所有模型都是 `always`：Krea 2 在 CFG 1 時由 NAG 套用負向提示詞，見[圖片生成](generation.md)的「Krea 2 的負向提示詞」 |
| `models.<id>.refinement` | 有沒有第二階段精修 |
| `models.<id>.promptStyle` | 這個模型的提示詞寫法：形式、語言、順序、固定前綴、官方建議的負向字串與其他規則，附來源網址。字串已對官方原頁核對。只給[助手](assistant-context.md)讀，生成前的檢查不使用 |

`controls`、`ignores` 與 `mask` 目前只是記錄，檢查還沒有用到。

圖片生成的模型定義（各模型有哪些生成方式）與每種方式顯示哪些圖片格，都從這份表推導，不另外寫死。

## 檢查的項目

「看參數就能判斷」的規則有兩份逐條對應的實作：前端的 [generationCheck.ts](../../desktop/ui/src/shared/generationCheck.ts) 與後端的 [generation_check.py](../../backend/generation_check.py)。兩邊對同一份任務參數必須回傳相同的問題清單。檢查函式另收一份家族資料，用來算出已下載的模型的尺寸上限。

| 代碼 | 會不會擋下 | 情況 |
| --- | --- | --- |
| `model-unknown` | 會 | 模型不在能力表或模型設定裡 |
| `mode-unsupported` | 會 | 模型不支援這個生成方式 |
| `prompt-empty` | 會 | 正向提示詞空白 |
| `input-missing` | 會 | 生成方式要求的圖沒放 |
| `input-unsupported` | 會 | 放了這個模型或生成方式用不到的圖 |
| `workflow-inputs-short` | 會 | 選用的自訂工作流，圖片輸入節點（`LoadImage`）比這次要送的圖少 |
| `source-workflow-missing` | 會 | 修改參考庫作品時，原圖的節點圖在工作流庫沒有相符版本，或模型無法辨認。可先另存工作流或手動選配方 |
| `lora-unsupported` | 會 | 模型不支援 LoRA 卻有啟用的 LoRA |
| `out-of-range` | 會 | 數值不是數字、超出範圍，或該是整數卻不是 |
| `refinement-ignored` | 不會 | 模型沒有第二階段，設定不會生效 |
| `negative-ignored` | 不會 | 這個配方下負向提示詞不會生效。只對 `negative` 為 `refinement` 的模型檢查，目前沒有模型使用 |

不會擋下的項目記在任務紀錄的 `warnings`，方案卡與手動配方把它們列在「注意」底下。

### 不擋住原本能跑的請求

排程前的檢查只擋 worker 一定會失敗的請求；worker 收得下的，這裡也要收得下。別的工具直接呼叫後端時會送出桌面不會送的組合，這些都維持可用：

- **數值的轉換和 worker 相同**：整數欄位（步數、寬高、每批張數）用 `int()`，其餘用 `float()`。所以整數欄位給小數會無條件捨去，布林當成 0／1；整數欄位給帶小數點的字串、任何欄位給 `null` 則是超出範圍。沒有這個欄位時用預設值。
- **`accepted` 的輸入**：後端收得下也會使用，但桌面不會主動送，也不在畫面上標成「送進生成」。Anima 的文生圖、圖生圖、局部重繪附帶服裝圖屬於這一類（worker 會把服裝圖當外觀參考）。
- **`ignored` 的輸入**：後端收得下但不使用，也不佔自訂工作流的圖片節點。Anima 文生圖附帶的參考圖屬於這一類。
- **提示詞**：共用檢查只擋沒有 `prompt` 欄位的請求。空白的提示詞後端照樣執行；桌面在資料層另外要求先寫提示詞。
- **LoRA 的啟用**：`enabled` 沒寫算啟用，其餘照真假值，`null`、`0` 都算停用。
- **舊欄位 `outfitGuide: "description"`**：表示服裝只用文字描述，服裝圖不送進生成，檢查時也不把它算成要送的圖。

例外是局部重繪的來源圖沒有任何透明像素：舊版會執行，但遮罩是空的，成品等於原圖，現在在排程時擋下並說明要先畫遮罩。調色盤格式的 PNG 以 tRNS 記錄的透明度也算遮罩。

這條原則用重構前後兩個版本的後端跑同一批請求來驗證，比對程式在 `workspace/validation/regression-audit/`（不進版控）。

另有兩項要查已安裝的 LoRA 目錄才能判斷，不在這兩份純檢查裡。前端由 [generateStore.ts](../../desktop/ui/src/data/generateStore.ts) 的 `recipeIssues()` 補上，和上表的問題一起顯示、一起擋下；後端在排程時由 [studio.py](../../backend/studio.py) 的 `anima_lora()` 回報。

| 代碼 | 會不會擋下 | 情況 |
| --- | --- | --- |
| `lora-incompatible` | 會 | 啟用的 LoRA 屬於別的基礎模型（例如把 SD 1.5 的 LoRA 用在 Anima）。檔案已下載也載不進去 |
| `lora-missing` | 會 | 啟用的 LoRA 不在 Anima 已登錄的清單裡（沒有安裝）。只在接上後端、清單已載入時判斷 |

已下載的模型不看登錄清單，改看家族：LoRA 檔案在、家族和模型的架構相同或其中一邊未知就能用，規則見[已下載的模型與模型家族](checkpoint-models.md)。選用自訂工作流時，家族不合只提醒、不擋下。

判斷寫在 `loraProblem()`，同樣只擋後端一定會拒絕的：Anima 以後端的可用清單為準（`loras` 操作在每個檔案上回報 `animaReady`，和排程用的 `anima_weights()` 是同一份，包含模型清單、官方 LoRA 與資料庫登錄的 LoRA），清單裡有就放行，不管目錄上記的基底是什麼；不在清單裡時，才用目錄記錄的基礎模型說明原因。清單還沒載入時不判斷，交給後端。

### 一鍵修正

| 問題 | 可以套用的修正 |
| --- | --- |
| `input-missing`（圖生圖缺來源圖，且放了風格參考） | 用參考圖當來源圖、改成文生圖 |
| `input-missing`（其他情況）、`mode-unsupported` | 改成文生圖 |
| `out-of-range`（LoRA 強度以外的欄位） | 調整到範圍內；寬高另外對齊到 16 的倍數 |
| `lora-unsupported` | 停用所有 LoRA |
| `lora-incompatible`、`lora-missing` | 停用不能用的 LoRA（其餘維持原狀） |
| `input-unsupported` | 移除這張圖 |

規則在 [generateStore.ts](../../desktop/ui/src/data/generateStore.ts) 的 `fixesFor()` 與 `applyFix()`。手動配方直接改目前的配方；方案卡呼叫 `fixPlan()`，改的是那一版方案保存的配方與參數，記在 `plan.fixes`，並改用那一版。會被擋下的方案還沒有產出過成品，所以就地修正不會讓既有成品對不上版本。

後端在這之後還有要查資料庫或檔案才能判斷的檢查，寫在 [studio.py](../../backend/studio.py) 的 `generation_references()` 與排程流程：

- 指定的來源圖、角色參考圖、服裝圖、動作參考圖是否存在，來源圖是否屬於這次生成的角色。
- 局部重繪的來源圖有沒有透明像素。遮罩就是來源圖的透明區域，沒有透明像素代表還沒畫要重繪的範圍。
- Anima 的 LoRA 是否在可用清單裡；Krea 2 的 LoRA 是否已登錄、檔案是否存在。Anima 找不到時，若 LoRA 目錄記錄它屬於別的基礎模型，訊息會說明「這是〈基礎模型〉的 LoRA，Anima 無法載入」，其餘才說明清單中找不到。
- 非 Anima 模型的檔案是否安裝完成。
- 指定的工作流版本是否還在、內容是否變更。

這些檢查查不到東西時，訊息會說明查的是什麼（例如「找不到指定的服裝圖」），不再是通用的「找不到指定的專案項目」。

一輪送出多張時，錯誤會指出是第幾張，整輪仍然一起取消。

## 檢查在哪裡執行

1. **畫面上即時顯示**：`recipeIssues()` 把配方轉成檢查用的參數後交給檢查函式，手動配方看目前的配方（`gen.issues`），方案卡看那一版實際會用的配方（`gen.planIssues(version)`）。
2. **前端排入前**：[generateStore.ts](../../desktop/ui/src/data/generateStore.ts) 的 `queueImages()` 在上傳圖片與呼叫 `queueRound` 之前再檢查一次，有會擋下的問題就不送出。訊息依介面語言顯示，文字在 [generationIssues.ts](../../desktop/ui/src/i18n/sections/generationIssues.ts)，畫面上的標題、圖片角色與修正名稱在 [generationRoles.ts](../../desktop/ui/src/i18n/sections/generationRoles.ts)。
3. **後端排程**：`generation_references()` 一開始用同一套規則再檢查一次，接著做查資料庫與檔案的檢查。訊息是繁體中文。
4. **worker 開跑前**：worker 會再呼叫一次 `generation_references()`，所以排入後才被刪除的圖或 LoRA 會在這裡被擋下。

## 新增模型或生成方式

1. 在 `generation-models.json` 加上模型的檔案、預設值與尺寸上限。
2. 在 `generation-capabilities.json` 的 `models` 加上同一個 ID，列出生成方式與輸入。
3. 規則本身要調整時，兩份實作要一起改，並執行下面的測試。

## 驗證

`python scripts/test-generation-check.py` 做三件事：

1. 手寫的請求得到預期的問題代碼。
2. 對所有模型、生成方式、圖片輸入、LoRA、第二階段、負向提示詞與一組超出範圍數值的組合，前端與後端的實作回傳完全相同的問題清單。前端的實作由 [generation-check-cli.mjs](../../desktop/ui/scripts/generation-check-cli.mjs) 單獨轉成 JavaScript 執行，需要先在 `desktop/ui` 執行過 `npm ci`。
3. 在暫存工作區實際呼叫排程：沒有會擋下的問題時一定排得進去，有的話一定被擋下，而且訊息與檢查函式的說明相同。

[test-generation-roles.py](../../scripts/test-generation-roles.py) 從介面操作驗證問題清單、一鍵修正、圖片角色的標示、設定列與「這次要做什麼」視窗，以及沒有選角色時用來源圖也能排入；設 `STUDIO_ROLES_SCREENSHOTS` 可保留各狀態的截圖。

[test-generation-inputs.py](../../scripts/test-generation-inputs.py) 則從介面操作驗證缺圖、遮罩、數值範圍、未知的生成方式與 LoRA、找不到的圖與工作流，以及一輪多張時指出是第幾張。

## 限制

- 帶有啟用 LoRA 的請求（Anima 與 Krea 2）沒有納入第 3 項的排程對照，因為 LoRA 要有已安裝的權重才能登錄；這部分由目錄同步的測試涵蓋。
- 自訂工作流依序把來源圖、服裝圖、動作參考填入既有 `LoadImage` 節點，多出的節點沿用範本檔名。沒有圖片節點且 `canEncodeSource` 為真時，圖生圖可接一張來源圖。排程會重新讀檔核對。節點與權重是否可用由 worker 綁定時檢查。[工作流庫](workflows.md)
- 後端的訊息只有繁體中文。前端先檢查，所以一般情況下看到的是介面語言的訊息；只有後端才查得到的問題會顯示繁體中文。
