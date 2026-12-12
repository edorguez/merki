package middleware

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/pkg/constants"
	"github.com/edorguez/merki/pkg/session"
)

type fakeSessionStore struct {
	mu       sync.Mutex
	values   map[string]string
	ttls     map[string]time.Duration
	setCalls int
}

func newFakeSessionStore() *fakeSessionStore {
	return &fakeSessionStore{
		values: make(map[string]string),
		ttls:   make(map[string]time.Duration),
	}
}

func (s *fakeSessionStore) Get(_ context.Context, key string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, ok := s.values[key]
	if !ok {
		return "", session.ErrNotFound
	}
	return v, nil
}

func (s *fakeSessionStore) Set(_ context.Context, key string, value any, ttl time.Duration) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.setCalls++
	switch v := value.(type) {
	case string:
		s.values[key] = v
	case []byte:
		s.values[key] = string(v)
	default:
		b, _ := json.Marshal(v)
		s.values[key] = string(b)
	}
	s.ttls[key] = ttl
	return nil
}

func (s *fakeSessionStore) Del(_ context.Context, keys ...string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, k := range keys {
		delete(s.values, k)
		delete(s.ttls, k)
	}
	return nil
}

func (s *fakeSessionStore) Exists(_ context.Context, keys ...string) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var n int64
	for _, k := range keys {
		if _, ok := s.values[k]; ok {
			n++
		}
	}
	return n, nil
}

type fakeAuthService struct {
	mu               sync.Mutex
	lastBetterAuthID string
	lastEmail        string
	lastName         string
	lastProvider     string
	lastIsAnonymous  bool
	userToReturn     *models.User
	errToReturn      error
}

func (f *fakeAuthService) GetOrCreateUser(ctx context.Context, betterAuthUserID, userEmail, name, authProvider string, isAnonymous bool) (*models.User, error) {
	return f.GetOrCreateUserFromHeaders(ctx, betterAuthUserID, userEmail, name, authProvider, isAnonymous)
}

func (f *fakeAuthService) GetOrCreateUserFromHeaders(_ context.Context, userID, userEmail, name, authProvider string, isAnonymous bool) (*models.User, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.lastBetterAuthID = userID
	f.lastEmail = userEmail
	f.lastName = name
	f.lastProvider = authProvider
	f.lastIsAnonymous = isAnonymous
	if f.errToReturn != nil {
		return nil, f.errToReturn
	}
	return f.userToReturn, nil
}

func (f *fakeAuthService) UpdateProfile(context.Context, uuid.UUID, *string) (*models.User, error) {
	return nil, nil
}
func (f *fakeAuthService) UpdateUserPremium(context.Context, string, bool, *time.Time) error {
	return nil
}
func (f *fakeAuthService) DeleteAccount(context.Context, *models.User, string) error { return nil }
func (f *fakeAuthService) MigrateUserData(context.Context, string, string, string, string, string) (*models.User, *models.User, error) {
	return nil, nil, nil
}
func (f *fakeAuthService) SendPasswordResetEmail(context.Context, string, string, string) error {
	return nil
}
func (f *fakeAuthService) Wait() {}

const testInternalAuthSecret = "test-internal-secret"

func TestAuthMiddleware_MissingOrMalformedHeader(t *testing.T) {
	authSvc := &fakeAuthService{}
	mw := NewAuthMiddleware(authSvc, "http://127.0.0.1:1", testInternalAuthSecret, nil, nil)

	router := gin.New()
	router.Use(mw.Handler())
	router.GET("/me", func(c *gin.Context) { c.Status(http.StatusOK) })

	for _, header := range []string{"", "Token abc", "Bearer"} {
		t.Run("header="+header, func(t *testing.T) {
			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/me", nil)
			if header != "" {
				req.Header.Set("Authorization", header)
			}
			router.ServeHTTP(w, req)
			assert.Equal(t, http.StatusUnauthorized, w.Code)
		})
	}
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

// newInMemoryHTTPClient executes requests directly against an http.Handler via
// httptest.NewRecorder without binding a TCP socket.
func newInMemoryHTTPClient(h http.Handler) *http.Client {
	return &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			return rec.Result(), nil
		}),
	}
}

