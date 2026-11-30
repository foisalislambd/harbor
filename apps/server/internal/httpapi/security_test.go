package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"harbor/internal/config"
	"harbor/internal/store"
)

func TestSecurityHeadersAndJSONLimit(t *testing.T) {
	handler := newTestAPI(t).Handler()
	health := httptest.NewRecorder()
	handler.ServeHTTP(health, httptest.NewRequest(http.MethodGet, "/api/v1/health", nil))
	if health.Code != http.StatusOK {
		t.Fatalf("health %d", health.Code)
	}
	if health.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatal("missing nosniff")
	}
	if health.Header().Get("X-Frame-Options") != "DENY" {
		t.Fatal("missing frame denial")
	}
	if health.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("api responses should not be cached")
	}
	if !strings.Contains(health.Header().Get("Content-Security-Policy"), "script-src 'self'") {
		t.Fatal("missing content security policy")
	}
	if !strings.Contains(health.Body.String(), `"public_url":""`) {
		t.Fatalf("health should report an empty public url: %s", health.Body.String())
	}

	payload := []byte(`{"email":"` + strings.Repeat("a", maxJSONBody) + `","password":"correct-horse"}`)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", bytes.NewReader(payload))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Harbor-Request", "1")
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized body %d %s", res.Code, res.Body.String())
	}
}

func TestHealthPublicURL(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	handler := New(config.Config{
		DataDir: dir, MaxUpload: 1 << 20, SessionTTL: time.Hour, PublicURL: "https://harbor.example.com",
	}, st).Handler()
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/api/v1/health", nil))
	if res.Code != http.StatusOK || !strings.Contains(res.Body.String(), `"public_url":"https://harbor.example.com"`) {
		t.Fatalf("health %d %s", res.Code, res.Body.String())
	}
}

func TestLoginLockout(t *testing.T) {
	handler := newTestAPI(t).Handler()
	setup := postJSON(t, handler, "/api/v1/setup", map[string]string{
		"name": "Ada", "email": "ada@example.com", "password": "correct-horse",
	}, "")
	if setup.Code != http.StatusOK {
		t.Fatalf("setup %d %s", setup.Code, setup.Body.String())
	}
	for i := 0; i < maxLoginFails; i++ {
		res := postJSON(t, handler, "/api/v1/auth/login", map[string]string{
			"email": "ada@example.com", "password": "wrong-password",
		}, "")
		if res.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d: %d %s", i, res.Code, res.Body.String())
		}
	}
	locked := postJSON(t, handler, "/api/v1/auth/login", map[string]string{
		"email": "ada@example.com", "password": "correct-horse",
	}, "")
	if locked.Code != http.StatusTooManyRequests {
		t.Fatalf("expected lockout, got %d %s", locked.Code, locked.Body.String())
	}
}

func TestPasswordChangeRevokesOtherSessions(t *testing.T) {
	handler := newTestAPI(t).Handler()
	setup := postJSON(t, handler, "/api/v1/setup", map[string]string{
		"name": "Ada", "email": "ada@example.com", "password": "correct-horse",
	}, "")
	second := postJSON(t, handler, "/api/v1/auth/login", map[string]string{
		"email": "ada@example.com", "password": "correct-horse",
	}, "")
	if second.Code != http.StatusOK {
		t.Fatalf("login %d %s", second.Code, second.Body.String())
	}
	changed := postJSON(t, handler, "/api/v1/auth/password", map[string]string{
		"current_password": "correct-horse",
		"new_password":     "correct-horse-2",
	}, cookie(setup))
	if changed.Code != http.StatusNoContent {
		t.Fatalf("password %d %s", changed.Code, changed.Body.String())
	}
	old := httptest.NewRecorder()
	oldReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	oldReq.Header.Set("Cookie", cookie(second))
	handler.ServeHTTP(old, oldReq)
	if old.Code != http.StatusUnauthorized {
		t.Fatalf("old session %d %s", old.Code, old.Body.String())
	}
	kept := httptest.NewRecorder()
	keptReq := httptest.NewRequest(http.MethodGet, "/api/v1/auth/me", nil)
	keptReq.Header.Set("Cookie", cookie(setup))
	handler.ServeHTTP(kept, keptReq)
	if kept.Code != http.StatusOK {
		t.Fatalf("current session %d %s", kept.Code, kept.Body.String())
	}

	tooLong := postJSON(t, handler, "/api/v1/auth/password", map[string]string{
		"current_password": "correct-horse-2",
		"new_password":     strings.Repeat("a", 73),
	}, cookie(setup))
	if tooLong.Code != http.StatusBadRequest {
		t.Fatalf("long password %d %s", tooLong.Code, tooLong.Body.String())
	}
}

