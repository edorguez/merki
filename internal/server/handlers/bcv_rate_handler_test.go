package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/internal/server/models"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

type stubBCVRateService struct {
	rate *models.BCVRate
	err  error
}

func (s *stubBCVRateService) GetLatestRate(context.Context) (*models.BCVRate, error) {
	if s.err != nil {
		return nil, s.err
	}
	return s.rate, nil
}
func (s *stubBCVRateService) ScrapeAndStore(context.Context) (*models.BCVRate, error) {
	return s.rate, s.err
}

func TestBCVRateHandler_GetLatestRate(t *testing.T) {
	rateID := uuid.New()
	validRate := &models.BCVRate{UsdRate: 5123, EurRate: 5567}
	validRate.ID = rateID

	tests := []struct {
		name       string
		svc        *stubBCVRateService
		wantStatus int
		wantSubstr string
	}{
		{
			name:       "success returns BIGINT cents rates",
			svc:        &stubBCVRateService{rate: validRate},
			wantStatus: http.StatusOK,
		},
		{
			name:       "not found returns 404 with Spanish message",
			svc:        &stubBCVRateService{err: apperrors.ErrNotFound},
			wantStatus: http.StatusNotFound,
			wantSubstr: "Tasa BCV no encontrada",
		},
		{
			name:       "unexpected error returns 500 with Spanish message",
			svc:        &stubBCVRateService{err: errors.New("db down")},
			wantStatus: http.StatusInternalServerError,
			wantSubstr: "error al obtener la tasa BCV",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			h := NewBCVRateHandler(tc.svc)
			router := gin.New()
			router.GET("/bcv-rate", h.GetLatestRate)

			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/bcv-rate", nil)
			router.ServeHTTP(w, req)

			assert.Equal(t, tc.wantStatus, w.Code)
			if tc.wantSubstr != "" {
				assert.Contains(t, w.Body.String(), tc.wantSubstr)
				return
			}

			var envelope struct {
				Data dto.BCVRateResponse `json:"data"`
			}
			require.NoError(t, json.Unmarshal(w.Body.Bytes(), &envelope))
			assert.Equal(t, int64(5123), envelope.Data.UsdRate)
			assert.Equal(t, int64(5567), envelope.Data.EurRate)
		})
	}
}
