// Package replicate copies a backup to every destination selected for its
// project, and removes remote objects when nothing here still needs them.
package replicate

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"sync"

	"harbor/internal/copier"
	"harbor/internal/providers"
	"harbor/internal/store"
)

var openClient = providers.Connect

var storageLimit = func(d store.Destination) int64 {
	if d.AllowOverFree {
		return 0
	}
	return providers.FreeBytes(d.Provider)
}

var copyMu sync.Mutex

// ErrNoDestination means the project has no destination selected.
var ErrNoDestination = errors.New("choose a destination for this project first")

// Outcome is the result of uploading one backup to its destinations.
// Status is empty when the project has no destinations. Otherwise it is
// success (every destination stored it), partial (some did), or failed (none did).
type Outcome struct {
	Status  string
	Copied  int
	Failed  int
	Skipped int
	Already int
}

type Result struct {
	Copied  int `json:"copied"`
	Failed  int `json:"failed"`
	Skipped int `json:"skipped"`
	Already int `json:"already"`
	Partial int `json:"partial"`
}

// ObjectKey is the content-addressed name used for every provider.
func ObjectKey(prefix, checksum string) string {
	prefix = trimSlashes(prefix)
	if prefix == "" {
		return "blobs/" + checksum
	}
	return prefix + "/blobs/" + checksum
}

func trimSlashes(s string) string {
	for len(s) > 0 && s[0] == '/' {
		s = s[1:]
	}
	for len(s) > 0 && s[len(s)-1] == '/' {
		s = s[:len(s)-1]
	}
	return s
}

// SyncBackup copies one backup to every destination on its project.
// An empty status means the project has no destination.
func SyncBackup(ctx context.Context, st *store.Store, backup store.Backup) (Outcome, error) {
	return syncAt(ctx, st, backup, "")
}

// PublishDestinationOnly uploads from path, then removes that temp file.
// A failed or partial run does not leave the archive on this machine.
func PublishDestinationOnly(ctx context.Context, st *store.Store, backup store.Backup, path string) (Outcome, error) {
	outcome, err := syncAt(ctx, st, backup, path)
	if removeErr := os.Remove(path); removeErr != nil && !errors.Is(removeErr, os.ErrNotExist) {
		log.Printf("destination-only backup %s: could not remove temp file: %v", backup.ID, removeErr)
	}
	if err != nil {
		log.Printf("destination-only backup %s failed: %v", backup.ID, err)
		_ = st.SetBackupRunStatus(ctx, backup.ID, "failed")
		return outcome, err
	}
	if outcome.Status == "failed" || outcome.Status == "" {
		log.Printf("destination-only backup %s failed: no destination stored the archive; the local temp file was removed", backup.ID)
		if outcome.Status == "" {
			outcome.Status = "failed"
			_ = st.SetBackupRunStatus(ctx, backup.ID, "failed")
		}
	}
	return outcome, nil
}

func syncAt(ctx context.Context, st *store.Store, backup store.Backup, hint string) (Outcome, error) {
	copyMu.Lock()
	defer copyMu.Unlock()
	project, err := st.GetProject(ctx, backup.ProjectID)
	if err != nil {
		return Outcome{}, err
	}
	if backup.DestinationOnly {
		project.DestinationOnly = true
	}
	destinations, err := st.ProjectDestinations(ctx, project.ID)
	if err != nil {
		return Outcome{}, err
	}
	if len(destinations) == 0 {
		status := "success"
		outcome := Outcome{}
		if project.DestinationOnly {
			status = "failed"
			outcome.Status = "failed"
			log.Printf("destination-only backup %s failed: no destination is selected", backup.ID)
		}
		if err := st.SetBackupRunStatus(ctx, backup.ID, status); err != nil {
			return Outcome{}, err
		}
		return outcome, nil
	}
	path, cleanup, err := locateFile(ctx, st, backup, hint)
	if err != nil {
		return failAll(ctx, st, backup, destinations, err)
	}
	defer cleanup()

	var outcome Outcome
	for _, dest := range destinations {
		status, err := syncOne(ctx, st, project, backup, dest, path)
		if err != nil {
			return Outcome{}, err
		}
		switch status {
		case "copied":
			outcome.Copied++
		case "already":
			outcome.Already++
		case "skipped":
			outcome.Skipped++
		default:
			outcome.Failed++
		}
	}
	outcome.Status = outcomeStatus(outcome)
	if outcome.Status == "failed" || outcome.Status == "partial" {
		log.Printf("backup %s destination upload %s: %d stored, %d failed, %d skipped", backup.ID, outcome.Status, outcome.Copied+outcome.Already, outcome.Failed, outcome.Skipped)
	}
	if err := st.SetBackupRunStatus(ctx, backup.ID, outcome.Status); err != nil {
		return Outcome{}, err
	}
	return outcome, nil
}

