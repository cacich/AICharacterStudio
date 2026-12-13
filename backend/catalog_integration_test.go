package main

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// Exercise the installed Python bridge, production HTTP handlers and SQLite migrations together.
func TestCatalogIntegration(t *testing.T) {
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
	for _, dir := range []string{"backend", "configs", "external_artworks", "shared_models/loras"} {
		if err := os.MkdirAll(filepath.Join(root, dir), 0755); err != nil {
			t.Fatal(err)
		}
	}
	for _, pattern := range []string{"backend/*.py", "configs/*.json"} {
		files, err := filepath.Glob(filepath.Join(project, pattern))
		if err != nil {
			t.Fatal(err)
		}
		for _, src := range files {
			rel, err := filepath.Rel(project, src)
			if err != nil {
				t.Fatal(err)
			}
			data, err := os.ReadFile(src)
			if err != nil {
				t.Fatal(err)
			}
			if err = os.WriteFile(filepath.Join(root, rel), data, 0644); err != nil {
				t.Fatal(err)
			}
		}
	}
	if err := os.WriteFile(filepath.Join(root, ".catalog-test-fixture"), []byte("disposable"), 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("PYTHONUTF8", "1")
	init := exec.Command(python, filepath.Join(root, "backend", "studio.py"), "init")
	if out, err := init.CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	db, err = sql.Open("sqlite", filepath.ToSlash(filepath.Join(root, "workspace", "database", "studio.sqlite"))+"?_pragma=busy_timeout(20000)")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	defer func() {
		// Closing stdin lets each test-owned interpreter exit normally.
		for _, pool := range []chan *catalogProcess{idleCatalog, idleIndex} {
			for len(pool) > 0 {
				worker := <-pool
				worker.input.Close()
				worker.cmd.Wait()
			}
		}
		fileCache.value = nil
		fileCache.until = time.Time{}
		hardwareCache.value = nil
		hardwareCache.until = time.Time{}
	}()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/records", records)
	mux.HandleFunc("GET /events", catalogEvents)
	mux.HandleFunc("POST /api/{op}", api)
	mux.HandleFunc("GET /files/{id}", serveFile)
	web := filepath.Join(project, "Windows版", "web")
	if os.Getenv("STUDIO_TEST_DIST") == "1" {
		web = filepath.Join(project, "desktop", "ui", "dist")
	}
	if os.Getenv("STUDIO_TEST_BROWSER") == "1" {
		if _, err := os.Stat(filepath.Join(web, "index.html")); err != nil {
			t.Fatalf("Missing desktop build in %s: %v", web, err)
		}
	}
	mux.Handle("/desktop/", http.StripPrefix("/desktop/", http.FileServer(http.Dir(web))))
	mux.Handle("GET /{$}", http.RedirectHandler("/desktop/", http.StatusFound))
	server := httptest.NewServer(mux)
	defer server.Close()
	if os.Getenv("STUDIO_TEST_GPU") == "1" {
		ctx, cancel := context.WithCancel(context.Background())
		finished := make(chan struct{})
		go func() { defer close(finished); work(ctx) }()
		defer func() { cancel(); <-finished }()
	}
	cmd := exec.Command(python, "-B", filepath.Join(project, "scripts", "check-catalog-performance.py"), root, server.URL)
	out, err := cmd.CombinedOutput()
	t.Logf("%s", out)
	if err != nil {
		t.Fatal(err)
	}
	// A broken pipe may follow a commit. Surface the error once and replace the
	// process for the next request without replaying the write.
	for len(idleCatalog) > 1 {
		worker := <-idleCatalog
		worker.input.Close()
		worker.cmd.Wait()
	}
	if len(idleCatalog) == 1 {
		worker := <-idleCatalog
		if err := worker.cmd.Process.Kill(); err != nil {
			t.Fatal(err)
		}
		idleCatalog <- worker
		if _, err := callCatalog(context.Background(), "character", []byte(`{"name":"abandoned","game":"test","trigger":"abandoned"}`)); err == nil {
			t.Fatal("dead worker accepted a write")
		}
	}
	if _, err := callCatalog(context.Background(), "desktop", []byte(`{"op":"state"}`)); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := db.QueryRow("select count(*) from records where json_extract(data,'$.trigger')='abandoned'").Scan(&count); err != nil || count != 0 {
		t.Fatalf("unexpected replay: %d, %v", count, err)
	}
}

// Commit a marker before withholding the reply, as a write may already be durable.
func TestCatalogPoolTimeout(t *testing.T) {
	interpreter, err := filepath.Abs("../runtime/comfy-env/Scripts/python.exe")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(interpreter); os.IsNotExist(err) {
		t.Skip("workstation Python is not installed")
	}
	oldRoot, oldPython := root, python
	root, python = t.TempDir(), interpreter
	defer func() {
		for len(idleCatalog) > 0 {
			worker := <-idleCatalog
			worker.input.Close()
			worker.cmd.Wait()
		}
		root, python = oldRoot, oldPython
	}()
	dir := filepath.Join(root, "backend")
	if err := os.Mkdir(dir, 0755); err != nil {
		t.Fatal(err)
	}
	script := `import json, pathlib, sys, time
if sys.argv[1] != "serve":
    json.load(sys.stdin)
    print('{"result":"one-shot"}')
    sys.exit()
for line in sys.stdin:
    request = json.loads(line)
    if request["op"] == "review":
        path = pathlib.Path(__file__).with_name(request["payload"]["marker"])
        with path.open("a") as log:
            log.write("committed\n")
        time.sleep(8)
    print('+{"result":{}}', flush=True)
`
	if err := os.WriteFile(filepath.Join(dir, "studio.py"), []byte(script), 0644); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 3*time.Second)
	defer cancel()
	status := make(chan int, 2)
	for _, marker := range []string{"first", "second"} {
		go func() {
			req := httptest.NewRequestWithContext(ctx, "POST", "/api/review", strings.NewReader(`{"marker":"`+marker+`"}`))
			req.Header.Set("Content-Type", "application/json")
			req.SetPathValue("op", "review")
			response := httptest.NewRecorder()
			api(response, req)
			status <- response.Code
		}()
	}
	for len(catalogSlots) < 2 && ctx.Err() == nil {
		time.Sleep(5 * time.Millisecond)
	}
	queued, cancelQueued := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancelQueued()
	if _, err := callCatalog(queued, "desktop", []byte("{}")); !errors.Is(err, context.DeadlineExceeded) {
		t.Errorf("queued request: %v", err)
	}
	for range 2 {
		if code := <-status; code != http.StatusGatewayTimeout {
			t.Errorf("stalled write returned %d", code)
		}
	}
	if len(catalogSlots) != 0 || len(idleCatalog) != 0 {
		t.Fatal("stalled workers remained in pool")
	}
	if _, err := callCatalog(t.Context(), "desktop", []byte("{}")); err != nil {
		t.Fatal(err)
	}
	out, err := callPython(t.Context(), "desktop", "meta", []byte(`{"op":"meta","kind":"lora","patch":{"organized":true}}`))
	if err != nil || strings.TrimSpace(string(out)) != `{"result":"one-shot"}` {
		t.Fatalf("long-running weight registration: %s, %v", out, err)
	}
	for _, marker := range []string{"first", "second"} {
		data, err := os.ReadFile(filepath.Join(dir, marker))
		if err != nil || strings.TrimSpace(string(data)) != "committed" {
			t.Fatalf("write %s: %q, %v", marker, data, err)
		}
	}
}
