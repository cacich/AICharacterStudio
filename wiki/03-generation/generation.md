---
category: 03-generation
summary: 選模型與生成模式，提交出圖任務
keywords: [圖片生成, 圖生圖, 文生圖, 遮罩, 多人場景]
---

# 圖片生成

從文字、角色、參考圖或工作流建立可重用的配方，排入本機生成佇列。

只做圖片生成時，安裝生成環境及配方用到的模型即可。套用已有的 LoRA 權重也可以在只有生成環境的工作站執行。

## 入口

桌面大廳 `/desktop/#/generate`。AI 協作與手動配方在同一頁切換。

## 使用流程

各模型的預設步數、CFG、採樣器與尺寸上限取自共用模型設定。[生成模型設定](../../configs/generation-models.json) · [設定讀取](../../desktop/ui/src/shared/generationModels.ts)

預設步數採各模型的官方建議值：

| 模型 | 預設 | 依據 |
| --- | --- | --- |
| Anima | 30 步、CFG 4.5、`er_sde` | 模型說明建議 30–50 步、CFG 4–5，`er_sde` 為作者的預設採樣器 |
| Krea 2 Turbo | 8 步、CFG 1、`euler` | ComfyUI 官方範本 |
| MOSS Image Heal | 25 步、CFG 3、`er_sde` | 步數取 ComfyUI 官方範本（`er_sde` 配 25 步）。模型作者的使用指南另建議 Euler 配 50 步以上，成品細節不足時可在手動配方調高步數 |

修改預設值只影響之後新開的對話與配方；已保存的對話沿用當時的設定。桌面介面在建置時讀入這份設定，改完要重新建置並發布才會生效；worker 在啟動時讀取。

1. 從桌面 AI 對話設定或支援的手動配方參考槽，可開啟[動作與服飾圖庫](../04-assets-and-refs/reference-galleries.md)搜尋及選圖。選角色與模型，指定工作流、正負提示詞、尺寸、採樣器、steps、CFG、seed 及 LoRA。模板、分欄提示詞及變體批次的操作見[手動配方](manual-recipe.md)。在 inpaint 模式選取來源圖後，可開啟遮罩編輯器。
2. AI 模式可開新對話、貼圖、用 Enter 送出或 Shift+Enter 換行。只有輸入框右下的「送出」（新對話為「開始對話」）與「交給AI」會把訊息送給助手；其他按鈕都只把文字填進輸入框，可再補充或修改：工作內容設定視窗的「填入對話框」會把角色、工作流、參考圖與服裝等設定套到新對話並填入說明，對話中的「再試一次」「保持構圖換個表情」「這個方向批量 8 張」填入對應指令，改編預設填入方向。助手回覆提案後可比較提示詞差異、回復版本或轉到手動配方微調。回覆若附 LoRA 建議，先檢視原因與強度，按確認或略過後即可從該卡送出生成。
   還沒送出的輸入文字依對話分開保存在記憶體（`unsent.ts`，新對話用 `DRAFT_ID`）：離開圖片生成再回來、切到別的對話再切回來，文字都還在；重新整理就清掉，附加的圖片不保存。
3. 從其他功能帶進圖片生成時一律開新對話：參考資源與 LoRA 的「帶入圖片生成」、我的產出的「帶回圖片生成」、任務紀錄的「重用參數」、工作流的「用這個工作流生成」及角色的「用這個角色生成」，都會清空新對話草稿（包括新對話裡還沒送出的文字）、放入帶來的內容，停在「從一句描述開始」畫面；進行中的對話不受影響。這些入口以 `travel()` 跳轉，頂列返回鈕顯示「回到〈來源〉」，按下回到原本的畫面。「目前的設定」列出帶入的角色、工作流、風格參考（參考原圖）、動作參考與服裝圖，帶入的參數顯示在下方，頂端提示可復原。可自己打字，或從靈感與工作內容開始，按「開始對話」才建立對話；從參考資源帶入時以原圖檔名為對話標題。
4. 從參考資源帶入原圖時，新對話畫面與進行中的對話一樣，可選「保留構圖、替換角色」，指定新角色與服裝來源。除了原圖與角色服裝，也可從服裝庫選圖。按「放入輸入框」後可編輯換角要求。送出時，系統把參考原圖放在第一張，若有角色肖像則附在第二張。助手先回傳[生成方案卡](collaborative-generation.md)。在卡上選單張或批量，或用明確指令排程。若要像素層級的圖生圖，請查看下表的模式條件。
5. 按單張或批量生成。桌面送 `POST /api/desktop`（`op=queueRound`）；Go 依序執行。每輪依 `jobId` 對應產出、即時預覽、整個圖的估計進度與失敗原因，配方側欄可進任務監控。任務完成後，成品圖片紀錄要等下一次同步才進目錄，這段期間該張維持「匯入中」的進度，不會標成「產出已移除」；讀過圖片紀錄後仍找不到，才算成品已被刪除。任務在畫面上從排隊或執行中轉為失敗時，左下角跳出錯誤提示；重新整理或開啟頁面時讀到的舊失敗只標在該張圖上，不再跳提示。
6. 可對結果提供意見、開大圖、用同一配方再生成。對話、版本及輪次由 `desktop_meta` 的 `sessions` 保存。

