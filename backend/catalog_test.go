package main

import (
	"database/sql"
	"encoding/json"
	"net/http/httptest"
	"reflect"
	"testing"
)

func TestSummarySnapshot(t *testing.T) {
	fixture, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	fixture.SetMaxOpenConns(1)
	previous := db
	db = fixture
	t.Cleanup(func() { db = previous; fixture.Close() })
	_, err = fixture.Exec(`create table records(id text primary key, kind text, character text, data text, created real, status text);
		create table record_changes(seq integer, id text, kind text, character text);
		create table catalog_identity(id integer, epoch text);
		insert into catalog_identity values (1,'test');
		insert into records values
		 ('out','image','c','{"job":"j","parameters":{"prompt":"saved"}}',4,''),
		 ('legacy','image','c','{"job":"old"}',3,''),
		 ('null-params','image','c','{"job":"no-params","parameters":null}',3,''),
		 ('no-params','job','c','{"task":"generate","prompt":"legacy"}',3,'done'),
		 ('j','job','c','{"task":"generate","prompt":"saved","negative":"test","nodeSeconds":{"4":2},"log":"file.log","clipSkip":0,"result":["out"],"workflowId":"flow","loras":[{"name":"weight"}],"seed":9223372036854775806}',2,'done'),
		 ('old','job','c','{"task":"generate","prompt":"old"}',1,'done'),
		 ('r','job','c','{"task":"generate","prompt":"running"}',0,'running')`)
	if err != nil {
		t.Fatal(err)
	}
	load := func(query string) map[string]map[string]any {
		t.Helper()
		w := httptest.NewRecorder()
		records(w, httptest.NewRequest("GET", "/api/records?scope=all&sync=1"+query, nil))
		var snapshot struct {
			Records []struct {
				ID   string
				Data map[string]any
			}
		}
		if err := json.Unmarshal(w.Body.Bytes(), &snapshot); err != nil {
			t.Fatalf("invalid response %v: %s", err, w.Body)
		}
		result := make(map[string]map[string]any)
		for _, record := range snapshot.Records {
			result[record.ID] = record.Data
		}
		return result
	}
	brief := load("&jobs=summary")
	j := brief["j"]
	for _, key := range []string{"prompt", "negative", "nodeSeconds", "log"} {
		if _, ok := j[key]; ok {
			t.Fatalf("summary retained field %s", key)
		}
	}
	if j["_catalogSummary"] != true || j["clipSkip"] != float64(0) || brief["no-params"]["prompt"] != "legacy" ||
		j["workflowId"] != "flow" || j["loras"] == nil || j["result"] == nil || j["seed"] == nil ||
		brief["old"]["prompt"] != "old" || brief["r"]["prompt"] != "running" || load("")["j"]["prompt"] != "saved" {
		t.Fatalf("incomplete or incorrectly projected snapshot: %v", brief)
	}
	if _, err := db.Exec("insert into record_changes values (1,'j','job','c')"); err != nil {
		t.Fatal(err)
	}
	if delta := load("&jobs=summary&since=test:0"); len(delta) != 1 || delta["j"]["prompt"] != "saved" {
		t.Fatalf("incomplete incremental record: %v", delta)
	}
}

func TestCatalogReads(t *testing.T) {
	fixture, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	fixture.SetMaxOpenConns(1)
	previous := db
	db = fixture
	t.Cleanup(func() { db = previous; fixture.Close() })
	// Views provide the public read contract without duplicating the migration schema.
	_, err = fixture.Exec(`CREATE VIEW records(id,kind,character,data,created,status) AS VALUES
        ('c','character','c','{}',0,''),
        ('i','image','c','{}',1,'Approved'),
        ('j','job','c','{}',2,'done'),
        ('r','job','c','{}',3,'running'),
        ('q','job','c','{}',4,'queued'),
        ('older','job','other','{}',5,'done');
        CREATE VIEW catalog_revision(domain,version) AS VALUES ('image',12)`)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		query string
		ids   []string
	}{
		{"scope=all&kind=image&kind=character", []string{"i", "c"}},
		{"scope=activeJobs&previous=j", []string{"q", "r", "j"}},
		{"scope=job&id=j", []string{"j"}},
		{"scope=job&id=i", nil},
		{"character=c", []string{"q", "r", "j", "i", "c"}},
	} {
		w := httptest.NewRecorder()
		records(w, httptest.NewRequest("GET", "/api/records?"+tc.query, nil))
		var result []Record
		if err = json.Unmarshal(w.Body.Bytes(), &result); err != nil {
			t.Fatal(err)
		}
		var ids []string
		for _, r := range result {
			ids = append(ids, r.ID)
		}
		if !reflect.DeepEqual(ids, tc.ids) {
			t.Errorf("%s: got %v, want %v", tc.query, ids, tc.ids)
		}
	}
	w := httptest.NewRecorder()
	catalogVersions(t.Context(), w, false)
	var response struct{ Result map[string]int }
	if err = json.Unmarshal(w.Body.Bytes(), &response); err != nil || response.Result["image"] != 12 {
		t.Fatalf("version probe: %s, %v", w.Body, err)
	}
}
