# AI Character Studio

在 Windows 本機執行的 AI 角色生圖與 LoRA 訓練工作站。角色設定、參考圖、圖片生成、素材整理、資料集與 LoRA 訓練，都在同一個工作站裡串接。模型、圖片與資料庫都保存在本機，ComfyUI 以離線模式執行。

## 功能

- **角色管理**：建立角色的外觀、Trigger Word 與預設 LoRA。AI 可依圖片協助填寫，也能試產三視角，再和原作比對修正提示詞。
- **圖片生成**：可與 AI 助手對話討論方案，也可手動編排配方。支援文生圖、參考圖、圖生圖、遮罩重繪與多人場景，生成結果可以標記、評價後再生成。
- **參考資源**：從外部作品讀取生成配方，離線搜尋動作與服飾圖庫，並把參考帶入生成。
- **素材整理與訓練**：挑片、審核訓練素材、WD14 標註、建立不可變的資料集快照，接著訓練或接續訓練 LoRA，並管理各版本。
- **工作流與任務**：匯入及管理 ComfyUI 工作流版本。任務佇列可看即時預覽、進度與歷史紀錄。

支援的生成模型為 Anima Base v1.0、Krea 2 Turbo 與 MOSS Image Heal。訓練使用 kohya-ss/sd-scripts 的 Anima LoRA。

## 架構

| 元件 | 位置 | 說明 |
| --- | --- | --- |
| 桌面版（唯一介面） | `desktop/ui`（Vue）、`desktop/host`（C# WebView2） | 功能大廳與各工作區，發布到 `Windows版/`。同一套介面也可用瀏覽器開啟 `http://127.0.0.1:8190/desktop/`。 |
| 後端 | `backend/`（Go `studio.exe` + Python） | 本機 HTTP／WebSocket、SQLite 目錄與任務佇列，Python 負責業務邏輯與 worker。 |
| 生成引擎 | ComfyUI（由腳本安裝到 `runtime/`） | 監聽 `127.0.0.1:8189`，只放行 AnimaRef 自訂節點。 |

## 第一次使用

請先讀 **[快速開始](wiki/06-operations/getting-started.md)**。內容包括電腦條件、安裝步驟、選用元件、模型授權、啟動方式，以及從建立角色到訓練第一個 LoRA 的流程。下面是精簡版。

## 系統需求

- Windows 10／11 x64，以及支援 CUDA 13.0 的 NVIDIA GPU 驅動
- Git、Python 3.11、Node.js 與 npm
- .NET SDK：自行建置桌面版時需要；只執行 Release 版則需要 .NET Desktop Runtime 6 以上
- Microsoft Edge WebView2 Runtime（Windows 11 已內建）

Go 不需要手動安裝，建置腳本會自動下載到 `runtime/go`。

## 安裝

在專案根目錄的 PowerShell 執行：

```powershell
.\scripts\doctor.ps1                 # 檢查硬體與工具
.\scripts\setup.ps1                  # 建立 ComfyUI 生成環境
.\scripts\setup.ps1 -Trainer         # 建立 LoRA 訓練環境（選用）
.\scripts\build-studio.ps1           # 建置後端與桌面介面（Windows版/web）
.\desktop\build.ps1                  # 建置桌面外殼與介面到 Windows版/
```

接著至少安裝一組生成模型，三組可以只裝需要的：

| 模型組 | 安裝指令 | 大小 | 說明 |
| --- | --- | --- | --- |
| Anima Base v1.0 | `.\scripts\download-models.ps1` | 約 5.3 GB 起 | 支援參考圖、圖生圖、遮罩重繪；LoRA 訓練與 WD14 標註都需要這組 |
| Krea 2 Turbo | `.\runtime\comfy-env\Scripts\python.exe scripts/install-generation-model.py krea2-turbo` | 約 17.4 GB | 文生圖、K2 LoRA、第二階段精修 |
| MOSS Image Heal | `.\runtime\comfy-env\Scripts\python.exe scripts/install-generation-model.py moss-heal` | 約 14.4 GB | 文生圖，不支援 LoRA |

首次安裝需要網路，Python 套件的下載量為數 GB。下載模型前，請先閱讀各模型的授權。

### 下載 Windows 版

不想自行建置桌面版時，可從 [Releases](https://github.com/cacich/AICharacterStudio/releases) 下載 `AICharacterStudio-Windows-x64.zip`，解壓到專案根目錄，得到 `Windows版/`。執行環境仍要用上面的 `setup.ps1` 建立。

## 啟動

- **桌面版**：執行 `Windows版\AI Image Studio.exe`，外殼會在服務未執行時自動啟動 Studio 服務。
- **瀏覽器**：雙擊 `Start.cmd`，瀏覽器會以 `http://127.0.0.1:8190/desktop/` 開啟同一套桌面介面。沒有另外的網頁版。
- **停止**：雙擊 `Stop.cmd`，腳本會先檢查佇列，再關閉 Studio 與 ComfyUI。

## 文件

- [快速開始](wiki/06-operations/getting-started.md)：給新使用者的安裝與上手說明。
- [工作站 wiki 總索引](wiki/README.md)：功能操作、資料流程、API、儲存結構與維運說明，內容隨程式更新。
- [安裝、建置、啟停與診斷](wiki/06-operations/operations.md)
- [在另一台電腦重建工作站](wiki/06-operations/migration.md)：換電腦時的安裝順序，以及要從舊電腦搬移的資料。
- [AI 協作助手](wiki/03-generation/assistants.md)：助手連線方式與金鑰的設定位置。
- `docs/`：專案初期的安裝、架構與驗證紀錄，內容可能已經過時，請以 wiki 為準。

## 授權

本專案的程式碼與文件以 [GNU General Public License v3.0](LICENSE) 釋出。

授權不包含模型權重。工作站不附帶任何模型，各模型與 LoRA 依其作者的授權使用，例如 Anima 為非商業授權。生成結果的用途也受所用模型授權的限制。ComfyUI、kohya-ss/sd-scripts 等第三方元件由安裝腳本另外下載，各自依原授權使用。

## 版本庫不包含的內容

模型權重、執行環境、建置產物，以及使用者的角色圖片、參考作品與資料庫，都由 [.gitignore](.gitignore) 排除，不會上傳。換電腦時請依[重建說明](wiki/06-operations/migration.md)另外搬移。
