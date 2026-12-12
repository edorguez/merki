package services

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"go.uber.org/zap"

	"github.com/edorguez/merki/pkg/constants"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
	"github.com/edorguez/merki/pkg/session"

	"github.com/edorguez/merki/internal/server/email"
	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/internal/server/repository"
)

const defaultAuthServiceHTTPTimeout = 10 * time.Second

type AuthService interface {
	GetOrCreateUser(ctx context.Context, betterAuthUserID, userEmail, name, authProvider string, isAnonymous bool) (*models.User, error)
	GetOrCreateUserFromHeaders(ctx context.Context, userID, userEmail, name, authProvider string, isAnonymous bool) (*models.User, error)
	UpdateProfile(ctx context.Context, userID uuid.UUID, name *string) (*models.User, error)
	UpdateUserPremium(ctx context.Context, betterAuthUserID string, isPremium bool, premiumUntil *time.Time) error
	DeleteAccount(ctx context.Context, user *models.User, sessionToken string) error
	MigrateUserData(ctx context.Context, fromBetterAuthUserId, toBetterAuthUserId, userEmail, name, authProvider string) (*models.User, *models.User, error)
	SendPasswordResetEmail(ctx context.Context, userEmail, name, resetURL string) error
	Wait()
}

type authService struct {
	userRepo           repository.UserRepository
	txManager          repository.TxManager
	emailSvc           email.Service
	log                *zap.Logger
	betterAuthURL      string
	internalAuthSecret string
	sessionStore       session.Store
	httpClient         *http.Client

	wg       sync.WaitGroup
	runAsync func(func())
}

func NewAuthService(
	userRepo repository.UserRepository,
	txManager repository.TxManager,
	emailSvc email.Service,
	log *zap.Logger,
	betterAuthURL string,
	internalAuthSecret string,
	sessionStore session.Store,
	httpClient *http.Client,
) AuthService {
	if log == nil {
		log = zap.NewNop()
	}
	if httpClient == nil {
		httpClient = &http.Client{Timeout: defaultAuthServiceHTTPTimeout}
	}

	s := &authService{
		userRepo:           userRepo,
		txManager:          txManager,
		emailSvc:           emailSvc,
		log:                log,
		betterAuthURL:      betterAuthURL,
		internalAuthSecret: internalAuthSecret,
		sessionStore:       sessionStore,
		httpClient:         httpClient,
	}
	s.runAsync = s.defaultRunAsync
	return s
}

func (s *authService) defaultRunAsync(fn func()) {
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		fn()
	}()
}

// SetAsyncRunner overrides the async task runner (intended for deterministic unit tests).
func (s *authService) SetAsyncRunner(fn func(func())) {
	if fn == nil {
		s.runAsync = s.defaultRunAsync
		return
	}
	s.runAsync = fn
}

// Wait blocks until all tracked background tasks (such as welcome emails) finish.
func (s *authService) Wait() {
	s.wg.Wait()
}

func (s *authService) runInTx(ctx context.Context, fn func(ctx context.Context) error) error {
	if s.txManager == nil {
		return fn(ctx)
	}
	return s.txManager.WithTx(ctx, fn)
}

func isValidAuthProvider(provider string) bool {
	switch provider {
	case constants.AuthProviderEmail, constants.AuthProviderGoogle, constants.AuthProviderGuest:
		return true
	default:
		return false
	}
}

func defaultAuthProvider(provider string) string {
	p := strings.ToLower(strings.TrimSpace(provider))
	if isValidAuthProvider(p) {
		return p
	}
	return constants.AuthProviderEmail
}

