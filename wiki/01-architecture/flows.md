---
category: 01-architecture
summary: 追蹤角色、素材、訓練與生成的資料交接
keywords: [跨功能, 資料流, 交接, 刪除, 重現]
---

# 跨功能流程與資料交接

## 建立角色 → 素材 → 快照 → 訓練 → 生成

| 步驟 | 操作與產物 | 下一步如何找到它 |
| --- | --- | --- |
| 1. 建立角色 | [角色管理](../04-assets-and-refs/characters.md)儲存作品名稱、角色名稱、trigger、外觀。`records.kind=character` 的 `id` 是角色鍵。 | 素材及任務的 `character` 欄保存此 ID。 |
| 2. 準備素材 | [訓練素材](../05-training/training-assets.md)匯入原圖，或從[我的產出](../04-assets-and-refs/outputs.md)加入訓練素材。`image` 保存來源、原檔、縮圖、雜湊及 `lineage`。 | 素材審核按圖片 ID 編輯；標註任務只回填建議，帶 `fillEmpty` 時也填入空白 caption。從我的產出加入的素材會自動排入這種標註任務。我的產出的「在訓練素材查看」寫入 `handoff.assetsCharacter` 與 `handoff.assetsFocus`（產出圖片 ID），訓練素材切到該角色，等目錄同步到由這張產出加入的素材後選中它。 |
| 3. 核准與分組 | 核對 caption、核准狀態與核心特徵錯誤，選訓練或驗證集。 | [快照](../05-training/datasets.md)使用明確選取的 ID 或角色已核准且勾選納入的圖片。訓練素材的「建立快照」寫入 `handoff.trainSnapshot = { character }`，訓練工作台讀取後清掉，直接開啟快照建立器並預選該角色。 |
| 4. 固定資料集 | 後端校驗重複與分割條件，複製圖片、將角色 Trigger 統一置於同名 caption 首位、manifest 和 ZIP，登錄 `snapshot`。 | `job.data.snapshot` 指到這個版本，即使後續再編輯素材也讀取快照副本。 |
| 5. 訓練與註冊 | [訓練工作台](../05-training/training.md)送出 `task=train`，worker 驗證快照並產生權重。`model` 記錄 `snapshot`、`parent`、`job` 與 `registered`。 | [LoRA 一覽](../05-training/loras.md)及圖片生成可引用已註冊的檔案，模型架構須符合所選工作流。 |
| 6. 出圖 | [圖片生成](../03-generation/generation.md)送出配方。worker 保存實際工作圖、模型與 seed，新增產出 `image`，回寫 `job.data.result`。 | [任務監控](../06-operations/jobs.md)、角色產出及我的產出顯示同一張圖；再次加入訓練素材會建立具有來源關聯的獨立紀錄。 |

角色的 Krea 2 預設組合與 Anima 訓練產物有各自的入口。要讓選角色時套用某個 Krea 2 權重，需在角色檔案明確保存對應設定；訓練結果的 `model.character` 表示歸屬，兩個欄位的用途不同。

## 跨工作區跳轉與回到來源

跨工作區的入口以 [subRoute.ts](../../desktop/ui/src/composables/subRoute.ts) 的 `travel(parts, label, from?)` 跳轉：記下來源網址與名稱（`label`），目的頁的返回鈕顯示「回到〈label〉」，按下由 `returnToOrigin()` 回到來源。`from` 預設是目前網址；原畫面已經沒有東西可回時可指定別處，例如訓練送出後到任務監控，返回鈕回 LoRA 一覽 `#/lora`。要帶過去的資料先寫進 [handoff.ts](../../desktop/ui/src/data/handoff.ts)，由目的頁讀取後清掉。

- 來源以堆疊保存，可以連續跳再逐層回來（例如角色檔案 → 訓練素材 → 訓練工作台）。`origin` 只在停在抵達頁時有值；往下進到抵達頁的子頁時先保留來源，回到抵達頁時返回鈕仍回來源；離開抵達頁（回首頁、換到別的功能）就清空。
- 返回來源前同樣經過 `subBar.guardLeave`，有未送出內容的畫面會先確認。
- 同一個功能內跨子頁時同步換頁；換功能時等網址改變後才換內容，原畫面不會在淡出前先變樣。