func TestAuthMiddleware_ValidatesWithAuthServer_IgnoresXUserEmail_AllowlistsProvider(t *testing.T) {
	userID := uuid.New()
	var authServerCalls atomic.Int32

	authClient := newInMemoryHTTPClient(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		authServerCalls.Add(1)
		assert.Equal(t, "/api/auth/validate-session", r.URL.Path)
		assert.Equal(t, "Bearer "+testInternalAuthSecret, r.Header.Get("Authorization"))
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"user": map[string]any{
				"id":          "ba_user_123",
				"email":       "verified@merki.app",
				"name":        "Carlos",
				"isAnonymous": false,
				"role":        "user",
			},
		})
	}))

	tests := []struct {
		name         string
		providerHdr  string
		wantProvider string
	}{
		{name: "valid email provider", providerHdr: "email", wantProvider: "email"},
		{name: "valid google uppercase trimmed", providerHdr: "  GOOGLE  ", wantProvider: "google"},
		{name: "valid guest provider", providerHdr: "guest", wantProvider: "guest"},
		{name: "untrusted provider rejected to empty", providerHdr: "admin_override", wantProvider: ""},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			store := newFakeSessionStore()
			authSvc := &fakeAuthService{
				userToReturn: &models.User{
					BetterAuthUserID: "ba_user_123",
					Email:            "verified@merki.app",
				},
			}
			authSvc.userToReturn.ID = userID

			mw := NewAuthMiddleware(authSvc, "http://auth.local", testInternalAuthSecret, store, authClient)
			router := gin.New()
			router.Use(mw.Handler())
			router.GET("/me", func(c *gin.Context) {
				gotID, ok := GetUserIDFromContext(c)
				require.True(t, ok)
				assert.Equal(t, userID.String(), gotID)

				gotUser, ok := GetUserFromContext(c)
				require.True(t, ok)
				assert.Equal(t, userID, gotUser.ID)

				gotRole, ok := GetUserRoleFromContext(c)
				require.True(t, ok)
				assert.Equal(t, "user", gotRole)

				c.Status(http.StatusOK)
			})

			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/me", nil)
			req.Header.Set("Authorization", "Bearer tok_123")
			req.Header.Set("X-User-Email", "spoofed@evil.com")
			req.Header.Set(constants.UserProviderHeader, tc.providerHdr)
			router.ServeHTTP(w, req)

			assert.Equal(t, http.StatusOK, w.Code)
			assert.Equal(t, "verified@merki.app", authSvc.lastEmail, "must ignore X-User-Email header")
			assert.Equal(t, tc.wantProvider, authSvc.lastProvider)
		})
	}
}

func TestAuthMiddleware_FixedNonSlidingTTLAndRevokedUserRejected(t *testing.T) {
	userID := uuid.New()
	var authServerCalls atomic.Int32

	authClient := newInMemoryHTTPClient(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		authServerCalls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"user": map[string]any{
				"id":          "ba_user_456",
				"email":       "ana@merki.app",
				"name":        "Ana",
				"isAnonymous": false,
				"role":        "user",
			},
		})
	}))

	store := newFakeSessionStore()
	authSvc := &fakeAuthService{userToReturn: &models.User{BetterAuthUserID: "ba_user_456"}}
	authSvc.userToReturn.ID = userID

	mw := NewAuthMiddleware(authSvc, "http://auth.local", testInternalAuthSecret, store, authClient)
	router := gin.New()
	router.Use(mw.Handler())
	router.GET("/me", func(c *gin.Context) { c.Status(http.StatusOK) })

	// First request: cache miss -> calls auth-server and writes cache once with SessionCacheTTL.
	w1 := httptest.NewRecorder()
	req1 := httptest.NewRequest(http.MethodGet, "/me", nil)
	req1.Header.Set("Authorization", "Bearer tok_cache")
	router.ServeHTTP(w1, req1)
	require.Equal(t, http.StatusOK, w1.Code)
	assert.Equal(t, int32(1), authServerCalls.Load())
	assert.Equal(t, 1, store.setCalls)
	assert.Equal(t, session.SessionCacheTTL, store.ttls[session.SessionKey("tok_cache")])

	// Second request: cache hit -> does NOT call auth-server and does NOT extend/slide TTL.
	w2 := httptest.NewRecorder()
	req2 := httptest.NewRequest(http.MethodGet, "/me", nil)
	req2.Header.Set("Authorization", "Bearer tok_cache")
	router.ServeHTTP(w2, req2)
	require.Equal(t, http.StatusOK, w2.Code)
	assert.Equal(t, int32(1), authServerCalls.Load())
	assert.Equal(t, 1, store.setCalls, "cache hit must not slide TTL")

	// Mark user revoked in Redis -> cached session must immediately return 401.
	require.NoError(t, session.RevokeUser(context.Background(), store, "ba_user_456", session.SessionCacheTTL))
	w3 := httptest.NewRecorder()
	req3 := httptest.NewRequest(http.MethodGet, "/me", nil)
	req3.Header.Set("Authorization", "Bearer tok_cache")
	router.ServeHTTP(w3, req3)
	assert.Equal(t, http.StatusUnauthorized, w3.Code)
}

