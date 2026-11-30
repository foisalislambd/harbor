package store

import (
	"context"
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"harbor/internal/id"
	"harbor/internal/secretbox"

	_ "modernc.org/sqlite"
)

//go:embed schema.sql
var schemaSQL string

var (
	ErrNotFound        = errors.New("not found")
	ErrConflict        = errors.New("conflict")
	ErrPaused          = errors.New("paused")
	ErrQuota           = errors.New("quota")
	ErrLastDestination = errors.New("last destination")
)

// SettingDestinationOnlyDefault is "1" when new projects upload without keeping a local copy.
const SettingDestinationOnlyDefault = "destination_only_default"

type Store struct {
	db    *sql.DB
	blobs string
	box   *secretbox.Box
}

type User struct {
	ID        string `json:"id"`
	Email     string `json:"email"`
	Name      string `json:"name"`
	Role      string `json:"role"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
	Password  string `json:"-"`
}

type Project struct {
	ID              string               `json:"id"`
	Name            string               `json:"name"`
	Slug            string               `json:"slug"`
	Description     string               `json:"description"`
	Status          string               `json:"status"`
	RetentionCount  int                  `json:"retention_count"`
	RetentionDays   int                  `json:"retention_days"`
	QuotaBytes      int64                `json:"quota_bytes"`
	UsedBytes       int64                `json:"used_bytes"`
	BackupCount     int                  `json:"backup_count"`
	DestinationIDs  []string             `json:"destination_ids"`
	Destinations    []ProjectDestination `json:"destinations"`
	DestinationOnly bool                 `json:"destination_only"`
	CreatedAt       string               `json:"created_at"`
	UpdatedAt       string               `json:"updated_at"`
}

// ProjectDestination is one destination selected for a project, in selection order.
type ProjectDestination struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Provider string `json:"provider"`
}

const (
	ProviderCloudflareR2 = "cloudflare_r2"
	ProviderTelegram     = "telegram"
)

type Destination struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	Provider      string `json:"provider"`
	AccountID     string `json:"account_id"`
	AccessKeyID   string `json:"access_key_id"`
	Secret        string `json:"-"`
	Bucket        string `json:"bucket"`
	Jurisdiction  string `json:"jurisdiction"`
	Region        string `json:"region"`
	Endpoint      string `json:"endpoint"`
	AllowOverFree bool   `json:"allow_over_free"`
	KeyPrefix     string `json:"key_prefix"`
	UsedBytes     int64  `json:"used_bytes"`
	CreatedAt     string `json:"created_at"`
	UpdatedAt     string `json:"updated_at"`
}

type BackupCopy struct {
	DestinationID string `json:"destination_id"`
	Name          string `json:"name"`
	Provider      string `json:"provider"`
	Status        string `json:"status"`
	Error         string `json:"error,omitempty"`
	SizeBytes     int64  `json:"size_bytes"`
	RemotePath    string `json:"remote_path"`
}

type Replica struct {
	BackupID      string
	DestinationID string
	ObjectKey     string
	Status        string
	Error         string
	SizeBytes     int64
}

type RemoteDelete struct {
	DestinationID string
	ObjectKey     string
}

type APIKey struct {
	ID         string  `json:"id"`
	ProjectID  string  `json:"project_id"`
	Name       string  `json:"name"`
	Prefix     string  `json:"prefix"`
	Scopes     string  `json:"scopes"`
	LastUsedAt *string `json:"last_used_at"`
	CreatedAt  string  `json:"created_at"`
	Token      string  `json:"token,omitempty"`
	Hash       string  `json:"-"`
}

type Backup struct {
	ID              string       `json:"id"`
	ProjectID       string       `json:"project_id"`
	ProjectName     string       `json:"project_name,omitempty"`
	Name            string       `json:"name"`
	Filename        string       `json:"filename"`
	Kind            string       `json:"kind"`
	Source          string       `json:"source"`
	Note            string       `json:"note"`
	Tags            string       `json:"tags"`
	SizeBytes       int64        `json:"size_bytes"`
	Checksum        string       `json:"checksum_sha256"`
	ContentType     string       `json:"content_type"`
	DestinationOnly bool         `json:"destination_only"`
	RunStatus       string       `json:"run_status"`
	CreatedAt       string       `json:"created_at"`
	Copies          []BackupCopy `json:"copies,omitempty"`
}

type Webhook struct {
	ID        string `json:"id"`
	ProjectID string `json:"project_id"`
	URL       string `json:"url"`
	Secret    string `json:"secret,omitempty"`
	Events    string `json:"events"`
	CreatedAt string `json:"created_at"`
}

type Schedule struct {
	ID            string `json:"id"`
	ProjectID     string `json:"project_id"`
	Name          string `json:"name"`
	IntervalHours int    `json:"interval_hours"`
	CreatedAt     string `json:"created_at"`
	LastBackupAt  string `json:"last_backup_at,omitempty"`
	Overdue       bool   `json:"overdue"`
}

type Audit struct {
	ID        string `json:"id"`
	Actor     string `json:"actor"`
	Action    string `json:"action"`
	Target    string `json:"target"`
	Meta      string `json:"meta"`
	CreatedAt string `json:"created_at"`
}

type BackupFilter struct {
	ProjectID string
	Kind      string
	Query     string
	Limit     int
	Offset    int
}

type Stats struct {
	Projects         int      `json:"projects"`
	Backups          int      `json:"backups"`
	StorageBytes     int64    `json:"storage_bytes"`
	BackupsLast24h   int      `json:"backups_last_24h"`
	OverdueSchedules int      `json:"overdue_schedules"`
	FailedCopies     int      `json:"failed_copies"`
	RecentBackups    []Backup `json:"recent_backups"`
	RecentActivity   []Audit  `json:"recent_activity"`
}

func Open(dataDir string) (*Store, error) {
	tightenProcessUmask()
	if err := os.MkdirAll(dataDir, 0o700); err != nil {
		return nil, err
	}
	if err := os.Chmod(dataDir, 0o700); err != nil {
		return nil, err
	}
	blobRoot := filepath.Join(dataDir, "blobs")
	if err := os.MkdirAll(blobRoot, 0o700); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(filepath.Join(dataDir, "tmp"), 0o700); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", sqliteDSN(filepath.Join(dataDir, "harbor.db")))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(8)
	db.SetMaxIdleConns(8)
	db.SetConnMaxLifetime(0)
	if _, err := db.Exec(schemaSQL); err != nil {
		db.Close()
		return nil, err
	}
	if err := migrate(db); err != nil {
		db.Close()
		return nil, err
	}
	_ = os.Chmod(filepath.Join(dataDir, "harbor.db"), 0o600)
	box, err := secretbox.Load(dataDir)
	if err != nil {
		db.Close()
		return nil, err
	}
	s := &Store{db: db, blobs: blobRoot, box: box}
	if err := s.migrateSecrets(context.Background()); err != nil {
		db.Close()
		return nil, err
	}
	return s, nil
}

func sqliteDSN(path string) string {
	// A leading slash makes Windows paths file:///C:/... instead of file://C:/...,
	// which modernc.org/sqlite rejects as an invalid URI authority.
	p := filepath.ToSlash(path)
	if !strings.HasPrefix(p, "/") {
		p = "/" + p
	}
	u := url.URL{Scheme: "file", Path: p, RawQuery: "_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=foreign_keys(1)"}
	return u.String()
}

func (s *Store) migrateSecrets(ctx context.Context) error {
	rows, err := s.db.QueryContext(ctx, `SELECT id, secret_access_key FROM destinations`)
	if err != nil {
		return err
	}
	type pair struct{ id, secret string }
	var pending []pair
	for rows.Next() {
		var item pair
		if err := rows.Scan(&item.id, &item.secret); err != nil {
			rows.Close()
			return err
		}
		if item.secret != "" && !secretbox.Sealed(item.secret) {
			pending = append(pending, item)
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	for _, item := range pending {
		sealed, err := s.box.Seal(item.secret)
		if err != nil {
			return err
		}
		if _, err := s.db.ExecContext(ctx, `UPDATE destinations SET secret_access_key = ? WHERE id = ?`, sealed, item.id); err != nil {
			return err
		}
	}
	rows, err = s.db.QueryContext(ctx, `SELECT id, secret FROM webhooks`)
	if err != nil {
		return err
	}
	pending = nil
	for rows.Next() {
		var item pair
		if err := rows.Scan(&item.id, &item.secret); err != nil {
			rows.Close()
			return err
		}
		if item.secret != "" && !secretbox.Sealed(item.secret) {
			pending = append(pending, item)
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	for _, item := range pending {
		sealed, err := s.box.Seal(item.secret)
		if err != nil {
			return err
		}
		if _, err := s.db.ExecContext(ctx, `UPDATE webhooks SET secret = ? WHERE id = ?`, sealed, item.id); err != nil {
			return err
		}
	}
	return nil
}

func migrate(db *sql.DB) error {
	if err := addColumn(db, "destinations", "region", `ALTER TABLE destinations ADD COLUMN region TEXT NOT NULL DEFAULT ''`); err != nil {
		return err
	}
	if err := addColumn(db, "destinations", "endpoint", `ALTER TABLE destinations ADD COLUMN endpoint TEXT NOT NULL DEFAULT ''`); err != nil {
		return err
	}
	if err := addColumn(db, "destinations", "allow_over_free", `ALTER TABLE destinations ADD COLUMN allow_over_free INTEGER NOT NULL DEFAULT 0`); err != nil {
		return err
	}
	if err := addColumn(db, "projects", "destination_only", `ALTER TABLE projects ADD COLUMN destination_only INTEGER NOT NULL DEFAULT 0`); err != nil {
		return err
	}
	if err := addColumn(db, "backups", "destination_only", `ALTER TABLE backups ADD COLUMN destination_only INTEGER NOT NULL DEFAULT 0`); err != nil {
		return err
	}
	if err := addColumn(db, "backups", "run_status", `ALTER TABLE backups ADD COLUMN run_status TEXT NOT NULL DEFAULT 'success'`); err != nil {
		return err
	}
	if _, err := db.Exec(`CREATE TABLE IF NOT EXISTS project_destinations (
		project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
		destination_id TEXT NOT NULL REFERENCES destinations(id) ON DELETE CASCADE,
		position INTEGER NOT NULL DEFAULT 0,
		PRIMARY KEY (project_id, destination_id)
	)`); err != nil {
		return err
	}
	if _, err := db.Exec(`CREATE INDEX IF NOT EXISTS idx_project_destinations_destination ON project_destinations(destination_id)`); err != nil {
		return err
	}
	var legacy int
	if err := db.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('projects') WHERE name = 'destination_id'`).Scan(&legacy); err != nil {
		return err
	}
	if legacy == 0 {
		return nil
	}
	if _, err := db.Exec(`INSERT OR IGNORE INTO project_destinations (project_id, destination_id, position)
		SELECT p.id, p.destination_id, 0 FROM projects p
		JOIN destinations d ON d.id = p.destination_id
		WHERE p.destination_id IS NOT NULL AND p.destination_id != ''`); err != nil {
		return err
	}
	_, err := db.Exec(`ALTER TABLE projects DROP COLUMN destination_id`)
	return err
}

