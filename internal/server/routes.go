package server

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"go.uber.org/zap"

	"github.com/edorguez/merki/internal/server/handlers"
	internalmiddleware "github.com/edorguez/merki/internal/server/middleware"
	"github.com/edorguez/merki/internal/server/services"
	"github.com/edorguez/merki/pkg/logger"
	pkgmiddleware "github.com/edorguez/merki/pkg/middleware"
	"github.com/edorguez/merki/pkg/session"
)

const maxRequestBodyBytes int64 = 1 << 20 // 1 MB

// RouteOptions holds runtime options and dependencies for SetupRoutes.
type RouteOptions struct {
	Ctx            context.Context
	AllowedOrigins []string
	TrustedProxies []string
	SessionStore   session.Store
	HTTPClient     *http.Client
}

// SetupRoutes configures the Gin router, global middleware, and all API routes.
func SetupRoutes(
	authService services.AuthService,
	cartService services.CartService,
	syncService services.SyncService,
	paymentService services.PaymentService,
	rejectionReasonService services.RejectionReasonService,
	paymentStatusService services.PaymentStatusService,
	supermarketService services.SupermarketService,
	bcvRateService services.BCVRateService,
	betterAuthURL string,
	internalAuthSecret string,
	log *logger.Logger,
	opts RouteOptions,
) *gin.Engine {
	ctx := opts.Ctx
	if ctx == nil {
		ctx = context.Background()
	}

	router := gin.New()

	proxies := normalizeStringSlice(opts.TrustedProxies)
	if err := router.SetTrustedProxies(proxies); err != nil {
		if log != nil {
			log.Error("failed to set trusted proxies; falling back to nil", zap.Error(err))
		}
		_ = router.SetTrustedProxies(nil)
	}

	router.Use(gin.Recovery())
	router.Use(pkgmiddleware.LoggingMiddleware(log))
	router.Use(corsMiddleware(opts.AllowedOrigins))
	router.Use(maxBodySizeMiddleware(maxRequestBodyBytes))

	rateLimiter := pkgmiddleware.NewRateLimiter(ctx, 100, 200)
	router.Use(rateLimiter.Middleware())

	authHandler := handlers.NewAuthHandler(authService, syncService)
	cartHandler := handlers.NewCartHandler(cartService)
	syncHandler := handlers.NewSyncHandler(syncService, log)
	paymentHandler := handlers.NewPaymentHandler(paymentService)
	rejectionReasonHandler := handlers.NewRejectionReasonHandler(rejectionReasonService)
	paymentStatusHandler := handlers.NewPaymentStatusHandler(paymentStatusService)
	supermarketHandler := handlers.NewSupermarketHandler(supermarketService)
	bcvRateHandler := handlers.NewBCVRateHandler(bcvRateService)

	authMiddleware := internalmiddleware.NewAuthMiddleware(authService, betterAuthURL, opts.SessionStore, opts.HTTPClient)

	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status":    "ok",
			"timestamp": time.Now().Unix(),
		})
	})

	apiV1 := router.Group("/api/v1")
	{
		// Internal service-to-service endpoints (auth-server → Go). These are
		// reachable from the public internet, so they require a shared secret
		// instead of a user session.
		internalAuth := apiV1.Group("/auth/internal")
		internalAuth.Use(internalmiddleware.InternalAuthMiddleware(internalAuthSecret))
		{
			internalAuth.POST("/send-reset-password-email", authHandler.RequestPasswordReset)
		}

		// Dual-auth migration endpoint: accepts either the shared internal API
		// key (auth-server) or a validated anonymous user session (safe transition).
		apiV1.POST(
			"/auth/internal/migrate-user-data",
			internalmiddleware.InternalOrSessionMiddleware(internalAuthSecret, authMiddleware),
			authHandler.MigrateUserData,
		)

		protected := apiV1.Group("")
		protected.Use(authMiddleware.Handler())
		{
			protected.POST("/auth/sync", authHandler.SyncUser)
			protected.GET("/auth/me", authHandler.GetMe)
			protected.DELETE("/auth/me", authHandler.DeleteAccount)

			cartsGroup := protected.Group("/carts")
			{
				cartsGroup.POST("", cartHandler.CreateCart)
				cartsGroup.GET("", cartHandler.GetCarts)
				cartsGroup.GET("/:cartId", cartHandler.GetCartDetail)
				cartsGroup.POST("/:cartId/checkout", cartHandler.CheckoutCart)
			}

			cartProductsGroup := protected.Group("/cart-products")
			{
				cartProductsGroup.POST("", cartHandler.AddProduct)
				cartProductsGroup.PUT("/:cartProductId", cartHandler.UpdateCartProduct)
				cartProductsGroup.PUT("/:cartProductId/quantity", cartHandler.UpdateProductQuantity)
				cartProductsGroup.DELETE("/:cartProductId", cartHandler.RemoveProduct)
			}

			syncGroup := protected.Group("/sync")
			{
				syncGroup.POST("", syncHandler.ProcessSync)
			}

			paymentsGroup := protected.Group("/payments")
			{
				paymentsGroup.POST("", paymentHandler.CreatePayment)
				paymentsGroup.GET("/:paymentId", paymentHandler.GetPaymentByID)
				paymentsGroup.GET("/by-user/:userId", paymentHandler.GetPaymentsByUserID)

				adminPayments := paymentsGroup.Group("")
				adminPayments.Use(internalmiddleware.AdminRoleMiddleware())
				{
					adminPayments.GET("", paymentHandler.GetAllPayments)
					adminPayments.GET("/by-email/:email", paymentHandler.GetPaymentsByEmail)
					adminPayments.PUT("/:paymentId", paymentHandler.UpdatePayment)
					adminPayments.DELETE("/:paymentId", paymentHandler.DeletePayment)
				}
			}

			adminEndpoints := protected.Group("")
			adminEndpoints.Use(internalmiddleware.AdminRoleMiddleware())
			{
				adminEndpoints.GET("/rejection-reasons", rejectionReasonHandler.GetAll)
				adminEndpoints.GET("/payment-statuses", paymentStatusHandler.GetAll)
			}

			supermarketsGroup := protected.Group("/supermarkets")
			{
				supermarketsGroup.POST("", supermarketHandler.CreateSupermarket)
				supermarketsGroup.GET("", supermarketHandler.GetAllSupermarkets)
				supermarketsGroup.GET("/:supermarketId", supermarketHandler.GetSupermarketByID)
			}

			protected.GET("/bcv-rates", bcvRateHandler.GetLatestRate)
		}

		apiV1.GET("/", func(c *gin.Context) {
			c.JSON(http.StatusOK, gin.H{
				"message": "Merki API v1",
				"version": "1.0.0",
			})
		})
	}

	return router
}

