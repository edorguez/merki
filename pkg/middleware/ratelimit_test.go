package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"golang.org/x/time/rate"
)

func init() {
	gin.SetMode(gin.TestMode)
}

func performRateLimitRequest(t *testing.T, router *gin.Engine, remoteAddr string) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/ping", nil)
	req.RemoteAddr = remoteAddr
	router.ServeHTTP(w, req)
	return w
}

func TestRateLimiter_BurstAllowAndDeny(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	now := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)
	// Extremely low refill rate so burst alone governs consecutive requests.
	rl := NewRateLimiterWithOptions(ctx, rate.Limit(0.0001), 2, 100, func() time.Time { return now })
	defer rl.Stop()

	router := gin.New()
	router.Use(rl.Middleware())
	router.GET("/ping", func(c *gin.Context) {
		c.String(http.StatusOK, "ok")
	})

	// First 2 requests from IP A consume the burst and succeed.
	assert.Equal(t, http.StatusOK, performRateLimitRequest(t, router, "192.0.2.1:1234").Code)
	assert.Equal(t, http.StatusOK, performRateLimitRequest(t, router, "192.0.2.1:1234").Code)

	// Third request from IP A exceeds burst and returns 429 with Spanish error.
	w3 := performRateLimitRequest(t, router, "192.0.2.1:1234")
	assert.Equal(t, http.StatusTooManyRequests, w3.Code)
	assert.Contains(t, w3.Body.String(), "Demasiadas solicitudes")

	// Independent IP B has its own bucket and still succeeds.
	assert.Equal(t, http.StatusOK, performRateLimitRequest(t, router, "192.0.2.2:5678").Code)
}

func TestRateLimiter_EvictsExpiredVisitorsViaClock(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var mu sync.Mutex
	currentTime := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)
	clock := func() time.Time {
		mu.Lock()
		defer mu.Unlock()
		return currentTime
	}

	rl := NewRateLimiterWithOptions(ctx, rate.Limit(1), 1, 10, clock)
	defer rl.Stop()

	// Register visitor A at t=0.
	_ = rl.getVisitor("198.51.100.1")
	rl.mu.Lock()
	require.Contains(t, rl.visitors, "198.51.100.1")
	rl.mu.Unlock()

	// Advance clock by 2 minutes (under defaultVisitorTTL of 3m) -> still present.
	mu.Lock()
	currentTime = currentTime.Add(2 * time.Minute)
	mu.Unlock()
	rl.evictExpired()

	rl.mu.Lock()
	assert.Contains(t, rl.visitors, "198.51.100.1")
	rl.mu.Unlock()

	// Advance clock past defaultVisitorTTL (>3m total) -> evicted.
	mu.Lock()
	currentTime = currentTime.Add(2 * time.Minute)
	mu.Unlock()
	rl.evictExpired()

	rl.mu.Lock()
	assert.NotContains(t, rl.visitors, "198.51.100.1")
	assert.Empty(t, rl.visitors)
	rl.mu.Unlock()
}

func TestRateLimiter_MaxVisitorsCapEvictsOldest(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	var mu sync.Mutex
	currentTime := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)
	clock := func() time.Time {
		mu.Lock()
		defer mu.Unlock()
		return currentTime
	}

	const maxVisitors = 3
	rl := NewRateLimiterWithOptions(ctx, rate.Limit(1), 1, maxVisitors, clock)
	defer rl.Stop()

	advance := func(d time.Duration) {
		mu.Lock()
		currentTime = currentTime.Add(d)
		mu.Unlock()
	}

	_ = rl.getVisitor("10.0.0.1") // t=0 (oldest)
	advance(10 * time.Second)
	_ = rl.getVisitor("10.0.0.2") // t=10s
	advance(10 * time.Second)
	_ = rl.getVisitor("10.0.0.3") // t=20s

	// Touch 10.0.0.1 so 10.0.0.2 becomes the oldest.
	advance(10 * time.Second)
	_ = rl.getVisitor("10.0.0.1") // t=30s

	// Adding 4th visitor must evict 10.0.0.2 and respect maxVisitors.
	advance(10 * time.Second)
	_ = rl.getVisitor("10.0.0.4") // t=40s

	rl.mu.Lock()
	defer rl.mu.Unlock()
	assert.Len(t, rl.visitors, maxVisitors)
	assert.NotContains(t, rl.visitors, "10.0.0.2")
	assert.Contains(t, rl.visitors, "10.0.0.1")
	assert.Contains(t, rl.visitors, "10.0.0.3")
	assert.Contains(t, rl.visitors, "10.0.0.4")
}

func TestRateLimiter_StopAndContextCancellationAreIdempotent(t *testing.T) {
	t.Run("Stop called multiple times does not panic", func(t *testing.T) {
		rl := NewRateLimiter(context.Background(), rate.Limit(10), 20)
		assert.NotPanics(t, func() {
			rl.Stop()
			rl.Stop()
		})
	})

	t.Run("context cancellation cleanly stops cleanup loop", func(t *testing.T) {
		ctx, cancel := context.WithCancel(context.Background())
		rl := NewRateLimiter(ctx, rate.Limit(10), 20)
		cancel()
		// Calling Stop after ctx cancellation must also be safe.
		assert.NotPanics(t, func() {
			rl.Stop()
		})
	})
}
