package middleware

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/internal/server/services"
	"github.com/edorguez/merki/pkg/constants"
	"github.com/edorguez/merki/pkg/session"
	"github.com/edorguez/merki/pkg/utils"
)

const (
	defaultAuthHTTPTimeout = 10 * time.Second
	redisOpTimeout         = 2 * time.Second
)

var allowedAuthProviders = map[string]struct{}{
	"email":  {},
	"google": {},
	"guest":  {},
}

// AuthMiddleware validates better-auth bearer tokens, caches validated
// sessions in session.Store, and injects the resolved user into Gin context.
type AuthMiddleware struct {
	authService   services.AuthService
	betterAuthURL string
	sessionStore  session.Store
	httpClient    *http.Client
}

// NewAuthMiddleware creates an AuthMiddleware using the given session store and
// HTTP client. If httpClient is nil, a default client with a 10s timeout is used.
func NewAuthMiddleware(
	authService services.AuthService,
	betterAuthURL string,
	sessionStore session.Store,
	httpClient *http.Client,
) *AuthMiddleware {
	if httpClient == nil {
		httpClient = &http.Client{Timeout: defaultAuthHTTPTimeout}
	}
	return &AuthMiddleware{
		authService:   authService,
		betterAuthURL: betterAuthURL,
		sessionStore:  sessionStore,
		httpClient:    httpClient,
	}
}

// Handler returns the Gin middleware function that authenticates user sessions.
func (m *AuthMiddleware) Handler() gin.HandlerFunc {
	return func(c *gin.Context) {
		authHeader := c.GetHeader("Authorization")
		if authHeader == "" {
			utils.UnauthorizedResponse(c)
			c.Abort()
			return
		}

		parts := strings.Split(authHeader, " ")
		if len(parts) != 2 || parts[0] != "Bearer" {
			utils.UnauthorizedResponse(c)
			c.Abort()
			return
		}

		betterAuthUserID, betterAuthEmail, betterAuthName, isAnonymous, role, err := m.validateSession(c.Request.Context(), parts[1])
		if err != nil {
			utils.UnauthorizedResponse(c)
			c.Abort()
			return
		}

		authProvider := sanitizeAuthProvider(c.GetHeader(constants.UserProviderHeader))

		// Always use the verified email from better-auth; never trust X-User-Email.
		user, err := m.authService.GetOrCreateUserFromHeaders(
			c.Request.Context(),
			betterAuthUserID,
			betterAuthEmail,
			betterAuthName,
			authProvider,
			isAnonymous,
		)
		if err != nil {
			utils.InternalErrorResponse(c)
			c.Abort()
			return
		}

		c.Set(constants.CtxUserIDKey, user.ID.String())
		c.Set(constants.CtxUserKey, user)
		c.Set(constants.CtxUserRoleKey, role)
		c.Next()
	}
}

func sanitizeAuthProvider(raw string) string {
	provider := strings.ToLower(strings.TrimSpace(raw))
	if _, ok := allowedAuthProviders[provider]; !ok {
		return ""
	}
	return provider
}

type sessionCacheData struct {
	User struct {
		ID          string `json:"id"`
		Email       string `json:"email"`
		Name        string `json:"name"`
		IsAnonymous bool   `json:"isAnonymous"`
		Role        string `json:"role"`
	} `json:"user"`
	Session *struct {
		ExpiresAt string `json:"expiresAt"`
	} `json:"session,omitempty"`
	ExpiresAt string `json:"expiresAt,omitempty"`
}

func resolveCacheTTL(data sessionCacheData, now time.Time) time.Duration {
	ttl := session.SessionCacheTTL

	rawExp := strings.TrimSpace(data.ExpiresAt)
	if rawExp == "" && data.Session != nil {
		rawExp = strings.TrimSpace(data.Session.ExpiresAt)
	}
	if rawExp == "" {
		return ttl
	}

	exp, err := time.Parse(time.RFC3339Nano, rawExp)
	if err != nil {
		exp, err = time.Parse(time.RFC3339, rawExp)
		if err != nil {
			return ttl
		}
	}

	remaining := exp.Sub(now)
	if remaining <= 0 {
		return 0
	}
	if remaining < ttl {
		return remaining
	}
	return ttl
}

