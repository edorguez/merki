package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/internal/server/services"
	"github.com/edorguez/merki/pkg/constants"
)

type stubPaymentService struct {
	paymentToReturn *models.Payment
	paginatedItems  []*models.Payment
	paginatedTotal  int64
	gotPage         int
	gotPageSize     int
	updateErr       error
	createCalled    bool
}

func (s *stubPaymentService) CreatePayment(_ context.Context, p *models.Payment) (*models.Payment, error) {
	s.createCalled = true
	p.ID = uuid.New()
	return p, nil
}
func (s *stubPaymentService) FindByID(context.Context, uuid.UUID) (*models.Payment, error) {
	return s.paymentToReturn, nil
}
func (s *stubPaymentService) FindAllPaginated(_ context.Context, page, pageSize int, _, _ string) ([]*models.Payment, int64, error) {
	s.gotPage = page
	s.gotPageSize = pageSize
	return s.paginatedItems, s.paginatedTotal, nil
}
func (s *stubPaymentService) FindByUserID(context.Context, uuid.UUID) ([]*models.Payment, error) {
	return nil, nil
}
func (s *stubPaymentService) FindByUserIDAndStatus(context.Context, uuid.UUID, uuid.UUID) ([]*models.Payment, error) {
	return nil, nil
}
func (s *stubPaymentService) FindByEmail(context.Context, string) ([]*models.Payment, error) {
	return nil, nil
}
func (s *stubPaymentService) UpdatePayment(context.Context, uuid.UUID, dto.UpdatePaymentRequest) (*models.Payment, error) {
	if s.updateErr != nil {
		return nil, s.updateErr
	}
	return s.paymentToReturn, nil
}
func (s *stubPaymentService) DeletePayment(context.Context, uuid.UUID) error { return nil }
func (s *stubPaymentService) Wait()                                          {}

func TestPaymentHandler_GetPaymentByID_IDOR(t *testing.T) {
	ownerID := uuid.New()
	otherID := uuid.New()
	paymentID := uuid.New()

	payment := &models.Payment{
		UserID:         ownerID,
		NumberOfMonths: 1,
		PaidAt:         time.Now(),
	}
	payment.ID = paymentID

	tests := []struct {
		name       string
		authUserID uuid.UUID
		role       string
		wantStatus int
	}{
		{name: "owner allowed", authUserID: ownerID, role: "user", wantStatus: http.StatusOK},
		{name: "admin allowed", authUserID: otherID, role: "admin", wantStatus: http.StatusOK},
		{name: "staff allowed", authUserID: otherID, role: "staff", wantStatus: http.StatusOK},
		{name: "unrelated user blocked with 403", authUserID: otherID, role: "user", wantStatus: http.StatusForbidden},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			h := NewPaymentHandler(&stubPaymentService{paymentToReturn: payment})
			router := gin.New()
			router.GET("/payments/:paymentId", func(c *gin.Context) {
				c.Set(constants.CtxUserIDKey, tc.authUserID.String())
				c.Set(constants.CtxUserRoleKey, tc.role)
				c.Next()
			}, h.GetPaymentByID)

			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/payments/"+paymentID.String(), nil)
			router.ServeHTTP(w, req)
			assert.Equal(t, tc.wantStatus, w.Code)
		})
	}
}

func TestPaymentHandler_CreatePayment_BlocksAnonymousGuest(t *testing.T) {
	anon := &models.User{IsAnonymous: true}
	anon.ID = uuid.New()

	svc := &stubPaymentService{}
	h := NewPaymentHandler(svc)

	router := gin.New()
	router.POST("/payments", func(c *gin.Context) {
		c.Set(constants.CtxUserKey, anon)
		c.Next()
	}, h.CreatePayment)

	body, _ := json.Marshal(dto.CreatePaymentRequest{
		NumberOfMonths:  1,
		ReferenceNumber: "123456",
		BankName:        "Banesco",
		AmountBs:        10000,
		AmountUsd:       200,
		PriceBcv:        5000,
		Identification:  "V-12345678",
		PaidAt:          time.Now().Format(time.RFC3339),
	})
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/payments", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusForbidden, w.Code)
	assert.Contains(t, w.Body.String(), "cuenta registrada")
	assert.False(t, svc.createCalled)
}

func TestPaymentHandler_GetAllPayments_NormalizedPagination(t *testing.T) {
	tests := []struct {
		name         string
		query        string
		wantPage     int
		wantPageSize int
	}{
		{name: "negative page and zero pageSize clamped to defaults", query: "?page=-5&pageSize=0", wantPage: 1, wantPageSize: 10},
		{name: "oversized pageSize clamped to 100", query: "?page=2&pageSize=500", wantPage: 2, wantPageSize: 100},
		{name: "valid values preserved", query: "?page=3&pageSize=25", wantPage: 3, wantPageSize: 25},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			svc := &stubPaymentService{}
			h := NewPaymentHandler(svc)

			router := gin.New()
			router.GET("/payments", h.GetAllPayments)

			w := httptest.NewRecorder()
			req := httptest.NewRequest(http.MethodGet, "/payments"+tc.query, nil)
			router.ServeHTTP(w, req)

			require.Equal(t, http.StatusOK, w.Code)
			assert.Equal(t, tc.wantPage, svc.gotPage)
			assert.Equal(t, tc.wantPageSize, svc.gotPageSize)

			var envelope struct {
				Data dto.PaginatedResponse[dto.PaymentResponse] `json:"data"`
			}
			require.NoError(t, json.Unmarshal(w.Body.Bytes(), &envelope))
			assert.Equal(t, tc.wantPage, envelope.Data.Page)
			assert.Equal(t, tc.wantPageSize, envelope.Data.PageSize)
		})
	}
}

func TestPaymentHandler_UpdatePayment_MissingRejectionReasonReturns400(t *testing.T) {
	svc := &stubPaymentService{updateErr: services.ErrRejectionReasonRequired}
	h := NewPaymentHandler(svc)

	router := gin.New()
	router.PUT("/payments/:paymentId", h.UpdatePayment)

	body, _ := json.Marshal(dto.UpdatePaymentRequest{
		StatusID: models.RejectedStatusID,
	})
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPut, "/payments/"+uuid.NewString(), bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	assert.Equal(t, http.StatusBadRequest, w.Code)
	assert.Contains(t, w.Body.String(), "motivo de rechazo")
}
