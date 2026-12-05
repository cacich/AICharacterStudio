package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io/fs"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// 參考作品的縮圖存在 runtime/cache/artwork-thumbs/<key>.jpg。
// key 由相對檔名、修改時間與大小算出，檔案換了就是另一個 key；
// 不再對應任何現有作品的縮圖由參考資源掃描（desktop_api.py 的 prune_reference_thumbs）清掉。

func artworkThumbDir() string {
	return filepath.Join(root, "runtime", "cache", "artwork-thumbs")
}

// artworkThumbKey 必須和 desktop_api.py 的 reference_thumb_key 算法一致。
func artworkThumbKey(name string, stat os.FileInfo) string {
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s\n%d\n%d", name, stat.ModTime().UnixNano(), stat.Size())))
	return hex.EncodeToString(sum[:20])
}

func artworkThumbPath(name string, stat os.FileInfo) string {
	return filepath.Join(artworkThumbDir(), artworkThumbKey(name, stat)+".jpg")
}

// renderArtworkThumb 用 artwork_metadata.py 從原圖縮出 JPEG，成功時一併寫進快取。
// 呼叫端要先取得 imageReaders 的名額。
func renderArtworkThumb(ctx context.Context, f *os.File, cached string) ([]byte, error) {
	return renderImageVariant(ctx, f, cached, "thumb")
}

// renderImageVariant 用 artwork_metadata.py 的 mode（thumb、display）把原圖轉成 JPEG，成功時一併寫進 cached。
// 呼叫端要先取得 imageReaders 的名額。
func renderImageVariant(ctx context.Context, f *os.File, cached, mode string) ([]byte, error) {
	cmd := exec.CommandContext(ctx, python, filepath.Join(root, "backend", "artwork_metadata.py"), mode)
	cmd.Stdin = f
	out, err := cmd.Output()
	if err != nil || len(out) == 0 {
		return nil, fmt.Errorf("縮圖失敗：%v", err)
	}
	if err := os.MkdirAll(filepath.Dir(cached), 0755); err == nil {
		// 先寫暫存檔再換名，讀到的快取一定是完整的
		tmp, err := os.CreateTemp(filepath.Dir(cached), "*.tmp")
		if err == nil {
			_, werr := tmp.Write(out)
			cerr := tmp.Close()
			if werr != nil || cerr != nil || os.Rename(tmp.Name(), cached) != nil {
				os.Remove(tmp.Name())
			}
		}
	}
	return out, nil
}

var warmingThumbs atomic.Bool

// 縮圖做不出來的檔案（毀損、尺寸過大）這次執行期間不再重試
var thumbFailures sync.Map

// warmArtworkThumbs 在背景把還沒有快取的縮圖做好，捲動作品牆時就不必等。
// 一次只佔一個讀圖名額，畫面當下要的縮圖仍有名額可用。
func warmArtworkThumbs() {
	if !warmingThumbs.CompareAndSwap(false, true) {
		return
	}
	defer warmingThumbs.Store(false)
	dir := filepath.Join(root, "external_artworks")
	base, err := os.OpenRoot(dir)
	if err != nil {
		return
	}
	defer base.Close()
	var names []string
	fs.WalkDir(base.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
		if err == nil && entry.Type().IsRegular() && imageTypes[strings.ToLower(filepath.Ext(name))] != "" {
			names = append(names, name)
		}
		return nil
	})
	for _, name := range names {
		warmArtworkThumb(base, name)
	}
}

func warmArtworkThumb(base *os.Root, name string) {
	f, err := base.Open(name)
	if err != nil {
		return
	}
	defer f.Close()
	stat, err := f.Stat()
	if err != nil || !stat.Mode().IsRegular() {
		return
	}
	cached := artworkThumbPath(name, stat)
	if _, failed := thumbFailures.Load(cached); failed {
		return
	}
	if _, err := os.Stat(cached); err == nil {
		return
	}
	imageReaders <- struct{}{}
	defer func() { <-imageReaders }()
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	if _, err := renderArtworkThumb(ctx, f, cached); err != nil {
		thumbFailures.Store(cached, true)
		log.Printf("Artwork thumbnail %s: %v", name, err)
	}
}
