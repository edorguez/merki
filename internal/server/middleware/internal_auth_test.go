package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
)

func init() {
	gin.SetMode(gin.TestMode)
}

func TestInternalAuthMiddleware(t *testing.T) {
	tests := []struct {
		name       string
		secret     string
		authHeader string
		wantStatus int
		wantCalled bool
	}{
		{
			name:       "empty configured secret always rejects even with matching empty bearer",
			secret:     "",
			authHeader: "Bearer ",
			wantStatus: http.StatusUnauthorized,
			wantCalled: false,
		},
		{
			name:       "missing Authorization header returns 401",
			secret:     "super-secret-key",
			authHeader: "",
			wantStatus: http.StatusUnauthorized,
			wantCalled: false,
		},
		{
			name:       "wrong scheme returns 401",
			secret:     "super-secret-key",
			authHeader: "Basic super-secret-key",
			wantStatus: http.StatusUnauthorized,
			wantCalled: false,
		},
		{
			name:       "wrong bearer token returns 401",
			secret:     "super-secret-key",
			authHeader: "Bearer wrong-secret",
			wantStatus: http.StatusUnauthorized,
			wantCalled: false,
		},
		{
			name:       "valid bearer token allows request through",
			secret:     "super-secret-key",
			authHeader: "Bearer super-secret-key",
			wantStatus: http.StatusOK,
			wantCalled: true,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			called := false
			router := gin.New()
			router.Use(InternalAuthMiddleware(tc.secret))
			router.POST("/internal", func(c *gin.Context) {
				called = true
				c.Status(http.StatusOK)
			})

			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodPost, "/internal", nil)
			if tc.authHeader != "" {
				req.Header.Set("Authorization", tc.authHeader)
			}
			router.ServeHTTP(w, req)

			assert.Equal(t, tc.wantStatus, w.Code)
			assert.Equal(t, tc.wantCalled, called)
		})
	}
}