func normalizeStringSlice(in []string) []string {
	var out []string
	for _, item := range in {
		trimmed := strings.TrimSpace(item)
		if trimmed != "" {
			out = append(out, trimmed)
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

func maxBodySizeMiddleware(limit int64) gin.HandlerFunc {
	return func(c *gin.Context) {
		if c.Request.Body != nil {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, limit)
		}
		c.Next()
	}
}

func corsMiddleware(allowedOrigins []string) gin.HandlerFunc {
	allowed := make(map[string]struct{}, len(allowedOrigins))
	allowWildcard := false
	for _, raw := range allowedOrigins {
		origin := strings.TrimSpace(raw)
		if origin == "" {
			continue
		}
		if origin == "*" {
			allowWildcard = true
			continue
		}
		allowed[origin] = struct{}{}
	}

	return func(c *gin.Context) {
		c.Writer.Header().Add("Vary", "Origin")

		origin := c.GetHeader("Origin")
		if origin != "" {
			if _, ok := allowed[origin]; ok {
				c.Writer.Header().Set("Access-Control-Allow-Origin", origin)
				c.Writer.Header().Set("Access-Control-Allow-Credentials", "true")
			} else if allowWildcard {
				// Never combine wildcard "*" with Access-Control-Allow-Credentials: true.
				c.Writer.Header().Set("Access-Control-Allow-Origin", "*")
			}
		}

		c.Writer.Header().Set("Access-Control-Allow-Headers", "Content-Type, Content-Length, Accept-Encoding, X-CSRF-Token, Authorization, accept, origin, Cache-Control, X-Requested-With, X-User-ID, X-User-Email, X-Auth-Provider")
		c.Writer.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS, GET, PUT, DELETE, PATCH")

		if c.Request.Method == http.MethodOptions {
			c.AbortWithStatus(http.StatusNoContent)
			return
		}

		c.Next()
	}
}
