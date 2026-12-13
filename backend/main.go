package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/gorilla/websocket"
	"io"
	"log"
	_ "modernc.org/sqlite"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

var root, python string
var db *sql.DB
var galleryWindow = make(chan struct{}, 1)

type Record struct {
	ID        string          `json:"id"`
	Kind      string          `json:"kind"`
	Character string          `json:"character"`
	Data      json.RawMessage `json:"data"`
	Created   float64         `json:"created"`
	Status    string          `json:"status"`
}

func reply(w http.ResponseWriter, value any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(value)
}
func fail(w http.ResponseWriter, err error) {
	if errors.Is(err, context.DeadlineExceeded) {
		http.Error(w, err.Error(), http.StatusGatewayTimeout)
		return
	}
	http.Error(w, err.Error(), http.StatusBadRequest)
}
func local(r *http.Request) bool {
	if r.Host != "127.0.0.1:8190" && r.Host != "localhost:8190" {
		return false
	}
	origin := r.Header.Get("Origin")
	if origin == "" {
		return true
	}
	u, e := url.Parse(origin)
	return e == nil && u.Scheme == "http" && u.Host == r.Host
}
func records(w http.ResponseWriter, r *http.Request) {
	if (r.URL.Query().Get("scope") == "all" || r.URL.Query().Get("scope") == "project") && r.URL.Query().Get("sync") == "1" {
		syncRecords(w, r)
		return
	}
	query := "SELECT id,kind,character,data,created,status FROM records WHERE kind IN ('character','reference') OR character=? ORDER BY created DESC"
	var args = []any{r.URL.Query().Get("character")}
	if r.URL.Query().Get("scope") == "all" {
		query = "SELECT id,kind,character,data,created,status FROM records ORDER BY created DESC"
		args = nil
	}
	if r.URL.Query().Get("scope") == "job" {
		query = "SELECT id,kind,character,data,created,status FROM records WHERE kind='job' AND id=?"
		args = []any{r.URL.Query().Get("id")}
	}
	if r.URL.Query().Get("scope") == "activeJobs" {
		query = `SELECT id,kind,character,data,created,status FROM records WHERE kind='job' AND status IN ('queued','running')
            UNION ALL SELECT id,kind,character,data,created,status FROM records WHERE id=? AND kind='job' AND status NOT IN ('queued','running')
            ORDER BY created DESC`
		args = []any{r.URL.Query().Get("previous")}
	}
	if kinds := r.URL.Query()["kind"]; len(kinds) > 0 && len(kinds) <= 32 && r.URL.Query().Get("scope") == "all" {
		placeholders := make([]string, len(kinds))
		for i, kind := range kinds {
			placeholders[i] = "?"
			args = append(args, kind)
		}
		query = "SELECT id,kind,character,data,created,status FROM records WHERE kind IN (" + strings.Join(placeholders, ",") + ") ORDER BY created DESC"
	}
	rows, e := db.QueryContext(r.Context(), query, args...)
	if e != nil {
		fail(w, e)
		return
	}
	list, err := readRecords(rows)
	if err != nil {
		fail(w, err)
		return
	}
	reply(w, list)
}

