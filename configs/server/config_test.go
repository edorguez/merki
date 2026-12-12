package server

import (
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestLoadEnvOnly_Defaults(t *testing.T) {
	// Clear any inherited env vars that could interfere with zero-value defaults.
	envVars := []string{
		"PORT", "SERVER_HOST", "SERVER_READ_TIMEOUT", "SERVER_WRITE_TIMEOUT", "SERVER_TRUSTED_PROXIES",
		"DATABASE_URL",
		"REDIS_DB", "REDIS_PASSWORD", "REDIS_URL",
		"BETTER_AUTH_URL", "INTERNAL_API_KEY",
		"RESEND_API_KEY", "RESEND_FROM_EMAIL", "RESEND_FROM_NAME",
		"EMAIL_IMAGE_BASE_URL", "EMAIL_APP_URL", "EMAIL_SUPPORT_EMAIL", "EMAIL_SUPPORT_PHONE",
		"APP_ENV", "APP_DEBUG", "APP_ALLOWED_ORIGINS",
	}
	for _, k := range envVars {
		t.Setenv(k, "")
	}

	cfg, err := LoadEnvOnly()
	require.NoError(t, err)
	require.NotNil(t, cfg)

	assert.Equal(t, 0, cfg.Server.Port)
	assert.Empty(t, cfg.Server.Host)
	assert.Empty(t, cfg.Server.TrustedProxies)
	assert.Empty(t, cfg.Database.URL)
	assert.Equal(t, 0, cfg.Redis.DB)
	assert.Empty(t, cfg.Redis.Password)
	assert.Empty(t, cfg.Redis.URL)
	assert.Empty(t, cfg.Auth.BetterAuthURL)
	assert.Empty(t, cfg.Auth.InternalAuthSecret)
	assert.Empty(t, cfg.Email.ResendAPIKey)
	assert.Empty(t, cfg.Email.FromEmail)
	assert.Empty(t, cfg.Email.FromName)
	assert.Empty(t, cfg.Email.ImageBaseURL)
	assert.Empty(t, cfg.Email.AppURL)
	assert.Empty(t, cfg.Email.SupportEmail)
	assert.Empty(t, cfg.Email.SupportPhone)
	assert.Empty(t, cfg.App.Env)
	assert.False(t, cfg.App.Debug)
	assert.Empty(t, cfg.App.AllowedOrigins)
}

func TestLoadEnvOnly_PopulatedEnv(t *testing.T) {
	t.Setenv("PORT", "8080")
	t.Setenv("SERVER_HOST", "0.0.0.0")
	t.Setenv("SERVER_READ_TIMEOUT", "15s")
	t.Setenv("SERVER_WRITE_TIMEOUT", "30s")
	t.Setenv("SERVER_TRUSTED_PROXIES", "10.0.0.1,172.16.0.0/12")

	t.Setenv("DATABASE_URL", "postgres://user:pass@localhost:5432/merki?sslmode=disable")

	t.Setenv("REDIS_DB", "2")
	t.Setenv("REDIS_PASSWORD", "s3cr3t")
	t.Setenv("REDIS_URL", "redis://localhost:6379")

	t.Setenv("BETTER_AUTH_URL", "http://localhost:3001")
	t.Setenv("INTERNAL_API_KEY", "internal-key-xyz")

	t.Setenv("RESEND_API_KEY", "re_test_123")
	t.Setenv("RESEND_FROM_EMAIL", "hola@somosmerki.app")
	t.Setenv("RESEND_FROM_NAME", "Merki")
	t.Setenv("EMAIL_IMAGE_BASE_URL", "https://cdn.somosmerki.app")
	t.Setenv("EMAIL_APP_URL", "https://app.somosmerki.app")
	t.Setenv("EMAIL_SUPPORT_EMAIL", "ayuda@somosmerki.app")
	t.Setenv("EMAIL_SUPPORT_PHONE", "+58 412-555-0199")

	t.Setenv("APP_ENV", "production")
	t.Setenv("APP_DEBUG", "true")
	t.Setenv("APP_ALLOWED_ORIGINS", "https://somosmerki.app,https://admin.somosmerki.app")

	cfg, err := LoadEnvOnly()
	require.NoError(t, err)
	require.NotNil(t, cfg)

	assert.Equal(t, 8080, cfg.Server.Port)
	assert.Equal(t, "0.0.0.0", cfg.Server.Host)
	assert.Equal(t, "15s", cfg.Server.ReadTimeout)
	assert.Equal(t, "30s", cfg.Server.WriteTimeout)
	assert.Equal(t, []string{"10.0.0.1", "172.16.0.0/12"}, cfg.Server.TrustedProxies)

	assert.Equal(t, "postgres://user:pass@localhost:5432/merki?sslmode=disable", cfg.Database.URL)

	assert.Equal(t, 2, cfg.Redis.DB)
	assert.Equal(t, "s3cr3t", cfg.Redis.Password)
	assert.Equal(t, "redis://localhost:6379", cfg.Redis.URL)

	assert.Equal(t, "http://localhost:3001", cfg.Auth.BetterAuthURL)
	assert.Equal(t, "internal-key-xyz", cfg.Auth.InternalAuthSecret)

	assert.Equal(t, "re_test_123", cfg.Email.ResendAPIKey)
	assert.Equal(t, "hola@somosmerki.app", cfg.Email.FromEmail)
	assert.Equal(t, "Merki", cfg.Email.FromName)
	assert.Equal(t, "https://cdn.somosmerki.app", cfg.Email.ImageBaseURL)
	assert.Equal(t, "https://app.somosmerki.app", cfg.Email.AppURL)
	assert.Equal(t, "ayuda@somosmerki.app", cfg.Email.SupportEmail)
	assert.Equal(t, "+58 412-555-0199", cfg.Email.SupportPhone)

	assert.Equal(t, "production", cfg.App.Env)
	assert.True(t, cfg.App.Debug)
	assert.Equal(t, []string{"https://somosmerki.app", "https://admin.somosmerki.app"}, cfg.App.AllowedOrigins)
}

func TestLoadEnvOnly_IsolatedViperInstances(t *testing.T) {
	t.Setenv("PORT", "9001")
	t.Setenv("APP_ENV", "staging")
	cfg1, err := LoadEnvOnly()
	require.NoError(t, err)
	assert.Equal(t, 9001, cfg1.Server.Port)
	assert.Equal(t, "staging", cfg1.App.Env)

	t.Setenv("PORT", "9002")
	t.Setenv("APP_ENV", "development")
	cfg2, err := LoadEnvOnly()
	require.NoError(t, err)
	assert.Equal(t, 9002, cfg2.Server.Port)
	assert.Equal(t, "development", cfg2.App.Env)
}
