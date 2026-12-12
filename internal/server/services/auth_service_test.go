package services

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/pkg/constants"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
	"github.com/edorguez/merki/pkg/session"
)

func TestAuthService_GetOrCreateUserFromHeaders_DirtyFieldUpdates(t *testing.T) {
	ctx := context.Background()
	userRepo := newFakeUserRepo()
	future := time.Date(2027, 6, 1, 0, 0, 0, 0, time.UTC)

	existing := &models.User{
		BetterAuthUserID: "ba_u1",
		Email:            "ana@merki.app",
		Name:             "Ana",
		AuthProvider:     constants.AuthProviderEmail,
		IsPremium:        true,
		PremiumUntil:     &future,
		IsAnonymous:      false,
	}
	userRepo.seed(existing)

	svc := NewAuthService(userRepo, &fakeTxManager{}, &fakeEmailService{}, nil, "http://auth.local", "secret", nil, nil)

	t.Run("unchanged headers skip UpdateProfile completely", func(t *testing.T) {
		u, err := svc.GetOrCreateUserFromHeaders(ctx, "ba_u1", "ana@merki.app", "Ana", "email", false)
		require.NoError(t, err)
		assert.Equal(t, existing.ID, u.ID)
		assert.Empty(t, userRepo.updateProfileCalls)
		assert.Equal(t, 0, userRepo.updateCalls)
	})

	t.Run("empty email never overwrites existing email and only dirty fields are updated", func(t *testing.T) {
		u, err := svc.GetOrCreateUserFromHeaders(ctx, "ba_u1", "", "Ana María", "", false)
		require.NoError(t, err)
		assert.Equal(t, "ana@merki.app", u.Email)
		assert.Equal(t, "Ana María", u.Name)
		assert.True(t, u.IsPremium, "UpdateProfile must never clobber is_premium")
		require.Len(t, userRepo.updateProfileCalls, 1)
		assert.Equal(t, map[string]any{"name": "Ana María"}, userRepo.updateProfileCalls[0])
		assert.Equal(t, 0, userRepo.updateCalls)
	})
}

func TestAuthService_UpdateUserPremium(t *testing.T) {
	ctx := context.Background()
	until := time.Date(2027, 3, 15, 0, 0, 0, 0, time.UTC)

	t.Run("empty internalAuthSecret returns error without HTTP call", func(t *testing.T) {
		called := false
		client := newInMemoryHTTPClient(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			called = true
			w.WriteHeader(http.StatusOK)
		}))
		svc := NewAuthService(newFakeUserRepo(), nil, nil, nil, "http://auth.local", "", nil, client)

		err := svc.UpdateUserPremium(ctx, "ba_u1", true, &until)
		require.Error(t, err)
		assert.Contains(t, err.Error(), "internal auth secret")
		assert.False(t, called)
	})

	t.Run("sends Bearer header and JSON payload to auth-server", func(t *testing.T) {
		var gotAuth string
		var gotBody map[string]any
		client := newInMemoryHTTPClient(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			assert.Equal(t, http.MethodPost, r.Method)
			assert.Equal(t, "/api/auth/update-premium", r.URL.Path)
			gotAuth = r.Header.Get("Authorization")
			require.NoError(t, json.NewDecoder(r.Body).Decode(&gotBody))
			w.WriteHeader(http.StatusOK)
		}))
		svc := NewAuthService(newFakeUserRepo(), nil, nil, nil, "http://auth.local", "top-secret", nil, client)

		err := svc.UpdateUserPremium(ctx, "ba_u1", true, &until)
		require.NoError(t, err)
		assert.Equal(t, "Bearer top-secret", gotAuth)
		assert.Equal(t, "ba_u1", gotBody["userId"])
		assert.Equal(t, true, gotBody["isPremium"])
		assert.Equal(t, until.Format(time.RFC3339), gotBody["premiumUntil"])
	})
}