func outcomeStatus(outcome Outcome) string {
	ok := outcome.Copied + outcome.Already
	bad := outcome.Failed + outcome.Skipped
	if ok == 0 {
		return "failed"
	}
	if bad == 0 {
		return "success"
	}
	return "partial"
}

func failAll(ctx context.Context, st *store.Store, backup store.Backup, destinations []store.Destination, cause error) (Outcome, error) {
	var outcome Outcome
	for _, dest := range destinations {
		existing, err := st.GetReplica(ctx, backup.ID, dest.ID)
		if err == nil && existing.Status == storeStatusSynced {
			outcome.Already++
			continue
		}
		key := ObjectKey(dest.KeyPrefix, backup.Checksum)
		if err := saveFailure(ctx, st, backup, dest.ID, key, cause); err != nil {
			return Outcome{}, err
		}
		outcome.Failed++
	}
	outcome.Status = outcomeStatus(outcome)
	log.Printf("backup %s destination upload %s: %v", backup.ID, outcome.Status, cause)
	if err := st.SetBackupRunStatus(ctx, backup.ID, outcome.Status); err != nil {
		return Outcome{}, err
	}
	return outcome, nil
}

func locateFile(ctx context.Context, st *store.Store, backup store.Backup, hint string) (string, func(), error) {
	noop := func() {}
	if hint != "" {
		if _, err := os.Stat(hint); err == nil {
			return hint, noop, nil
		}
	}
	path, err := st.BlobPath(backup.Checksum)
	if err != nil {
		return "", noop, err
	}
	if _, err := os.Stat(path); err == nil {
		return path, noop, nil
	}
	body, err := OpenRemote(ctx, st, backup)
	if err != nil {
		return "", noop, errors.New("local backup file is missing")
	}
	defer body.Close()
	tmp, err := os.CreateTemp(st.TmpDir(), "fetch-*")
	if err != nil {
		return "", noop, err
	}
	tmpName := tmp.Name()
	cleanup := func() { _ = os.Remove(tmpName) }
	if _, err := io.Copy(tmp, body); err != nil {
		tmp.Close()
		cleanup()
		return "", noop, err
	}
	if err := tmp.Close(); err != nil {
		cleanup()
		return "", noop, err
	}
	return tmpName, cleanup, nil
}

const storeStatusSynced = "synced"

func syncOne(ctx context.Context, st *store.Store, project store.Project, backup store.Backup, dest store.Destination, path string) (string, error) {
	key := ObjectKey(dest.KeyPrefix, backup.Checksum)
	existing, err := st.GetReplica(ctx, backup.ID, dest.ID)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return "", err
	}
	if err == nil && existing.Status == storeStatusSynced && (existing.ObjectKey == key || dest.Provider == store.ProviderTelegram) {
		return "already", nil
	}
	present := false
	shared := false
	if dest.Provider != store.ProviderTelegram {
		present, err = st.ObjectSynced(ctx, dest.ID, key)
		if err != nil {
			return "", err
		}
		if !present {
			shared, err = st.RemoteObjectStored(ctx, dest, key)
			if err != nil {
				return "", err
			}
		}
	}
	storedKey := key
	if !present && !shared {
		limit := storageLimit(dest)
		if limit > 0 {
			scope := dest.AccountID
			if scope == "" {
				scope = dest.AccessKeyID
			}
			used, err := st.AccountUsage(ctx, dest.Provider, scope)
			if err != nil {
				return "", err
			}
			if used+backup.SizeBytes > limit {
				msg := fmt.Sprintf("%s free storage holds %s. This backup stays on this machine.", providers.Label(dest.Provider), formatBytes(limit))
				if project.DestinationOnly {
					msg = fmt.Sprintf("%s free storage holds %s. This destination was not updated.", providers.Label(dest.Provider), formatBytes(limit))
				}
				if err := st.UpsertReplica(ctx, backup.ID, store.Replica{
					DestinationID: dest.ID, ObjectKey: key, Status: "skipped", Error: msg, SizeBytes: backup.SizeBytes,
				}); err != nil {
					return "", err
				}
				return "skipped", nil
			}
		}
		client, err := openClient(dest)
		if err != nil {
			if saveErr := saveFailure(ctx, st, backup, dest.ID, key, err); saveErr != nil {
				return "", saveErr
			}
			return "failed", nil
		}
		storedKey, err = client.Put(ctx, copier.Upload{
			Key: key, Path: path, ContentType: backup.ContentType, Checksum: backup.Checksum, Size: backup.SizeBytes,
			Project: project.Name, Name: backup.Name, Kind: backup.Kind, CreatedAt: backup.CreatedAt,
		})
		keepSession(ctx, st, dest.ID, client)
		if err != nil {
			if saveErr := saveFailure(ctx, st, backup, dest.ID, key, err); saveErr != nil {
				return "", saveErr
			}
			return "failed", nil
		}
	}
	if err := st.UpsertReplica(ctx, backup.ID, store.Replica{
		DestinationID: dest.ID, ObjectKey: storedKey, Status: storeStatusSynced, SizeBytes: backup.SizeBytes,
	}); err != nil {
		return "", err
	}
	return "copied", nil
}

