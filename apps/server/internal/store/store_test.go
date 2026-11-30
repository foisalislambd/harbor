package store

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

func TestRetentionDropsOldestAndBlob(t *testing.T) {
	st, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	ctx := context.Background()
	project, err := st.CreateProject(ctx, "Billing", "db dumps", 2, 0, 0)
	if err != nil {
		t.Fatal(err)
	}

	sums := []string{
		"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
		"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
		"cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
	}
	var ids []string
	for i, sum := range sums {
		path, err := st.BlobPath(sum)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(sum), 0o644); err != nil {
			t.Fatal(err)
		}
		b, err := st.CreateBackup(ctx, Backup{
			ProjectID: project.ID, Name: sum[:1], Filename: "dump.bin", Kind: "database",
			SizeBytes: 4, Checksum: sum, ContentType: "application/octet-stream",
		})
		if err != nil {
			t.Fatal(err)
		}
		stamp := "2024-01-0" + string(rune('1'+i)) + "T00:00:00Z"
		if _, err := st.db.ExecContext(ctx, `UPDATE backups SET created_at = ? WHERE id = ?`, stamp, b.ID); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, b.ID)
	}

	removed, err := st.EnforceRetention(ctx, project.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(removed) != 1 || removed[0].ID != ids[0] {
		t.Fatalf("removed %#v", removed)
	}
	if _, err := os.Stat(mustPath(t, st, sums[0])); !os.IsNotExist(err) {
		t.Fatalf("oldest blob still present: %v", err)
	}
	if _, err := os.Stat(mustPath(t, st, sums[2])); err != nil {
		t.Fatal(err)
	}
	items, total, err := st.ListBackups(ctx, BackupFilter{ProjectID: project.ID})
	if err != nil {
		t.Fatal(err)
	}
	if total != 2 || len(items) != 2 {
		t.Fatalf("total %d items %d", total, len(items))
	}
}