func addColumn(db *sql.DB, table, column, stmt string) error {
	var n int
	if err := db.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('`+table+`') WHERE name = ?`, column).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return nil
	}
	_, err := db.Exec(stmt)
	return err
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) BlobDir() string { return s.blobs }

func (s *Store) TmpDir() string { return filepath.Join(filepath.Dir(s.blobs), "tmp") }

func (s *Store) BlobPath(sum string) (string, error) {
	if len(sum) != 64 {
		return "", fmt.Errorf("invalid checksum")
	}
	for _, r := range sum {
		if (r < '0' || r > '9') && (r < 'a' || r > 'f') {
			return "", fmt.Errorf("invalid checksum")
		}
	}
	return filepath.Join(s.blobs, sum[:2], sum), nil
}

func Now() string { return time.Now().UTC().Format(time.RFC3339) }

func (s *Store) UserCount(ctx context.Context) (int, error) {
	var n int
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&n)
	return n, err
}

func (s *Store) CreateUser(ctx context.Context, email, name, passwordHash, role string) (User, error) {
	u := User{
		ID: id.New("usr_"), Email: strings.TrimSpace(email), Name: strings.TrimSpace(name),
		Role: role, CreatedAt: Now(), UpdatedAt: Now(),
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO users (id, email, name, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		u.ID, u.Email, u.Name, passwordHash, u.Role, u.CreatedAt, u.UpdatedAt)
	u.Password = ""
	return u, err
}

func (s *Store) CreateOwner(ctx context.Context, email, name, passwordHash string) (User, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return User{}, err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `UPDATE setup_guard SET id = 1 WHERE id = 1`); err != nil {
		return User{}, err
	}
	var n int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM users`).Scan(&n); err != nil {
		return User{}, err
	}
	if n > 0 {
		return User{}, ErrConflict
	}
	u := User{
		ID: id.New("usr_"), Email: strings.TrimSpace(email), Name: strings.TrimSpace(name),
		Role: "owner", CreatedAt: Now(), UpdatedAt: Now(),
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO users (id, email, name, password_hash, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		u.ID, u.Email, u.Name, passwordHash, u.Role, u.CreatedAt, u.UpdatedAt); err != nil {
		return User{}, err
	}
	if err := tx.Commit(); err != nil {
		return User{}, err
	}
	return u, nil
}

func (s *Store) scanUser(row interface{ Scan(dest ...any) error }) (User, error) {
	var u User
	err := row.Scan(&u.ID, &u.Email, &u.Name, &u.Password, &u.Role, &u.CreatedAt, &u.UpdatedAt)
	return u, err
}

func (s *Store) UserByEmail(ctx context.Context, email string) (User, error) {
	row := s.db.QueryRowContext(ctx, `SELECT id, email, name, password_hash, role, created_at, updated_at FROM users WHERE email = ?`, strings.TrimSpace(email))
	u, err := s.scanUser(row)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
}

func (s *Store) UserByID(ctx context.Context, userID string) (User, error) {
	row := s.db.QueryRowContext(ctx, `SELECT id, email, name, password_hash, role, created_at, updated_at FROM users WHERE id = ?`, userID)
	u, err := s.scanUser(row)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrNotFound
	}
	return u, err
}