func readRecords(rows *sql.Rows) ([]Record, error) {
	defer rows.Close()
	list := []Record{}
	for rows.Next() {
		var rec Record
		var raw string
		if err := rows.Scan(&rec.ID, &rec.Kind, &rec.Character, &raw, &rec.Created, &rec.Status); err != nil {
			return nil, err
		}
		rec.Data = json.RawMessage(raw)
		list = append(list, rec)
	}
	return list, rows.Err()
}
func api(w http.ResponseWriter, r *http.Request) {
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
		http.Error(w, "JSON required", 415)
		return
	}
	name := r.PathValue("op")
	allowed := map[string]bool{"character": true, "import": true, "review": true, "snapshot": true, "template": true, "enqueue": true, "retry": true, "cancel": true, "workflow": true, "register": true, "checkpoint": true, "export": true, "checkpointModel": true, "evaluation": true}
	if name == "pickReference" {
		select {
		case galleryWindow <- struct{}{}:
			defer func() { <-galleryWindow }()
		default:
			http.Error(w, "已有圖庫視窗開啟", http.StatusConflict)
			return
		}
	} else if name != "desktop" && name != "deleteImages" && !allowed[name] {
		http.NotFound(w, r)
		return
	}
	body, e := io.ReadAll(http.MaxBytesReader(w, r.Body, 80<<20))
	if e != nil {
		fail(w, e)
		return
	}
	var desktopOp string
	if name == "desktop" {
		var request struct {
			Op    string
			Files bool
		}
		if json.Unmarshal(body, &request) == nil {
			desktopOp = request.Op
			if request.Op == "catalogVersions" {
				catalogVersions(r.Context(), w, request.Files)
				return
			}
			if request.Op == "hardware" {
				result, err := hardwareCache.read(r.Context(), body, 5*time.Second)
				if err != nil {
					fail(w, err)
					return
				}
				reply(w, map[string]any{"result": result})
				return
			}
		}
	}
	output, e := callPython(r.Context(), name, desktopOp, body)
	if e != nil {
		var msg struct {
			Error    string
			Conflict bool
		}
		if json.Unmarshal(output, &msg) == nil && msg.Error != "" {
			if msg.Conflict {
				http.Error(w, msg.Error, http.StatusConflict)
			} else {
				fail(w, fmt.Errorf("%s", msg.Error))
			}
		} else {
			fail(w, e)
		}
		return
	}
	if desktopOp == "references" {
		go warmArtworkThumbs()
	}
	if name == "enqueue" || name == "retry" || name == "desktop" && queuesWork(desktopOp) {
		select {
		case queueWake <- struct{}{}:
		default:
		}
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(output)
}
func serveFile(w http.ResponseWriter, r *http.Request) {
	var raw, kind string
	err := db.QueryRow("SELECT kind,data FROM records WHERE id=?", r.PathValue("id")).Scan(&kind, &raw)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	var d map[string]any
	json.Unmarshal([]byte(raw), &d)
	field := r.URL.Query().Get("field")
	if field == "" {
		field = "path"
	}
	if field == "display" && (kind == "image" || kind == "reference") {
		serveDisplayImage(w, r, r.PathValue("id"), d)
		return
	}
	if !((kind == "image" || kind == "reference") && (field == "thumb" || field == "path") || kind == "snapshot" && (field == "path" || field == "archive") || kind == "job" && (field == "log" || field == "preview") || (kind == "model" || kind == "workflow") && field == "path") {
		http.NotFound(w, r)
		return
	}
	rel, ok := d[field].(string)
	if !ok || !filepath.IsLocal(filepath.FromSlash(rel)) {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	http.ServeFile(w, r, filepath.Join(root, "workspace", rel))
}

// A successful HTTP submission wakes the worker. The timer also discovers external writers.
var queueWake = make(chan struct{}, 1)

func queuesWork(op string) bool {
	switch op {
	case "queueRound", "upscale", "preview", "characterTest", "promote", "importRefined":
		return true
	}
	return false
}

func work(ctx context.Context) {
	for ctx.Err() == nil {
		var id string
		e := db.QueryRow("UPDATE records SET status='running' WHERE id=(SELECT id FROM records WHERE kind='job' AND status='queued' ORDER BY created LIMIT 1) RETURNING id").Scan(&id)
		if e == sql.ErrNoRows {
			select {
			case <-ctx.Done():
				return
			case <-queueWake:
			case <-time.After(500 * time.Millisecond):
			}
			continue
		}
		if e != nil {
			log.Print(e)
			time.Sleep(time.Second)
			continue
		}
		markJobActivity()
		cmd := exec.Command(python, "-u", filepath.Join(root, "backend", "worker.py"), id)
		cmd.Stdout = os.Stdout
		cmd.Stderr = os.Stderr
		if err := cmd.Run(); err != nil {
			_, _ = db.Exec("UPDATE records SET status='failed',data=json_set(data,'$.error',?) WHERE id=? AND status='running'", err.Error(), id)
		}
		markJobActivity()
	}
}
func retryImageCleanup() {
	for {
		var pending int
		if err := db.QueryRow("SELECT EXISTS(SELECT 1 FROM image_cleanup)").Scan(&pending); err == nil && pending != 0 {
			if err := exec.Command(python, filepath.Join(root, "backend", "studio.py"), "purgeImageFiles").Run(); err != nil {
				log.Print("Image cleanup: ", err)
			}
		}
		time.Sleep(time.Minute)
	}
}

func main() {
	if len(os.Args) != 2 {
		log.Fatal("Usage: studio.exe PROJECT_ROOT")
	}
	root, _ = filepath.Abs(os.Args[1])
	if err := os.MkdirAll(filepath.Join(root, "external_artworks"), 0755); err != nil {
		log.Fatal(err)
	}
	python = filepath.Join(root, "runtime", "comfy-env", "Scripts", "python.exe")
	os.Setenv("PYTHONUTF8", "1")
	os.Setenv("HF_HUB_OFFLINE", "1")
	os.Setenv("HF_HUB_DISABLE_TELEMETRY", "1")
	listener, e := net.Listen("tcp", "127.0.0.1:8190")
	if e != nil {
		log.Fatal(e)
	}
	path := filepath.Join(root, "workspace", "database")
	if e = os.MkdirAll(path, 0755); e != nil {
		log.Fatal(e)
	}
	db, e = sql.Open("sqlite", filepath.ToSlash(filepath.Join(path, "studio.sqlite"))+"?_pragma=busy_timeout(20000)&_pragma=journal_mode(WAL)")
	if e != nil {
		log.Fatal(e)
	}
	if out, err := exec.Command(python, filepath.Join(root, "backend", "studio.py"), "init").CombinedOutput(); err != nil {
		log.Fatalf("Catalog initialization: %v: %s", err, out)
	}
	if _, e = db.Exec("UPDATE records SET status='interrupted' WHERE kind='job' AND status='running'"); e != nil {
		log.Fatal(e)
	}
	go work(context.Background())
	go retryImageCleanup()
	go pruneDisplayCache()
	go releaseIdleModels()
	mux := http.NewServeMux()
	registerArtworks(mux)
	mux.HandleFunc("GET /api/desktop-lora", func(w http.ResponseWriter, r *http.Request) {
		name := r.URL.Query().Get("file")
		if !filepath.IsLocal(filepath.FromSlash(name)) || strings.ContainsAny(name, "\\:") || strings.ToLower(filepath.Ext(name)) != ".safetensors" {
			http.NotFound(w, r)
			return
		}
		file, err := os.OpenInRoot(filepath.Join(root, "shared_models", "loras"), filepath.FromSlash(name))
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer file.Close()
		st, err := file.Stat()
		if err != nil || !st.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/octet-stream")
		w.Header().Set("Content-Disposition", "attachment")
		http.ServeContent(w, r, st.Name(), st.ModTime(), file)
	})
	desktopFiles := http.StripPrefix("/desktop/", http.FileServer(http.Dir(filepath.Join(root, "Windows版", "web"))))
	mux.Handle("GET /desktop/", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Vite names files under assets/ by content hash, so they never change in place. Every other
		// file (index.html in particular) must be revalidated: without an explicit header WebView2
		// caches it heuristically, and after a rebuild it would keep loading old chunks whose hashed
		// CSS no longer exists ("Unable to preload CSS").
		// A missing asset (e.g. requested mid-rebuild) must not be cached as a long-lived 404.
		desktopFiles.ServeHTTP(desktopCacheWriter{w, strings.HasPrefix(r.URL.Path, "/desktop/assets/")}, r)
	}))
	mux.HandleFunc("GET /api/records", records)
	mux.HandleFunc("POST /api/{op}", api)
	mux.HandleFunc("GET /files/{id}", serveFile)
	mux.HandleFunc("GET /api/status", func(w http.ResponseWriter, r *http.Request) {
		// active：排隊或執行中的生成任務數；桌面外殼關閉前用它決定能不能馬上停止服務
		var active int
		_ = db.QueryRow("SELECT count(*) FROM records WHERE kind='job' AND status IN ('queued','running')").Scan(&active)
		reply(w, map[string]any{"service": "AICharacterStudio", "active": active})
	})
	mux.HandleFunc("GET /events", catalogEvents)
	// The desktop UI is the only interface; the bare address opens its lobby.
	mux.Handle("GET /{$}", http.RedirectHandler("/desktop/", http.StatusFound))
	log.Printf("Studio listening on http://127.0.0.1:8190")
	server := http.Server{ReadHeaderTimeout: 5 * time.Second, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !local(r) {
			http.Error(w, "Local access only", 403)
			return
		}
		mux.ServeHTTP(w, r)
	})}
	log.Fatal(server.Serve(listener))
}

