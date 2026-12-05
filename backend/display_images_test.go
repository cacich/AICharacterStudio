package main

import (
	"database/sql"
	"image"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

// 大張 PNG 轉成不超過 4K 的 JPEG 並存進快取；小張 JPEG 直接送原圖；原圖刪掉後快取會被清掉。
func TestDisplayImage(t *testing.T) {
	project, err := filepath.Abs("..")
	if err != nil {
		t.Fatal(err)
	}
	envPython := filepath.Join(project, "runtime", "comfy-env", "Scripts", "python.exe")
	if _, err := os.Stat(envPython); os.IsNotExist(err) {
		t.Skip("workstation Python is not installed")
	}
	oldRoot, oldPython, oldDB := root, python, db
	root, python = t.TempDir(), envPython
	defer func() { root, python, db = oldRoot, oldPython, oldDB }()
	for _, dir := range []string{"backend", "workspace/images"} {
		if err := os.MkdirAll(filepath.Join(root, dir), 0755); err != nil {
			t.Fatal(err)
		}
	}
	for _, name := range []string{"artwork_metadata.py", "lora_names.py"} {
		script, err := os.ReadFile(filepath.Join(project, "backend", name))
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(root, "backend", name), script, 0644); err != nil {
			t.Fatal(err)
		}
	}
	write := func(name string, w, h int, encode func(*os.File, image.Image) error) {
		f, err := os.Create(filepath.Join(root, "workspace", "images", name))
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		if err := encode(f, image.NewRGBA(image.Rect(0, 0, w, h))); err != nil {
			t.Fatal(err)
		}
	}
	write("big.png", 4608, 2592, func(f *os.File, im image.Image) error { return png.Encode(f, im) })
	write("small.jpg", 832, 1216, func(f *os.File, im image.Image) error { return jpeg.Encode(f, im, nil) })

	fetch := func(id string, d map[string]any) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		serveDisplayImage(w, httptest.NewRequest("GET", "/files/"+id+"?field=display", nil), id, d)
		if w.Code != 200 {
			t.Fatalf("%s: status %d %s", id, w.Code, w.Body.String())
		}
		return w
	}
	big := map[string]any{"path": "images/big.png", "width": 4608.0, "height": 2592.0}
	w := fetch("big", big)
	if got := w.Header().Get("Content-Type"); got != "image/jpeg" {
		t.Fatalf("content type %q", got)
	}
	cfg, err := jpeg.DecodeConfig(w.Body)
	if err != nil || cfg.Width != 3840 || cfg.Height != 2160 {
		t.Fatalf("display size %dx%d, %v", cfg.Width, cfg.Height, err)
	}
	cached, _ := filepath.Glob(filepath.Join(displayCacheDir(), "big_*.jpg"))
	if len(cached) != 1 {
		t.Fatalf("cache files %v", cached)
	}
	fetch("big", big)

	small := fetch("small", map[string]any{"path": "images/small.jpg", "width": 832.0, "height": 1216.0})
	if cfg, err := jpeg.DecodeConfig(small.Body); err != nil || cfg.Width != 832 {
		t.Fatalf("small image %dx%d, %v", cfg.Width, cfg.Height, err)
	}
	if files, _ := filepath.Glob(filepath.Join(displayCacheDir(), "small_*")); len(files) != 0 {
		t.Fatalf("small image should not be cached: %v", files)
	}

	db, err = sql.Open("sqlite", filepath.Join(root, "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec("CREATE TABLE records(id TEXT, kind TEXT, data TEXT); INSERT INTO records VALUES('big','image','{\"path\":\"images/big.png\"}')"); err != nil {
		t.Fatal(err)
	}
	stale := filepath.Join(displayCacheDir(), "gone_0000.jpg")
	os.WriteFile(stale, []byte("x"), 0644)
	pruneDisplayCache()
	if _, err := os.Stat(cached[0]); err != nil {
		t.Fatalf("current display image was pruned: %v", err)
	}
	if _, err := os.Stat(stale); !os.IsNotExist(err) {
		t.Fatal("display image of a deleted record was kept")
	}
	os.Remove(filepath.Join(root, "workspace", "images", "big.png"))
	pruneDisplayCache()
	if _, err := os.Stat(cached[0]); !os.IsNotExist(err) {
		t.Fatal("display image of a missing original was kept")
	}

	// 參考作品：/api/artworks/display 同樣轉成不超過 4K 的 JPEG，存在縮圖快取旁邊
	if err := os.MkdirAll(filepath.Join(root, "external_artworks"), 0755); err != nil {
		t.Fatal(err)
	}
	art, err := os.Create(filepath.Join(root, "external_artworks", "art.png"))
	if err != nil {
		t.Fatal(err)
	}
	png.Encode(art, image.NewRGBA(image.Rect(0, 0, 4608, 2592)))
	art.Close()
	mux := http.NewServeMux()
	registerArtworks(mux)
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, httptest.NewRequest("GET", "/api/artworks/display?name=art.png", nil))
	if rec.Code != 200 || rec.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("artwork display: %d %s", rec.Code, rec.Header().Get("Content-Type"))
	}
	if cfg, err := jpeg.DecodeConfig(rec.Body); err != nil || cfg.Width != 3840 || cfg.Height != 2160 {
		t.Fatalf("artwork display size %dx%d, %v", cfg.Width, cfg.Height, err)
	}
	if files, _ := filepath.Glob(filepath.Join(artworkThumbDir(), "*-display.jpg")); len(files) != 1 {
		t.Fatalf("artwork display cache %v", files)
	}
}