func (s *Store) ListUsers(ctx context.Context) ([]User, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, email, name, password_hash, role, created_at, updated_at FROM users ORDER BY created_at ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []User
	for rows.Next() {
		u, err := s.scanUser(rows)
		if err != nil {
			return nil, err
		}
		u.Password = ""
		out = append(out, u)
	}
	return out, rows.Err()
}

func (s *Store) UpdatePassword(ctx context.Context, userID, passwordHash string) error {
	res, err := s.db.ExecContext(ctx, `UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`, passwordHash, Now(), userID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) DeleteUser(ctx context.Context, userID string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM users WHERE id = ?`, userID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) CreateSession(ctx context.Context, userID string, ttl time.Duration) (raw string, expires time.Time, err error) {
	raw, hash, _, err := id.Token("ses_")
	if err != nil {
		return "", time.Time{}, err
	}
	expires = time.Now().UTC().Add(ttl)
	_, err = s.db.ExecContext(ctx, `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)`,
		id.New("ses_"), userID, hash, expires.Format(time.RFC3339), Now())
	return raw, expires, err
}

func (s *Store) UserBySession(ctx context.Context, raw string) (User, error) {
	row := s.db.QueryRowContext(ctx, `
		SELECT u.id, u.email, u.name, u.password_hash, u.role, u.created_at, u.updated_at
		FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.token_hash = ? AND s.expires_at > ?`, id.HashToken(raw), Now())
	u, err := s.scanUser(row)
	if errors.Is(err, sql.ErrNoRows) {
		return User{}, ErrNotFound
	}
	u.Password = ""
	return u, err
}

func (s *Store) DeleteSession(ctx context.Context, raw string) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM sessions WHERE token_hash = ?`, id.HashToken(raw))
	return err
}

// DeleteOtherSessions drops every session for the user except the one presented
// as keepRaw. Password changes use this so a stolen cookie stops working.
func (s *Store) DeleteOtherSessions(ctx context.Context, userID, keepRaw string) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`, userID, id.HashToken(keepRaw))
	return err
}

func (s *Store) CreateProject(ctx context.Context, name, description string, retentionCount, retentionDays int, quota int64) (Project, error) {
	base := id.Slug(name)
	slug := id.UniqueSlug(base, func(candidate string) bool {
		var n int
		_ = s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM projects WHERE slug = ?`, candidate).Scan(&n)
		return n > 0
	})
	p := Project{
		ID: id.New("prj_"), Name: strings.TrimSpace(name), Slug: slug, Description: strings.TrimSpace(description),
		Status: "active", RetentionCount: retentionCount, RetentionDays: retentionDays, QuotaBytes: quota,
		CreatedAt: Now(), UpdatedAt: Now(),
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO projects (id, name, slug, description, status, retention_count, retention_days, quota_bytes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		p.ID, p.Name, p.Slug, p.Description, p.Status, p.RetentionCount, p.RetentionDays, p.QuotaBytes, p.CreatedAt, p.UpdatedAt)
	if err != nil {
		return Project{}, err
	}
	p.DestinationIDs = []string{}
	p.Destinations = []ProjectDestination{}
	return p, nil
}

const distinctUsageSQL = `SELECT COALESCE(SUM(size_bytes), 0) FROM (
  SELECT MAX(size_bytes) AS size_bytes FROM backups WHERE project_id = ? AND destination_only = 0 GROUP BY checksum_sha256
)`

func (s *Store) decorateProject(ctx context.Context, p *Project) error {
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM backups WHERE project_id = ?`, p.ID).Scan(&p.BackupCount); err != nil {
		return err
	}
	if err := s.db.QueryRowContext(ctx, distinctUsageSQL, p.ID).Scan(&p.UsedBytes); err != nil {
		return err
	}
	return s.attachProjectDestinations(ctx, p)
}

func (s *Store) attachProjectDestinations(ctx context.Context, p *Project) error {
	rows, err := s.db.QueryContext(ctx, `SELECT d.id, d.name, d.provider
		FROM project_destinations pd JOIN destinations d ON d.id = pd.destination_id
		WHERE pd.project_id = ? ORDER BY pd.position, d.name COLLATE NOCASE`, p.ID)
	if err != nil {
		return err
	}
	defer rows.Close()
	p.DestinationIDs = []string{}
	p.Destinations = []ProjectDestination{}
	for rows.Next() {
		var item ProjectDestination
		if err := rows.Scan(&item.ID, &item.Name, &item.Provider); err != nil {
			return err
		}
		p.Destinations = append(p.Destinations, item)
		p.DestinationIDs = append(p.DestinationIDs, item.ID)
	}
	return rows.Err()
}

// ProjectDestinations returns the selected destinations with their stored secrets.
func (s *Store) ProjectDestinations(ctx context.Context, projectID string) ([]Destination, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT destination_id FROM project_destinations WHERE project_id = ? ORDER BY position, destination_id`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var destinationID string
		if err := rows.Scan(&destinationID); err != nil {
			return nil, err
		}
		ids = append(ids, destinationID)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := make([]Destination, 0, len(ids))
	for _, destinationID := range ids {
		dest, err := s.GetDestination(ctx, destinationID)
		if errors.Is(err, ErrNotFound) {
			continue
		}
		if err != nil {
			return nil, err
		}
		out = append(out, dest)
	}
	return out, nil
}

// DestinationOnlyDefault reports whether new projects should skip the local copy.
func (s *Store) DestinationOnlyDefault(ctx context.Context) (bool, error) {
	value, err := s.GetSetting(ctx, SettingDestinationOnlyDefault, "0")
	if err != nil {
		return false, err
	}
	return value == "1", nil
}