func keepSession(ctx context.Context, st *store.Store, destinationID string, client copier.Store) {
	keeper, ok := client.(interface{ Secret() string })
	if !ok {
		return
	}
	secret := keeper.Secret()
	if secret == "" {
		return
	}
	_ = st.UpdateDestinationSecret(ctx, destinationID, secret)
}

func saveFailure(ctx context.Context, st *store.Store, backup store.Backup, destinationID, key string, cause error) error {
	msg := cause.Error()
	if len(msg) > 300 {
		msg = msg[:300]
	}
	st.AddAudit(ctx, "harbor", "backup.copy_failed", backup.ID, msg)
	return st.UpsertReplica(ctx, backup.ID, store.Replica{
		DestinationID: destinationID, ObjectKey: key, Status: "failed", Error: msg, SizeBytes: backup.SizeBytes,
	})
}

// SyncProject copies every backup already stored for the project.
func SyncProject(ctx context.Context, st *store.Store, projectID string) (Result, error) {
	project, err := st.GetProject(ctx, projectID)
	if err != nil {
		return Result{}, err
	}
	if len(project.DestinationIDs) == 0 {
		return Result{}, ErrNoDestination
	}
	backups, err := st.ListProjectBackups(ctx, projectID)
	if err != nil {
		return Result{}, err
	}
	var result Result
	for _, backup := range backups {
		outcome, err := SyncBackup(ctx, st, backup)
		if err != nil {
			return result, err
		}
		switch outcome.Status {
		case "success":
			if outcome.Copied > 0 {
				result.Copied++
			} else {
				result.Already++
			}
		case "partial":
			result.Partial++
		case "failed":
			if outcome.Failed == 0 && outcome.Skipped > 0 {
				result.Skipped++
			} else {
				result.Failed++
			}
		}
	}
	return result, nil
}

// FlushDeletes removes objects that no remaining backup references.
func FlushDeletes(ctx context.Context, st *store.Store) {
	copyMu.Lock()
	defer copyMu.Unlock()
	items, err := st.ListRemoteDeletes(ctx)
	if err != nil {
		log.Printf("remote delete: %v", err)
		return
	}
	for _, item := range items {
		dest, err := st.GetDestination(ctx, item.DestinationID)
		if errors.Is(err, store.ErrNotFound) {
			_ = st.FinishRemoteDelete(ctx, item.DestinationID, item.ObjectKey)
			continue
		}
		if err != nil {
			log.Printf("remote delete: %v", err)
			continue
		}
		client, err := openClient(dest)
		if err != nil {
			log.Printf("remote delete: %v", err)
			continue
		}
		if err := client.Delete(ctx, item.ObjectKey); err != nil {
			keepSession(ctx, st, dest.ID, client)
			log.Printf("remote delete %s: %v", item.ObjectKey, err)
			continue
		}
		keepSession(ctx, st, dest.ID, client)
		if err := st.FinishRemoteDelete(ctx, item.DestinationID, item.ObjectKey); err != nil {
			log.Printf("remote delete: %v", err)
		}
	}
}

// OpenRemote reads a synced copy when the local file is gone.
func OpenRemote(ctx context.Context, st *store.Store, backup store.Backup) (io.ReadCloser, error) {
	if len(backup.Copies) == 0 {
		fresh, err := st.GetBackup(ctx, backup.ID)
		if err != nil {
			return nil, err
		}
		backup = fresh
	}
	var last error
	for _, copy := range backup.Copies {
		if copy.Status != storeStatusSynced {
			continue
		}
		replica, err := st.GetReplica(ctx, backup.ID, copy.DestinationID)
		if err != nil {
			last = err
			continue
		}
		dest, err := st.GetDestination(ctx, copy.DestinationID)
		if err != nil {
			last = err
			continue
		}
		client, err := openClient(dest)
		if err != nil {
			last = err
			continue
		}
		body, err := client.Open(ctx, replica.ObjectKey)
		keepSession(ctx, st, dest.ID, client)
		if err != nil {
			last = err
			continue
		}
		return body, nil
	}
	if last != nil {
		return nil, last
	}
	return nil, errors.New("backup file is missing")
}

func formatBytes(n int64) string {
	if n > 0 && n%1_000_000_000 == 0 {
		return fmt.Sprintf("%d GB", n/1_000_000_000)
	}
	return fmt.Sprintf("%d bytes", n)
}
