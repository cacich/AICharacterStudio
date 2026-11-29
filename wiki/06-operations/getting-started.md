---
category: 06-operations
summary: 新使用者從安裝到第一張圖
keywords: [快速開始, 安裝, 第一次使用, 新手, 開源]
---

# 快速開始

本頁寫給第一次使用本工作站的人，從零開始安裝，到產出第一張圖並訓練第一個 LoRA。各步驟的細節請沿連結到對應功能頁。

## 工作站能做什麼

這是只在自己 Windows 電腦上執行的角色生圖工作站。它把 ComfyUI 生成、AI 助手討論、素材挑選、資料集與 LoRA 訓練串成一條流程，所有模型、圖片和資料庫都存在專案資料夾內。

工作站不會連到雲端生圖服務。網路只用在三個地方：安裝套件與模型、你自己選用的 AI 助手，以及線上參考圖庫。

## 1. 確認電腦條件

| 項目 | 需求 |
| --- | --- |
| 作業系統 | Windows 10／11 x64。腳本與桌面外殼只支援 Windows。 |
| 顯示卡 | NVIDIA GPU，驅動需支援 CUDA 13.0（PyTorch wheel 已附 CUDA runtime，不用另裝 CUDA Toolkit）。作者已在 12 GB 顯存的顯示卡驗證 Anima 生成與 LoRA 訓練；Krea 2 Turbo、MOSS 等較大的模型組需要更多顯存或較長的載入時間。 |
| 磁碟 | 依「磁碟空間」一節預留空間，建議放在 SSD。 |
| 軟體 | Git、Python 3.11（安裝時勾選加入 PATH）、Node.js 與 npm、.NET SDK（自行建置桌面版時）。Go 由建置腳本自動下載。 |

### 磁碟空間

磁碟用量隨安裝的模型組而定。生成環境（`runtime/comfy-env`）與訓練環境（`runtime/trainer-env`）各含一份 PyTorch，各需數 GB。模型檔的大約大小如下：

| 模型組 | 主要檔案合計 |
| --- | --- |
| Anima Base v1.0（必要） | 約 5.3 GB（擴散模型 3.9 GB、文字編碼器 1.1 GB、VAE 0.2 GB），另加參考 adapter 與官方 LoRA |
| Krea 2 Turbo（選用） | 約 17.4 GB |
| MOSS Image Heal（選用） | 約 14.4 GB |

生成的圖片、資料集與訓練產物會隨使用累積在 `workspace/`。

## 2. 安裝

在 PowerShell 依序執行。中途出錯時，腳本會停在出錯的步驟，修正後重跑同一個指令即可。

```powershell
git clone https://github.com/cacich/AICharacterStudio.git
cd AICharacterStudio
.\scripts\doctor.ps1
.\scripts\setup.ps1
.\scripts\download-models.ps1
.\scripts\build-studio.ps1
```

| 指令 | 作用 |
| --- | --- |
| `doctor.ps1` | 列出記憶體、磁碟、GPU、工具與 Python／Torch 狀態，先確認缺什麼。 |
| `setup.ps1` | 自動下載固定版本的 ComfyUI 與 AnimaRef 節點到 `runtime/`，建立 `comfy-env` 並安裝 PyTorch 與相依套件。不需要另外安裝 ComfyUI；已裝在別處的 ComfyUI 也不會被使用。 |
| `download-models.ps1` | 下載 Anima 基本模型、官方 LoRA 與 WD14 標註器到 `shared_models/`，逐一驗證 SHA-256。下載中斷時保留 `.partial`，重跑可續傳。 |
| `build-studio.ps1` | 下載 Go，建置後端 `runtime/studio.exe` 與網頁版。 |

接著準備桌面版，兩種方式擇一：

- **下載**：從 GitHub repo 的 Releases 下載 `AICharacterStudio-Windows-x64.zip`，解壓到專案根目錄，得到 `Windows版/`。需要 .NET Desktop Runtime 6 以上。
- **自行建置**：執行 `.\desktop\build.ps1`，產生 `Windows版/`。需要 .NET SDK。

`Windows版/` 一定要放在專案根目錄下，桌面外殼以執行檔的上一層作為專案位置。

### 選用元件

| 想要的功能 | 另外執行 |
| --- | --- |
| 訓練 LoRA | `.\scripts\setup.ps1 -Trainer`，建立訓練環境並下載 kohya-ss/sd-scripts。 |
| Krea 2 Turbo 或 MOSS Image Heal | `.\runtime\comfy-env\Scripts\python.exe scripts/install-generation-model.py krea2-turbo`（或 `moss-heal`）。 |
| AniFrame 工作流 | AniFrame 需登入 Civitai 手動下載，把 `ANIFR_V1.1.safetensors` 放到 `shared_models/loras/` 後重跑 `download-models.ps1` 驗證。沒有這個檔案時，下載腳本只會警告，不影響其他功能。 |

### 授權