// recoverSoftDeletedUser restores a soft-deleted user matching the better-auth
// ID so its session token keeps working instead of failing with a unique
// constraint conflict. It returns (nil, nil) when no soft-deleted record exists
// and the caller should create a fresh one.
func (s *authService) recoverSoftDeletedUser(ctx context.Context, betterAuthUserID, userEmail, name, authProvider string, isAnonymous bool) (*models.User, error) {
	existing, err := s.userRepo.FindByBetterAuthUserIDUnscoped(ctx, betterAuthUserID)
	if err != nil {
		if errors.Is(err, apperrors.ErrNotFound) {
			return nil, nil
		}
		return nil, err
	}

	if !existing.DeletedAt.Valid {
		return existing, nil
	}

	if userEmail != "" {
		existing.Email = userEmail
	} else if existing.Email == "" {
		existing.Email = betterAuthUserID + "@anonymous.local"
	}

	if truncated := models.TruncateName(name); truncated != "" {
		existing.Name = truncated
	}

	if provider := strings.ToLower(strings.TrimSpace(authProvider)); isValidAuthProvider(provider) {
		existing.AuthProvider = provider
	} else if !isValidAuthProvider(existing.AuthProvider) {
		existing.AuthProvider = constants.AuthProviderEmail
	}

	existing.IsAnonymous = isAnonymous

	if err := s.userRepo.Restore(ctx, existing); err != nil {
		return nil, err
	}

	return existing, nil
}

func (s *authService) GetOrCreateUser(ctx context.Context, betterAuthUserID, userEmail, name, authProvider string, isAnonymous bool) (*models.User, error) {
	return s.getOrCreateUser(ctx, betterAuthUserID, userEmail, name, authProvider, isAnonymous, false)
}

func (s *authService) getOrCreateUser(ctx context.Context, betterAuthUserID, userEmail, name, authProvider string, isAnonymous, syncAnonymous bool) (*models.User, error) {
	user, err := s.userRepo.FindByBetterAuthUserID(ctx, betterAuthUserID)
	if err != nil {
		if !errors.Is(err, apperrors.ErrNotFound) {
			return nil, err
		}

		// A soft-deleted user may exist for this token (e.g. after a guest to
		// registered migration). Recover it instead of creating a duplicate,
		// which would violate the better_auth_user_id unique constraint.
		if recovered, recErr := s.recoverSoftDeletedUser(ctx, betterAuthUserID, userEmail, name, authProvider, isAnonymous); recErr != nil {
			return nil, recErr
		} else if recovered != nil {
			return recovered, nil
		}

		if userEmail == "" {
			userEmail = betterAuthUserID + "@anonymous.local"
		}

		provider := defaultAuthProvider(authProvider)
		user = models.NewUserFromBetterAuth(betterAuthUserID, userEmail, models.TruncateName(name), provider, isAnonymous)
		if err := s.userRepo.Create(ctx, user); err != nil {
			// Race: user was created concurrently (e.g. by MigrateUserData). Retry find.
			if dup, dupErr := s.userRepo.FindByBetterAuthUserID(ctx, betterAuthUserID); dupErr == nil {
				s.log.Warn("race condition: user was created concurrently, returning existing",
					zap.String("betterAuthUserID", betterAuthUserID),
					zap.String("existingID", dup.ID.String()),
				)
				return dup, nil
			}
			return nil, err
		}

		s.sendWelcomeEmail(user)
		return user, nil
	}

	updates := map[string]any{}
	if userEmail != "" && user.Email != userEmail {
		updates["email"] = userEmail
		user.Email = userEmail
	}
	if truncated := models.TruncateName(name); truncated != "" && user.Name != truncated {
		updates["name"] = truncated
		user.Name = truncated
	}
	if provider := strings.ToLower(strings.TrimSpace(authProvider)); isValidAuthProvider(provider) && user.AuthProvider != provider {
		updates["auth_provider"] = provider
		user.AuthProvider = provider
	}
	if syncAnonymous && user.IsAnonymous != isAnonymous {
		updates["is_anonymous"] = isAnonymous
		user.IsAnonymous = isAnonymous
	}

	if len(updates) > 0 {
		if err := s.userRepo.UpdateProfile(ctx, user.ID, updates); err != nil {
			return nil, err
		}
	}

	return user, nil
}

