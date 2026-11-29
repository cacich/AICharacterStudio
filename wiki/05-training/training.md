---
category: 05-training
summary: 建立或接續訓練，註冊模型權重
keywords: [LoRA訓練, checkpoint, 接續訓練, 模型註冊]
---

# LoRA 訓練與 checkpoint

從快照訓練 Anima LoRA，登錄最終權重、中間版本與可恢復的訓練狀態。

## 入口

桌面 LoRA 一覽 → 訓練新 LoRA，`/desktop/#/lora/train`；接續版本為 `/desktop/#/lora/train/<id>`。網頁 `/#/training`。

## 使用流程

1. 選快照、模式及版本名。`fresh` 由基礎模型開始；`continued` 使用選定版本權重；`resume` 讀取父版本的訓練狀態，必須選同一快照。
2. 確認訓練參數後送出 `POST /api/enqueue`（`task=train`）。worker 檢查 manifest、圖片和 caption，寫 dataset TOML 與訓練命令，協調 GPU 與 ComfyUI，啟動 Anima trainer。
3. 到任務監控看步數、loss、日誌或安全停止。訓練進入可控制狀態後可要求同時儲存權重與 state。
4. 完成後可看版本、sample、checkpoint；將指定 checkpoint 登錄為可用模型，或將訓練權重帶到生成及版本比較。

## 資料與其他功能的關聯

`workspace/characters/<char>/training_runs/<job>/` 保存實際輸出和狀態；`model` 寫 `parent`、`snapshot`、`job`、`registered` 等欄位。`shared_models/loras/character-<jobId>.safetensors` 是生成讀取的檔案。`POST /api/checkpoint` 要求 trainer 儲存權重與 state；`POST /api/checkpointModel` 將已存在的 checkpoint 登錄為可用模型。

## 限制與已知問題

訓練程式使用 `anima_train_network.py` 與 `networks.lora_anima`。可在生成頁選到 Krea 2，並不代表訓練台提供 Krea 2 訓練。恢復需要實際的 state，單一權重只供接續。

## 程式入口

[TrainBench.vue](../../desktop/ui/src/components/lora/TrainBench.vue)、[TrainingView.vue](../../frontend/src/views/TrainingView.vue)、[worker.py](../../backend/worker.py)、[studio.py](../../backend/studio.py)、[gpu_lock.py](../../scripts/gpu_lock.py)、[anima-base-v1.json](../../configs/anima-base-v1.json)。

快照、模型及 checkpoint 異動時會重新核對可選來源。有效的接續步數會保留。
