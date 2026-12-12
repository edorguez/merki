package dto

import (
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func int64Ptr(v int64) *int64 { return &v }
func boolPtr(v bool) *bool    { return &v }

func TestValidateRequest_SpanishMessages(t *testing.T) {
	validUUID := uuid.NewString()

	t.Run("required fields return Spanish message", func(t *testing.T) {
		errs := ValidateRequest(AddProductRequest{})
		require.NotNil(t, errs)
		assert.Equal(t, "el campo cartId es obligatorio", errs["cartId"])
		assert.Equal(t, "el campo supermarketId es obligatorio", errs["supermarketId"])
		assert.Equal(t, "el campo name es obligatorio", errs["name"])
		assert.Equal(t, "el campo priceUsd es obligatorio", errs["priceUsd"])
		assert.Equal(t, "el campo priceBs es obligatorio", errs["priceBs"])
		assert.Equal(t, "el campo quantity es obligatorio", errs["quantity"])
	})

	t.Run("string max vs numeric max use distinct Spanish phrasing", func(t *testing.T) {
		req := AddProductRequest{
			CartID:        validUUID,
			SupermarketID: validUUID,
			Name:          strings.Repeat("a", 101),
			PriceUsd:      int64Ptr(100),
			PriceBs:       int64Ptr(5000),
			Quantity:      10000,
		}
		errs := ValidateRequest(req)
		require.NotNil(t, errs)
		assert.Equal(t, "el campo name no puede exceder 100 caracteres", errs["name"])
		assert.Equal(t, "el campo quantity debe ser menor o igual a 9999", errs["quantity"])
	})

	t.Run("CreatePaymentRequest numberOfMonths > 12 returns numeric max Spanish message", func(t *testing.T) {
		req := CreatePaymentRequest{
			NumberOfMonths:  13,
			ReferenceNumber: "123456",
			BankName:        "Banesco",
			AmountBs:        10000,
			AmountUsd:       200,
			PriceBcv:        5000,
			Identification:  "V-12345678",
			PaidAt:          "2026-12-12T10:00:00Z",
		}
		errs := ValidateRequest(req)
		require.NotNil(t, errs)
		assert.Equal(t, "el campo numberOfMonths debe ser menor o igual a 12", errs["numberOfMonths"])
	})

	t.Run("AddProductRequest accepts 0 cents and rejects nil or negative cents", func(t *testing.T) {
		tests := []struct {
			name     string
			priceUsd *int64
			priceBs  *int64
			wantErrs map[string]string
		}{
			{
				name:     "zero cents accepted",
				priceUsd: int64Ptr(0),
				priceBs:  int64Ptr(0),
				wantErrs: nil,
			},
			{
				name:     "nil prices rejected as required",
				priceUsd: nil,
				priceBs:  nil,
				wantErrs: map[string]string{
					"priceUsd": "el campo priceUsd es obligatorio",
					"priceBs":  "el campo priceBs es obligatorio",
				},
			},
			{
				name:     "negative cents rejected with min=0 message",
				priceUsd: int64Ptr(-1),
				priceBs:  int64Ptr(-1),
				wantErrs: map[string]string{
					"priceUsd": "el campo priceUsd debe ser mayor o igual a 0",
					"priceBs":  "el campo priceBs debe ser mayor o igual a 0",
				},
			},
		}

		for _, tc := range tests {
			t.Run(tc.name, func(t *testing.T) {
				req := AddProductRequest{
					CartID:        validUUID,
					SupermarketID: validUUID,
					Name:          "Harina PAN",
					PriceUsd:      tc.priceUsd,
					PriceBs:       tc.priceBs,
					Quantity:      1,
				}
				errs := ValidateRequest(req)
				assert.Equal(t, tc.wantErrs, errs)
			})
		}
	})

	t.Run("CreateCartRequest budget struct validation", func(t *testing.T) {
		// Default (hasBudget nil -> true) requires budgetBs & budgetUsd.
		errs := ValidateRequest(CreateCartRequest{})
		require.NotNil(t, errs)
		assert.Contains(t, errs["budgetBs"], "obligatorio")
		assert.Contains(t, errs["budgetUsd"], "obligatorio")

		// Explicitly hasBudget=false allows nil budgets.
		assert.Nil(t, ValidateRequest(CreateCartRequest{HasBudget: boolPtr(false)}))
	})

	t.Run("SyncRequest Operations enforces min=1 and max=100", func(t *testing.T) {
		errsEmpty := ValidateRequest(SyncRequest{Operations: []SyncOperation{}})
		require.NotNil(t, errsEmpty)
		assert.Equal(t, "el campo operations debe ser mayor o igual a 1", errsEmpty["operations"])

		ops100 := make([]SyncOperation, 100)
		assert.Nil(t, ValidateRequest(SyncRequest{Operations: ops100}))

		ops101 := make([]SyncOperation, 101)
		errsTooMany := ValidateRequest(SyncRequest{Operations: ops101})
		require.NotNil(t, errsTooMany)
		assert.Equal(t, "el campo operations debe ser menor o igual a 100", errsTooMany["operations"])
	})

	t.Run("MigrateUserDataRequest Operations enforces max=100", func(t *testing.T) {
		baseReq := func(ops []SyncOperation) MigrateUserDataRequest {
			return MigrateUserDataRequest{
				FromBetterAuthUserId: "ba_anon_1",
				ToBetterAuthUserId:   "ba_dest_1",
				Operations:           ops,
			}
		}

		assert.Nil(t, ValidateRequest(baseReq(make([]SyncOperation, 100))))

		errsTooMany := ValidateRequest(baseReq(make([]SyncOperation, 101)))
		require.NotNil(t, errsTooMany)
		assert.Equal(t, "el campo operations debe ser menor o igual a 100", errsTooMany["operations"])
	})

	t.Run("ForgotPasswordRequest ResetURL enforces url format", func(t *testing.T) {
		validReq := ForgotPasswordRequest{
			Email:    "user@merki.app",
			ResetURL: "https://merki.app/reset?token=abc",
		}
		assert.Nil(t, ValidateRequest(validReq))

		invalidReq := ForgotPasswordRequest{
			Email:    "user@merki.app",
			ResetURL: "not-a-url",
		}
		errs := ValidateRequest(invalidReq)
		require.NotNil(t, errs)
		assert.Contains(t, errs, "resetUrl")
	})
}
