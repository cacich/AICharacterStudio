package main

import (
	"database/sql"
	"encoding/json"
	"net/http/httptest"
	"reflect"
	"testing"
)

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