func (s *Store) ListProjects(ctx context.Context) ([]Project, error) {
	rows, err := s.db.QueryContext(ctx, projectSelect+` ORDER BY p.name COLLATE NOCASE`)
	if err != nil {
		return nil, err
	}
	var out []Project
	for rows.Next() {
		p, err := scanProject(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, p)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	for i := range out {
		if err := s.decorateProject(ctx, &out[i]); err != nil {
			return nil, err
		}
	}
	return out, nil
}

const projectSelect = `SELECT p.id, p.name, p.slug, p.description, p.status, p.retention_count, p.retention_days, p.quota_bytes, p.destination_only, p.created_at, p.updated_at FROM projects p`

func scanProject(row interface{ Scan(dest ...any) error }) (Project, error) {
	var p Project
	var only int
	err := row.Scan(&p.ID, &p.Name, &p.Slug, &p.Description, &p.Status, &p.RetentionCount, &p.RetentionDays, &p.QuotaBytes, &only, &p.CreatedAt, &p.UpdatedAt)
	p.DestinationOnly = only != 0
	return p, err
}

func (s *Store) GetProject(ctx context.Context, projectID string) (Project, error) {
	p, err := scanProject(s.db.QueryRowContext(ctx, projectSelect+` WHERE p.id = ?`, projectID))
	if errors.Is(err, sql.ErrNoRows) {
		return Project{}, ErrNotFound
	}
	if err != nil {
		return Project{}, err
	}
	if err := s.decorateProject(ctx, &p); err != nil {
		return Project{}, err
	}
	return p, nil
}

func (s *Store) UpdateProject(ctx context.Context, p Project) (Project, error) {
	p.UpdatedAt = Now()
	only := 0
	if p.DestinationOnly {
		only = 1
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Project{}, err
	}
	defer tx.Rollback()
	res, err := tx.ExecContext(ctx, `UPDATE projects SET name = ?, description = ?, status = ?, retention_count = ?, retention_days = ?, quota_bytes = ?, destination_only = ?, updated_at = ? WHERE id = ?`,
		strings.TrimSpace(p.Name), strings.TrimSpace(p.Description), p.Status, p.RetentionCount, p.RetentionDays, p.QuotaBytes, only, p.UpdatedAt, p.ID)
	if err != nil {
		return Project{}, err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return Project{}, ErrNotFound
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM project_destinations WHERE project_id = ?`, p.ID); err != nil {
		return Project{}, err
	}
	seen := map[string]struct{}{}
	position := 0
	for _, destinationID := range p.DestinationIDs {
		destinationID = strings.TrimSpace(destinationID)
		if destinationID == "" {
			continue
		}
		if _, ok := seen[destinationID]; ok {
			continue
		}
		seen[destinationID] = struct{}{}
		if _, err := tx.ExecContext(ctx, `INSERT INTO project_destinations (project_id, destination_id, position) VALUES (?, ?, ?)`, p.ID, destinationID, position); err != nil {
			return Project{}, err
		}
		position++
	}
	if err := tx.Commit(); err != nil {
		return Project{}, err
	}
	return s.GetProject(ctx, p.ID)
}

func (s *Store) DeleteProject(ctx context.Context, projectID string) error {
	sums, err := s.checksums(ctx, projectID)
	if err != nil {
		return err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	pairs, err := remotePairs(ctx, tx, `SELECT DISTINCT r.destination_id, r.object_key FROM replicas r JOIN backups b ON b.id = r.backup_id WHERE b.project_id = ? AND r.status = 'synced'`, projectID)
	if err != nil {
		return err
	}
	res, err := tx.ExecContext(ctx, `DELETE FROM projects WHERE id = ?`, projectID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	if err := queueIfUnreferenced(ctx, tx, pairs); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	for sum := range sums {
		_ = s.releaseBlob(ctx, sum)
	}
	return nil
}

func (s *Store) checksums(ctx context.Context, projectID string) (map[string]struct{}, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT DISTINCT checksum_sha256 FROM backups WHERE project_id = ?`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]struct{}{}
	for rows.Next() {
		var sum string
		if err := rows.Scan(&sum); err != nil {
			return nil, err
		}
		out[sum] = struct{}{}
	}
	return out, rows.Err()
}

func (s *Store) CreateAPIKey(ctx context.Context, projectID, name, scopes string) (APIKey, error) {
	raw, hash, prefix, err := id.Token("hb_")
	if err != nil {
		return APIKey{}, err
	}
	k := APIKey{
		ID: id.New("key_"), ProjectID: projectID, Name: strings.TrimSpace(name), Prefix: prefix,
		Scopes: scopes, CreatedAt: Now(), Token: raw,
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO api_keys (id, project_id, name, prefix, key_hash, scopes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		k.ID, k.ProjectID, k.Name, k.Prefix, hash, k.Scopes, k.CreatedAt)
	return k, err
}

func (s *Store) ListAPIKeys(ctx context.Context, projectID string) ([]APIKey, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, project_id, name, prefix, scopes, last_used_at, created_at FROM api_keys WHERE project_id = ? ORDER BY created_at DESC`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []APIKey
	for rows.Next() {
		var k APIKey
		var last sql.NullString
		if err := rows.Scan(&k.ID, &k.ProjectID, &k.Name, &k.Prefix, &k.Scopes, &last, &k.CreatedAt); err != nil {
			return nil, err
		}
		if last.Valid {
			k.LastUsedAt = &last.String
		}
		out = append(out, k)
	}
	return out, rows.Err()
}

func (s *Store) DeleteAPIKey(ctx context.Context, projectID, keyID string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM api_keys WHERE id = ? AND project_id = ?`, keyID, projectID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) APIKeyByToken(ctx context.Context, raw string) (APIKey, error) {
	var k APIKey
	var last sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT id, project_id, name, prefix, key_hash, scopes, last_used_at, created_at FROM api_keys WHERE key_hash = ?`, id.HashToken(raw)).
		Scan(&k.ID, &k.ProjectID, &k.Name, &k.Prefix, &k.Hash, &k.Scopes, &last, &k.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return APIKey{}, ErrNotFound
	}
	if last.Valid {
		k.LastUsedAt = &last.String
	}
	return k, err
}

func (s *Store) TouchAPIKey(ctx context.Context, keyID string) {
	_, _ = s.db.ExecContext(ctx, `UPDATE api_keys SET last_used_at = ? WHERE id = ?`, Now(), keyID)
}

func (s *Store) Usage(ctx context.Context, projectID string) (int64, error) {
	var n int64
	err := s.db.QueryRowContext(ctx, distinctUsageSQL, projectID).Scan(&n)
	return n, err
}

func (s *Store) CreateBackup(ctx context.Context, b Backup) (Backup, error) {
	// Immediate lock so two uploads cannot both pass the quota check.
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{Isolation: sql.LevelSerializable})
	if err != nil {
		return Backup{}, err
	}
	defer tx.Rollback()

	now := Now()
	res, err := tx.ExecContext(ctx, `UPDATE projects SET updated_at = ? WHERE id = ?`, now, b.ProjectID)
	if err != nil {
		return Backup{}, err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return Backup{}, ErrNotFound
	}
	var status string
	var quota int64
	if err := tx.QueryRowContext(ctx, `SELECT status, quota_bytes FROM projects WHERE id = ?`, b.ProjectID).Scan(&status, &quota); err != nil {
		return Backup{}, err
	}
	if status != "active" {
		return Backup{}, ErrPaused
	}
	if quota > 0 {
		var used, existing int64
		if err := tx.QueryRowContext(ctx, distinctUsageSQL, b.ProjectID).Scan(&used); err != nil {
			return Backup{}, err
		}
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM backups WHERE project_id = ? AND checksum_sha256 = ? AND destination_only = 0`, b.ProjectID, b.Checksum).Scan(&existing); err != nil {
			return Backup{}, err
		}
		extra := b.SizeBytes
		if existing > 0 {
			extra = 0
		}
		if b.DestinationOnly {
			extra = 0
		}
		if extra > 0 && (used > quota || extra > quota-used) {
			return Backup{}, ErrQuota
		}
	}
	b.ID = id.New("bak_")
	b.CreatedAt = now
	if b.RunStatus == "" {
		b.RunStatus = "success"
	}
	only := 0
	if b.DestinationOnly {
		only = 1
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO backups (id, project_id, name, filename, kind, source, note, tags, size_bytes, checksum_sha256, content_type, destination_only, run_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		b.ID, b.ProjectID, b.Name, b.Filename, b.Kind, b.Source, b.Note, b.Tags, b.SizeBytes, b.Checksum, b.ContentType, only, b.RunStatus, b.CreatedAt); err != nil {
		return Backup{}, err
	}
	if err := tx.Commit(); err != nil {
		return Backup{}, err
	}
	return b, nil
}

func (s *Store) ReleaseUnused(ctx context.Context, sum string) {
	_ = s.releaseBlob(ctx, sum)
}

func (s *Store) ListBackups(ctx context.Context, f BackupFilter) ([]Backup, int, error) {
	if f.Limit <= 0 || f.Limit > 200 {
		f.Limit = 50
	}
	if f.Offset < 0 {
		f.Offset = 0
	}
	q := strings.TrimSpace(f.Query)
	kind := strings.TrimSpace(f.Kind)
	like := "%" + escapeLike(q) + "%"
	where := `WHERE (? = '' OR b.project_id = ?) AND (? = '' OR b.kind = ?) AND (? = '' OR b.name LIKE ? ESCAPE '\' OR b.filename LIKE ? ESCAPE '\' OR b.source LIKE ? ESCAPE '\' OR b.tags LIKE ? ESCAPE '\' OR b.checksum_sha256 LIKE ? ESCAPE '\')`
	args := []any{f.ProjectID, f.ProjectID, kind, kind, q, like, like, like, like, like}
	var total int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM backups b `+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.db.QueryContext(ctx, `SELECT `+backupCols+`
		FROM backups b JOIN projects p ON p.id = b.project_id `+where+` ORDER BY b.created_at DESC, b.rowid DESC LIMIT ? OFFSET ?`, append(args, f.Limit, f.Offset)...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var out []Backup
	for rows.Next() {
		b, err := scanBackup(rows)
		if err != nil {
			return nil, 0, err
		}
		out = append(out, b)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	if err := s.attachCopies(ctx, out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

const backupCols = `b.id, b.project_id, p.name, b.name, b.filename, b.kind, b.source, b.note, b.tags, b.size_bytes, b.checksum_sha256, b.content_type, b.destination_only, b.run_status, b.created_at`

func scanBackup(row interface{ Scan(dest ...any) error }) (Backup, error) {
	var b Backup
	var only int
	err := row.Scan(&b.ID, &b.ProjectID, &b.ProjectName, &b.Name, &b.Filename, &b.Kind, &b.Source, &b.Note, &b.Tags, &b.SizeBytes, &b.Checksum, &b.ContentType, &only, &b.RunStatus, &b.CreatedAt)
	b.DestinationOnly = only != 0
	return b, err
}

func (s *Store) GetBackup(ctx context.Context, backupID string) (Backup, error) {
	row := s.db.QueryRowContext(ctx, `SELECT `+backupCols+`
		FROM backups b JOIN projects p ON p.id = b.project_id WHERE b.id = ?`, backupID)
	b, err := scanBackup(row)
	if errors.Is(err, sql.ErrNoRows) {
		return Backup{}, ErrNotFound
	}
	if err != nil {
		return Backup{}, err
	}
	one := []Backup{b}
	if err := s.attachCopies(ctx, one); err != nil {
		return Backup{}, err
	}
	return one[0], nil
}

func (s *Store) DeleteBackup(ctx context.Context, backupID string) (Backup, error) {
	b, err := s.GetBackup(ctx, backupID)
	if err != nil {
		return Backup{}, err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Backup{}, err
	}
	defer tx.Rollback()
	pairs, err := remotePairs(ctx, tx, `SELECT destination_id, object_key FROM replicas WHERE backup_id = ? AND status = 'synced'`, backupID)
	if err != nil {
		return Backup{}, err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM backups WHERE id = ?`, backupID); err != nil {
		return Backup{}, err
	}
	if err := queueIfUnreferenced(ctx, tx, pairs); err != nil {
		return Backup{}, err
	}
	if err := tx.Commit(); err != nil {
		return Backup{}, err
	}
	_ = s.releaseBlob(ctx, b.Checksum)
	return b, nil
}