本工作站不附帶任何模型權重。各模型的授權由原作者訂定，例如 Anima 為 CircleStone Labs 的非商業授權，Krea 2 附有社群授權（`configs/licenses/`）。下載與使用前請自行閱讀並遵守，生成結果的用途也受這些授權限制。

## 3. 啟動

| 方式 | 操作 |
| --- | --- |
| 桌面版（建議） | 執行 `Windows版\AI Image Studio.exe`。外殼在服務未執行時會自動啟動 Studio。 |
| 網頁版 | 雙擊專案根目錄的 `Start.cmd`，瀏覽器會開啟 `http://127.0.0.1:8190`。 |
| 停止 | 雙擊 `Stop.cmd`。腳本會先檢查佇列中的任務，再關閉 Studio 與 ComfyUI。 |

ComfyUI 不用手動開啟，生成任務開始時，工作站會自動啟動它。服務只監聽本機 `127.0.0.1`，區網其他電腦連不到。第一次生成時要載入模型，會比之後慢。

## 4. 第一次使用：從角色到 LoRA

桌面版首頁是功能大廳，點卡片進入各工作區。第一次開啟時角色與作品都是空的。

1. **建立角色**：在「角色管理」新增角色，填作品名稱、角色名稱與唯一的 Trigger Word。可以按「AI 填寫」，讓助手依 1 至 6 張圖片整理外觀描述。[角色管理](../04-assets-and-refs/characters.md)
2. **生成圖片**：在「圖片生成」選角色與模型。不設定助手時，用手動配方填提示詞、尺寸與採樣參數後送出；設定助手後可以用對話討論方案。[圖片生成](../03-generation/generation.md) · [手動配方](../03-generation/manual-recipe.md)
3. **挑片**：在「素材整理 → 我的產出」篩選與挑片，把滿意的圖加入訓練素材。[我的產出與挑片](../04-assets-and-refs/outputs.md)
4. **整理訓練素材**：在「訓練素材」匯入官方或其他來源的圖，審核、標註並指定驗證圖。[訓練素材與標註](../05-training/training-assets.md)
5. **建立快照並訓練**：建立資料集快照，在「LoRA 一覽 → 訓練新 LoRA」選快照開始訓練，到「任務監控」看進度。[資料集快照](../05-training/datasets.md) · [LoRA 訓練](../05-training/training.md)
6. **使用新 LoRA**：訓練完成後，把權重帶回圖片生成或版本比較。[LoRA 一覽](../05-training/loras.md) · [版本比較](../03-generation/comparison.md)

不需要角色時，可以直接在圖片生成使用「自由創作」。

## 5. 設定 AI 助手（選用）

助手可以協助討論生成方案、填寫角色外觀與比對試產結果。不設定也能用手動配方完成所有生成與訓練。

支援 Codex、Claude 與 Gemini，各有兩種連線方式：

- **CLI 模式**：先在電腦上安裝並登入該供應商的命令列工具，再在助手設定選擇 CLI。
- **API 模式**：在啟動 Studio 的環境設定 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY` 或 `GEMINI_API_KEY`。

金鑰只存在你的電腦環境裡，工作站不會寫入專案檔案。使用助手時，你的提示詞與附加圖片會送到所選的供應商。詳見[AI 協作助手](../03-generation/assistants.md)。

## 6. 資料存在哪裡

| 路徑 | 內容 |
| --- | --- |
| `workspace/` | 資料庫、角色圖片、參考圖、資料集、訓練紀錄與任務日誌。備份時以這個資料夾為主。 |
| `shared_models/` | 所有模型與 LoRA，包含自己訓練並登錄的權重。 |
| `external_artworks/` | 參考資源讀取的外部作品。 |
| `runtime/` | ComfyUI、Python 環境、日誌，可用腳本重建。 |

以上資料夾都已列在 `.gitignore`，不會因為 `git pull` 或提交被覆蓋或上傳。換電腦時的搬移方式見[在另一台電腦重建工作站](migration.md)。

## 7. 更新到新版本

```powershell
git pull
.\scripts\setup.ps1
.\scripts\build-studio.ps1
```

接著重新執行 `.\desktop\build.ps1`，或從 Releases 下載新版 zip 覆蓋 `Windows版/`。`setup.ps1` 遇到 ComfyUI 等元件的鎖定版本改變時會停止，並指出是哪個資料夾，不會自動覆寫。

## 遇到問題時

- 先執行 `.\scripts\doctor.ps1`，確認 GPU、Python 與模型檔案。
- 服務日誌在 `runtime/studio.log`，ComfyUI 日誌在 `runtime/comfy-server.log`。單一任務出錯時，在「任務監控」查看該任務的日誌。
- 連接埠 8189 或 8190 被其他程式佔用時，服務無法啟動。請關閉佔用的程式，或先執行 `Stop.cmd`。
- 已知限制與待確認的行為見[已知問題與待確認事項](issues.md)。更多腳本與驗證方式見[安裝、建置、啟停與診斷](operations.md)。
