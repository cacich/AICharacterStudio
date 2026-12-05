package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

type artworkEntry struct {
	Name     string `json:"name"`
	Version  string `json:"version"`
	modified time.Time
}

var imageTypes = map[string]string{".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
var imageReaders = make(chan struct{}, 3)

func registerArtworks(mux *http.ServeMux) {
	dir := filepath.Join(root, "external_artworks")
	mux.HandleFunc("GET /api/artworks/groups", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 90*time.Second)
		defer cancel()
		out, err := exec.CommandContext(ctx, python, filepath.Join(root, "backend", "artwork_groups.py")).Output()
		if err != nil || !json.Valid(out) {
			http.Error(w, "無法讀取工作流分組", 500)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.Write(out)
	})
	mux.HandleFunc("GET /api/artworks", func(w http.ResponseWriter, r *http.Request) {
		base, err := os.OpenRoot(dir)
		if err != nil {
			fail(w, err)
			return
		}
		defer base.Close()
		items := []artworkEntry{}
		err = fs.WalkDir(base.FS(), ".", func(name string, entry fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if !entry.Type().IsRegular() || imageTypes[strings.ToLower(filepath.Ext(name))] == "" {
				return nil
			}
			stat, err := entry.Info()
			if os.IsNotExist(err) {
				return nil
			}
			if err != nil {
				return err
			}
			items = append(items, artworkEntry{name, fmt.Sprintf("%x-%x", stat.ModTime().UnixNano(), stat.Size()), stat.ModTime()})
			return nil
		})
		if err != nil {
			fail(w, err)
			return
		}
		sort.SliceStable(items, func(i, j int) bool { return items[i].modified.After(items[j].modified) })
		w.Header().Set("Cache-Control", "no-store")
		reply(w, map[string]any{"folder": dir, "items": items})
	})
	mux.HandleFunc("POST /api/artworks/open-folder", func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
			http.Error(w, "JSON required", 415)
			return
		}
		cmd := exec.Command("explorer.exe", dir)
		if err := cmd.Start(); err != nil {
			fail(w, err)
			return
		}
		go cmd.Wait()
		reply(w, true)
	})
	mux.HandleFunc("GET /api/artworks/{part}", func(w http.ResponseWriter, r *http.Request) {
		part, name := r.PathValue("part"), r.URL.Query().Get("name")
		mime := imageTypes[strings.ToLower(filepath.Ext(name))]
		if (part != "image" && part != "thumb" && part != "display" && part != "metadata") || mime == "" || !fs.ValidPath(name) || strings.ContainsAny(name, "\\:") || !filepath.IsLocal(filepath.FromSlash(name)) {
			http.NotFound(w, r)
			return
		}
		f, err := os.OpenInRoot(dir, filepath.FromSlash(name))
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
		etag := fmt.Sprintf("\"%s-%x-%x\"", part, stat.ModTime().UnixNano(), stat.Size())
		// 網址帶的版本（…-<修改時間>-<大小>）和檔案相符時，原圖與縮圖內容不會再變，瀏覽器可直接沿用不必再問；
		// 生成資訊會隨解析規則更新，照舊每次確認
		version := r.URL.Query().Get("v")
		if part != "metadata" && version != "" && strings.HasSuffix(version, fmt.Sprintf("-%d-%d", stat.ModTime().UnixNano(), stat.Size())) {
			w.Header().Set("Cache-Control", "private, max-age=31536000, immutable")
		} else {
			w.Header().Set("Cache-Control", "private, no-cache")
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("ETag", etag)
		if r.Header.Get("If-None-Match") == etag {
			w.WriteHeader(http.StatusNotModified)
			return
		}
		if part == "image" {
			w.Header().Set("Content-Type", mime)
			http.ServeContent(w, r, name, stat.ModTime(), f)
			return
		}
		var cached string
		if part == "thumb" || part == "display" {
			cached = artworkThumbPath(name, stat)
			if part == "display" {
				// 大面積顯示用的 JPEG（長寬不超過 4K），和縮圖放在同一個資料夾、同一個 key 加上 -display
				cached = strings.TrimSuffix(cached, ".jpg") + "-display.jpg"
			}
			if out, err := os.ReadFile(cached); err == nil && len(out) > 0 {
				w.Header().Set("Content-Type", "image/jpeg")
				w.Write(out)
				return
			}
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		select {
		case imageReaders <- struct{}{}:
			defer func() { <-imageReaders }()
		case <-ctx.Done():
			http.Error(w, "圖片讀取逾時", 503)
			return
		}
		if part == "thumb" || part == "display" {
			out, err := renderImageVariant(ctx, f, cached, part)
			if err != nil {
				http.Error(w, "無法讀取圖片，檔案可能不完整或尺寸過大", 422)
				return
			}
			w.Header().Set("Content-Type", "image/jpeg")
			w.Write(out)
			return
		}
		cmd := exec.CommandContext(ctx, python, filepath.Join(root, "backend", "artwork_metadata.py"), part)
		cmd.Stdin = f
		out, err := cmd.Output()
		if err != nil {
			http.Error(w, "無法讀取圖片，檔案可能不完整或尺寸過大", 422)
			return
		}
		if !json.Valid(out) {
			http.Error(w, "無法解析生成資訊", 422)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write(out)
	})
}
