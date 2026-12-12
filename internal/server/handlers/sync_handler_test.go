package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/pkg/constants"
	"github.com/edorguez/merki/pkg/logger"
)

type stubSyncService struct {
	gotUserID uuid.UUID
	gotOps    []dto.SyncOperation
	resp      *dto.SyncResponse
	err       error
}

func (s *stubSyncService) ProcessSync(_ context.Context, userID uuid.UUID, ops []dto.SyncOperation) (*dto.SyncResponse, error) {
	s.gotUserID = userID
	s.gotOps = ops
	return s.resp, s.err
}
func (s *stubSyncService) MigrateUserData(context.Context, uuid.UUID, uuid.UUID, []dto.SyncOperation) (*dto.SyncResponse, error) {
	return s.resp, s.err
}

func TestSyncHandler_ProcessSync(t *testing.T) {
	userID := uuid.New()
	nopLog := &logger.Logger{Logger: zap.NewNop()}

	t.Run("valid batch calls syncService and returns results", func(t *testing.T) {
		svc := &stubSyncService{
			resp: &dto.SyncResponse{
				Results: []dto.SyncResult{{Success: true, LocalID: "local_1"}},
			},
		}
		h := NewSyncHandler(svc, nopLog)

		router := gin.New()
		router.POST("/sync", func(c *gin.Context) {
			c.Set(constants.CtxUserIDKey, userID.String())
			c.Next()
		}, h.ProcessSync)

		body, _ := json.Marshal(dto.SyncRequest{
			Operations: []dto.SyncOperation{{
				Table:   dto.SyncTableCarts,
				Action:  dto.SyncOpInsert,
				LocalID: "local_1",
				Payload: map[string]any{"hasBudget": false},
			}},
		})
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/sync", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(w, req)

		require.Equal(t, http.StatusOK, w.Code)
		assert.Equal(t, userID, svc.gotUserID)
		assert.Len(t, svc.gotOps, 1)
	})

	t.Run("batch exceeding 100 operations rejected with 400 Spanish validation error", func(t *testing.T) {
		svc := &stubSyncService{}
		h := NewSyncHandler(svc, nopLog)

		router := gin.New()
		router.POST("/sync", func(c *gin.Context) {
			c.Set(constants.CtxUserIDKey, userID.String())
			c.Next()
		}, h.ProcessSync)

		ops := make([]dto.SyncOperation, 101)
		body, _ := json.Marshal(dto.SyncRequest{Operations: ops})
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/sync", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(w, req)

		assert.Equal(t, http.StatusBadRequest, w.Code)
		assert.Contains(t, w.Body.String(), "menor o igual a 100")
	})

	t.Run("unauthenticated request returns 401", func(t *testing.T) {
		h := NewSyncHandler(&stubSyncService{}, nopLog)
		router := gin.New()
		router.POST("/sync", h.ProcessSync)

		body, _ := json.Marshal(dto.SyncRequest{
			Operations: []dto.SyncOperation{{Table: dto.SyncTableCarts, Action: dto.SyncOpInsert}},
		})
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/sync", bytes.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(w, req)

		assert.Equal(t, http.StatusUnauthorized, w.Code)
	})
}
