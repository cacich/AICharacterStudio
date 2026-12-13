package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Concurrent tabs share the same filesystem scan or hardware sample.
type desktopReadCache struct {
	gate  chan struct{}
	until time.Time
	value map[string]any
}

var fileCache = desktopReadCache{gate: make(chan struct{}, 1)}
var hardwareCache = desktopReadCache{gate: make(chan struct{}, 1)}

func (cache *desktopReadCache) read(ctx context.Context, body []byte, ttl time.Duration) (map[string]any, error) {
	ctx, cancel := context.WithTimeout(ctx, catalogTimeout)
	defer cancel()
	select {
	case cache.gate <- struct{}{}:
		defer func() { <-cache.gate }()
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	if time.Now().Before(cache.until) {
		return cache.value, nil
	}
	out, err := callCatalog(ctx, "desktop", body)
	if err != nil {
		return nil, err
	}
	var response struct{ Result map[string]any }
	if err = json.Unmarshal(out, &response); err != nil {
		return nil, err
	}
	cache.value, cache.until = response.Result, time.Now().Add(ttl)
	return cache.value, nil
}

func catalogVersions(ctx context.Context, w http.ResponseWriter, files bool) {
	result := map[string]any{}
	if files {
		values, err := fileCache.read(ctx, []byte(`{"op":"catalogVersions","files":true}`), 8*time.Second)
		if err != nil {
			fail(w, err)
			return
		}
		for _, key := range []string{"artFiles", "loraFiles", "galleries", "diagnostics"} {
			result[key] = values[key]
		}
	}
	versions, err := dbVersions(db)
	if err != nil {
		fail(w, err)
		return
	}
	for key, version := range versions {
		result[key] = version
	}
	reply(w, map[string]any{"result": result})
}

func dbVersions(database *sql.DB) (map[string]int64, error) {
	rows, err := database.Query("select domain,version from catalog_revision")
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	versions := make(map[string]int64)
	for rows.Next() {
		var key string
		var version int64
		if err := rows.Scan(&key, &version); err != nil {
			return nil, err
		}
		versions[key] = version
	}
	return versions, rows.Err()
}

// Keep task identities, outcomes, inputs, model/LoRA usage and filter fields in the
// initial snapshot. Legacy images without their own parameters still need the full job.
const summaryColumns = `select id,kind,character,
    case when kind='job' and status not in ('queued','running')
          and json_extract(data,'$.task')='generate'
          and id not in (select json_extract(data,'$.job') from records
              where kind='image' and coalesce(json_type(data,'$.parameters'),'null')='null'
              and json_extract(data,'$.job') is not null)
    then json_patch(data,'{
        "prompt":null, "negative":null, "manualPrompt":null,
        "workflowFile":null, "workflowHash":null, "planWorkflowHash":null,
        "nodeSeconds":null, "completedNodes":null, "log":null, "preview":null, "prompt_id":null,
        "characterLoras":null, "characterLora":null, "recipePath":null, "previewTime":null,
        "_catalogSummary":true
    }')
    else data end as data,created,status from records`

// The cursor and record values must come from the same SQLite snapshot.
func syncRecords(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		fail(w, err)
		return
	}
	defer tx.Rollback()
	var epoch string
	var oldest, latest int64
	err = tx.QueryRowContext(ctx, `SELECT epoch, coalesce((select min(seq) from record_changes),0),
        coalesce((select max(seq) from record_changes),0) from catalog_identity where id=1`).Scan(&epoch, &oldest, &latest)
	if err != nil {
		fail(w, err)
		return
	}
	source, sequence, _ := strings.Cut(r.URL.Query().Get("since"), ":")
	since, parseErr := strconv.ParseInt(sequence, 10, 64)
	reset := source != epoch || parseErr != nil || since < 0 || since < oldest-1 || since > latest
	deleted := []string{}
	columns := "select id,kind,character,data,created,status from records"
	if reset && r.URL.Query().Get("scope") == "all" && r.URL.Query().Get("jobs") == "summary" {
		columns = summaryColumns
	}
	visible := "1=1"
	var scopeArgs []any
	if r.URL.Query().Get("scope") == "project" {
		visible = "(kind in ('character','reference') or character=?)"
		scopeArgs = []any{r.URL.Query().Get("character")}
	}
	query := columns + " where " + visible
	args := append([]any{}, scopeArgs...)
	if !reset {
		changedIDs := "select distinct id from record_changes where seq > ? and " + visible
		changeArgs := append([]any{since}, scopeArgs...)
		gone, err := tx.QueryContext(ctx, "select id from ("+changedIDs+") changes where not exists (select 1 from records where records.id=changes.id and "+visible+")", append(changeArgs, scopeArgs...)...)
		if err != nil {
			fail(w, err)
			return
		}
		for gone.Next() {
			var id string
			if err := gone.Scan(&id); err != nil {
				gone.Close()
				fail(w, err)
				return
			}
			deleted = append(deleted, id)
		}
		err = gone.Err()
		gone.Close()
		if err != nil {
			fail(w, err)
			return
		}
		query += " and id in (" + changedIDs + ")"
		args = append(args, changeArgs...)
	}
	rows, err := tx.QueryContext(ctx, query+" order by created desc,id", args...)
	if err != nil {
		fail(w, err)
		return
	}
	records, err := readRecords(rows)
	if err != nil {
		fail(w, err)
		return
	}
	if err = tx.Commit(); err != nil {
		fail(w, err)
		return
	}
	reply(w, map[string]any{"cursor": epoch + ":" + strconv.FormatInt(latest, 10), "reset": reset, "records": records, "deleted": deleted})
}
