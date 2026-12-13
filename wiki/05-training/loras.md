---
category: 05-training
summary: 查權重版本、觸發詞與強度效果
keywords: [LoRA一覽, 觸發詞, 強度, 效果預覽, 封面]
---

# LoRA 一覽與效果預覽

盤點本機權重、維護版本及觸發詞，檢視過往生成範例或建立固定 seed 的強度對照。

## 入口

桌面 `/desktop/#/lora` → 選卡片 → `/desktop/#/lora/<id>`。

## 使用流程

1. 開啟一覽，依類別或條件查找權重。一個 LoRA 都沒有時顯示「還沒有 LoRA」與「訓練新 LoRA」；篩選後沒有結果時有「清除篩選」。卡片上，已整理但沒有封面的權重顯示斜紋佔位圖，沒有作者名時不顯示作者圖示，沒有底模時不顯示底模標籤。在詳情檢查基底、檔名、雜湊、推薦強度、觸發詞、版本與關聯作品，已顯示的作品可開大圖。在詳情按 Esc 先關閉「編輯資料」（未整理的權重除外），再按一次回到一覽。
2. 編輯資料或整理、註冊本機權重。在「編輯資料」的「來源網址」貼上 Civitai 或 Hugging Face 的模型網址（或貼上後按「從網址填入」），會讀取公開資訊填入作者、授權（Civitai 依商用、衍生、署名權限組成文字）、來源網址、類型、基底模型、觸發詞、標籤與備註（備註空白時）；名稱還是檔名時一併換成來源上的名稱。Civitai 依網址的版本，或依檔名比對到的版本取觸發詞與基底；基底不在可選清單時保留原選項並提示。只讀不存，確認後仍要按「儲存」。自己放進 LoRA 資料夾的權重，在「編輯資料」選基底模型後按「儲存」：選 Krea 2 會登錄成 Krea 2 權重（和參考資源安裝的相同，可放在 `K2/` 等子資料夾），之後列表辨識為 Krea 2、生成時可套用；檔案的模型資訊若標示為 Anima 會拒絕並提示改選 Anima。選 Anima 時檔案須在 LoRA 資料夾最上層，桌面以 `register` 登錄（版本 `v1`，來源與授權取自編輯資料），後端檢查 Anima safetensors 的 metadata 或張量。
3. 封面：卡片與詳情上方的圖等比例放大填滿封面框，不留空白條（點詳情的封面可看完整原圖）。卡片、詳情的效果圖與參考作品格、圖片生成的 LoRA 選擇器都用縮圖，詳情上方的封面仍讀原圖。沒指定時用第一張效果圖。在詳情的「效果圖」滑過任一張按「設為封面」，或按封面下方的「上傳封面圖」，指定後生成新圖也不會換掉；目前的封面在效果圖上標「封面」，按「改回自動封面」恢復。
4. 刪除：詳情左欄最下方「刪除這個 LoRA」開啟共用確認框「把這個 LoRA 移到資源回收筒？」，說明檔案會移到 Windows 資源回收筒、可以還原，工作室裡的資料與封面設定一併移除。Esc 或「取消」只關閉確認框。按「移到資源回收筒」後，確認框收起才執行：把檔案移到資源回收筒，清除登錄（`downloaded_k2`、外部 `lora` 紀錄）、自訂資料與封面設定，回到一覽。仍有等待中或執行中的任務使用、角色的預設 LoRA 組合仍在使用時，後端拒絕，原因（含仍在使用的角色）常駐顯示在刪除鈕下方，處理後可直接再按一次重試。自己訓練的 LoRA 不從這裡刪除。
5. 點效果預覽即送出 `POST /api/desktop`（`op=preview`）。系統優先用目前版本所屬角色，否則取目錄中的第一個角色。初次用觸發詞與預設攝影描述組合 prompt，重做時沿用上次的 prompt 和 seed；同一組五張使用相同 seed；也可從詳情帶入生成、找使用這個 LoRA 的參考圖或進訓練。「帶入圖片生成」與「找使用這個 LoRA 的參考圖」以 `travel()` 跳轉，目的頁的返回鈕顯示「回到〈LoRA 名稱〉」。

## 資料與其他功能的關聯

[從參考圖下載 Civitai LoRA](../04-assets-and-refs/civitai-install.md) 會自動加入已整理的資料卡，以所選版本的正式名稱、基底及版本資訊顯示。SD 1.5 等基底可以收藏；Anima 與 Krea 2 的生成登錄另依各自條件處理。

