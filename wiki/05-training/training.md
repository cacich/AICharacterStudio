---
category: 05-training
summary: 建立或接續訓練，註冊模型權重
keywords: [LoRA訓練, checkpoint, 接續訓練, 模型註冊]
---

# LoRA 訓練與 checkpoint

從快照訓練 Anima LoRA，登錄最終權重、中間版本與可恢復的訓練狀態。

worker 開始訓練時才載入 `runtime/trainer/tools/run_control_cli.py`，用來讀取訓練進度與送出安全停止指令。缺少此工具時，該筆訓練任務會提示安裝訓練環境。

## 入口

桌面 LoRA 一覽 → 訓練新 LoRA，`/desktop/#/lora/train`（一覽與工作台之間以「收線再展開」銜接，見[轉場與動態效果](../02-interfaces/motion.md)）；接續版本為 `/desktop/#/lora/train/<id>`。從[訓練素材](training-assets.md)按「建立快照」也會來到這裡，並直接開啟[快照建立器](datasets.md)、預選該角色，返回鈕顯示「回到訓練素材」。

## 使用流程

1. 選快照、模式及版本名。`fresh` 由基礎模型開始；`continued` 使用選定版本權重；`resume` 讀取父版本的訓練狀態，必須選同一快照。快照清單一份都沒有時顯示「還沒有資料集快照」與「建立新快照」。
2. 確認訓練參數後送出 `POST /api/enqueue`（`task=train`）。worker 檢查 manifest、圖片和 caption，寫 dataset TOML 與訓練命令，協調 GPU 與 ComfyUI，啟動 Anima trainer。
3. 送出後自動跳到任務監控看步數、loss、日誌或安全停止，返回鈕回到 LoRA 一覽。訓練進入可控制狀態後可要求同時儲存權重與 state。
4. 完成後可看版本、sample、checkpoint；將指定 checkpoint 登錄為可用模型，或將訓練權重帶到生成，在 LoRA 詳情以[效果預覽](loras.md)檢視。

設定到一半要離開時會先確認。工作台以 `defineExpose({ dirty })` 回報有沒有動過設定：步驟不在第 1 步，或表單和進入時不同即算動過，送出後不算。`LoraView` 在訓練模式註冊 `subBar.guardLeave`，返回鈕、Esc、頂列切換工作區、任務捷徑與首頁鈕都會先開共用確認框「放棄這次的訓練設定？」（「放棄設定」／「繼續設定」）；沒動過設定時直接離開。

## 資料與其他功能的關聯

`workspace/characters/<char>/training_runs/<job>/` 保存實際輸出和狀態；`model` 寫 `parent`、`snapshot`、`job`、`registered` 等欄位。`shared_models/loras/character-<jobId>.safetensors` 是生成讀取的檔案。`POST /api/checkpoint` 要求 trainer 儲存權重與 state；`POST /api/checkpointModel` 將已存在的 checkpoint 登錄為可用模型。

## 限制與已知問題

訓練程式使用 `anima_train_network.py` 與 `networks.lora_anima`。可在生成頁選到 Krea 2，並不代表訓練台提供 Krea 2 訓練。恢復需要實際的 state，單一權重只供接續。

## 程式入口

[TrainBench.vue](../../desktop/ui/src/components/lora/TrainBench.vue)、[LoraView.vue](../../desktop/ui/src/views/LoraView.vue)（離開確認、送出後跳轉）、[nav.ts](../../desktop/ui/src/i18n/sections/nav.ts)、[controls.css](../../desktop/ui/src/shared/controls.css)、[worker.py](../../backend/worker.py)、[studio.py](../../backend/studio.py)、[gpu_lock.py](../../scripts/gpu_lock.py)、[anima-base-v1.json](../../configs/anima-base-v1.json)。

快照、模型及 checkpoint 異動時會重新核對可選來源。有效的接續步數會保留。