| 入口 | 目的地 | 返回鈕 | 交接資料 |
| --- | --- | --- | --- |
| 角色檔案的訓練素材、LoRA、訓練捷徑與「用這個角色生成」 | 訓練素材、LoRA 詳情或一覽、訓練工作台、圖片生成 | 回到〈角色名稱〉 | `assetsCharacter`、`generateCharacter` |
| 訓練素材「建立快照」 | 訓練工作台（開啟快照建立器） | 回到訓練素材 | `trainSnapshot` |
| 訓練素材沒有角色時的「去角色管理」 | 角色管理 | 回到訓練素材 | — |
| 我的產出「帶回圖片生成」與空狀態的「去圖片生成」 | 圖片生成 | 回到我的產出 | `generate`（「帶回圖片生成」） |
| 我的產出「在訓練素材查看」 | 訓練素材 | 回到我的產出 | `assetsCharacter`、`assetsFocus` |
| LoRA 詳情「帶入圖片生成」「找使用這個 LoRA 的參考圖」 | 圖片生成、參考資源 | 回到〈LoRA 名稱〉 | `generateLora`、`referencesLora` |
| 訓練工作台送出 | 任務監控 | 回到 LoRA 一覽 | — |
| 工作流「用這個工作流生成」「查看相同工作流的作品」 | 圖片生成、參考資源 | 回到〈工作流名稱〉 | `generateWorkflow`、`referencesWorkflow` |
| 參考資源「帶入圖片生成」 | 圖片生成 | 回到參考資源 | `generate` |
| 任務歷史「重用參數」、任務監控閒置時的「去圖片生成」 | 圖片生成 | 回到任務監控 | `generate`（「重用參數」） |
| 子頁頂列的任務捷徑 | 任務監控 | 回到〈目前頁面的標題〉 | — |

生成對話右下角進任務監控仍使用 `#/jobs/from-generate/<sessionId>`，「回到圖片生成」會開回同一場對話。

## 生成與參考作品 → 首頁背景

生成作品與外部參考作品也可經[首頁背景選圖](../02-interfaces/background-picker.md)使用。選圖視窗從現有目錄顯示縮圖，確認後才讀取勾選的原圖，在同一筆 IndexedDB 交易保存背景副本與清單。後續移動或移除來源圖不影響已保存的背景。

大廳和設定預覽在顯示背景副本時取樣圖片顏色，按色相分組，依覆蓋面積、色彩鮮明度和透明度選出代表色系。彩色訊號不足時改用全圖的透明度加權平均，供[入口卡片材質](../02-interfaces/lobby-card-materials.md)使用。

## 參考作品 → 討論新畫面 → 擴寫方案

配方的模型安裝狀態提供[模型下載](../04-assets-and-refs/reference-model-install.md)。Civitai checkpoint 驗證完成後存入共享模型目錄，參考資源重掃時依雜湊或來源紀錄顯示已安裝。

使用者選擇與原圖雜湊不同的發布檔時，下載與安裝紀錄採用所選檔的 SHA-256，候選列獨立顯示其安裝狀態。

在配方展開 LoRA 的安裝狀態後，可選擇[下載並整理到 LoRA 一覽](../04-assets-and-refs/civitai-install.md)。後端使用本機設定的 Civitai 金鑰查來源與下載，驗證權重後依基底存檔與登錄。取得首頁展示圖時另存為本機圖片，資料卡以圖片 ID 指定封面。資料卡與封面均可獨立於該參考作品使用。

從作品詳情帶入圖片生成，點選輸入框的[改編預設](../04-assets-and-refs/reference-discussion.md)先填入草稿。送出後，採用的討論預設及對話摘要隨場次保存，供後續討論與擴寫使用。助手依明確主題提出方案卡，使用者也可按「交給AI」委託剩餘決定，檢視方案後再要求修訂或明確提交生成。

## 參考作品 → 保留構圖換角 → 任務歷史

手動配方排程時會套用角色預設；多人場景的角色預設由桌面配方帶入，任務歸到作品格或多人構圖格。AI 方案卡凍結已確認的權重；歷史「重現任務」也直接沿用任務紀錄，不重新合併目前的角色設定。三種入口都交由同一個 worker 根據已啟用的權重組裝[工作流 LoRA 接線](../03-generation/workflows.md)。

1. 在[參考資源](../04-assets-and-refs/references.md)選原圖，詳情由 `external_artworks` 的實檔與內嵌 metadata 取得。選「帶入圖片生成」會把參考與可用配方放進新對話畫面，按「開始對話」才建立場次。工作流、角色、LoRA、我的產出與任務紀錄帶入時同樣開新對話，不改動進行中的對話。複製改編文字時保留作品識別資訊，相關程式見 `referenceRemix.ts`。

   原圖的工作流若只帶入結構描述，模型取自帶入後的配方。工作內容設定與手動配方共用這項資訊，重選同一結構描述也會沿用原配方的模型。
