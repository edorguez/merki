package main

import (
	"context"
	"errors"
	"net/http"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	goredis "github.com/redis/go-redis/v9"
	"go.uber.org/zap"

	serverconfig "github.com/edorguez/merki/configs/server"
	"github.com/edorguez/merki/internal/cron"
	"github.com/edorguez/merki/internal/server"
	"github.com/edorguez/merki/internal/server/email"
	"github.com/edorguez/merki/internal/server/repository"
	"github.com/edorguez/merki/internal/server/services"
	"github.com/edorguez/merki/pkg/database/postgresql"
	pkgredis "github.com/edorguez/merki/pkg/database/redis"
	"github.com/edorguez/merki/pkg/logger"
	"github.com/edorguez/merki/pkg/session"
)

const (
	defaultReadHeaderTimeout = 10 * time.Second
	defaultReadTimeout       = 15 * time.Second
	defaultWriteTimeout      = 30 * time.Second
	defaultIdleTimeout       = 60 * time.Second
	defaultHTTPClientTimeout = 10 * time.Second
	defaultShutdownTimeout   = 30 * time.Second
)

func parseDurationOrDefault(raw string, fallback time.Duration) time.Duration {
	if raw == "" {
		return fallback
	}
	d, err := time.ParseDuration(raw)
	if err != nil || d <= 0 {
		return fallback
	}
	return d
}

func main() {
	cfg, err := serverconfig.Load()
	if err != nil {
		logger.New(false).Fatal("Failed to load config", zap.Error(err))
	}

	log := logger.New(cfg.App.Debug)
	defer func() { _ = log.Sync() }()

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	db, err := postgresql.Connect(postgresql.Config{
		URL:          cfg.Database.URL,
		MaxOpenConns: 25,
		MaxIdleConns: 10,
	})
	if err != nil {
		log.Fatal("Failed to connect to PostgreSQL", zap.Error(err))
	}
	sqlDB, err := db.DB()
	if err != nil {
		log.Fatal("Failed to access underlying SQL DB", zap.Error(err))
	}
	defer func() {
		if err := sqlDB.Close(); err != nil {
			log.Error("Failed to close PostgreSQL connection", zap.Error(err))
		}
	}()

	var redisClient goredis.UniversalClient
	if cfg.Redis.URL != "" {
		redisClient, err = pkgredis.Connect(pkgredis.Config{
			URL:      cfg.Redis.URL,
			Password: cfg.Redis.Password,
			DB:       cfg.Redis.DB,
		})
		if err != nil {
			log.Fatal("Failed to connect to Redis", zap.Error(err))
		}
		defer func() {
			if err := pkgredis.Close(redisClient); err != nil {
				log.Error("Failed to close Redis connection", zap.Error(err))
			}
		}()
	}

	sessionStore := session.NewRedisStore(redisClient)
	httpClient := &http.Client{Timeout: defaultHTTPClientTimeout}

	txManager := repository.NewTxManager(db)
	userRepo := repository.NewUserRepository(db)
	supermarketRepo := repository.NewSupermarketRepository(db)
	productRepo := repository.NewProductRepository(db)
	cartRepo := repository.NewCartRepository(db)
	cartProductRepo := repository.NewCartProductRepository(db)
	paymentRepo := repository.NewPaymentRepository(db)
	rejectionReasonRepo := repository.NewRejectionReasonRepository(db)
	paymentStatusRepo := repository.NewPaymentStatusRepository(db)
	bcvRateRepo := repository.NewBCVRateRepository(db)

	emailSvc := email.NewService(email.Config{
		ResendAPIKey: cfg.Email.ResendAPIKey,
		FromEmail:    cfg.Email.FromEmail,
		FromName:     cfg.Email.FromName,
		ImageBaseURL: cfg.Email.ImageBaseURL,
		AppURL:       cfg.Email.AppURL,
		SupportEmail: cfg.Email.SupportEmail,
		SupportPhone: cfg.Email.SupportPhone,
	}, log.Logger)

	authService := services.NewAuthService(userRepo, txManager, emailSvc, log.Logger, cfg.Auth.BetterAuthURL, cfg.Auth.InternalAuthSecret, sessionStore, httpClient)
	cartService := services.NewCartService(cartRepo, cartProductRepo, productRepo, supermarketRepo, txManager)
	syncService := services.NewSyncService(userRepo, cartRepo, cartProductRepo, productRepo, supermarketRepo, txManager, log.Logger)
	paymentService := services.NewPaymentService(paymentRepo, paymentStatusRepo, userRepo, txManager, authService, emailSvc, rejectionReasonRepo, log.Logger)
	rejectionReasonService := services.NewRejectionReasonService(rejectionReasonRepo)
	paymentStatusService := services.NewPaymentStatusService(paymentStatusRepo)
	supermarketService := services.NewSupermarketService(supermarketRepo)
	bcvRateService := services.NewBCVRateService(bcvRateRepo, log.Logger)

	go cron.StartBCVRateCron(ctx, bcvRateService, log.Logger)

	router := server.SetupRoutes(
		authService,
		cartService,
		syncService,
		paymentService,
		rejectionReasonService,
		paymentStatusService,
		supermarketService,
		bcvRateService,
		cfg.Auth.BetterAuthURL,
		cfg.Auth.InternalAuthSecret,
		log,
		server.RouteOptions{
			Ctx:            ctx,
			AllowedOrigins: cfg.App.AllowedOrigins,
			TrustedProxies: cfg.Server.TrustedProxies,
			SessionStore:   sessionStore,
			HTTPClient:     httpClient,
		},
	)

	readTimeout := parseDurationOrDefault(cfg.Server.ReadTimeout, defaultReadTimeout)
	writeTimeout := parseDurationOrDefault(cfg.Server.WriteTimeout, defaultWriteTimeout)

	addr := cfg.Server.Host + ":" + strconv.Itoa(cfg.Server.Port)
	srv := &http.Server{
		Addr:              addr,
		Handler:           router,
		ReadHeaderTimeout: defaultReadHeaderTimeout,
		ReadTimeout:       readTimeout,
		WriteTimeout:      writeTimeout,
		IdleTimeout:       defaultIdleTimeout,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Info("Starting server", zap.String("addr", addr))
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
	}()

	select {
	case <-ctx.Done():
		stop()
		log.Info("Shutting down server...")
	case err := <-errCh:
		log.Error("Server failed to start", zap.Error(err))
		return
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), defaultShutdownTimeout)
	defer cancel()

	if err := srv.Shutdown(shutdownCtx); err != nil {
		log.Error("Server forced to shutdown", zap.Error(err))
	}

	authService.Wait()
	paymentService.Wait()

	log.Info("Server exited")
}