func (m *AuthMiddleware) validateSession(ctx context.Context, token string) (string, string, string, bool, string, error) {
	if m.sessionStore != nil {
		lookupCtx, cancel := context.WithTimeout(ctx, redisOpTimeout)
		cacheKey := session.SessionKey(token)
		cached, err := m.sessionStore.Get(lookupCtx, cacheKey)
		if err == nil {
			var cachedResult sessionCacheData
			if json.Unmarshal([]byte(cached), &cachedResult) == nil && cachedResult.User.ID != "" {
				revoked, revErr := session.IsUserRevoked(lookupCtx, m.sessionStore, cachedResult.User.ID)
				cancel()
				if revErr == nil {
					if revoked {
						return "", "", "", false, "", fmt.Errorf("session revoked for user")
					}
					return cachedResult.User.ID, cachedResult.User.Email, cachedResult.User.Name, cachedResult.User.IsAnonymous, cachedResult.User.Role, nil
				}
				// If revocation check errored, fall through to auth-server validation.
			} else {
				cancel()
			}
		} else {
			cancel()
		}
	}

	body := map[string]string{"token": token}
	jsonBody, err := json.Marshal(body)
	if err != nil {
		return "", "", "", false, "", fmt.Errorf("failed to marshal request body: %w", err)
	}

	url := m.betterAuthURL + "/api/auth/validate-session"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, strings.NewReader(string(jsonBody)))
	if err != nil {
		return "", "", "", false, "", fmt.Errorf("failed to create request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := m.httpClient.Do(req)
	if err != nil {
		return "", "", "", false, "", fmt.Errorf("failed to call auth server: %w", err)
	}
	defer func() {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		_ = resp.Body.Close()
	}()

	if resp.StatusCode != http.StatusOK {
		return "", "", "", false, "", fmt.Errorf("auth server returned status %d", resp.StatusCode)
	}

	var result sessionCacheData
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return "", "", "", false, "", fmt.Errorf("failed to decode auth server response: %w", err)
	}

	if result.User.ID == "" {
		return "", "", "", false, "", fmt.Errorf("empty user ID in auth server response")
	}

	if m.sessionStore != nil {
		if ttl := resolveCacheTTL(result, time.Now()); ttl > 0 {
			if data, err := json.Marshal(result); err == nil {
				writeCtx, cancel := context.WithTimeout(ctx, redisOpTimeout)
				_ = m.sessionStore.Set(writeCtx, session.SessionKey(token), data, ttl)
				cancel()
			}
		}
	}

	return result.User.ID, result.User.Email, result.User.Name, result.User.IsAnonymous, result.User.Role, nil
}

// GetUserIDFromContext extracts the authenticated user's UUID string from the Gin context.
func GetUserIDFromContext(c *gin.Context) (string, bool) {
	val, exists := c.Get(constants.CtxUserIDKey)
	if !exists {
		return "", false
	}
	userID, ok := val.(string)
	if !ok {
		return "", false
	}
	return userID, true
}

// GetUserFromContext extracts the authenticated *models.User from the Gin context.
func GetUserFromContext(c *gin.Context) (*models.User, bool) {
	val, exists := c.Get(constants.CtxUserKey)
	if !exists {
		return nil, false
	}
	user, ok := val.(*models.User)
	if !ok || user == nil {
		return nil, false
	}
	return user, true
}

// GetUserRoleFromContext extracts the authenticated user's role from the Gin context.
func GetUserRoleFromContext(c *gin.Context) (string, bool) {
	val, exists := c.Get(constants.CtxUserRoleKey)
	if !exists {
		return "", false
	}
	role, ok := val.(string)
	if !ok {
		return "", false
	}
	return role, true
}

// IsInternalRequest reports whether the current request was authenticated via
// the shared internal API secret.
func IsInternalRequest(c *gin.Context) bool {
	val, exists := c.Get(constants.CtxIsInternalKey)
	if !exists {
		return false
	}
	isInternal, ok := val.(bool)
	return ok && isInternal
}

// InternalOrSessionMiddleware authenticates a request either with the shared
// internal API key (setting CtxIsInternalKey = true) or by delegating to
// authMiddleware.Handler().
func InternalOrSessionMiddleware(internalSecret string, authMiddleware *AuthMiddleware) gin.HandlerFunc {
	var sessionHandler gin.HandlerFunc
	if authMiddleware != nil {
		sessionHandler = authMiddleware.Handler()
	}

	return func(c *gin.Context) {
		if internalSecret != "" {
			authHeader := c.GetHeader("Authorization")
			parts := strings.Split(authHeader, " ")
			if len(parts) == 2 && parts[0] == "Bearer" &&
				subtle.ConstantTimeCompare([]byte(parts[1]), []byte(internalSecret)) == 1 {
				c.Set(constants.CtxIsInternalKey, true)
				c.Next()
				return
			}
		}

		if sessionHandler == nil {
			utils.UnauthorizedResponse(c)
			c.Abort()
			return
		}
		sessionHandler(c)
	}
}

// AdminRoleMiddleware restricts access to users with the "admin" or "staff" role.
func AdminRoleMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		role, exists := GetUserRoleFromContext(c)
		if !exists || (role != "admin" && role != "staff") {
			utils.ForbiddenResponse(c)
			c.Abort()
			return
		}
		c.Next()
	}
}
