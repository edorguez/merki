package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/pkg/constants"
)

func init() {
	gin.SetMode(gin.TestMode)
}

type stubAuthService struct {
	updateProfileCalled bool
	updateProfileName   string
	updateProfileResult *models.User

	migrateCalled  bool
	migrateSrcUser *models.User
	migrateDstUser *models.User
	migrateErr     error
}

func (s *stubAuthService) GetOrCreateUser(context.Context, string, string, string, string, bool) (*models.User, error) {
	return nil, nil
}
func (s *stubAuthService) GetOrCreateUserFromHeaders(context.Context, string, string, string, string, bool) (*models.User, error) {
	return nil, nil
}
func (s *stubAuthService) UpdateProfile(_ context.Context, _ uuid.UUID, name *string) (*models.User, error) {
	s.updateProfileCalled = true
	if name != nil {
		s.updateProfileName = *name
	}
	return s.updateProfileResult, nil
}
func (s *stubAuthService) UpdateUserPremium(context.Context, string, bool, *time.Time) error {
	return nil
}
func (s *stubAuthService) DeleteAccount(context.Context, *models.User, string) error { return nil }
func (s *stubAuthService) MigrateUserData(context.Context, string, string, string, string, string) (*models.User, *models.User, error) {
	s.migrateCalled = true
	return s.migrateSrcUser, s.migrateDstUser, s.migrateErr
}
func (s *stubAuthService) SendPasswordResetEmail(context.Context, string, string, string) error {
	return nil
}
func (s *stubAuthService) Wait() {}

type stubSyncServiceForAuth struct {
	called    bool
	gotFromID uuid.UUID
	gotToID   uuid.UUID
	gotOps    []dto.SyncOperation
	resp      *dto.SyncResponse
	err       error
}

func (s *stubSyncServiceForAuth) ProcessSync(context.Context, uuid.UUID, []dto.SyncOperation) (*dto.SyncResponse, error) {
	return s.resp, s.err
}

func (s *stubSyncServiceForAuth) MigrateUserData(_ context.Context, fromID, toID uuid.UUID, ops []dto.SyncOperation) (*dto.SyncResponse, error) {
	s.called = true
	s.gotFromID = fromID
	s.gotToID = toID
	s.gotOps = ops
	return s.resp, s.err
}

