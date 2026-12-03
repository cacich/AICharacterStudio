package main

import (
	"bytes"
	"encoding/json"
	"log"
	"net/http"
	"sync/atomic"
	"time"
)

// ComfyUI 生成完會把模型留在顯示記憶體與 RAM，下一張才快。
// 使用者在設定開啟「閒置自動釋放」時，任務佇列閒置超過指定分鐘數就請 ComfyUI 卸下模型；
// 設定存在 desktop_meta（kind='studio'、id='modelMemory'），由 model_memory.py 讀寫。

// 最後一次有任務在跑的時間（Unix 秒），work() 每跑一個任務前後都會更新
var lastJobActivity atomic.Int64

func markJobActivity() { lastJobActivity.Store(time.Now().Unix()) }

func idleUnloadMinutes() int {
	var raw string
	if err := db.QueryRow("SELECT data FROM desktop_meta WHERE kind='studio' AND id='modelMemory'").Scan(&raw); err != nil {
		return 0
	}
	var setting struct{ IdleUnloadMinutes int }
	if json.Unmarshal([]byte(raw), &setting) != nil {
		return 0
	}
	return setting.IdleUnloadMinutes
}

func releaseIdleModels() {
	markJobActivity()
	released := false
	seen := lastJobActivity.Load()
	for {
		time.Sleep(20 * time.Second)
		var busy int
		if err := db.QueryRow("SELECT EXISTS(SELECT 1 FROM records WHERE kind='job' AND status IN ('queued','running'))").Scan(&busy); err != nil {
			continue
		}
		if busy != 0 {
			markJobActivity()
		}
		// 釋放之後又跑過任務，模型重新載入了，下次閒置要再釋放
		if last := lastJobActivity.Load(); last != seen {
			seen, released = last, false
		}
		minutes := idleUnloadMinutes()
		if busy != 0 || released || minutes <= 0 || time.Since(time.Unix(seen, 0)) < time.Duration(minutes)*time.Minute {
			continue
		}
		body, _ := json.Marshal(map[string]bool{"unload_models": true, "free_memory": true})
		client := http.Client{Timeout: 10 * time.Second}
		resp, err := client.Post("http://127.0.0.1:8189/free", "application/json", bytes.NewReader(body))
		// ComfyUI 沒開也算處理過，免得每 20 秒重試一次
		released = true
		if err != nil {
			continue
		}
		resp.Body.Close()
		log.Printf("Released ComfyUI models after %d idle minutes", minutes)
	}
}
