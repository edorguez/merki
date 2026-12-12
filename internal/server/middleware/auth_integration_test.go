//go:build integration

package middleware

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	goredis "github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/pkg/database/redis"
	"github.com/edorguez/merki/pkg/session"
)

func openTestRedis(t *testing.T) (goredis.UniversalClient, session.Store) {
	t.Helper()

	redisURL := os.Getenv("REDIS_URL")
	if redisURL == "" {
		t.Skip("REDIS_URL not set; skipping Redis integration test")
	}

	client, err := redis.Connect(redis.Config{URL: redisURL})
	require.NoError(t, err, "connect to test Redis")
	t.Cleanup(func() {
		_ = redis.Close(client)
	})

	return client, session.NewRedisStore(client)
}

func newTestAuthServer(t *testing.T, betterAuthUserID, email string, calls *atomic.Int32) *httptest.Server {
	t.Helper()

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("Authorization") != "Bearer "+testInternalAuthSecret {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"user": map[string]any{
				"id":          betterAuthUserID,
				"email":       email,
				"name":        "Redis Test",
				"isAnonymous": false,
				"role":        "user",
			},
		})
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestAuthMiddleware_RedisSessionCache_HitWithoutSlidingTTL(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()
	redisClient, store := openTestRedis(t)

	uid := uuid.New()
	token := "it-token-" + uid.String()
	baUserID := "ba-redis-" + uid.String()
	email := "redis-" + uid.String()[:8] + "@example.com"

	t.Cleanup(func() {
		_ = store.Del(ctx, session.SessionKey(token), session.RevokedUserKey(baUserID))
	})

	var validateCalls atomic.Int32
	authSrv := newTestAuthServer(t, baUserID, email, &validateCalls)

	fakeSvc := &fakeAuthService{
		userToReturn: &models.User{BetterAuthUserID: baUserID, Email: email},
	}
	fakeSvc.userToReturn.ID = uid

	mw := NewAuthMiddleware(fakeSvc, authSrv.URL, testInternalAuthSecret, store, authSrv.Client())
	router := gin.New()
	router.GET("/me", mw.Handler(), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	// 1st request: cache miss -> calls auth-server and caches session.
	req1 := httptest.NewRequest(http.MethodGet, "/me", nil)
	req1.Header.Set("Authorization", "Bearer "+token)
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, req1)
	require.Equal(t, http.StatusOK, rec1.Code)
	assert.Equal(t, int32(1), validateCalls.Load())

	// Lower the key's TTL explicitly to 45s (below SessionCacheTTL = 2m) so we can
	// verify without wall-clock sleeps that a cache hit does NOT slide/extend TTL.
	require.NoError(t, redisClient.Expire(ctx, session.SessionKey(token), 45*time.Second).Err())

	// 2nd request: cache hit -> auth-server is NOT called and TTL is NOT extended.
	req2 := httptest.NewRequest(http.MethodGet, "/me", nil)
	req2.Header.Set("Authorization", "Bearer "+token)
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)
	require.Equal(t, http.StatusOK, rec2.Code)
	assert.Equal(t, int32(1), validateCalls.Load())

	remainingTTL, err := redisClient.TTL(ctx, session.SessionKey(token)).Result()
	require.NoError(t, err)
	assert.Greater(t, remainingTTL, time.Duration(0))
	assert.LessOrEqual(t, remainingTTL, 45*time.Second, "cache hit must not slide/extend TTL")
}

func TestAuthMiddleware_RedisSessionCache_RevokeUserRejectsCachedSession(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()
	_, store := openTestRedis(t)

	uid := uuid.New()
	token := "it-revoke-" + uid.String()
	baUserID := "ba-revoke-" + uid.String()
	email := "revoke-" + uid.String()[:8] + "@example.com"

	t.Cleanup(func() {
		_ = store.Del(ctx, session.SessionKey(token), session.RevokedUserKey(baUserID))
	})

	var validateCalls atomic.Int32
	authSrv := newTestAuthServer(t, baUserID, email, &validateCalls)

	fakeSvc := &fakeAuthService{
		userToReturn: &models.User{BetterAuthUserID: baUserID, Email: email},
	}
	fakeSvc.userToReturn.ID = uid

	mw := NewAuthMiddleware(fakeSvc, authSrv.URL, testInternalAuthSecret, store, authSrv.Client())
	router := gin.New()
	router.GET("/me", mw.Handler(), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	// Populate cache.
	req1 := httptest.NewRequest(http.MethodGet, "/me", nil)
	req1.Header.Set("Authorization", "Bearer "+token)
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, req1)
	require.Equal(t, http.StatusOK, rec1.Code)
	assert.Equal(t, int32(1), validateCalls.Load())

	// Write revocation marker for the user.
	require.NoError(t, session.RevokeUser(ctx, store, baUserID, time.Minute))

	// Cached session must now be rejected with 401 without calling auth-server.
	req2 := httptest.NewRequest(http.MethodGet, "/me", nil)
	req2.Header.Set("Authorization", "Bearer "+token)
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)
	assert.Equal(t, http.StatusUnauthorized, rec2.Code)
	assert.Equal(t, int32(1), validateCalls.Load())
}

func TestAuthMiddleware_RedisSessionCache_DeleteEvictsSession(t *testing.T) {
	gin.SetMode(gin.TestMode)
	ctx := context.Background()
	_, store := openTestRedis(t)

	uid := uuid.New()
	token := "it-delete-" + uid.String()
	baUserID := "ba-delete-" + uid.String()
	email := "delete-" + uid.String()[:8] + "@example.com"

	t.Cleanup(func() {
		_ = store.Del(ctx, session.SessionKey(token), session.RevokedUserKey(baUserID))
	})

	var validateCalls atomic.Int32
	authSrv := newTestAuthServer(t, baUserID, email, &validateCalls)

	fakeSvc := &fakeAuthService{
		userToReturn: &models.User{BetterAuthUserID: baUserID, Email: email},
	}
	fakeSvc.userToReturn.ID = uid

	mw := NewAuthMiddleware(fakeSvc, authSrv.URL, testInternalAuthSecret, store, authSrv.Client())
	router := gin.New()
	router.GET("/me", mw.Handler(), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	// Populate cache.
	req1 := httptest.NewRequest(http.MethodGet, "/me", nil)
	req1.Header.Set("Authorization", "Bearer "+token)
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, req1)
	require.Equal(t, http.StatusOK, rec1.Code)
	assert.Equal(t, int32(1), validateCalls.Load())

	// Evict session via session.Delete.
	require.NoError(t, session.Delete(ctx, store, token))
	_, err := store.Get(ctx, session.SessionKey(token))
	assert.ErrorIs(t, err, session.ErrNotFound)

	// Next request must miss cache and re-validate against auth-server.
	req2 := httptest.NewRequest(http.MethodGet, "/me", nil)
	req2.Header.Set("Authorization", "Bearer "+token)
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)
	require.Equal(t, http.StatusOK, rec2.Code)
	assert.Equal(t, int32(2), validateCalls.Load())
}