func (s *Store) SetBackupRunStatus(ctx context.Context, backupID, status string) error {
	res, err := s.db.ExecContext(ctx, `UPDATE backups SET run_status = ? WHERE id = ?`, status, backupID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) releaseBlob(ctx context.Context, sum string) error {
	var n int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM backups WHERE checksum_sha256 = ? AND destination_only = 0`, sum).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return nil
	}
	path, err := s.BlobPath(sum)
	if err != nil {
		return err
	}
	if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	_ = os.Remove(filepath.Dir(path))
	return nil
}

func (s *Store) EnforceRetention(ctx context.Context, projectID string) ([]Backup, error) {
	p, err := s.GetProject(ctx, projectID)
	if err != nil {
		return nil, err
	}
	var doomed []string
	if p.RetentionDays > 0 {
		cutoff := time.Now().UTC().Add(-time.Duration(p.RetentionDays) * 24 * time.Hour).Format(time.RFC3339)
		rows, err := s.db.QueryContext(ctx, `SELECT id FROM backups WHERE project_id = ? AND created_at < ?`, projectID, cutoff)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var bid string
			if err := rows.Scan(&bid); err != nil {
				rows.Close()
				return nil, err
			}
			doomed = append(doomed, bid)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, err
		}
		rows.Close()
	}
	if p.RetentionCount > 0 {
		rows, err := s.db.QueryContext(ctx, `SELECT id FROM backups WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET ?`, projectID, p.RetentionCount)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var bid string
			if err := rows.Scan(&bid); err != nil {
				rows.Close()
				return nil, err
			}
			doomed = append(doomed, bid)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, err
		}
		rows.Close()
	}
	seen := map[string]struct{}{}
	var removed []Backup
	for _, bid := range doomed {
		if _, ok := seen[bid]; ok {
			continue
		}
		seen[bid] = struct{}{}
		b, err := s.DeleteBackup(ctx, bid)
		if err != nil {
			if errors.Is(err, ErrNotFound) {
				continue
			}
			return removed, err
		}
		removed = append(removed, b)
	}
	return removed, nil
}

func (s *Store) EnforceAllRetention(ctx context.Context) error {
	rows, err := s.db.QueryContext(ctx, `SELECT id FROM projects`)
	if err != nil {
		return err
	}
	defer rows.Close()
	var ids []string
	for rows.Next() {
		var pid string
		if err := rows.Scan(&pid); err != nil {
			return err
		}
		ids = append(ids, pid)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, pid := range ids {
		if _, err := s.EnforceRetention(ctx, pid); err != nil {
			return err
		}
	}
	return s.PruneAudit(ctx, 10000)
}

func (s *Store) PruneAudit(ctx context.Context, keep int) error {
	if keep < 1 {
		keep = 1
	}
	_, err := s.db.ExecContext(ctx, `DELETE FROM audit_logs WHERE id NOT IN (
		SELECT id FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT ?
	)`, keep)
	return err
}

func (s *Store) GCOrphanBlobs(ctx context.Context) error {
	return filepath.WalkDir(s.blobs, func(path string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		sum := d.Name()
		var n int
		if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM backups WHERE checksum_sha256 = ? AND destination_only = 0`, sum).Scan(&n); err != nil {
			return err
		}
		if n == 0 {
			_ = os.Remove(path)
		}
		return nil
	})
}