func TestKeepsNewestRowWhenTimestampsMatch(t *testing.T) {
	st := openStore(t)
	ctx := context.Background()
	project, err := st.CreateProject(ctx, "Same second", "", 1, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	sumA := strings.Repeat("a1", 32)
	sumB := strings.Repeat("b2", 32)
	writeBlob(t, st, sumA)
	writeBlob(t, st, sumB)
	first, err := st.CreateBackup(ctx, Backup{ProjectID: project.ID, Name: "first", Filename: "a.bin", Kind: "archive", SizeBytes: 1, Checksum: sumA, ContentType: "application/octet-stream"})
	if err != nil {
		t.Fatal(err)
	}
	second, err := st.CreateBackup(ctx, Backup{ProjectID: project.ID, Name: "second", Filename: "b.bin", Kind: "archive", SizeBytes: 1, Checksum: sumB, ContentType: "application/octet-stream"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.db.ExecContext(ctx, `UPDATE backups SET created_at = ? WHERE project_id = ?`, "2024-06-01T00:00:00Z", project.ID); err != nil {
		t.Fatal(err)
	}
	removed, err := st.EnforceRetention(ctx, project.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(removed) != 1 || removed[0].ID != first.ID {
		t.Fatalf("removed %#v, wanted first %s", removed, first.ID)
	}
	if _, err := st.GetBackup(ctx, second.ID); err != nil {
		t.Fatal(err)
	}
}

func TestDuplicateContentCountsOnceTowardQuota(t *testing.T) {
	st := openStore(t)
	ctx := context.Background()
	project, err := st.CreateProject(ctx, "Quota", "", 0, 0, 10)
	if err != nil {
		t.Fatal(err)
	}
	sumA := strings.Repeat("aa", 32)
	sumB := strings.Repeat("bb", 32)
	if _, err := st.CreateBackup(ctx, Backup{ProjectID: project.ID, Name: "a", Filename: "a.bin", Kind: "archive", SizeBytes: 8, Checksum: sumA, ContentType: "application/octet-stream"}); err != nil {
		t.Fatal(err)
	}
	if _, err := st.CreateBackup(ctx, Backup{ProjectID: project.ID, Name: "a-again", Filename: "a.bin", Kind: "archive", SizeBytes: 8, Checksum: sumA, ContentType: "application/octet-stream"}); err != nil {
		t.Fatal(err)
	}
	used, err := st.Usage(ctx, project.ID)
	if err != nil {
		t.Fatal(err)
	}
	if used != 8 {
		t.Fatalf("used %d", used)
	}
	_, err = st.CreateBackup(ctx, Backup{ProjectID: project.ID, Name: "b", Filename: "b.bin", Kind: "archive", SizeBytes: 8, Checksum: sumB, ContentType: "application/octet-stream"})
	if !errors.Is(err, ErrQuota) {
		t.Fatalf("expected quota error, got %v", err)
	}
}

func TestSharedBlobRemovedOnlyAfterLastReference(t *testing.T) {
	st := openStore(t)
	ctx := context.Background()
	project, err := st.CreateProject(ctx, "Share", "", 0, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	sum := strings.Repeat("cd", 32)
	writeBlob(t, st, sum)
	first, err := st.CreateBackup(ctx, Backup{ProjectID: project.ID, Name: "one", Filename: "a.bin", Kind: "files", SizeBytes: 2, Checksum: sum, ContentType: "application/octet-stream"})
	if err != nil {
		t.Fatal(err)
	}
	second, err := st.CreateBackup(ctx, Backup{ProjectID: project.ID, Name: "two", Filename: "a.bin", Kind: "files", SizeBytes: 2, Checksum: sum, ContentType: "application/octet-stream"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.DeleteBackup(ctx, first.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(mustPath(t, st, sum)); err != nil {
		t.Fatal(err)
	}
	if _, err := st.DeleteBackup(ctx, second.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(mustPath(t, st, sum)); !os.IsNotExist(err) {
		t.Fatalf("blob still present: %v", err)
	}
}

func TestDeleteProjectDropsBackupsAndBlob(t *testing.T) {
	st := openStore(t)
	ctx := context.Background()
	project, err := st.CreateProject(ctx, "Gone", "", 0, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	sum := strings.Repeat("ef", 32)
	writeBlob(t, st, sum)
	backup, err := st.CreateBackup(ctx, Backup{
		ProjectID: project.ID, Name: "snap", Filename: "a.bin", Kind: "archive",
		SizeBytes: 2, Checksum: sum, ContentType: "application/octet-stream",
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteProject(ctx, project.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := st.GetBackup(ctx, backup.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("backup remained: %v", err)
	}
	if _, err := os.Stat(mustPath(t, st, sum)); !os.IsNotExist(err) {
		t.Fatalf("blob remained: %v", err)
	}
}

func TestConcurrentUploadsRespectQuota(t *testing.T) {
	st := openStore(t)
	ctx := context.Background()
	project, err := st.CreateProject(ctx, "Quota", "", 0, 0, 10)
	if err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	var mu sync.Mutex
	saved, rejected := 0, 0
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			sum := strings.Repeat("ab", 32)
			if i == 1 {
				sum = strings.Repeat("cd", 32)
			}
			_, err := st.CreateBackup(ctx, Backup{
				ProjectID: project.ID, Name: "n", Filename: "f.bin", Kind: "archive",
				SizeBytes: 8, Checksum: sum, ContentType: "application/octet-stream",
			})
			mu.Lock()
			defer mu.Unlock()
			switch {
			case err == nil:
				saved++
			case errors.Is(err, ErrQuota):
				rejected++
			default:
				t.Errorf("backup: %v", err)
			}
		}(i)
	}
	wg.Wait()
	if saved != 1 || rejected != 1 {
		t.Fatalf("saved %d rejected %d", saved, rejected)
	}
	used, err := st.Usage(ctx, project.ID)
	if err != nil {
		t.Fatal(err)
	}
	if used != 8 {
		t.Fatalf("usage %d", used)
	}
}

func TestQueueDestinationDeletesSkipsSharedObjects(t *testing.T) {
	st := openStore(t)
	ctx := context.Background()
	project, err := st.CreateProject(ctx, "Copies", "", 0, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	sharedSum := strings.Repeat("e", 64)
	onlySum := strings.Repeat("f", 64)
	sharedBackup, err := st.CreateBackup(ctx, Backup{
		ProjectID: project.ID, Name: "shared", Filename: "f.bin", Kind: "archive",
		SizeBytes: 4, Checksum: sharedSum, ContentType: "application/octet-stream",
	})
	if err != nil {
		t.Fatal(err)
	}
	onlyBackup, err := st.CreateBackup(ctx, Backup{
		ProjectID: project.ID, Name: "only", Filename: "g.bin", Kind: "files",
		SizeBytes: 4, Checksum: onlySum, ContentType: "application/octet-stream",
	})
	if err != nil {
		t.Fatal(err)
	}
	shared := Destination{Name: "A", Provider: "minio", AccessKeyID: "same", Secret: "secret-key", Bucket: "backups", Endpoint: "http://127.0.0.1:9000", KeyPrefix: "harbor"}
	left, err := st.CreateDestination(ctx, shared)
	if err != nil {
		t.Fatal(err)
	}
	shared.Name = "B"
	right, err := st.CreateDestination(ctx, shared)
	if err != nil {
		t.Fatal(err)
	}
	if err := st.UpsertReplica(ctx, sharedBackup.ID, Replica{DestinationID: left.ID, ObjectKey: "blobs/shared", Status: "synced", SizeBytes: 4}); err != nil {
		t.Fatal(err)
	}
	if err := st.UpsertReplica(ctx, sharedBackup.ID, Replica{DestinationID: right.ID, ObjectKey: "blobs/shared", Status: "synced", SizeBytes: 4}); err != nil {
		t.Fatal(err)
	}
	if err := st.UpsertReplica(ctx, onlyBackup.ID, Replica{DestinationID: left.ID, ObjectKey: "blobs/only-left", Status: "synced", SizeBytes: 4}); err != nil {
		t.Fatal(err)
	}
	if err := st.QueueDestinationDeletes(ctx, left.ID); err != nil {
		t.Fatal(err)
	}
	n, err := st.CountRemoteDeletes(ctx, left.ID)
	if err != nil {
		t.Fatal(err)
	}
	if n != 1 {
		t.Fatalf("queued %d, want the unshared object only", n)
	}
	if _, err := st.GetDestination(ctx, left.ID); err != nil {
		t.Fatal(err)
	}
	items, err := st.ListRemoteDeletes(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 1 || items[0].ObjectKey != "blobs/only-left" {
		t.Fatalf("queue %#v", items)
	}
}

func openStore(t *testing.T) *Store {
	t.Helper()
	st, err := Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	return st
}

func writeBlob(t *testing.T, st *Store, sum string) {
	t.Helper()
	path, err := st.BlobPath(sum)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(sum), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestMigrateLegacyDestinationColumn(t *testing.T) {
	dir := t.TempDir()
	db, err := sql.Open("sqlite", sqliteDSN(filepath.Join(dir, "harbor.db")))
	if err != nil {
		t.Fatal(err)
	}
	legacy := `
CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  retention_count INTEGER NOT NULL DEFAULT 14,
  retention_days INTEGER NOT NULL DEFAULT 30,
  quota_bytes INTEGER NOT NULL DEFAULT 0,
  destination_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE destinations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  account_id TEXT NOT NULL,
  access_key_id TEXT NOT NULL,
  secret_access_key TEXT NOT NULL,
  bucket TEXT NOT NULL,
  jurisdiction TEXT NOT NULL DEFAULT '',
  key_prefix TEXT NOT NULL DEFAULT 'harbor',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE backups (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  name TEXT NOT NULL,
  filename TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'archive',
  source TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  size_bytes INTEGER NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  created_at TEXT NOT NULL
);
CREATE TABLE webhooks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  events TEXT NOT NULL,
  created_at TEXT NOT NULL
);
INSERT INTO destinations (id, name, provider, account_id, access_key_id, secret_access_key, bucket, key_prefix, created_at, updated_at)
VALUES ('dst_old', 'Cloud', 'cloudflare_r2', 'acct', 'key', '', 'backups', 'harbor', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
INSERT INTO projects (id, name, slug, description, status, retention_count, retention_days, quota_bytes, destination_id, created_at, updated_at)
VALUES ('prj_old', 'Ledger', 'ledger', '', 'active', 14, 30, 0, 'dst_old', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z');
INSERT INTO backups (id, project_id, name, filename, kind, size_bytes, checksum_sha256, created_at)
VALUES ('bak_old', 'prj_old', 'nightly', 'dump.bin', 'archive', 4, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '2024-01-02T00:00:00Z');
`
	if _, err := db.Exec(legacy); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}

	st, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })

	var legacyCol int
	if err := st.db.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('projects') WHERE name = 'destination_id'`).Scan(&legacyCol); err != nil {
		t.Fatal(err)
	}
	if legacyCol != 0 {
		t.Fatal("destination_id column was kept")
	}
	project, err := st.GetProject(context.Background(), "prj_old")
	if err != nil {
		t.Fatal(err)
	}
	if project.DestinationOnly || len(project.DestinationIDs) != 1 || project.DestinationIDs[0] != "dst_old" || project.Destinations[0].Name != "Cloud" {
		t.Fatalf("migrated project %+v", project)
	}
	backup, err := st.GetBackup(context.Background(), "bak_old")
	if err != nil {
		t.Fatal(err)
	}
	if backup.DestinationOnly || backup.RunStatus != "success" {
		t.Fatalf("migrated backup %+v", backup)
	}
}

func mustPath(t *testing.T, st *Store, sum string) string {
	t.Helper()
	path, err := st.BlobPath(sum)
	if err != nil {
		t.Fatal(err)
	}
	return path
}