func TestResolveCacheTTL(t *testing.T) {
	now := time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)

	tests := []struct {
		name      string
		expiresAt string
		want      time.Duration
	}{
		{
			name:      "no expiresAt uses SessionCacheTTL",
			expiresAt: "",
			want:      session.SessionCacheTTL,
		},
		{
			name:      "shorter expiresAt caps TTL",
			expiresAt: now.Add(30 * time.Second).Format(time.RFC3339),
			want:      30 * time.Second,
		},
		{
			name:      "longer expiresAt caps at SessionCacheTTL",
			expiresAt: now.Add(10 * time.Minute).Format(time.RFC3339),
			want:      session.SessionCacheTTL,
		},
		{
			name:      "already expired returns 0",
			expiresAt: now.Add(-5 * time.Second).Format(time.RFC3339),
			want:      0,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			data := sessionCacheData{ExpiresAt: tc.expiresAt}
			assert.Equal(t, tc.want, resolveCacheTTL(data, now))
		})
	}
}

func TestAdminRoleMiddleware(t *testing.T) {
	tests := []struct {
		name       string
		role       string
		setRole    bool
		wantStatus int
	}{
		{name: "admin allowed", role: "admin", setRole: true, wantStatus: http.StatusOK},
		{name: "staff allowed", role: "staff", setRole: true, wantStatus: http.StatusOK},
		{name: "regular user forbidden", role: "user", setRole: true, wantStatus: http.StatusForbidden},
		{name: "missing role forbidden", setRole: false, wantStatus: http.StatusForbidden},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			router := gin.New()
			router.Use(func(c *gin.Context) {
				if tc.setRole {
					c.Set(constants.CtxUserRoleKey, tc.role)
				}
				c.Next()
			})
			router.Use(AdminRoleMiddleware())
			router.GET("/admin", func(c *gin.Context) { c.Status(http.StatusOK) })

			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/admin", nil)
			router.ServeHTTP(w, req)
			assert.Equal(t, tc.wantStatus, w.Code)
		})
	}
}

func TestAuthMiddleware_ValidateSessionInternalSecret(t *testing.T) {
	userID := uuid.New()

	t.Run("sends internal bearer secret to validate-session", func(t *testing.T) {
		var gotAuthHeader string
		var authServerCalls atomic.Int32

		authClient := newInMemoryHTTPClient(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			authServerCalls.Add(1)
			gotAuthHeader = r.Header.Get("Authorization")
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"user": map[string]any{
					"id":          "ba_secret_1",
					"email":       "secret@merki.app",
					"name":        "Secret",
					"isAnonymous": false,
					"role":        "user",
				},
			})
		}))

		authSvc := &fakeAuthService{userToReturn: &models.User{BetterAuthUserID: "ba_secret_1"}}
		authSvc.userToReturn.ID = userID

		mw := NewAuthMiddleware(authSvc, "http://auth.local", testInternalAuthSecret, nil, authClient)
		router := gin.New()
		router.Use(mw.Handler())
		router.GET("/me", func(c *gin.Context) { c.Status(http.StatusOK) })

		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/me", nil)
		req.Header.Set("Authorization", "Bearer user_session_tok")
		router.ServeHTTP(w, req)

		assert.Equal(t, http.StatusOK, w.Code)
		assert.Equal(t, int32(1), authServerCalls.Load())
		assert.Equal(t, "Bearer "+testInternalAuthSecret, gotAuthHeader)
	})

	t.Run("empty internal secret fails closed without calling auth server", func(t *testing.T) {
		var authServerCalls atomic.Int32
		authClient := newInMemoryHTTPClient(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			authServerCalls.Add(1)
			w.WriteHeader(http.StatusOK)
		}))

		authSvc := &fakeAuthService{userToReturn: &models.User{BetterAuthUserID: "ba_secret_1"}}
		authSvc.userToReturn.ID = userID

		mw := NewAuthMiddleware(authSvc, "http://auth.local", "", nil, authClient)
		router := gin.New()
		router.Use(mw.Handler())
		router.GET("/me", func(c *gin.Context) { c.Status(http.StatusOK) })

		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodGet, "/me", nil)
		req.Header.Set("Authorization", "Bearer user_session_tok")
		router.ServeHTTP(w, req)

		assert.Equal(t, http.StatusUnauthorized, w.Code)
		assert.Equal(t, int32(0), authServerCalls.Load())
	})
}
