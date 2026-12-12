package middleware

import (
	"time"

	"github.com/edorguez/merki/pkg/logger"
	"github.com/gin-gonic/gin"
	"go.uber.org/zap"
)

// LoggingMiddleware returns a Gin middleware that logs HTTP requests using the
// matched route template (falling back to the raw URL path when unmatched) so
// path parameters containing PII such as emails are not written to access logs.
func LoggingMiddleware(log *logger.Logger) gin.HandlerFunc {
	if log == nil {
		return func(c *gin.Context) {
			c.Next()
		}
	}

	return func(c *gin.Context) {
		start := time.Now()

		c.Next()

		latency := time.Since(start)
		path := c.FullPath()
		if path == "" {
			path = c.Request.URL.Path
		}

		log.Info("HTTP request",
			zap.String("method", c.Request.Method),
			zap.String("path", path),
			zap.Int("status", c.Writer.Status()),
			zap.String("client_ip", c.ClientIP()),
			zap.String("user_agent", c.Request.UserAgent()),
			zap.Duration("latency", latency),
		)
	}
}