func TestAuthService_DeleteAccount(t *testing.T) {
	ctx := context.Background()
	userRepo := newFakeUserRepo()
	store := newFakeSessionStore()

	user := &models.User{
		BetterAuthUserID: "ba_del_1",
		Email:            "del@merki.app",
		Name:             "Borrar",
	}
	userRepo.seed(user)

	// Pre-populate cached session token so we verify it gets deleted.
	require.NoError(t, store.Set(ctx, session.SessionKey("tok_abc"), `{"user":{"id":"ba_del_1"}}`, session.SessionCacheTTL))

	var deleteIdentityCalled bool
	var deleteIdentityAuth string
	client := newInMemoryHTTPClient(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, "/api/auth/delete-account", r.URL.Path)
		deleteIdentityAuth = r.Header.Get("Authorization")
		var body map[string]string
		require.NoError(t, json.NewDecoder(r.Body).Decode(&body))
		assert.Equal(t, "ba_del_1", body["userId"])
		deleteIdentityCalled = true
		w.WriteHeader(http.StatusOK)
	}))

	svc := NewAuthService(userRepo, &fakeTxManager{}, nil, nil, "http://auth.local", "internal-secret", store, client)

	err := svc.DeleteAccount(ctx, user, "tok_abc")
	require.NoError(t, err)

	// 1. Revocation marker written in Redis with SessionCacheTTL.
	revoked, err := session.IsUserRevoked(ctx, store, "ba_del_1")
	require.NoError(t, err)
	assert.True(t, revoked)
	assert.Equal(t, session.SessionCacheTTL, store.setTTLs[session.RevokedUserKey("ba_del_1")])

	// 2. Session cache purged.
	assert.Contains(t, store.deleted, session.SessionKey("tok_abc"))

	// 3. auth-server delete-account called with Bearer secret.
	assert.True(t, deleteIdentityCalled)
	assert.Equal(t, "Bearer internal-secret", deleteIdentityAuth)

	// 4. DeleteAccount & DeleteByBetterAuthUserID invoked on repository.
	assert.Equal(t, []uuid.UUID{user.ID}, userRepo.deleteAccountCalls)
	assert.Equal(t, []string{"ba_del_1"}, userRepo.deleteByBetterAuthCalls)
}

func TestAuthService_MigrateUserData(t *testing.T) {
	ctx := context.Background()

	t.Run("rejects non-anonymous source user with ErrForbidden", func(t *testing.T) {
		userRepo := newFakeUserRepo()
		nonAnon := &models.User{
			BetterAuthUserID: "ba_real_1",
			Email:            "real@merki.app",
			AuthProvider:     constants.AuthProviderEmail,
			IsAnonymous:      false,
		}
		userRepo.seed(nonAnon)

		svc := NewAuthService(userRepo, &fakeTxManager{}, nil, nil, "http://auth.local", "secret", nil, nil)
		_, _, err := svc.MigrateUserData(ctx, "ba_real_1", "ba_dest_1", "dest@merki.app", "Dest", "email")
		assert.ErrorIs(t, err, apperrors.ErrForbidden)
		assert.Empty(t, userRepo.transferCalls)
	})

	t.Run("recovers soft-deleted destination user and transfers data", func(t *testing.T) {
		userRepo := newFakeUserRepo()
		anon := &models.User{
			BetterAuthUserID: "ba_anon_1",
			Email:            "ba_anon_1@anonymous.local",
			AuthProvider:     constants.AuthProviderGuest,
			IsAnonymous:      true,
		}
		userRepo.seed(anon)

		softDeletedDest := &models.User{
			BetterAuthUserID: "ba_dest_soft",
			Email:            "old@merki.app",
			AuthProvider:     constants.AuthProviderEmail,
			IsAnonymous:      false,
		}
		softDeletedDest.DeletedAt = gorm.DeletedAt{Time: time.Now().Add(-time.Hour), Valid: true}
		userRepo.seed(softDeletedDest)

		tx := &fakeTxManager{}
		svc := NewAuthService(userRepo, tx, nil, nil, "http://auth.local", "secret", nil, nil)

		src, dst, err := svc.MigrateUserData(ctx, "ba_anon_1", "ba_dest_soft", "new@merki.app", "Nuevo", "google")
		require.NoError(t, err)
		require.NotNil(t, src)
		require.NotNil(t, dst)
		assert.Equal(t, softDeletedDest.ID, dst.ID)
		assert.Equal(t, "new@merki.app", dst.Email)
		assert.Equal(t, constants.AuthProviderGoogle, dst.AuthProvider)
		assert.Equal(t, 1, userRepo.restoreCalls)
		assert.Equal(t, [][2]uuid.UUID{{anon.ID, softDeletedDest.ID}}, userRepo.transferCalls)
		assert.Equal(t, []uuid.UUID{anon.ID}, userRepo.deleteCalls)
		assert.Equal(t, 1, tx.commits)
	})

	t.Run("defaults empty authProvider to email when creating destination user", func(t *testing.T) {
		userRepo := newFakeUserRepo()
		anon := &models.User{
			BetterAuthUserID: "ba_anon_2",
			Email:            "ba_anon_2@anonymous.local",
			AuthProvider:     constants.AuthProviderGuest,
			IsAnonymous:      true,
		}
		userRepo.seed(anon)

		svc := NewAuthService(userRepo, &fakeTxManager{}, nil, nil, "http://auth.local", "secret", nil, nil)
		_, dst, err := svc.MigrateUserData(ctx, "ba_anon_2", "ba_new_dest", "fresh@merki.app", "Fresco", "")
		require.NoError(t, err)
		require.NotNil(t, dst)
		assert.Equal(t, constants.AuthProviderEmail, dst.AuthProvider)
		assert.False(t, dst.IsAnonymous)
	})
}