檔案枚舉從 `shared_models/loras/**/*.safetensors` 取得，略過檔名含 `ref_adapter` 的項目。`model/lora` 紀錄保存註冊檔或訓練來源；桌面自訂資料與預覽 jobs 存 `desktop_meta(lora)`；指定的封面存為 `cover`（圖片紀錄 ID，空字串為自動），後端確認該 ID 是現存的 `image` 或 `reference` 紀錄。上傳的封面走 `upload` 存成附件圖片（`records(kind=reference)`）。指定的圖被刪除後自動改回第一張效果圖。基底識別依官方清單、K2 登錄及檔案資訊；手動登錄的 Krea 2 權重寫入 `downloaded_k2`（`path`、`sha256`、`architecture`、`strength`、`clipStrength`、`source`）。Krea 2 權重儲存資料或下載安裝時，以 SHA-256 向 Civitai 查原始發布檔名，存成 `aliases`（瀏覽器下載會把中文檔名編碼、使用者會改名）；參考圖比對已安裝、帶入生成時都會比對別名。自製 LoRA 的「訓練紀錄」從訓練設定讀取 loss，訓練器存成 `[step, loss]`，沒有 loss 時最終 loss 顯示「—」。

列出檔案時，沒有已知 SHA-256 的權重以路徑、大小和修改時間比對 `desktop_hash`。首次計算時再確認檔案未被替換，掃描完才寫入摘要。啟動生成另由 worker 驗證，規則見[模型記憶體](../06-operations/model-memory.md)。

永久刪除效果圖時會解除對應封面。沒有剩餘成品的已完成預覽任務會和對應強度一起移除，其他強度仍對應原來的任務。整組清空才移除預覽設定。

索引與 Civitai 的 K2 安裝共用路徑、SHA-256 及 safetensors 檢查。同名同雜湊的權重跨來源重裝時，沿用已存別名、自訂來源與強度（包含 0）。若原檔在驗證後遭刪除或替換，安裝會提示重試。同名異檔會回報衝突並保留原檔。刪除會以 Windows 相對路徑比對訓練紀錄、任務與角色預設。使用次數依生成任務去重，Krea 2 配方可省略 `K2/` 與副檔名。[參考資源](../04-assets-and-refs/references.md)

## 限制與已知問題

從參考圖下載 Civitai 權重後，LoRA 一覽會顯示模型首頁的首張靜態展示圖作為封面。可在詳情更換封面或切回自動選擇效果圖。[封面存放位置](../04-assets-and-refs/civitai-install.md)

效果預覽的權重固定為 0、0.4、0.7、1、1.3，停用角色生成預設以免影響比較。手動生成及角色設定另讀每檔範圍；未指定時為 −3 至 +3。`register` 只接受 LoRA 目錄根層的普通 Anima 檔；Krea 2 權重（參考資源安裝或手動選 Krea 2 儲存）登錄到 `downloaded_k2`。訓練台只能訓練 Anima LoRA，見[LoRA 訓練與 checkpoint](training.md)。

## 程式入口

[LoraView.vue](../../desktop/ui/src/views/LoraView.vue)、[lora_delete.py](../../backend/lora_delete.py)、[lora_aliases.py](../../backend/lora_aliases.py)、[lora_source.py](../../backend/lora_source.py)、[loraSource.ts](../../desktop/ui/src/i18n/sections/loraSource.ts)、[LoraCard.vue](../../desktop/ui/src/components/lora/LoraCard.vue)、[loraCover.ts](../../desktop/ui/src/i18n/sections/loraCover.ts)、[catalog.ts](../../desktop/ui/src/data/catalog.ts)、[LoraDetail.vue](../../desktop/ui/src/components/lora/LoraDetail.vue)、[loraDelete.ts](../../desktop/ui/src/i18n/sections/loraDelete.ts)、[ConfirmationDialog.vue](../../desktop/ui/src/components/ConfirmationDialog.vue)、[LoraLibrary.vue](../../desktop/ui/src/components/lora/LoraLibrary.vue)、[EmptyState.vue](../../desktop/ui/src/shared/components/EmptyState.vue)、[FilterMenu.vue](../../desktop/ui/src/shared/components/FilterMenu.vue)、[lorasStore.ts](../../desktop/ui/src/data/lorasStore.ts)、[desktop_api.py](../../backend/desktop_api.py)、[studio.py](../../backend/studio.py)、[krea-loras.json](../../configs/krea-loras.json)。

權重檔案、註冊紀錄與編輯資料各自觸發目錄更新，已開的選擇器會補入符合條件的權重。編輯資訊按欄位比對原值再儲存。
