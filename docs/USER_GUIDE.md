# 操作指南

## 從角色專案到新版 LoRA

圖片生成頁的「角色來源圖」、「服裝」和「姿勢」都可以點開看縮圖。點一張會顯示大圖，再按「使用這張圖」。角色來源可以切換到其他角色專案，結果會存到左側導覽列目前的角色。

服裝和姿勢可以從本機匯入，或按「瀏覽線上服裝庫／姿勢庫」開啟原站的 Edge 視窗。在原站挑選縮圖、角度後按「選用這張圖 · 帶回角色工作室」，即可回到本機預覽與重用。這兩個圖庫提供免費逐張創作參考，並限制整庫下載和素材再發布。詳見[服裝庫](https://ai-costume-gallery.pages.dev/)與[姿勢庫](https://ai-pose-gallery.pages.dev/)。

角色和服裝同時選取時，有描述的服裝預設使用「角色優先」。可以修改服裝關鍵字，或切到「合圖參考」將兩張原圖一起送入外觀轉接器。文生圖與參考圖模式都可以使用姿勢圖當構圖底稿；降低「姿勢圖重繪幅度」會保留更多原圖線條。各模式也可以直接填服裝、姿勢和正負提示詞。收藏的服裝和姿勢存放在獨立素材庫，可跨角色重用。

1. 雙擊 Start.cmd，在角色專案頁按「新增角色」。填寫作品名稱、角色名稱、Trigger Word，及已掌握的外觀、辨識特徵與來源授權。初次打開會看到獨立的 QA 幾何機器人專案。
2. 在「圖片審核」選 Official，填寫來源並批次選擇官方圖。人工修正圖選 Corrected，並選擇衍生來源。原始檔按位元組保留。
3. 在「圖片生成」選參考圖、場景 Prompt、seed 與取樣設定。可加入 AniFrame 及其他模型；每個 LoRA 均有啟用開關與強度。動作與場景可組成不同 Prompt 變體，一行一組。
4. 在 Gallery 勾選多張圖即可與原圖並排。單張審核可修改評分、辨識特徵、狀態、標籤與 Caption。「產生 WD14 標註建議」完成後，要按「帶入建議 Caption」並儲存才會套用。批次審核會把表單內的欄位套用至所有選取的圖。
5. 對可供訓練的每張圖選 Approved，勾選「人工確認加入資料集」並套用。保留作驗證的圖另勾驗證集。未決設定保留在角色欄位，不寫成確定的 Caption。核心特徵錯誤會排除訓練。
6. 在「資料集」設定三種來源的抽樣次數並建立快照。建立時會檢查精確重複、跨集合近似及共同參考圖來源。dHash 是快速檢查，差異很大的重繪仍需人工標示衍生關係。ZIP 包含圖片、caption 和 manifest。
7. 在「LoRA 訓練」先選 Fresh、快照與兩步 smoke。預設 512、batch 1、BF16、gradient checkpointing、latent/text cache 與 12 個交換區塊。正式迭代前先檢查角色輸出與運行時顯存。指定 Epochs 時，上游工具依 epoch 計算總步數。
8. 在「任務紀錄」查看進度、資源、Loss 與 console log。訓練執行中可要求保存 Checkpoint 或安全停止。安全停止會保留可續用的版本與完整狀態。Resume 請選相同快照、相容的 rank、optimizer 和 scheduler，並將總步數設得高於已保存步數。Continued 則載入舊 LoRA 搭配新快照。
9. 訓練完成後回到圖片生成，從 LoRA 清單加入新版本，另加 AniFrame v1.1 並在 Prompt 填 @anifr。生成圖仍需人工核准。新的合格圖片可產生下一版快照，再執行 Fresh 或 Continued。
10. 「版本比較」可選多個版本、情境及強度，使用相同 seed、底模與取樣設定。若要比較訓練中途版本，可先在 LoRA 訓練頁註冊該 Checkpoint。點選矩陣圖片即可放大比較，並記錄辨識度、泛化、服裝與配件、疑似記憶訓練圖等問題。
11. 「模型與工作流」可保存多版 ComfyUI JSON、匯出至原生編輯器，並登錄額外 Anima LoRA。額外模型請先放入 shared_models/loras，填入來源與授權。架構資料不足的 LoRA 會顯示原因。
12. 完成或安全停止所有工作後雙擊 Stop.cmd。資料庫、快照、原圖、模型與任務紀錄均在 workspace，備份工作站時請一併保留 shared_models、configs、workflows。

## 原生 ComfyUI 工作流

在 ComfyUI 開啟 workflows 下以 .workflow.json 結尾的檔案。以 .api.json 結尾的是 POST /prompt 使用的格式。若從其他介面送出工作，請在 ComfyUI 的 Queue 檢查進度。圖片預設寫入 runtime/comfyui/output，PNG 內含 API prompt；透過本專案腳本產生的 PNG 同時保存可重新匯入的 canvas workflow。

| 工作流 | 操作 |
|---|---|
| text | 編輯正負提示詞與 seed，按 Run。預設 512×512、30 步，可加大解析度。 |
| reference | 選擇一張本機參考圖。先寫動作、景別、背景，ref_guidance 起點為 4.5。 |
| aniframe | 加入 @anifr。起始權重 0.9。 |
| multi-lora | 分別調整兩個 LoRA 節點的強度，或將特定節點設為 Bypass。 |
| img2img | 載入來源圖片，透過 denoise 控制改動。 |
| inpaint | 在 LoadImage 的 Mask Editor 選取欲重繪的區域並儲存，或匯入有透明遮罩的 PNG。 |

實際發出測試工作並產生報告：

```powershell
.\scripts\start.ps1 -NoBrowser
.\runtime\comfy-env\Scripts\python.exe scripts/smoke-generation.py
```

測試輸出寫入 workspace/validation 的新目錄。參考圖採用該輪文生圖生成的原創機器人；每次都保留執行歷史、seed、耗時、PNG 與檔案雜湊。這些測試圖可用於操作驗證，不代表任何遊戲官方角色。