func (s *authService) UpdateProfile(ctx context.Context, userID uuid.UUID, name *string) (*models.User, error) {
	user, err := s.userRepo.FindByID(ctx, userID)
	if err != nil {
		return nil, err
	}

	if name != nil {
		truncated := models.TruncateName(*name)
		if truncated != "" && user.Name != truncated {
			updates := map[string]any{"name": truncated}
			if err := s.userRepo.UpdateProfile(ctx, user.ID, updates); err != nil {
				return nil, err
			}
			user.Name = truncated
		}
	}

	return user, nil
}

func (s *authService) SendPasswordResetEmail(ctx context.Context, userEmail, name, resetURL string) error {
	if name == "" {
		name = strings.Split(userEmail, "@")[0]
	}
	return s.emailSvc.SendPasswordReset(ctx, userEmail, name, resetURL)
}

func (s *authService) sendWelcomeEmail(user *models.User) {
	if s.emailSvc == nil {
		return
	}
	if user.IsAnonymous || user.AuthProvider == constants.AuthProviderGuest {
		return
	}
	if strings.HasSuffix(user.Email, "@anonymous.local") {
		return
	}

	userEmail := user.Email
	userName := user.Name
	if userName == "" {
		userName = strings.Split(userEmail, "@")[0]
	}

	s.runAsync(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		if err := s.emailSvc.SendWelcome(ctx, userEmail, userName); err != nil {
			s.log.Error("failed to send welcome email", zap.Error(err), zap.String("email", email.MaskEmail(userEmail)))
		}
	})
}

func (s *authService) GetOrCreateUserFromHeaders(ctx context.Context, userID, userEmail, name, authProvider string, isAnonymous bool) (*models.User, error) {
	return s.getOrCreateUser(ctx, userID, userEmail, name, authProvider, isAnonymous, true)
}

func (s *authService) UpdateUserPremium(ctx context.Context, betterAuthUserID string, isPremium bool, premiumUntil *time.Time) error {
	if s.internalAuthSecret == "" {
		return fmt.Errorf("internal auth secret is not configured")
	}

	body := map[string]any{
		"userId":    betterAuthUserID,
		"isPremium": isPremium,
	}

	if premiumUntil != nil {
		body["premiumUntil"] = premiumUntil.Format(time.RFC3339)
	}

	jsonBody, err := json.Marshal(body)
	if err != nil {
		return fmt.Errorf("failed to marshal premium update request: %w", err)
	}

	url := s.betterAuthURL + "/api/auth/update-premium"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(jsonBody))
	if err != nil {
		return fmt.Errorf("failed to create premium update request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.internalAuthSecret)

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("failed to call auth server for premium update: %w", err)
	}
	defer func() {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()
	}()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("auth server returned status %d for premium update", resp.StatusCode)
	}

	return nil
}

// DeleteAccount permanently removes a user account:
//  1. fails fast if internalAuthSecret is unconfigured;
//  2. writes a short-lived Redis revocation marker and purges the current session
//     token so cached sessions on other devices cannot resurrect the account;
//  3. deletes the better-auth identity so the session can never authenticate
//     again (revoking every device session via ON DELETE CASCADE);
//  4. wipes the application data (payments purged, carts/products/supermarkets
//     preserved under the internal tombstone user, app user row hard-deleted);
//  5. runs a safety-net cleanup by better_auth_user_id in case a concurrent
//     request recreated a row during the deletion window.
func (s *authService) DeleteAccount(ctx context.Context, user *models.User, sessionToken string) error {
	if user == nil {
		return fmt.Errorf("cannot delete a nil user")
	}
	if s.internalAuthSecret == "" {
		return fmt.Errorf("internal auth secret is not configured")
	}

	if err := session.RevokeUser(ctx, s.sessionStore, user.BetterAuthUserID, session.SessionCacheTTL); err != nil {
		s.log.Warn("failed to write user revocation marker during account deletion",
			zap.String("betterAuthUserID", user.BetterAuthUserID),
			zap.Error(err),
		)
	}

	if err := session.Delete(ctx, s.sessionStore, sessionToken); err != nil {
		s.log.Warn("failed to purge session cache during account deletion",
			zap.String("betterAuthUserID", user.BetterAuthUserID),
			zap.Error(err),
		)
	}

	if err := s.deleteIdentity(ctx, user.BetterAuthUserID); err != nil {
		return fmt.Errorf("failed to delete auth identity: %w", err)
	}

	if err := s.userRepo.DeleteAccount(ctx, user.ID); err != nil {
		return fmt.Errorf("failed to delete account data: %w", err)
	}

	if err := s.userRepo.DeleteByBetterAuthUserID(ctx, user.BetterAuthUserID); err != nil {
		return fmt.Errorf("failed to finalize account deletion: %w", err)
	}

	return nil
}

