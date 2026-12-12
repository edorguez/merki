package handlers

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/pkg/constants"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

type stubSupermarketService struct {
	sm  *models.Supermarket
	err error
}

func (s *stubSupermarketService) Create(_ context.Context, sm *models.Supermarket) (*models.Supermarket, error) {
	return sm, s.err
}
func (s *stubSupermarketService) FindByID(context.Context, uuid.UUID) (*models.Supermarket, error) {
	if s.err != nil {
		return nil, s.err
	}
	return s.sm, nil
}
func (s *stubSupermarketService) FindAll(context.Context, uuid.UUID) ([]*models.Supermarket, error) {
	return nil, s.err
}

func TestSupermarketHandler_GetSupermarketByID_Privacy(t *testing.T) {
	ownerID := uuid.New()
	otherID := uuid.New()
	smID := uuid.New()

	tests := []struct {
		name       string
		sm         *models.Supermarket
		svcErr     error
		authUserID uuid.UUID
		wantStatus int
	}{
		{
			name:       "seeded global supermarket (UserID == nil) accessible to any user",
			sm:         &models.Supermarket{Name: "Excelsior", IsCustom: false, UserID: nil},
			authUserID: otherID,
			wantStatus: http.StatusOK,
		},
		{
			name:       "own custom supermarket accessible to owner",
			sm:         &models.Supermarket{Name: "Mi Bodega", IsCustom: true, UserID: &ownerID},
			authUserID: ownerID,
			wantStatus: http.StatusOK,
		},
		{
			name:       "another user's custom supermarket returns 403 Forbidden",
			sm:         &models.Supermarket{Name: "Bodega Privada", IsCustom: true, UserID: &ownerID},
			authUserID: otherID,
			wantStatus: http.StatusForbidden,
		},
		{
			name:       "missing supermarket returns 404",
			svcErr:     apperrors.ErrNotFound,
			authUserID: ownerID,
			wantStatus: http.StatusNotFound,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if tc.sm != nil {
				tc.sm.ID = smID
			}
			h := NewSupermarketHandler(&stubSupermarketService{sm: tc.sm, err: tc.svcErr})

			router := gin.New()
			router.GET("/supermarkets/:supermarketId", func(c *gin.Context) {
				c.Set(constants.CtxUserIDKey, tc.authUserID.String())
				c.Next()
			}, h.GetSupermarketByID)

			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/supermarkets/"+smID.String(), nil)
			router.ServeHTTP(w, req)

			assert.Equal(t, tc.wantStatus, w.Code)
		})
	}
}