func TestUserResponseOmitsPassword(t *testing.T) {
	handler := newTestAPI(t).Handler()
	setup := postJSON(t, handler, "/api/v1/setup", map[string]string{
		"name": "Ada", "email": "ada@example.com", "password": "correct-horse",
	}, "")
	var payload struct {
		User map[string]any `json:"user"`
	}
	if err := json.Unmarshal(setup.Body.Bytes(), &payload); err != nil {
		t.Fatal(err)
	}
	if _, ok := payload.User["password"]; ok {
		t.Fatalf("password leaked: %s", setup.Body.String())
	}
}

func TestCookieMutationRequiresBrowserHeader(t *testing.T) {
	handler := newTestAPI(t).Handler()
	body := []byte(`{"name":"Ada","email":"ada@example.com","password":"correct-horse"}`)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/setup", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusForbidden {
		t.Fatalf("setup without header %d %s", res.Code, res.Body.String())
	}
}

func TestWebhookSecretIsShownOnce(t *testing.T) {
	handler := newTestAPI(t).Handler()
	setup := postJSON(t, handler, "/api/v1/setup", map[string]string{
		"name": "Ada", "email": "ada@example.com", "password": "correct-horse",
	}, "")
	project := postJSON(t, handler, "/api/v1/projects", map[string]any{"name": "Hooks"}, cookie(setup))
	var created store.Project
	if err := json.Unmarshal(project.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	made := postJSON(t, handler, "/api/v1/projects/"+created.ID+"/webhooks", map[string]string{
		"url": "https://example.com/hooks/harbor",
	}, cookie(setup))
	if made.Code != http.StatusCreated {
		t.Fatalf("create %d %s", made.Code, made.Body.String())
	}
	var hook store.Webhook
	if err := json.Unmarshal(made.Body.Bytes(), &hook); err != nil {
		t.Fatal(err)
	}
	if hook.Secret == "" {
		t.Fatal("create should return the signing secret once")
	}
	listReq := httptest.NewRequest(http.MethodGet, "/api/v1/projects/"+created.ID+"/webhooks", nil)
	listReq.Header.Set("Cookie", cookie(setup))
	list := httptest.NewRecorder()
	handler.ServeHTTP(list, listReq)
	if list.Code != http.StatusOK {
		t.Fatalf("list %d %s", list.Code, list.Body.String())
	}
	if bytes.Contains(list.Body.Bytes(), []byte(hook.Secret)) {
		t.Fatalf("list returned the signing secret: %s", list.Body.String())
	}
	blocked := postJSON(t, handler, "/api/v1/projects/"+created.ID+"/webhooks", map[string]string{
		"url": "http://169.254.169.254/latest/meta-data",
	}, cookie(setup))
	if blocked.Code != http.StatusBadRequest {
		t.Fatalf("metadata webhook %d %s", blocked.Code, blocked.Body.String())
	}
}

func TestOperatorCannotChangeDestinations(t *testing.T) {
	handler := newTestAPI(t).Handler()
	setup := postJSON(t, handler, "/api/v1/setup", map[string]string{
		"name": "Ada", "email": "ada@example.com", "password": "correct-horse",
	}, "")
	operator := postJSON(t, handler, "/api/v1/users", map[string]string{
		"name": "Op", "email": "op@example.com", "password": "correct-horse",
	}, cookie(setup))
	if operator.Code != http.StatusCreated {
		t.Fatalf("user %d %s", operator.Code, operator.Body.String())
	}
	login := postJSON(t, handler, "/api/v1/auth/login", map[string]string{
		"email": "op@example.com", "password": "correct-horse",
	}, "")
	res := postJSON(t, handler, "/api/v1/destinations", map[string]any{
		"name": "Local", "provider": "minio", "access_key_id": "access-key",
		"secret_access_key": "secret-key", "bucket": "backups", "endpoint": "http://127.0.0.1:9000",
	}, cookie(login))
	if res.Code != http.StatusForbidden {
		t.Fatalf("operator destination %d %s", res.Code, res.Body.String())
	}
	settingsReq := httptest.NewRequest(http.MethodPut, "/api/v1/settings", strings.NewReader(`{"instance_name":"Taken"}`))
	settingsReq.Header.Set("Content-Type", "application/json")
	settingsReq.Header.Set("X-Harbor-Request", "1")
	settingsReq.Header.Set("Cookie", cookie(login))
	settings := httptest.NewRecorder()
	handler.ServeHTTP(settings, settingsReq)
	if settings.Code != http.StatusForbidden {
		t.Fatalf("operator settings %d %s", settings.Code, settings.Body.String())
	}
}

func TestOperatorCannotAttachDestination(t *testing.T) {
	dir := t.TempDir()
	st, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	handler := New(config.Config{DataDir: dir, MaxUpload: 1 << 20, SessionTTL: time.Hour}, st).Handler()
	setup := postJSON(t, handler, "/api/v1/setup", map[string]string{
		"name": "Ada", "email": "ada@example.com", "password": "correct-horse",
	}, "")
	project := postJSON(t, handler, "/api/v1/projects", map[string]any{
		"name": "Ledger", "retention_count": 5, "retention_days": 0, "quota_bytes": 0,
	}, cookie(setup))
	if project.Code != http.StatusCreated {
		t.Fatalf("project %d %s", project.Code, project.Body.String())
	}
	var created store.Project
	if err := json.Unmarshal(project.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	destination, err := st.CreateDestination(t.Context(), store.Destination{
		Name: "Local", Provider: "minio", AccessKeyID: "access-key", Secret: "secret-key",
		Bucket: "backups", Endpoint: "http://127.0.0.1:9000", KeyPrefix: "harbor",
	})
	if err != nil {
		t.Fatal(err)
	}
	operator := postJSON(t, handler, "/api/v1/users", map[string]string{
		"name": "Op", "email": "op@example.com", "password": "correct-horse",
	}, cookie(setup))
	if operator.Code != http.StatusCreated {
		t.Fatalf("user %d %s", operator.Code, operator.Body.String())
	}
	login := postJSON(t, handler, "/api/v1/auth/login", map[string]string{
		"email": "op@example.com", "password": "correct-horse",
	}, "")
	raw, _ := json.Marshal(map[string]any{
		"name": created.Name, "description": "", "status": "active",
		"retention_count": created.RetentionCount, "retention_days": 0, "quota_bytes": 0,
		"destination_ids": []string{destination.ID},
	})
	req := httptest.NewRequest(http.MethodPatch, "/api/v1/projects/"+created.ID, bytes.NewReader(raw))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Harbor-Request", "1")
	req.Header.Set("Cookie", cookie(login))
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusForbidden {
		t.Fatalf("operator bind %d %s", res.Code, res.Body.String())
	}
}

func TestSessionDownloadRequiresBrowserHeader(t *testing.T) {
	handler := newTestAPI(t).Handler()
	setup := postJSON(t, handler, "/api/v1/setup", map[string]string{
		"name": "Ada", "email": "ada@example.com", "password": "correct-horse",
	}, "")
	bare := httptest.NewRequest(http.MethodGet, "/api/v1/backups/bak_missing/download", nil)
	bare.Header.Set("Cookie", cookie(setup))
	noHeader := httptest.NewRecorder()
	handler.ServeHTTP(noHeader, bare)
	if noHeader.Code != http.StatusForbidden {
		t.Fatalf("cookie download %d %s", noHeader.Code, noHeader.Body.String())
	}
	with := httptest.NewRequest(http.MethodGet, "/api/v1/backups/bak_missing/download", nil)
	with.Header.Set("Cookie", cookie(setup))
	with.Header.Set("X-Harbor-Request", "1")
	missing := httptest.NewRecorder()
	handler.ServeHTTP(missing, with)
	if missing.Code != http.StatusNotFound {
		t.Fatalf("header download %d %s", missing.Code, missing.Body.String())
	}
}

func TestReadKeyCannotReplicate(t *testing.T) {
	handler := newTestAPI(t).Handler()
	setup := postJSON(t, handler, "/api/v1/setup", map[string]string{
		"name": "Ada", "email": "ada@example.com", "password": "correct-horse",
	}, "")
	project := postJSON(t, handler, "/api/v1/projects", map[string]any{
		"name": "Ledger", "retention_count": 5, "retention_days": 0, "quota_bytes": 0,
	}, cookie(setup))
	var created store.Project
	if err := json.Unmarshal(project.Body.Bytes(), &created); err != nil {
		t.Fatal(err)
	}
	keyRes := postJSON(t, handler, "/api/v1/projects/"+created.ID+"/keys", map[string]string{
		"name": "reader", "scopes": "backup:read",
	}, cookie(setup))
	if keyRes.Code != http.StatusCreated {
		t.Fatalf("key %d %s", keyRes.Code, keyRes.Body.String())
	}
	var key store.APIKey
	if err := json.Unmarshal(keyRes.Body.Bytes(), &key); err != nil {
		t.Fatal(err)
	}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/backups/bak_missing/replicate", nil)
	req.Header.Set("Authorization", "Bearer "+key.Token)
	res := httptest.NewRecorder()
	handler.ServeHTTP(res, req)
	if res.Code != http.StatusForbidden {
		t.Fatalf("read replicate %d %s", res.Code, res.Body.String())
	}
}

func newTestAPI(t *testing.T) *API {
	t.Helper()
	dir := t.TempDir()
	st, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	return New(config.Config{DataDir: dir, MaxUpload: 1 << 20, SessionTTL: time.Hour}, st)
}