// deleteIdentity asks the auth server to remove the better-auth user record for
// the given better-auth user ID. It is a service-to-service call authenticated
// with the shared internal API key.
func (s *authService) deleteIdentity(ctx context.Context, betterAuthUserID string) error {
	body := map[string]string{"userId": betterAuthUserID}
	jsonBody, err := json.Marshal(body)
	if err != nil {
		return fmt.Errorf("failed to marshal account deletion request: %w", err)
	}

	url := s.betterAuthURL + "/api/auth/delete-account"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(jsonBody))
	if err != nil {
		return fmt.Errorf("failed to create account deletion request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.internalAuthSecret)

	resp, err := s.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("failed to call auth server for account deletion: %w", err)
	}
	defer func() {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()
	}()

	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("auth server returned status %d for account deletion", resp.StatusCode)
	}

	return nil
}

func (s *authService) MigrateUserData(ctx context.Context, fromBetterAuthUserId, toBetterAuthUserId, userEmail, name, authProvider string) (*models.User, *models.User, error) {
	var sourceUser *models.User
	var destUser *models.User

	err := s.runInTx(ctx, func(txCtx context.Context) error {
		var err error
		sourceUser, err = s.userRepo.FindByBetterAuthUserID(txCtx, fromBetterAuthUserId)
		if err != nil {
			if errors.Is(err, apperrors.ErrNotFound) {
				// Idempotent: the source user was already migrated/deleted.
				if existingDest, destErr := s.userRepo.FindByBetterAuthUserID(txCtx, toBetterAuthUserId); destErr == nil {
					destUser = existingDest
				}
				return nil
			}
			return fmt.Errorf("failed to find source user: %w", err)
		}

		if !sourceUser.IsAnonymous {
			return apperrors.ErrForbidden
		}

		destUser, err = s.userRepo.FindByBetterAuthUserID(txCtx, toBetterAuthUserId)
		if err != nil && !errors.Is(err, apperrors.ErrNotFound) {
			return fmt.Errorf("failed to find destination user: %w", err)
		}

		if errors.Is(err, apperrors.ErrNotFound) {
			provider := defaultAuthProvider(authProvider)
			recovered, recErr := s.recoverSoftDeletedUser(txCtx, toBetterAuthUserId, userEmail, name, provider, false)
			if recErr != nil {
				return fmt.Errorf("failed to recover destination user: %w", recErr)
			}
			if recovered != nil {
				destUser = recovered
			} else {
				destEmail := userEmail
				if destEmail == "" {
					destEmail = toBetterAuthUserId + "@anonymous.local"
				}
				destUser = models.NewUserFromBetterAuth(toBetterAuthUserId, destEmail, models.TruncateName(name), provider, false)
				if err := s.userRepo.Create(txCtx, destUser); err != nil {
					return fmt.Errorf("failed to create destination user: %w", err)
				}
			}
		}

		if destUser.ID == sourceUser.ID {
			return nil
		}

		if err := s.userRepo.TransferUserData(txCtx, sourceUser.ID, destUser.ID); err != nil {
			return fmt.Errorf("failed to transfer user data: %w", err)
		}

		if err := s.userRepo.Delete(txCtx, sourceUser.ID); err != nil {
			return fmt.Errorf("failed to delete source user: %w", err)
		}

		return nil
	})
	if err != nil {
		return nil, nil, err
	}

	return sourceUser, destUser, nil
}
