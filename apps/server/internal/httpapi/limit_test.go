package httpapi

import (
	"fmt"
	"testing"
	"time"
)

func TestAttemptLimiterLocksAfterRepeatedFailures(t *testing.T) {
	lim := newAttemptLimiter(3, time.Minute)
	now := time.Now()
	if lim.blocked("a", now) {
		t.Fatal("fresh key should be allowed")
	}
	lim.recordFailure("a", now)
	lim.recordFailure("a", now)
	if lim.blocked("a", now) {
		t.Fatal("two failures should not lock a limit of three")
	}
	lim.recordFailure("a", now)
	if !lim.blocked("a", now) {
		t.Fatal("expected the key to be locked")
	}
	if lim.blocked("a", now.Add(2*time.Minute)) {
		t.Fatal("expected the window to expire")
	}
	lim.reset("a")
	if lim.blocked("a", now) {
		t.Fatal("reset should clear the key")
	}
}

func TestAttemptLimiterDoesNotEvictLiveLockouts(t *testing.T) {
	lim := newAttemptLimiter(2, time.Minute)
	now := time.Now()
	lim.recordFailure("keep", now)
	lim.recordFailure("keep", now)
	if !lim.blocked("keep", now) {
		t.Fatal("expected the original key to lock")
	}
	for i := 0; i < 4096; i++ {
		lim.recordFailure(fmt.Sprintf("flood-%d", i), now)
	}
	if !lim.blocked("keep", now) {
		t.Fatal("a full map dropped a live lockout")
	}
	if !lim.blocked("brand-new", now) {
		t.Fatal("expected new keys to fail closed while the map is full")
	}
}
