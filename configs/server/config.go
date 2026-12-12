package server

import (
	"fmt"
	"os"

	"github.com/joho/godotenv"
	"github.com/spf13/viper"
)

// Config holds all configuration for the application.
type Config struct {
	Server   ServerConfig
	Database DatabaseConfig
	Redis    RedisConfig
	App      AppConfig
	Auth     AuthConfig
	Email    EmailConfig
}

// ServerConfig holds HTTP server configuration.
type ServerConfig struct {
	Port           int      `mapstructure:"port"`
	Host           string   `mapstructure:"host"`
	ReadTimeout    string   `mapstructure:"read_timeout"`
	WriteTimeout   string   `mapstructure:"write_timeout"`
	TrustedProxies []string `mapstructure:"trusted_proxies"`
}

// DatabaseConfig holds PostgreSQL database configuration.
type DatabaseConfig struct {
	URL string `mapstructure:"url"`
}

// RedisConfig holds Redis cache configuration.
type RedisConfig struct {
	DB       int    `mapstructure:"db"`
	Password string `mapstructure:"password"`
	URL      string `mapstructure:"url"`
}

// AuthConfig holds better-auth integration configuration.
type AuthConfig struct {
	BetterAuthURL      string `mapstructure:"better_auth_url"`
	InternalAuthSecret string `mapstructure:"internal_auth_secret"`
}

// EmailConfig holds Resend email service configuration.
type EmailConfig struct {
	ResendAPIKey string `mapstructure:"resend_api_key"`
	FromEmail    string `mapstructure:"from_email"`
	FromName     string `mapstructure:"from_name"`
	ImageBaseURL string `mapstructure:"image_base_url"`
	AppURL       string `mapstructure:"app_url"`
	SupportEmail string `mapstructure:"support_email"`
	SupportPhone string `mapstructure:"support_phone"`
}

// AppConfig holds general application configuration.
type AppConfig struct {
	Env            string   `mapstructure:"env"`
	Debug          bool     `mapstructure:"debug"`
	AllowedOrigins []string `mapstructure:"allowed_origins"`
}

// bindEnvVars binds environment variables to a local viper instance.
func bindEnvVars(v *viper.Viper) error {
	bindings := []struct {
		key string
		env string
	}{
		// Server
		{"server.port", "PORT"},
		{"server.host", "SERVER_HOST"},
		{"server.read_timeout", "SERVER_READ_TIMEOUT"},
		{"server.write_timeout", "SERVER_WRITE_TIMEOUT"},
		{"server.trusted_proxies", "SERVER_TRUSTED_PROXIES"},

		// Database
		{"database.url", "DATABASE_URL"},

		// Redis
		{"redis.db", "REDIS_DB"},
		{"redis.password", "REDIS_PASSWORD"},
		{"redis.url", "REDIS_URL"},

		// Auth (better-auth integration)
		{"auth.better_auth_url", "BETTER_AUTH_URL"},
		{"auth.internal_auth_secret", "INTERNAL_API_KEY"},

		// Email (Resend)
		{"email.resend_api_key", "RESEND_API_KEY"},
		{"email.from_email", "RESEND_FROM_EMAIL"},
		{"email.from_name", "RESEND_FROM_NAME"},
		{"email.image_base_url", "EMAIL_IMAGE_BASE_URL"},
		{"email.app_url", "EMAIL_APP_URL"},
		{"email.support_email", "EMAIL_SUPPORT_EMAIL"},
		{"email.support_phone", "EMAIL_SUPPORT_PHONE"},

		// App
		{"app.env", "APP_ENV"},
		{"app.debug", "APP_DEBUG"},
		{"app.allowed_origins", "APP_ALLOWED_ORIGINS"},
	}

	for _, b := range bindings {
		if err := v.BindEnv(b.key, b.env); err != nil {
			return fmt.Errorf("failed to bind %s: %w", b.env, err)
		}
	}

	return nil
}

// Load loads configuration from an optional .env file and environment variables.
func Load() (*Config, error) {
	// .env is optional — production env vars come from Docker containers
	if err := godotenv.Load(); err != nil && !os.IsNotExist(err) {
		return nil, fmt.Errorf("failed to load .env file: %w", err)
	}

	return LoadEnvOnly()
}

// LoadEnvOnly loads configuration exclusively from environment variables without
// reading any .env file or mutating global viper state.
func LoadEnvOnly() (*Config, error) {
	v := viper.New()
	v.AutomaticEnv()

	if err := bindEnvVars(v); err != nil {
		return nil, fmt.Errorf("failed to bind environment variables: %w", err)
	}

	var cfg Config
	if err := v.Unmarshal(&cfg); err != nil {
		return nil, fmt.Errorf("failed to unmarshal config: %w", err)
	}

	return &cfg, nil
}