// desktopCacheWriter picks the Cache-Control header once the status is known: only successful
// responses for hashed assets are cached long-term; everything else is revalidated.
type desktopCacheWriter struct {
	http.ResponseWriter
	hashed bool
}

func (w desktopCacheWriter) WriteHeader(code int) {
	if w.hashed && (code == http.StatusOK || code == http.StatusNotModified) {
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	} else {
		w.Header().Set("Cache-Control", "no-cache")
	}
	w.ResponseWriter.WriteHeader(code)
}

func (w desktopCacheWriter) Write(b []byte) (int, error) {
	if w.Header().Get("Cache-Control") == "" {
		w.WriteHeader(http.StatusOK)
	}
	return w.ResponseWriter.Write(b)
}

func catalogEvents(w http.ResponseWriter, r *http.Request) {
	upgrader := websocket.Upgrader{}
	c, e := upgrader.Upgrade(w, r, nil)
	if e != nil {
		return
	}
	defer c.Close()
	database := db
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			if _, _, err := c.NextReader(); err != nil {
				return
			}
		}
	}()
	ticker := time.NewTicker(2 * time.Second)
	defer ticker.Stop()
	for {
		var n int
		database.QueryRow("SELECT count(*) FROM records WHERE kind='job' AND status IN ('queued','running')").Scan(&n)
		c.SetWriteDeadline(time.Now().Add(3 * time.Second))
		event := map[string]any{"active": n, "time": time.Now().Unix()}
		if versions, err := dbVersions(database); err == nil {
			event["versions"] = versions
		}
		if c.WriteJSON(event) != nil {
			return
		}
		select {
		case <-done:
			return
		case <-ticker.C:
		}
	}
}