2. 在生成對話選角色及「保留構圖、替換角色」，選原圖服裝、角色服裝或服裝庫的本機圖片，將提示詞放入草稿，編輯後送出。選用圖庫時，所選服裝圖會放入草稿附件，送出後隨歷史訊息保存。助手收到一份服裝圖，換角方案的服裝槽保留同一張參考。參考圖、角色描述、提示詞和配方供助手改編；輸入圖是否進入採樣器則取決於實際工作流與模式。
3. 換角先顯示[生成方案](../03-generation/collaborative-generation.md)，使用者明確選擇張數並提交後才建立任務。生成輪以 `jobId` 對應每一張預期輸出。`queueRound` 固定送出的任務參數，導入工作流時保存 `workflowId`、路徑與 SHA-256。
4. 從對話右下角進監控，`#/jobs/from-generate/<sessionId>` 帶來源對話。完成後以 `result` 找圖片；失敗讀 `error`。重現任務使用原參數，重用參數則回生成介面調整。

## 動作與服飾參考 → 生成

從工作流另創場景時，模板的正負向與觸發詞可供助手使用。有參考原稿時一併使用其風格依據；只有工作流時可比對同工作流的圖庫範例。一般回合由助手直接提出完整方案；選用[精細複核](../03-generation/assistant-context.md)時會再檢查草稿。參考作品的文字與給助手看的圖片不會自動變成採樣輸入。

從[圖庫](../04-assets-and-refs/reference-galleries.md)匯入圖片後，選擇器以同一筆全域參考紀錄回填姿勢或服裝。桌面 AI 對話可把選定圖片交給助手，手動配方依模型與模式將參考 ID 交給 worker。[生成用視覺參考](../04-assets-and-refs/visual-references.md)

## 整理、刪除與重現的影響

- 在挑片畫面標為「待刪除」只把 `image.data.cull` 標成 `trash`。真正刪除才由 `deleteImages` 處理受保護的關聯、目錄列及待清理路徑。任務歷史與圖片的生命週期不同。
- [試產對照](../04-assets-and-refs/character-test.md)新加入的原作圖經 `characterTest`（`addReference`）存成該角色的訓練素材，和匯入走同一個 `image_record`；同一角色已有相同雜湊的圖時沿用原紀錄。原作圖清單只記圖片 ID，素材被刪除或移到其他角色後讀取時自動略過。
- 生成產出改歸其他角色由 `moveOutputs` 處理：以生成任務為單位，任務與同批圖片一起改歸，圖檔與 `moveImages` 一樣先複製核對再交由 `image_cleanup` 清理。
- 訓練素材改歸其他角色或來源時由 `moveImages` 處理：新位置的檔案先複製並核對雜湊，同一筆交易撤銷目的地的待清理項目，再改紀錄的角色與路徑，舊檔與刪圖共用 `image_cleanup` 清理。圖片 ID 不變，對話與快照照常引用；舊角色指向該圖的立繪設定會清除，已結束的標註任務移除該 ID。
- [工作流管理](../03-generation/workflows.md)以名稱集合版本，參考資源以圖結構指紋集合圖片。同一個指紋可用來找作品，實際排程引用的是工作流版本的紀錄 ID。
- 工作流版本刪除時，資料庫交易同時刪版本列、登記 JSON 清理。進行中的引用會阻止刪除；已產出的圖片與任務歷史可繼續查閱。快照的未完成版本則由[資料集快照](../05-training/datasets.md)列出供人工診斷與清理。
- 修改模型命名、圖片刪除或進度回報，請同時對照 [API](../02-interfaces/api.md)、[儲存](storage.md)及讀取該資料的桌面介面。

追查入口：[角色與快照寫入](../../backend/studio.py)、[訓練及輸出](../../backend/worker.py)、[桌面跨頁傳遞](../../desktop/ui/src/data/handoff.ts)、[刪除關聯](../../backend/image_deletion.py)、[移動素材](../../backend/image_move.py)。

跨頁寫入成功後依資料種類通知。CLI、worker 及其他分頁的寫入透過心跳版本及定期補查發現，再從游標取回變更。跨角色搬移同時更新兩邊的可見清單。圖片挑片、審核欄位與對話文件各有對應的並行寫入保護。[跨頁資料同步](../06-operations/catalog-sync.md)
