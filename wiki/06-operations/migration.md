---
category: 06-operations
summary: 在另一台電腦重建工作站與搬移資料
keywords: [搬移, 換電腦, clone, 重建環境, 備份]
---

# 在另一台電腦重建工作站

Git repo 只保存工作站本身：程式、設定範本、腳本、內建工作流範例與本知識庫。執行環境、模型權重、建置產物和使用者資料都列在專案根目錄的 [.gitignore](../../.gitignore)，不會進版本庫。換電腦時，先 clone 程式，用腳本重建環境，最後從舊電腦搬入個人資料。

腳本以專案根目錄為基準使用相對路徑，專案可放在任何資料夾。以下指令在新電腦的專案根目錄，用 PowerShell 執行。

## 版本庫不包含的內容

| 路徑 | 內容 | 新電腦取得方式 |
| --- | --- | --- |
| `runtime/` | ComfyUI、自訂節點、trainer 原始碼，`comfy-env`／`trainer-env` 虛擬環境，Go 工具、`studio.exe`、程序紀錄、鎖與日誌 | 以 `setup.ps1` 與 `build-studio.ps1` 重建。虛擬環境含舊電腦的絕對路徑，不要直接複製。使用 MKL 配色或 Ultimate SD 分塊放大的工作流需另外依[選配節點安裝方式](operations.md#設定檔與生成圖)還原對應套件。 |
| `shared_models/` | 基底模型、文字編碼器、VAE、標註器、官方與 K2 LoRA、自己訓練的 LoRA 與 checkpoint | 公開檔可重新下載。自己訓練、手動下載或改名的權重只能從舊電腦搬。 |
| `workspace/` | SQLite 目錄（`database/studio.sqlite`）、角色原圖與縮圖、參考圖、資料集快照、訓練紀錄、任務日誌、桌面工作流版本、擴充圖庫索引 | 從舊電腦搬。 |
| `external_artworks/` | 外部作品原檔 | 從舊電腦搬。 |
| `Windows版/`、`desktop/ui/dist`、`node_modules`、`desktop/packages`、`desktop/host/bin`、`desktop/host/obj` | 建置產物與套件快取 | 以建置腳本重新產生。 |
| `work/`、`review/`、`docs/*.docx` | 個人工作筆記、審查報告與含實際作品截圖的文件 | 需要時從舊電腦搬。 |

## 1. 安裝系統需求

| 工具 | 用途與版本依據 |
| --- | --- |
| Windows 10／11 x64、NVIDIA GPU 與驅動 | `setup.ps1` 安裝 CUDA 13.0 版 PyTorch wheel，不需另裝 CUDA Toolkit，但驅動須支援該版 CUDA。`doctor.ps1` 以 `nvidia-smi` 檢查。 |
| Git | clone 本專案；`setup.ps1` 也用 git 檢出鎖定版本的 ComfyUI、AnimaRef 與 kohya-ss/sd-scripts。 |
| Python 3.11（加入 PATH） | `setup.ps1` 以 PATH 上的 `python -m venv` 建立兩個環境，現行機器使用 3.11.9。 |
| Node.js 與 npm | `desktop/ui` 以 `npm ci` 安裝，現行機器使用 Node 24.12.0、npm 11.6.2。 |
| .NET SDK（可建置 `net6.0-windows`） | `desktop/build.ps1` 以 `dotnet restore`／`dotnet publish` 建置桌面外殼。 |
| Microsoft Edge WebView2 Runtime | 桌面版執行需要；Windows 11 已內建。headless 瀏覽器測試另用 Edge。 |
| Go | 不需手動安裝。`build-studio.ps1` 會下載並驗證 Go 1.27.4 到 `runtime/go`。 |

`curl.exe` 與 `tar` 為 Windows 內建，下載與解壓縮腳本會用到。

## 2. 取得程式碼

```powershell
git clone <repo-url> AICharacterStudio
cd AICharacterStudio
.\scripts\doctor.ps1
```

`doctor.ps1` 列出記憶體、磁碟、GPU、各工具、Python／Torch 與模型清單檔是否存在，可先確認缺少哪些項目。

## 3. 重建執行環境

```powershell
.\scripts\setup.ps1
.\scripts\setup.ps1 -Trainer
```

第一個指令建立生成用的 `runtime/comfy-env`，第二個建立訓練用的 `runtime/trainer-env`。腳本依 `configs/*.constraints.txt` 安裝套件，下載量達數 GB。檢出位置若已有不同版本，腳本會停止，不會覆寫。

## 4. 取得模型

舊電腦的 `shared_models/` 可直接整個複製到新電腦，適合網路慢或有自訓權重的情況。複製後執行下列腳本即可驗證雜湊，已存在且雜湊相符的檔案不會重新下載。

```powershell
.\scripts\download-models.ps1
.\runtime\comfy-env\Scripts\python.exe scripts/install-generation-model.py <bundle>
```

- `download-models.ps1` 依 `configs/models.json`、`official-loras.json`、`tagger.json` 下載並驗證 SHA-256。AniFrame 需登入 Civitai 手動下載，放到 `shared_models/loras` 後重跑腳本。
- `<bundle>` 為 `configs/generation-models.json` 的鍵，例如 `krea2-turbo`、`moss-heal`，只裝需要的模型組。
- K2 LoRA 與自己訓練的 LoRA、checkpoint 沒有自動下載的清單，需從舊電腦的 `shared_models/loras/` 搬入，或在桌面版重新下載。訓練產物的檔名與資料庫紀錄對應，搬移時保留原檔名與子目錄。

模型授權見 [安裝說明](../../docs/INSTALLATION.md)。

## 5. 建置服務與桌面版

```powershell
.\scripts\build-studio.ps1
.\desktop\build.ps1
```

`build-studio.ps1` 建置 `runtime/studio.exe`，並把桌面介面建置到 `Windows版/web`，供瀏覽器開啟 `/desktop/`。`desktop/build.ps1` 建置桌面介面與 .NET 外殼，發布到 `Windows版/`。兩支腳本都會在 `desktop/ui` 執行 `npm ci`，建置前先關閉 `desktop/ui` 的開發伺服器。

不想自行建置桌面版時，可改從 GitHub repo 的 Releases 下載 Windows 版 zip，解壓到專案根目錄，得到 `Windows版/`。桌面外殼以執行檔所在資料夾的上一層作為專案根目錄，所以 `Windows版/` 必須放在專案根目錄下。執行環境仍要用步驟 3 建立；外殼為 framework-dependent 發布，需安裝 .NET Desktop Runtime 6 或更新的主版本（`RollForward` 設為 `LatestMajor`）。

## 6. 從舊電腦搬入個人資料

先在舊電腦關閉桌面版（會一併停止服務），用過瀏覽器版時再執行 `.\Stop.cmd`。服務停止後 SQLite 的 WAL 才會寫回主檔，複製時要連同 `studio.sqlite-wal`、`studio.sqlite-shm` 一起搬。

| 舊電腦來源 | 新電腦目的地 | 說明 |
| --- | --- | --- |
| `workspace/` 整個目錄 | 專案根目錄 `workspace/` | 資料庫與磁碟檔案互相對應，須整批複製，不要只搬部分角色。 |
| `external_artworks/` | 專案根目錄 `external_artworks/` | 外部作品索引使用相對路徑，放在同一位置即可沿用。 |
| `shared_models/` 中無法重新下載的檔案 | 同一相對路徑 | 見步驟 4。 |
| `runtime/comfyui/output/studio/`（選用） | 同一相對路徑 | ComfyUI 的原始輸出。工作室已另存圖片副本，不搬也不影響目錄。 |
| `%LOCALAPPDATA%\AICharacterStudio\DesktopWebView` | 新電腦同一位置 | 桌面版的外觀設定、首頁背景與 localStorage。複製前先關閉桌面版；不搬則以預設外觀啟動。 |
| `work/`、`review/`、`docs/*.docx`（選用） | 同一相對路徑 | 個人筆記與文件，工作站執行不需要。 |

AI 助手的金鑰不在專案或 repo 內，需在新電腦重新設定：API 模式的環境變數、Codex 等 CLI 的登入狀態都要另行處理，設定方式見[AI 協作助手](../03-generation/assistants.md)。金鑰值不要寫進 repo 或 wiki。

## 7. 啟動與驗證

換電腦或 Windows 帳號後，到「設定 → Civitai」重新儲存個人 API Key。本機金鑰綁定原 Windows 使用者，不隨工作站專案搬移。[桌面設定](../02-interfaces/settings.md)

```powershell
.\Start.cmd
```

瀏覽器會開啟 `http://127.0.0.1:8190/desktop/`，ComfyUI 位於 `http://127.0.0.1:8189`。桌面版執行 `Windows版\AI Image Studio.exe`，外殼會自動啟動 Studio 服務。確認角色、圖片與 LoRA 都能顯示後，可依[安裝、建置、啟停與診斷](operations.md)選擇驗證腳本，例如在 `backend` 執行 `go test -count=1 -v ./...`。

## 推送程式變更

repo 的 `.gitignore` 已排除上述資料。提交前先用 `git status` 確認清單裡沒有圖片、權重、資料庫、日誌或金鑰。新增會產生個人資料的目錄時，同步更新 `.gitignore` 與本頁的表格。