左側「對話紀錄」可搜尋與刪除對話。按對話列的刪除鈕開啟共用確認框「刪除這場對話？」，說明幾版提示詞與幾張產出的紀錄會一起移除；確認框收起後才刪除，Esc 或取消只關閉確認框。一場對話都沒有時顯示「還沒有對話」；搜尋後沒有結果時有「清除搜尋」。對話紀錄側欄沒調整過時，視窗寬度 1180px 以下預設收成窄邊（`genPrefs.listOpen` 預設 `null`，與右側配方欄做法一致），展開或收合後記住選擇。對話區寬度在 700px 以下時隱藏輸入框下方的提示文字，「送出」留在同一行。對話紀錄、配方欄與對話區之間的分隔條以鍵盤聚焦時那條線加粗成主色。

「目前的設定」沒有指定工作流時顯示「未指定」，與沒有角色、參考時的寫法相同。

帶入作品後也可從輸入框底部選擇[風格、鏡位或光影預設](../04-assets-and-refs/reference-discussion.md)，在同一場討論中決定新畫面。

### 工作內容設定視窗

點「指定角色生成」「只用文字描述」等工作內容，或點「目前的設定」標籤，開啟設定視窗。視窗分兩欄：左欄是出場角色、參考圖（風格、動作、服裝；「修改既有的圖」另有來源圖）與額外說明，右欄是 AI 助手與工作流。所有欄位都直接顯示，該工作內容最相關的欄位標「建議」。工作流欄下方顯示該版本對應的模型；若目前工作流是參考圖的結構描述，顯示目前配方的模型。

### 多人場景

「出場角色」可加入最多 6 位角色，彼此沒有主次，角色之間的關係、位置與動作寫在額外說明或對話裡。點角色卡可換成其他角色，在選擇面板按「不指定角色」等於移除，右上角的 × 也可移除。手動配方左欄把出場角色排成一列列，每位都可換人或移除，下方「+ 加入角色」。「目前的設定」標籤列出全部角色名。角色選擇面板不列出作品格。

多人時，助手以 `characters` 收到每位角色的名稱、作品、Trigger、核心提示詞、負向詞及外觀，並被告知彼此沒有主角，角色分工與構圖依使用者的描述；沒有指定時由助手安排平衡的構圖。助手也會用相符的人數標籤（例如 `2girls`），並把每位角色的特徵寫在一起，避免混淆。Krea 2 Turbo 配方會帶入每位出場角色的預設 LoRA；移除其中一個時只記在該角色名下，之後不會自動補回。

多人場景的產出歸屬如下：出場角色都來自同一部作品時，歸到角色陣容裡該作品自己的「作品格」，第一次需要時自動建立；角色來自不同作品時歸到共用的「多人構圖」格，同樣在第一次需要時建立。這兩種情況都不套用個別角色的身材描述，請在提示詞中描述，手動配方的身材提示也只在單人時顯示。[角色管理](../04-assets-and-refs/characters.md)

## 資料與其他功能的關聯

生成任務的採樣器與排程器在 worker 送出前統一換成 ComfyUI 名稱：A1111／Civitai 風格的「Euler beta」「DPM++ 2M Karras」「Euler a」會拆成 `euler`＋`beta`、`dpmpp_2m`＋`karras`、`euler_ancestral`，排程器空白時用 `simple`（[samplers.py](../../backend/samplers.py)）。

| 內建模型 | 可送出的模式與輸入 |
| --- | --- |
| Anima | `text`、`reference`、`img2img`、`inpaint`；非文字模式讀角色來源圖，姿勢槽只接受文字或參考圖模式。`inpaint` 以柔邊遮罩把重繪結果貼回原圖。 |
| 放大（不重畫） | 由大圖的「放大 ×2／×4」排入，只接受角色的圖片，見[只放大不重畫](upscale.md)。 |
| Krea 2 Turbo | 內建配方接受 `text`、K2 權重與可選第二階段精修；參考畫面可供助手閱讀。 |
| MOSS Image Heal | 內建配方接受 `text`。排程驗證會拒絕啟用的 LoRA。 |

`worker.py` 從模型清單與角色紀錄產生 `workspace/jobs/<jobId>/recipe.json`，以 `image.data.job`、`parameters` 和 `job.data.result` 連回歷史和我的產出。匯入的自訂工作流另經 `desktop_workflow.bind` 與本機節點清單驗證。

## 限制與已知問題

模型清單名稱、ComfyUI 可載入檔名及節點安裝狀態都影響排程。錯誤若列出節點 ID 和資源名，應逐項對照；單憑截圖不能判定只差路徑。工作流百分比按節點加權估算，預覽須等 ComfyUI 傳回畫面。

## 程式入口

[GenerateView.vue](../../desktop/ui/src/views/GenerateView.vue)、[GenManual.vue](../../desktop/ui/src/components/generate/GenManual.vue)、[GenThread.vue](../../desktop/ui/src/components/generate/GenThread.vue)、[GenNewChat.vue](../../desktop/ui/src/components/generate/GenNewChat.vue)、[unsent.ts](../../desktop/ui/src/components/generate/unsent.ts)、[GenAiStudio.vue](../../desktop/ui/src/components/generate/GenAiStudio.vue)（對話紀錄側欄、刪除對話確認）、[GenSessions.vue](../../desktop/ui/src/components/generate/GenSessions.vue)、[GenSetupChips.vue](../../desktop/ui/src/components/generate/GenSetupChips.vue)、[generateStore.ts](../../desktop/ui/src/data/generateStore.ts)、[production.ts](../../desktop/ui/src/data/production.ts)、[workflow.py](../../scripts/workflow.py)、[desktop_workflow.py](../../backend/desktop_workflow.py)、[worker.py](../../backend/worker.py)。

桌面介面與 worker 依 `configs/generation-models.json` 讀取模型顯示名稱、採樣預設及尺寸上限。桌面既有對話仍可使用原本的模型簡稱，提交任務時轉成後端模型 ID。