func TestAuthHandler_SyncUser_SafeProfileUpdateOnly(t *testing.T) {
	userID := uuid.New()
	authUser := &models.User{
		BetterAuthUserID: "ba_u1",
		Email:            "real@merki.app",
		Name:             "Viejo",
		AuthProvider:     "email",
		IsPremium:        false,
		IsAnonymous:      true,
	}
	authUser.ID = userID

	updatedUser := *authUser
	updatedUser.Name = "Nuevo"

	authSvc := &stubAuthService{updateProfileResult: &updatedUser}
	h := NewAuthHandler(authSvc, &stubSyncServiceForAuth{})

	router := gin.New()
	router.POST("/auth/sync", func(c *gin.Context) {
		c.Set(constants.CtxUserKey, authUser)
		c.Next()
	}, h.SyncUser)

	body, _ := json.Marshal(map[string]any{
		"name":        "Nuevo",
		"email":       "spoofed@evil.com",
		"isPremium":   true,
		"isAnonymous": false,
	})
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/auth/sync", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	require.Equal(t, http.StatusOK, w.Code)
	assert.True(t, authSvc.updateProfileCalled)
	assert.Equal(t, "Nuevo", authSvc.updateProfileName)

	var envelope struct {
		Data dto.SyncUserResponse `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &envelope))
	assert.Equal(t, "real@merki.app", envelope.Data.Email)
	assert.Equal(t, "Nuevo", envelope.Data.Name)
	assert.False(t, envelope.Data.IsPremium)
	assert.True(t, envelope.Data.IsAnonymous)
}

func TestAuthHandler_MigrateUserData_DualAuthAndDestUUID(t *testing.T) {
	srcID := uuid.New()
	dstID := uuid.New()

	tests := []struct {
		name           string
		setContext     func(c *gin.Context)
		fromBAID       string
		withOps        bool
		wantStatus     int
		wantAuthCalled bool
		wantSyncCalled bool
	}{
		{
			name:           "unauthenticated rejected with 401",
			setContext:     func(c *gin.Context) {},
			fromBAID:       "ba_anon_1",
			wantStatus:     http.StatusUnauthorized,
			wantAuthCalled: false,
			wantSyncCalled: false,
		},
		{
			name: "non-anonymous session rejected with 403",
			setContext: func(c *gin.Context) {
				u := &models.User{BetterAuthUserID: "ba_anon_1", IsAnonymous: false}
				u.ID = srcID
				c.Set(constants.CtxUserKey, u)
			},
			fromBAID:       "ba_anon_1",
			wantStatus:     http.StatusForbidden,
			wantAuthCalled: false,
			wantSyncCalled: false,
		},
		{
			name: "anonymous session for different user rejected with 403",
			setContext: func(c *gin.Context) {
				u := &models.User{BetterAuthUserID: "ba_other_anon", IsAnonymous: true}
				u.ID = srcID
				c.Set(constants.CtxUserKey, u)
			},
			fromBAID:       "ba_anon_1",
			wantStatus:     http.StatusForbidden,
			wantAuthCalled: false,
			wantSyncCalled: false,
		},
		{
			name: "matching anonymous session with operations rejected with 403 before migrating",
			setContext: func(c *gin.Context) {
				u := &models.User{BetterAuthUserID: "ba_anon_1", IsAnonymous: true}
				u.ID = srcID
				c.Set(constants.CtxUserKey, u)
			},
			fromBAID:       "ba_anon_1",
			withOps:        true,
			wantStatus:     http.StatusForbidden,
			wantAuthCalled: false,
			wantSyncCalled: false,
		},
		{
			name: "matching anonymous session without operations succeeds",
			setContext: func(c *gin.Context) {
				u := &models.User{BetterAuthUserID: "ba_anon_1", IsAnonymous: true}
				u.ID = srcID
				c.Set(constants.CtxUserKey, u)
			},
			fromBAID:       "ba_anon_1",
			withOps:        false,
			wantStatus:     http.StatusOK,
			wantAuthCalled: true,
			wantSyncCalled: false,
		},
		{
			name: "internal API key request bypasses session check and migrates with operations",
			setContext: func(c *gin.Context) {
				c.Set(constants.CtxIsInternalKey, true)
			},
			fromBAID:       "ba_anon_1",
			withOps:        true,
			wantStatus:     http.StatusOK,
			wantAuthCalled: true,
			wantSyncCalled: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			src := &models.User{BetterAuthUserID: "ba_anon_1", IsAnonymous: true}
			src.ID = srcID
			dst := &models.User{BetterAuthUserID: "ba_dest_1", IsAnonymous: false}
			dst.ID = dstID

			authSvc := &stubAuthService{migrateSrcUser: src, migrateDstUser: dst}
			syncSvc := &stubSyncServiceForAuth{
				resp: &dto.SyncResponse{Results: []dto.SyncResult{{Success: true, LocalID: "op1"}}},
			}
			h := NewAuthHandler(authSvc, syncSvc)

			router := gin.New()
			router.POST("/auth/internal/migrate-user-data", func(c *gin.Context) {
				tc.setContext(c)
				c.Next()
			}, h.MigrateUserData)

			payload := map[string]any{
				"fromBetterAuthUserId": tc.fromBAID,
				"toBetterAuthUserId":   "ba_dest_1",
				"email":                "dest@merki.app",
				"name":                 "Destino",
				"authProvider":         "email",
			}
			if tc.withOps {
				payload["operations"] = []map[string]any{{
					"table":   "carts",
					"action":  "INSERT",
					"localId": "op1",
					"payload": map[string]any{"hasBudget": false},
				}}
			}
			body, _ := json.Marshal(payload)

			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodPost, "/auth/internal/migrate-user-data", bytes.NewReader(body))
			req.Header.Set("Content-Type", "application/json")
			router.ServeHTTP(w, req)

			assert.Equal(t, tc.wantStatus, w.Code)
			assert.Equal(t, tc.wantAuthCalled, authSvc.migrateCalled)
			assert.Equal(t, tc.wantSyncCalled, syncSvc.called)
			if tc.wantSyncCalled {
				assert.Equal(t, srcID, syncSvc.gotFromID)
				assert.Equal(t, dstID, syncSvc.gotToID)
			}
		})
	}
}
