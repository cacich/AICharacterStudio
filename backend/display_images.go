package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

// 圖片的「顯示版」：/files/<id>?field=display。
// 角色立繪會以整欄、整條的大小鋪在畫面上，轉場時還會跟著縮放；直接用原圖（常見 4K PNG、十幾 MB）時，
// 瀏覽器每換一個縮放比例就要重新解一次 PNG（一次約 70ms），畫面會停格。
// 顯示版是長寬不超過 3840×2160 的 JPEG，存在 runtime/cache/display/<id>_<key>.jpg；
// key 由相對路徑、修改時間與大小算出，原圖換了就是另一個 key。原圖本來就是 JPEG 且不超過上限時直接送原圖。

// 與 artwork_metadata.py 的 DISPLAY_BOX 一致
const displayMaxWidth, displayMaxHeight = 3840, 2160

func displayCacheDir() string {
	return filepath.Join(root, "runtime", "cache", "display")
}

func displayCachePath(id, rel string, stat os.FileInfo) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s\n%d\n%d", rel, stat.ModTime().UnixNano(), stat.Size())))
	return filepath.Join(displayCacheDir(), id+"_"+hex.EncodeToString(sum[:20])+".jpg")
}

func number(v any) float64 {
	n, _ := v.(float64)
	return n
}

func serveDisplayImage(w http.ResponseWriter, r *http.Request, id string, d map[string]any) {
	rel, ok := d["path"].(string)
	if !ok || !filepath.IsLocal(filepath.FromSlash(rel)) {
		http.NotFound(w, r)
		return
	}
	full := filepath.Join(root, "workspace", rel)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	ext := strings.ToLower(filepath.Ext(rel))
	width, height := number(d["width"]), number(d["height"])
	if (ext == ".jpg" || ext == ".jpeg") && width > 0 && height > 0 && width <= displayMaxWidth && height <= displayMaxHeight {
		http.ServeFile(w, r, full)
		return
	}
	f, err := os.Open(full)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	stat, err := f.Stat()
	if err != nil || !stat.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	cached := displayCachePath(id, rel, stat)
	if _, failed := thumbFailures.Load(cached); !failed {
		if _, err := os.Stat(cached); err != nil {
			ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
			defer cancel()
			select {
			case imageReaders <- struct{}{}:
				defer func() { <-imageReaders }()
			case <-ctx.Done():
				http.Error(w, "圖片讀取逾時", 503)
				return
			}
			// 排隊時可能已被另一個請求做好
			if _, err := os.Stat(cached); err != nil {
				if _, err := renderImageVariant(ctx, f, cached, "display"); err != nil {
					thumbFailures.Store(cached, true)
					log.Printf("Display image %s: %v", id, err)
				}
			}
		}
	}
	if _, err := os.Stat(cached); err != nil {
		// 轉不出顯示版（毀損、尺寸過大）時退回原圖，畫面照樣有圖
		http.ServeFile(w, r, full)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	http.ServeFile(w, r, cached)
}

// pruneDisplayCache 清掉對應的圖片已刪除、或原圖已更換的顯示版，以及中斷留下的暫存檔。
func pruneDisplayCache() {
	entries, err := os.ReadDir(displayCacheDir())
	if err != nil {
		return
	}
	for _, entry := range entries {
		name := entry.Name()
		path := filepath.Join(displayCacheDir(), name)
		at := strings.LastIndex(name, "_")
		if !strings.HasSuffix(name, ".jpg") || at <= 0 {
			if time.Since(modified(entry)) > time.Hour {
				os.Remove(path)
			}
			continue
		}
		id := name[:at]
		var rel string
		err := db.QueryRow("SELECT json_extract(data,'$.path') FROM records WHERE id=? AND kind IN ('image','reference')", id).Scan(&rel)
		if err != nil || rel == "" {
			os.Remove(path)
			continue
		}
		stat, err := os.Stat(filepath.Join(root, "workspace", filepath.FromSlash(rel)))
		if err != nil || displayCachePath(id, rel, stat) != path {
			os.Remove(path)
		}
	}
}

func modified(entry os.DirEntry) time.Time {
	info, err := entry.Info()
	if err != nil {
		return time.Time{}
	}
	return info.ModTime()
}
