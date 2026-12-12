package session

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"time"

	goredis "github.com/redis/go-redis/v9"
)

// SessionCacheTTL is the fixed maximum duration a validated session is cached.
const SessionCacheTTL = 2 * time.Minute

// ErrNotFound is returned by Store.Get when a key does not exist.
var ErrNotFound = errors.New("session: key not found")

// Store is the narrow cache interface used by auth middleware and services.
type Store interface {
	Get(ctx context.Context, key string) (string, error)
	Set(ctx context.Context, key string, value any, ttl time.Duration) error
	Del(ctx context.Context, keys ...string) error
	Exists(ctx context.Context, keys ...string) (int64, error)
}

type redisStore struct {
	client goredis.Cmdable
}

// NewRedisStore wraps a go-redis client in a Store implementation, mapping
// goredis.Nil to ErrNotFound. Returns nil when client is nil.
func NewRedisStore(client goredis.Cmdable) Store {
	if client == nil {
		return nil
	}
	return &redisStore{client: client}
}

func (s *redisStore) Get(ctx context.Context, key string) (string, error) {
	val, err := s.client.Get(ctx, key).Result()
	if err != nil {
		if errors.Is(err, goredis.Nil) {
			return "", ErrNotFound
		}
		return "", err
	}
	return val, nil
}

func (s *redisStore) Set(ctx context.Context, key string, value any, ttl time.Duration) error {
	return s.client.Set(ctx, key, value, ttl).Err()
}

func (s *redisStore) Del(ctx context.Context, keys ...string) error {
	return s.client.Del(ctx, keys...).Err()
}

func (s *redisStore) Exists(ctx context.Context, keys ...string) (int64, error) {
	return s.client.Exists(ctx, keys...).Result()
}

// SessionKey derives the cache key under which a validated better-auth session
// token is stored.
func SessionKey(token string) string {
	h := sha256.Sum256([]byte(token))
	return fmt.Sprintf("session:%x", h[:16])
}

// RevokedUserKey derives the cache key marking a deleted/revoked better-auth
// user so cached sessions on other devices cannot resurrect the account.
func RevokedUserKey(betterAuthUserID string) string {
	return "revoked_user:" + betterAuthUserID
}

// Delete removes a token's cached session so a deleted account cannot be
// resurrected by the auth middleware within the remaining cache TTL.
func Delete(ctx context.Context, store Store, token string) error {
	if store == nil || token == "" {
		return nil
	}
	return store.Del(ctx, SessionKey(token))
}

// RevokeUser writes a short-lived revocation marker for betterAuthUserID so
// cached sessions on any device are rejected immediately.
func RevokeUser(ctx context.Context, store Store, betterAuthUserID string, ttl time.Duration) error {
	if store == nil || betterAuthUserID == "" {
		return nil
	}
	if ttl <= 0 {
		ttl = SessionCacheTTL
	}
	return store.Set(ctx, RevokedUserKey(betterAuthUserID), "1", ttl)
}

// IsUserRevoked reports whether a revocation marker exists for betterAuthUserID.
func IsUserRevoked(ctx context.Context, store Store, betterAuthUserID string) (bool, error) {
	if store == nil || betterAuthUserID == "" {
		return false, nil
	}
	n, err := store.Exists(ctx, RevokedUserKey(betterAuthUserID))
	if err != nil {
		return false, err
	}
	return n > 0, nil
}