func (s *Store) CreateWebhook(ctx context.Context, projectID, url, events string) (Webhook, error) {
	secret, err := id.Secret()
	if err != nil {
		return Webhook{}, err
	}
	sealed, err := s.box.Seal(secret)
	if err != nil {
		return Webhook{}, err
	}
	w := Webhook{ID: id.New("wh_"), ProjectID: projectID, URL: strings.TrimSpace(url), Secret: secret, Events: events, CreatedAt: Now()}
	_, err = s.db.ExecContext(ctx, `INSERT INTO webhooks (id, project_id, url, secret, events, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
		w.ID, w.ProjectID, w.URL, sealed, w.Events, w.CreatedAt)
	return w, err
}

func (s *Store) ListWebhooks(ctx context.Context, projectID string) ([]Webhook, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, project_id, url, secret, events, created_at FROM webhooks WHERE project_id = ? ORDER BY created_at DESC`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Webhook
	for rows.Next() {
		var w Webhook
		if err := rows.Scan(&w.ID, &w.ProjectID, &w.URL, &w.Secret, &w.Events, &w.CreatedAt); err != nil {
			return nil, err
		}
		plain, err := s.box.Open(w.Secret)
		if err != nil {
			return nil, err
		}
		w.Secret = plain
		out = append(out, w)
	}
	return out, rows.Err()
}

func (s *Store) DeleteWebhook(ctx context.Context, projectID, webhookID string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM webhooks WHERE id = ? AND project_id = ?`, webhookID, projectID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) CreateSchedule(ctx context.Context, projectID, name string, hours int) (Schedule, error) {
	sc := Schedule{ID: id.New("sch_"), ProjectID: projectID, Name: strings.TrimSpace(name), IntervalHours: hours, CreatedAt: Now()}
	_, err := s.db.ExecContext(ctx, `INSERT INTO schedules (id, project_id, name, interval_hours, created_at) VALUES (?, ?, ?, ?, ?)`,
		sc.ID, sc.ProjectID, sc.Name, sc.IntervalHours, sc.CreatedAt)
	if err != nil {
		return Schedule{}, err
	}
	return s.decorateSchedule(ctx, sc), nil
}

func (s *Store) decorateSchedule(ctx context.Context, sc Schedule) Schedule {
	var last sql.NullString
	_ = s.db.QueryRowContext(ctx, `SELECT MAX(created_at) FROM backups WHERE project_id = ?`, sc.ProjectID).Scan(&last)
	anchor := sc.CreatedAt
	if last.Valid && last.String != "" {
		sc.LastBackupAt = last.String
		anchor = last.String
	}
	if t, err := time.Parse(time.RFC3339, anchor); err == nil {
		sc.Overdue = time.Since(t) > time.Duration(sc.IntervalHours)*time.Hour
	}
	return sc
}

func (s *Store) ListSchedules(ctx context.Context, projectID string) ([]Schedule, error) {
	q := `SELECT id, project_id, name, interval_hours, created_at FROM schedules`
	args := []any{}
	if projectID != "" {
		q += ` WHERE project_id = ?`
		args = append(args, projectID)
	}
	q += ` ORDER BY created_at DESC`
	rows, err := s.db.QueryContext(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	var out []Schedule
	for rows.Next() {
		var sc Schedule
		if err := rows.Scan(&sc.ID, &sc.ProjectID, &sc.Name, &sc.IntervalHours, &sc.CreatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, sc)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i] = s.decorateSchedule(ctx, out[i])
	}
	return out, nil
}

func (s *Store) DeleteSchedule(ctx context.Context, projectID, scheduleID string) error {
	res, err := s.db.ExecContext(ctx, `DELETE FROM schedules WHERE id = ? AND project_id = ?`, scheduleID, projectID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) AddAudit(ctx context.Context, actor, action, target, meta string) {
	_, _ = s.db.ExecContext(ctx, `INSERT INTO audit_logs (id, actor, action, target, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
		id.New("aud_"), actor, action, target, meta, Now())
}

func (s *Store) ListAudit(ctx context.Context, query string, limit, offset int) ([]Audit, int, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}
	q := strings.TrimSpace(query)
	like := "%" + escapeLike(q) + "%"
	where := `WHERE (? = '' OR action LIKE ? ESCAPE '\' OR actor LIKE ? ESCAPE '\' OR target LIKE ? ESCAPE '\' OR meta LIKE ? ESCAPE '\')`
	args := []any{q, like, like, like, like}
	var total int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM audit_logs `+where, args...).Scan(&total); err != nil {
		return nil, 0, err
	}
	rows, err := s.db.QueryContext(ctx, `SELECT id, actor, action, target, meta, created_at FROM audit_logs `+where+` ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, append(args, limit, offset)...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var out []Audit
	for rows.Next() {
		var a Audit
		if err := rows.Scan(&a.ID, &a.Actor, &a.Action, &a.Target, &a.Meta, &a.CreatedAt); err != nil {
			return nil, 0, err
		}
		out = append(out, a)
	}
	return out, total, rows.Err()
}

func (s *Store) GetSetting(ctx context.Context, key, fallback string) (string, error) {
	var v string
	err := s.db.QueryRowContext(ctx, `SELECT value FROM settings WHERE key = ?`, key).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return fallback, nil
	}
	return v, err
}

func (s *Store) SetSetting(ctx context.Context, key, value string) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value)
	return err
}

func (s *Store) Stats(ctx context.Context) (Stats, error) {
	var st Stats
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM projects`).Scan(&st.Projects); err != nil {
		return st, err
	}
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM backups`).Scan(&st.Backups); err != nil {
		return st, err
	}
	if err := s.db.QueryRowContext(ctx, `SELECT COALESCE(SUM(size_bytes), 0) FROM (SELECT MAX(size_bytes) AS size_bytes FROM backups WHERE destination_only = 0 GROUP BY checksum_sha256)`).Scan(&st.StorageBytes); err != nil {
		return st, err
	}
	since := time.Now().UTC().Add(-24 * time.Hour).Format(time.RFC3339)
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM backups WHERE created_at >= ?`, since).Scan(&st.BackupsLast24h); err != nil {
		return st, err
	}
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM replicas WHERE status = 'failed'`).Scan(&st.FailedCopies); err != nil {
		return st, err
	}
	schedules, err := s.ListSchedules(ctx, "")
	if err != nil {
		return st, err
	}
	for _, sc := range schedules {
		if sc.Overdue {
			st.OverdueSchedules++
		}
	}
	recent, _, err := s.ListBackups(ctx, BackupFilter{Limit: 5})
	if err != nil {
		return st, err
	}
	st.RecentBackups = recent
	activity, _, err := s.ListAudit(ctx, "", 5, 0)
	if err != nil {
		return st, err
	}
	st.RecentActivity = activity
	if st.RecentBackups == nil {
		st.RecentBackups = []Backup{}
	}
	if st.RecentActivity == nil {
		st.RecentActivity = []Audit{}
	}
	return st, nil
}

func (s *Store) LatestBackupAt(ctx context.Context, projectID string) (string, error) {
	var last sql.NullString
	err := s.db.QueryRowContext(ctx, `SELECT MAX(created_at) FROM backups WHERE project_id = ?`, projectID).Scan(&last)
	if err != nil || !last.Valid {
		return "", err
	}
	return last.String, nil
}

