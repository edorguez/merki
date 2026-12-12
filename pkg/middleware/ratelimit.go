package middleware

import (
	"context"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/time/rate"
)

const (
	defaultMaxVisitors     = 10000
	defaultVisitorTTL      = 3 * time.Minute
	defaultCleanupInterval = time.Minute
)

// RateLimiter enforces per-IP token-bucket rate limiting with bounded memory
// and a cancellable background cleanup loop.
type RateLimiter struct {
	visitors    map[string]*visitor
	mu          sync.Mutex
	rate        rate.Limit
	burst       int
	maxVisitors int
	now         func() time.Time
	stopCh      chan struct{}
	stopOnce    sync.Once
}

type visitor struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

// NewRateLimiter creates a per-IP RateLimiter whose cleanup goroutine exits
// cleanly when ctx is cancelled or Stop is called.
func NewRateLimiter(ctx context.Context, r rate.Limit, b int) *RateLimiter {
	return NewRateLimiterWithOptions(ctx, r, b, defaultMaxVisitors, time.Now)
}

// NewRateLimiterWithOptions creates a RateLimiter with a custom visitor cap
// and injectable clock (useful for deterministic testing).
func NewRateLimiterWithOptions(ctx context.Context, r rate.Limit, b int, maxVisitors int, now func() time.Time) *RateLimiter {
	if ctx == nil {
		ctx = context.Background()
	}
	if maxVisitors <= 0 {
		maxVisitors = defaultMaxVisitors
	}
	if now == nil {
		now = time.Now
	}

	rl := &RateLimiter{
		visitors:    make(map[string]*visitor),
		rate:        r,
		burst:       b,
		maxVisitors: maxVisitors,
		now:         now,
		stopCh:      make(chan struct{}),
	}
	go rl.cleanup(ctx)
	return rl
}

// Stop terminates the background cleanup goroutine. It is safe to call multiple times.
func (rl *RateLimiter) Stop() {
	rl.stopOnce.Do(func() {
		close(rl.stopCh)
	})
}

func (rl *RateLimiter) cleanup(ctx context.Context) {
	ticker := time.NewTicker(defaultCleanupInterval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-rl.stopCh:
			return
		case <-ticker.C:
			rl.evictExpired()
		}
	}
}

func (rl *RateLimiter) evictExpired() {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	rl.evictExpiredLocked(rl.now())
}

func (rl *RateLimiter) evictExpiredLocked(now time.Time) {
	for ip, v := range rl.visitors {
		if now.Sub(v.lastSeen) > defaultVisitorTTL {
			delete(rl.visitors, ip)
		}
	}
}

func (rl *RateLimiter) evictOldestLocked() {
	var oldestIP string
	var oldestTime time.Time
	first := true
	for ip, v := range rl.visitors {
		if first || v.lastSeen.Before(oldestTime) {
			oldestIP = ip
			oldestTime = v.lastSeen
			first = false
		}
	}
	if !first {
		delete(rl.visitors, oldestIP)
	}
}

func (rl *RateLimiter) getVisitor(ip string) *rate.Limiter {
	rl.mu.Lock()
	defer rl.mu.Unlock()

	now := rl.now()
	v, exists := rl.visitors[ip]
	if exists {
		v.lastSeen = now
		return v.limiter
	}

	if len(rl.visitors) >= rl.maxVisitors {
		rl.evictExpiredLocked(now)
	}
	if len(rl.visitors) >= rl.maxVisitors {
		rl.evictOldestLocked()
	}

	limiter := rate.NewLimiter(rl.rate, rl.burst)
	rl.visitors[ip] = &visitor{limiter: limiter, lastSeen: now}
	return limiter
}

// Middleware returns a Gin handler that enforces the rate limit per client IP.
func (rl *RateLimiter) Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		ip := c.ClientIP()
		limiter := rl.getVisitor(ip)
		if !limiter.Allow() {
			c.AbortWithStatusJSON(http.StatusTooManyRequests, gin.H{
				"error": "Demasiadas solicitudes. Intenta de nuevo en un momento.",
			})
			return
		}
		c.Next()
	}
}