func escapeLike(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, `%`, `\%`)
	s = strings.ReplaceAll(s, `_`, `\_`)
	return s
}

type queryer interface {
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
	QueryContext(ctx context.Context, query string, args ...any) (*sql.Rows, error)
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func remotePairs(ctx context.Context, q queryer, query string, args ...any) ([][2]string, error) {
	rows, err := q.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out [][2]string
	for rows.Next() {
		var pair [2]string
		if err := rows.Scan(&pair[0], &pair[1]); err != nil {
			return nil, err
		}
		out = append(out, pair)
	}
	return out, rows.Err()
}

func queueIfUnreferenced(ctx context.Context, q queryer, pairs [][2]string) error {
	now := Now()
	seen := map[[2]string]struct{}{}
	for _, pair := range pairs {
		if _, ok := seen[pair]; ok {
			continue
		}
		seen[pair] = struct{}{}
		var n int
		if err := q.QueryRowContext(ctx, `SELECT COUNT(*) FROM replicas r
			JOIN destinations d ON d.id = r.destination_id
			JOIN destinations target ON target.id = ?
			WHERE r.status = 'synced' AND r.object_key = ?
			AND d.provider = target.provider
			AND COALESCE(NULLIF(d.account_id, ''), d.access_key_id) = COALESCE(NULLIF(target.account_id, ''), target.access_key_id)
			AND d.bucket = target.bucket`, pair[0], pair[1]).Scan(&n); err != nil {
			return err
		}
		if n > 0 {
			continue
		}
		if _, err := q.ExecContext(ctx, `INSERT OR IGNORE INTO remote_deletes (destination_id, object_key, created_at) VALUES (?, ?, ?)`, pair[0], pair[1], now); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) attachCopies(ctx context.Context, items []Backup) error {
	if len(items) == 0 {
		return nil
	}
	args := make([]any, len(items))
	marks := make([]string, len(items))
	for i := range items {
		args[i] = items[i].ID
		marks[i] = "?"
		items[i].Copies = nil
	}
	rows, err := s.db.QueryContext(ctx, `SELECT r.backup_id, r.destination_id, d.name, d.provider, r.status, r.error, r.size_bytes, r.object_key
		FROM replicas r JOIN destinations d ON d.id = r.destination_id
		WHERE r.backup_id IN (`+strings.Join(marks, ",")+`)
		ORDER BY d.name COLLATE NOCASE`, args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	byID := map[string]int{}
	for i := range items {
		byID[items[i].ID] = i
	}
	for rows.Next() {
		var backupID string
		var copy BackupCopy
		if err := rows.Scan(&backupID, &copy.DestinationID, &copy.Name, &copy.Provider, &copy.Status, &copy.Error, &copy.SizeBytes, &copy.RemotePath); err != nil {
			return err
		}
		if i, ok := byID[backupID]; ok {
			items[i].Copies = append(items[i].Copies, copy)
		}
	}
	return rows.Err()
}

func (s *Store) CreateDestination(ctx context.Context, d Destination) (Destination, error) {
	d.ID = id.New("dst_")
	d.CreatedAt = Now()
	d.UpdatedAt = d.CreatedAt
	over := 0
	if d.AllowOverFree {
		over = 1
	}
	sealed, err := s.box.Seal(d.Secret)
	if err != nil {
		return Destination{}, err
	}
	_, err = s.db.ExecContext(ctx, `INSERT INTO destinations (id, name, provider, account_id, access_key_id, secret_access_key, bucket, jurisdiction, region, endpoint, allow_over_free, key_prefix, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		d.ID, d.Name, d.Provider, d.AccountID, d.AccessKeyID, sealed, d.Bucket, d.Jurisdiction, d.Region, d.Endpoint, over, d.KeyPrefix, d.CreatedAt, d.UpdatedAt)
	if err != nil {
		return Destination{}, err
	}
	d.Secret = ""
	return s.GetDestination(ctx, d.ID)
}

// UpdateDestination replaces the saved fields. Secret must already be the plaintext to seal.
func (s *Store) UpdateDestination(ctx context.Context, d Destination) (Destination, error) {
	d.UpdatedAt = Now()
	over := 0
	if d.AllowOverFree {
		over = 1
	}
	sealed, err := s.box.Seal(d.Secret)
	if err != nil {
		return Destination{}, err
	}
	res, err := s.db.ExecContext(ctx, `UPDATE destinations SET name = ?, account_id = ?, access_key_id = ?, secret_access_key = ?, bucket = ?, jurisdiction = ?, region = ?, endpoint = ?, allow_over_free = ?, key_prefix = ?, updated_at = ? WHERE id = ?`,
		d.Name, d.AccountID, d.AccessKeyID, sealed, d.Bucket, d.Jurisdiction, d.Region, d.Endpoint, over, d.KeyPrefix, d.UpdatedAt, d.ID)
	if err != nil {
		return Destination{}, err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return Destination{}, ErrNotFound
	}
	return s.GetDestination(ctx, d.ID)
}

// UpdateDestinationSecret replaces the sealed credential for one destination.
func (s *Store) UpdateDestinationSecret(ctx context.Context, destinationID, secret string) error {
	sealed, err := s.box.Seal(secret)
	if err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx, `UPDATE destinations SET secret_access_key = ?, updated_at = ? WHERE id = ?`, sealed, Now(), destinationID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) ListDestinations(ctx context.Context) ([]Destination, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, name, provider, account_id, access_key_id, bucket, jurisdiction, region, endpoint, allow_over_free, key_prefix, created_at, updated_at FROM destinations ORDER BY name COLLATE NOCASE`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Destination
	for rows.Next() {
		d, err := scanDestination(rows, false)
		if err != nil {
			return nil, err
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for i := range out {
		used, err := s.DestinationUsage(ctx, out[i].ID)
		if err != nil {
			return nil, err
		}
		out[i].UsedBytes = used
	}
	return out, nil
}

func scanDestination(row interface{ Scan(dest ...any) error }, withSecret bool) (Destination, error) {
	var d Destination
	var over int
	var err error
	if withSecret {
		err = row.Scan(&d.ID, &d.Name, &d.Provider, &d.AccountID, &d.AccessKeyID, &d.Secret, &d.Bucket, &d.Jurisdiction, &d.Region, &d.Endpoint, &over, &d.KeyPrefix, &d.CreatedAt, &d.UpdatedAt)
	} else {
		err = row.Scan(&d.ID, &d.Name, &d.Provider, &d.AccountID, &d.AccessKeyID, &d.Bucket, &d.Jurisdiction, &d.Region, &d.Endpoint, &over, &d.KeyPrefix, &d.CreatedAt, &d.UpdatedAt)
	}
	d.AllowOverFree = over != 0
	return d, err
}

func (s *Store) GetDestination(ctx context.Context, destinationID string) (Destination, error) {
	d, err := scanDestination(s.db.QueryRowContext(ctx, `SELECT id, name, provider, account_id, access_key_id, secret_access_key, bucket, jurisdiction, region, endpoint, allow_over_free, key_prefix, created_at, updated_at FROM destinations WHERE id = ?`, destinationID), true)
	if errors.Is(err, sql.ErrNoRows) {
		return Destination{}, ErrNotFound
	}
	if err != nil {
		return Destination{}, err
	}
	plain, err := s.box.Open(d.Secret)
	if err != nil {
		return Destination{}, err
	}
	d.Secret = plain
	d.UsedBytes, err = s.DestinationUsage(ctx, d.ID)
	return d, err
}

// QueueDestinationDeletes records remote objects that should be removed when
// this destination goes away. Objects still stored by another destination in
// the same bucket are left in place. The destination row stays until the
// caller finishes those deletes.
func (s *Store) QueueDestinationDeletes(ctx context.Context, destinationID string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var exists int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM destinations WHERE id = ?`, destinationID).Scan(&exists); err != nil {
		return err
	}
	if exists == 0 {
		return ErrNotFound
	}
	var only int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM projects p
		WHERE p.destination_only = 1
		AND EXISTS (SELECT 1 FROM project_destinations pd WHERE pd.project_id = p.id AND pd.destination_id = ?)
		AND (SELECT COUNT(*) FROM project_destinations pd WHERE pd.project_id = p.id) = 1`, destinationID).Scan(&only); err != nil {
		return err
	}
	if only > 0 {
		return ErrLastDestination
	}
	rows, err := tx.QueryContext(ctx, `SELECT DISTINCT r.object_key
		FROM replicas r
		WHERE r.destination_id = ? AND r.status = 'synced'
		AND NOT EXISTS (
			SELECT 1 FROM replicas other
			JOIN destinations d ON d.id = other.destination_id
			JOIN destinations target ON target.id = ?
			WHERE other.status = 'synced'
			AND other.object_key = r.object_key
			AND other.destination_id != r.destination_id
			AND d.provider = target.provider
			AND COALESCE(NULLIF(d.account_id, ''), d.access_key_id) = COALESCE(NULLIF(target.account_id, ''), target.access_key_id)
			AND d.bucket = target.bucket
		)`, destinationID, destinationID)
	if err != nil {
		return err
	}
	defer rows.Close()
	now := Now()
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO remote_deletes (destination_id, object_key, created_at) VALUES (?, ?, ?)`, destinationID, key, now); err != nil {
			return err
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) CountRemoteDeletes(ctx context.Context, destinationID string) (int, error) {
	var n int
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM remote_deletes WHERE destination_id = ?`, destinationID).Scan(&n)
	return n, err
}

func (s *Store) DeleteDestination(ctx context.Context, destinationID string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var only int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM projects p
		WHERE p.destination_only = 1
		AND EXISTS (SELECT 1 FROM project_destinations pd WHERE pd.project_id = p.id AND pd.destination_id = ?)
		AND (SELECT COUNT(*) FROM project_destinations pd WHERE pd.project_id = p.id) = 1`, destinationID).Scan(&only); err != nil {
		return err
	}
	if only > 0 {
		return ErrLastDestination
	}
	res, err := tx.ExecContext(ctx, `DELETE FROM destinations WHERE id = ?`, destinationID)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return tx.Commit()
}

func (s *Store) DestinationUsage(ctx context.Context, destinationID string) (int64, error) {
	var n int64
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE(SUM(size_bytes), 0) FROM (
		SELECT MAX(size_bytes) AS size_bytes FROM replicas WHERE destination_id = ? AND status = 'synced' GROUP BY object_key
	)`, destinationID).Scan(&n)
	return n, err
}

// AccountUsage is the Standard storage Harbor has stored for one Cloudflare account.
// The free 10 GB allowance is per account, so every bucket on that account counts.
func (s *Store) AccountUsage(ctx context.Context, provider, accountID string) (int64, error) {
	var n int64
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE(SUM(size_bytes), 0) FROM (
		SELECT MAX(r.size_bytes) AS size_bytes
		FROM replicas r JOIN destinations d ON d.id = r.destination_id
		WHERE d.provider = ? AND COALESCE(NULLIF(d.account_id, ''), d.access_key_id) = ? AND r.status = 'synced'
		GROUP BY d.bucket, r.object_key
	)`, provider, accountID).Scan(&n)
	return n, err
}

// RemoteObjectStored reports whether this exact bucket and key are already in R2.
func (s *Store) RemoteObjectStored(ctx context.Context, d Destination, objectKey string) (bool, error) {
	var n int
	scope := d.AccountID
	if scope == "" {
		scope = d.AccessKeyID
	}
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM replicas r
		JOIN destinations d ON d.id = r.destination_id
		WHERE r.status = 'synced' AND r.object_key = ?
		AND d.provider = ? AND COALESCE(NULLIF(d.account_id, ''), d.access_key_id) = ? AND d.bucket = ?`,
		objectKey, d.Provider, scope, d.Bucket).Scan(&n)
	return n > 0, err
}

func (s *Store) ObjectSynced(ctx context.Context, destinationID, objectKey string) (bool, error) {
	var n int
	err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM replicas WHERE destination_id = ? AND object_key = ? AND status = 'synced'`, destinationID, objectKey).Scan(&n)
	return n > 0, err
}

func (s *Store) GetReplica(ctx context.Context, backupID, destinationID string) (Replica, error) {
	var r Replica
	err := s.db.QueryRowContext(ctx, `SELECT backup_id, destination_id, object_key, status, error, size_bytes FROM replicas WHERE backup_id = ? AND destination_id = ?`, backupID, destinationID).
		Scan(&r.BackupID, &r.DestinationID, &r.ObjectKey, &r.Status, &r.Error, &r.SizeBytes)
	if errors.Is(err, sql.ErrNoRows) {
		return Replica{}, ErrNotFound
	}
	return r, err
}

func (s *Store) UpsertReplica(ctx context.Context, backupID string, r Replica) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO replicas (id, backup_id, destination_id, object_key, status, error, size_bytes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(backup_id, destination_id) DO UPDATE SET object_key = excluded.object_key, status = excluded.status, error = excluded.error, size_bytes = excluded.size_bytes, updated_at = excluded.updated_at`,
		id.New("rpl_"), backupID, r.DestinationID, r.ObjectKey, r.Status, r.Error, r.SizeBytes, Now())
	return err
}

func (s *Store) ListProjectBackups(ctx context.Context, projectID string) ([]Backup, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT `+backupCols+`
		FROM backups b JOIN projects p ON p.id = b.project_id WHERE b.project_id = ? ORDER BY b.created_at ASC, b.rowid ASC`, projectID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Backup
	for rows.Next() {
		b, err := scanBackup(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (s *Store) ListRemoteDeletes(ctx context.Context) ([]RemoteDelete, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT destination_id, object_key FROM remote_deletes ORDER BY created_at`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []RemoteDelete
	for rows.Next() {
		var item RemoteDelete
		if err := rows.Scan(&item.DestinationID, &item.ObjectKey); err != nil {
			return nil, err
		}
		out = append(out, item)
	}
	return out, rows.Err()
}

func (s *Store) FinishRemoteDelete(ctx context.Context, destinationID, objectKey string) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM remote_deletes WHERE destination_id = ? AND object_key = ?`, destinationID, objectKey)
	return err
}
