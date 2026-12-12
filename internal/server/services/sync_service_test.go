package services

import (
	"context"
	"errors"
	"math"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/internal/server/models"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

func setupSyncServiceTest() (
	SyncService,
	*fakeUserRepo,
	*fakeCartRepo,
	*fakeCartProductRepo,
	*fakeProductRepo,
	*fakeSupermarketRepo,
) {
	userRepo := newFakeUserRepo()
	cartRepo := newFakeCartRepo()
	cpRepo := newFakeCartProductRepo(cartRepo)
	prodRepo := newFakeProductRepo()
	smRepo := newFakeSupermarketRepo()
	svc := NewSyncService(userRepo, cartRepo, cpRepo, prodRepo, smRepo, &fakeTxManager{}, nil)
	return svc, userRepo, cartRepo, cpRepo, prodRepo, smRepo
}

func TestSyncService_AllSixIDORRejections(t *testing.T) {
	ctx := context.Background()
	ownerID := uuid.New()
	attackerID := uuid.New()

	svc, _, cartRepo, cpRepo, prodRepo, smRepo := setupSyncServiceTest()

	seededSM := models.NewSupermarket("Seeded Global", false, nil, nil)
	require.NoError(t, smRepo.Create(ctx, seededSM))

	ownerSM := models.NewSupermarket("Owner Private SM", true, nil, &ownerID)
	require.NoError(t, smRepo.Create(ctx, ownerSM))

	ownerCart := models.NewCart(ownerID, seededSM.ID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, ownerCart))

	ownerProd := models.NewProduct(seededSM.ID, ownerID, "Queso", nil, false, 400, 20000, 5000, nil)
	require.NoError(t, prodRepo.Create(ctx, ownerProd))

	ownerCP := models.NewCartProduct(ownerCart.ID, ownerProd.ID, 1, false)
	require.NoError(t, cpRepo.Create(ctx, ownerCP))

	tests := []struct {
		name string
		op   dto.SyncOperation
	}{
		{
			name: "1a. delete seeded global supermarket forbidden",
			op: dto.SyncOperation{
				Table:   dto.SyncTableSupermarkets,
				Action:  dto.SyncOpDelete,
				Payload: map[string]any{"id": seededSM.ID.String()},
				LocalID: "op-sm-seeded",
			},
		},
		{
			name: "1b. delete another user's custom supermarket forbidden",
			op: dto.SyncOperation{
				Table:   dto.SyncTableSupermarkets,
				Action:  dto.SyncOpDelete,
				Payload: map[string]any{"id": ownerSM.ID.String()},
				LocalID: "op-sm-owner",
			},
		},
		{
			name: "2. delete another user's product forbidden",
			op: dto.SyncOperation{
				Table:   dto.SyncTableProducts,
				Action:  dto.SyncOpDelete,
				Payload: map[string]any{"id": ownerProd.ID.String()},
				LocalID: "op-prod-del",
			},
		},
		{
			name: "3. delete another user's cart forbidden",
			op: dto.SyncOperation{
				Table:   dto.SyncTableCarts,
				Action:  dto.SyncOpDelete,
				Payload: map[string]any{"id": ownerCart.ID.String()},
				LocalID: "op-cart-del",
			},
		},
		{
			name: "4. insert cart_product into another user's cart forbidden",
			op: dto.SyncOperation{
				Table:  dto.SyncTableCartProducts,
				Action: dto.SyncOpInsert,
				Payload: map[string]any{
					"cartId":   ownerCart.ID.String(),
					"name":     "Intruso",
					"priceUsd": float64(100),
					"priceBs":  float64(5000),
				},
				LocalID: "op-cp-ins",
			},
		},
		{
			name: "5. update cart_product in another user's cart forbidden",
			op: dto.SyncOperation{
				Table:  dto.SyncTableCartProducts,
				Action: dto.SyncOpUpdate,
				Payload: map[string]any{
					"id":       ownerCP.ID.String(),
					"quantity": float64(5),
				},
				LocalID: "op-cp-upd",
			},
		},
		{
			name: "6. delete cart_product in another user's cart forbidden",
			op: dto.SyncOperation{
				Table:   dto.SyncTableCartProducts,
				Action:  dto.SyncOpDelete,
				Payload: map[string]any{"id": ownerCP.ID.String()},
				LocalID: "op-cp-del",
			},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			resp, err := svc.ProcessSync(ctx, attackerID, []dto.SyncOperation{tc.op})
			require.NoError(t, err)
			require.Len(t, resp.Results, 1)
			assert.False(t, resp.Results[0].Success)
			assert.Contains(t, resp.Results[0].Error, "no autorizado")
		})
	}
}

func TestSyncService_IdempotentDeleteOnNotFound(t *testing.T) {
	ctx := context.Background()
	userID := uuid.New()
	svc, _, _, _, _, _ := setupSyncServiceTest()

	missingID := uuid.NewString()
	ops := []dto.SyncOperation{
		{Table: dto.SyncTableSupermarkets, Action: dto.SyncOpDelete, Payload: map[string]any{"id": missingID}, LocalID: "d1"},
		{Table: dto.SyncTableProducts, Action: dto.SyncOpDelete, Payload: map[string]any{"id": missingID}, LocalID: "d2"},
		{Table: dto.SyncTableCarts, Action: dto.SyncOpDelete, Payload: map[string]any{"id": missingID}, LocalID: "d3"},
		{Table: dto.SyncTableCartProducts, Action: dto.SyncOpDelete, Payload: map[string]any{"id": missingID}, LocalID: "d4"},
	}

	resp, err := svc.ProcessSync(ctx, userID, ops)
	require.NoError(t, err)
	require.Len(t, resp.Results, 4)
	for _, r := range resp.Results {
		assert.True(t, r.Success, "delete of missing record must be idempotent for %s", r.LocalID)
		assert.Empty(t, r.Error)
	}
}

func TestSyncService_CartProductInsert_IdempotencyFallbackTotalsAndAutoReopen(t *testing.T) {
	ctx := context.Background()
	userID := uuid.New()
	svc, _, cartRepo, _, prodRepo, smRepo := setupSyncServiceTest()

	sm := models.NewSupermarket("Excelsior", false, nil, nil)
	require.NoError(t, smRepo.Create(ctx, sm))

	// Checked-out cart (IsActive = false) with LocalID.
	cart := models.NewCart(userID, sm.ID, false, false, nil, nil)
	cart.LocalID = "local_cart_1"
	require.NoError(t, cartRepo.Create(ctx, cart))

	insertOp := dto.SyncOperation{
		Table:   dto.SyncTableCartProducts,
		Action:  dto.SyncOpInsert,
		LocalID: "local_cp_1",
		Payload: map[string]any{
			"cartId":        "local_cart_1",
			"supermarketId": "local_sm_unknown", // should fall back to cart.SupermarketID
			"name":          "Café Molido",
			"priceUsd":      float64(450),
			"priceBs":       float64(22500),
			"priceBcv":      float64(5000),
			"quantity":      float64(2),
		},
	}

	resp1, err := svc.ProcessSync(ctx, userID, []dto.SyncOperation{insertOp})
	require.NoError(t, err)
	require.True(t, resp1.Results[0].Success, resp1.Results[0].Error)
	cpID1 := resp1.Results[0].ServerVersion["id"].(string)
	prodID1 := resp1.Results[0].ServerVersion["productId"].(string)

	// Product fell back to cart.SupermarketID.
	createdProd, err := prodRepo.FindByID(ctx, uuid.MustParse(prodID1))
	require.NoError(t, err)
	assert.Equal(t, sm.ID, createdProd.SupermarketID)

	// Cart totals recalculated and checked-out cart auto-reopened.
	updatedCart, err := cartRepo.FindByID(ctx, cart.ID)
	require.NoError(t, err)
	assert.True(t, updatedCart.IsActive, "checked-out cart must auto-reopen on sync insert")
	require.NotNil(t, updatedCart.TotalEstimatedBs)
	require.NotNil(t, updatedCart.TotalEstimatedUsd)
	assert.Equal(t, int64(45000), *updatedCart.TotalEstimatedBs)
	assert.Equal(t, int64(900), *updatedCart.TotalEstimatedUsd)

	// Re-sending the exact same localId must be idempotent and return identical IDs.
	resp2, err := svc.ProcessSync(ctx, userID, []dto.SyncOperation{insertOp})
	require.NoError(t, err)
	require.True(t, resp2.Results[0].Success)
	assert.Equal(t, cpID1, resp2.Results[0].ServerVersion["id"])
	assert.Equal(t, prodID1, resp2.Results[0].ServerVersion["productId"])
}

func TestSyncService_CartProductUpdate_UpdatesProductFieldsAndTotals(t *testing.T) {
	ctx := context.Background()
	userID := uuid.New()
	svc, _, cartRepo, cpRepo, prodRepo, smRepo := setupSyncServiceTest()

	sm := models.NewSupermarket("Gama", false, nil, nil)
	require.NoError(t, smRepo.Create(ctx, sm))
	cart := models.NewCart(userID, sm.ID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, cart))
	prod := models.NewProduct(sm.ID, userID, "Pan Viejo", nil, false, 100, 5000, 5000, nil)
	require.NoError(t, prodRepo.Create(ctx, prod))
	cp := models.NewCartProduct(cart.ID, prod.ID, 1, true)
	require.NoError(t, cpRepo.Create(ctx, cp))

	op := dto.SyncOperation{
		Table:   dto.SyncTableCartProducts,
		Action:  dto.SyncOpUpdate,
		LocalID: "upd-cp",
		Payload: map[string]any{
			"id":            cp.ID.String(),
			"quantity":      float64(3),
			"name":          "Pan Integral",
			"priceUsd":      float64(250),
			"priceBs":       float64(12500),
			"priceBcv":      float64(5000),
			"barcode":       "759123456",
			"isWeightBased": true,
			"imageUrl":      "https://img.merki.app/pan.jpg",
		},
	}

	resp, err := svc.ProcessSync(ctx, userID, []dto.SyncOperation{op})
	require.NoError(t, err)
	require.True(t, resp.Results[0].Success, resp.Results[0].Error)

	gotProd, err := prodRepo.FindByID(ctx, prod.ID)
	require.NoError(t, err)
	assert.Equal(t, "Pan Integral", gotProd.Name)
	assert.Equal(t, int64(250), gotProd.PriceUsd)
	assert.Equal(t, int64(12500), gotProd.PriceBolivares)
	assert.True(t, gotProd.IsWeightBased)
	require.NotNil(t, gotProd.Barcode)
	assert.Equal(t, "759123456", *gotProd.Barcode)
	require.NotNil(t, gotProd.ImageUrl)
	assert.Equal(t, "https://img.merki.app/pan.jpg", *gotProd.ImageUrl)

	gotCart, err := cartRepo.FindByID(ctx, cart.ID)
	require.NoError(t, err)
	assert.Equal(t, int64(37500), *gotCart.TotalEstimatedBs)
	assert.Equal(t, int64(750), *gotCart.TotalEstimatedUsd)
}

func TestSyncService_CartUpdate_LocalIDResolutionAndBudgetClearing(t *testing.T) {
	ctx := context.Background()
	userID := uuid.New()
	svc, _, cartRepo, _, _, smRepo := setupSyncServiceTest()

	sm := models.NewSupermarket("Plaza's", false, nil, nil)
	require.NoError(t, smRepo.Create(ctx, sm))

	bs, usd := int64(50000), int64(1000)
	cart := models.NewCart(userID, sm.ID, true, true, &bs, &usd)
	cart.LocalID = "local_cart_budget"
	require.NoError(t, cartRepo.Create(ctx, cart))

	// Update by local_... ID setting hasBudget=false alongside stale budget amounts.
	op := dto.SyncOperation{
		Table:   dto.SyncTableCarts,
		Action:  dto.SyncOpUpdate,
		LocalID: "upd-budget",
		Payload: map[string]any{
			"id":        "local_cart_budget",
			"hasBudget": false,
			"budgetBs":  float64(99999),
			"budgetUsd": float64(1999),
		},
	}

	resp, err := svc.ProcessSync(ctx, userID, []dto.SyncOperation{op})
	require.NoError(t, err)
	require.True(t, resp.Results[0].Success, resp.Results[0].Error)

	got, err := cartRepo.FindByID(ctx, cart.ID)
	require.NoError(t, err)
	assert.False(t, got.HasBudget)
	assert.Nil(t, got.BudgetBs, "BudgetBs must be cleared when hasBudget=false")
	assert.Nil(t, got.BudgetUsd, "BudgetUsd must be cleared when hasBudget=false")
}

func TestSyncService_ProcessUserOperation_IgnoresClientEmailPremiumAnonymous(t *testing.T) {
	ctx := context.Background()
	svc, userRepo, _, _, _, _ := setupSyncServiceTest()

	user := &models.User{
		BetterAuthUserID: "ba_sync_u",
		Email:            "legit@merki.app",
		Name:             "Original",
		IsPremium:        false,
		IsAnonymous:      true,
	}
	userRepo.seed(user)

	op := dto.SyncOperation{
		Table:   dto.SyncTableUsers,
		Action:  dto.SyncOpUpdate,
		LocalID: "u-upd",
		Payload: map[string]any{
			"id":          user.ID.String(),
			"name":        "Actualizado",
			"email":       "spoofed@evil.com",
			"isPremium":   true,
			"isAnonymous": false,
		},
	}

	resp, err := svc.ProcessSync(ctx, user.ID, []dto.SyncOperation{op})
	require.NoError(t, err)
	require.True(t, resp.Results[0].Success, resp.Results[0].Error)

	got, err := userRepo.FindByID(ctx, user.ID)
	require.NoError(t, err)
	assert.Equal(t, "Actualizado", got.Name)
	assert.Equal(t, "legit@merki.app", got.Email, "client cannot overwrite email via sync")
	assert.False(t, got.IsPremium, "client cannot self-grant isPremium via sync")
	assert.True(t, got.IsAnonymous, "client cannot flip isAnonymous via sync")
	require.Len(t, userRepo.updateProfileCalls, 1)
	assert.Equal(t, map[string]any{"name": "Actualizado"}, userRepo.updateProfileCalls[0])
}

func TestSyncService_InvalidCentsAndQuantityRejected(t *testing.T) {
	ctx := context.Background()
	userID := uuid.New()
	svc, _, cartRepo, _, _, smRepo := setupSyncServiceTest()

	sm := models.NewSupermarket("Unicasa", false, nil, nil)
	require.NoError(t, smRepo.Create(ctx, sm))
	cart := models.NewCart(userID, sm.ID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, cart))

	tests := []struct {
		name    string
		payload map[string]any
		wantErr string
	}{
		{
			name:    "negative priceUsd rejected",
			payload: map[string]any{"cartId": cart.ID.String(), "name": "A", "priceUsd": float64(-10)},
			wantErr: "centavos",
		},
		{
			name:    "fractional cents rejected",
			payload: map[string]any{"cartId": cart.ID.String(), "name": "A", "priceBs": float64(12.34)},
			wantErr: "centavos",
		},
		{
			name:    "NaN cents rejected",
			payload: map[string]any{"cartId": cart.ID.String(), "name": "A", "priceUsd": math.NaN()},
			wantErr: "centavos",
		},
		{
			name:    "quantity 0 rejected",
			payload: map[string]any{"cartId": cart.ID.String(), "name": "A", "quantity": float64(0)},
			wantErr: "cantidad",
		},
		{
			name:    "quantity 10000 rejected",
			payload: map[string]any{"cartId": cart.ID.String(), "name": "A", "quantity": float64(10000)},
			wantErr: "cantidad",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			resp, err := svc.ProcessSync(ctx, userID, []dto.SyncOperation{{
				Table:   dto.SyncTableCartProducts,
				Action:  dto.SyncOpInsert,
				Payload: tc.payload,
				LocalID: tc.name,
			}})
			require.NoError(t, err)
			assert.False(t, resp.Results[0].Success)
			assert.Contains(t, resp.Results[0].Error, tc.wantErr)
		})
	}
}

func TestSyncService_SanitizesDatabaseErrors(t *testing.T) {
	ctx := context.Background()
	userID := uuid.New()
	svc, _, _, _, _, smRepo := setupSyncServiceTest()

	smRepo.createErr = errors.New("pq: duplicate key value violates unique constraint \"supermarkets_pkey\"")

	resp, err := svc.ProcessSync(ctx, userID, []dto.SyncOperation{{
		Table:   dto.SyncTableSupermarkets,
		Action:  dto.SyncOpInsert,
		Payload: map[string]any{"name": "Bodega"},
		LocalID: "sm-err",
	}})
	require.NoError(t, err)
	assert.False(t, resp.Results[0].Success)
	assert.Equal(t, errInternalSyncMsg, resp.Results[0].Error)
	assert.NotContains(t, resp.Results[0].Error, "pq:")
}

func TestSyncService_CartProductDelete_TotalsAutoReopenAndOneToNSafe(t *testing.T) {
	ctx := context.Background()
	userID := uuid.New()
	svc, _, cartRepo, cpRepo, prodRepo, smRepo := setupSyncServiceTest()

	sm := models.NewSupermarket("Excelsior", false, nil, nil)
	require.NoError(t, smRepo.Create(ctx, sm))

	// cart1 starts checked-out (IsActive = false) with two items:
	// - cp1 references sharedProd (also referenced by cpOther in cart2)
	// - cp2 references exclusiveProd (referenced only by cp2)
	initialBs, initialUsd := int64(40000), int64(800)
	cart1 := models.NewCart(userID, sm.ID, false, false, nil, nil)
	cart1.TotalEstimatedBs = &initialBs
	cart1.TotalEstimatedUsd = &initialUsd
	require.NoError(t, cartRepo.Create(ctx, cart1))

	cart2 := models.NewCart(userID, sm.ID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, cart2))

	sharedProd := models.NewProduct(sm.ID, userID, "Harina PAN", nil, false, 300, 15000, 5000, nil)
	require.NoError(t, prodRepo.Create(ctx, sharedProd))

	exclusiveProd := models.NewProduct(sm.ID, userID, "Arroz", nil, false, 200, 10000, 5000, nil)
	require.NoError(t, prodRepo.Create(ctx, exclusiveProd))

	cp1 := models.NewCartProduct(cart1.ID, sharedProd.ID, 2, true)
	require.NoError(t, cpRepo.Create(ctx, cp1))

	cp2 := models.NewCartProduct(cart1.ID, exclusiveProd.ID, 1, true)
	require.NoError(t, cpRepo.Create(ctx, cp2))

	cpOther := models.NewCartProduct(cart2.ID, sharedProd.ID, 1, true)
	require.NoError(t, cpRepo.Create(ctx, cpOther))

	// 1) Delete cp1: cart1 auto-reopens, totals recalculate to cp2 only,
	//    and sharedProd is preserved because cpOther still references it.
	resp1, err := svc.ProcessSync(ctx, userID, []dto.SyncOperation{{
		Table:   dto.SyncTableCartProducts,
		Action:  dto.SyncOpDelete,
		Payload: map[string]any{"id": cp1.ID.String()},
		LocalID: "del-cp1",
	}})
	require.NoError(t, err)
	require.Len(t, resp1.Results, 1)
	require.True(t, resp1.Results[0].Success, resp1.Results[0].Error)

	_, err = cpRepo.FindByID(ctx, cp1.ID)
	assert.ErrorIs(t, err, apperrors.ErrNotFound)

	stillExists, err := prodRepo.FindByID(ctx, sharedProd.ID)
	require.NoError(t, err, "shared product must be preserved while another active cart_product references it")
	assert.Equal(t, sharedProd.ID, stillExists.ID)

	updatedCart1, err := cartRepo.FindByID(ctx, cart1.ID)
	require.NoError(t, err)
	assert.True(t, updatedCart1.IsActive, "checked-out cart must auto-reopen on cart_product delete")
	require.NotNil(t, updatedCart1.TotalEstimatedBs)
	require.NotNil(t, updatedCart1.TotalEstimatedUsd)
	assert.Equal(t, int64(10000), *updatedCart1.TotalEstimatedBs)
	assert.Equal(t, int64(200), *updatedCart1.TotalEstimatedUsd)

	// 2) Mark cart1 checked-out again and delete cp2 (the last item):
	//    cart1 auto-reopens, totals drop to 0, and exclusiveProd is soft-deleted
	//    because CountActiveByProductID == 0.
	updatedCart1.IsActive = false
	require.NoError(t, cartRepo.Update(ctx, updatedCart1))

	resp2, err := svc.ProcessSync(ctx, userID, []dto.SyncOperation{{
		Table:   dto.SyncTableCartProducts,
		Action:  dto.SyncOpDelete,
		Payload: map[string]any{"id": cp2.ID.String()},
		LocalID: "del-cp2",
	}})
	require.NoError(t, err)
	require.Len(t, resp2.Results, 1)
	require.True(t, resp2.Results[0].Success, resp2.Results[0].Error)

	_, err = cpRepo.FindByID(ctx, cp2.ID)
	assert.ErrorIs(t, err, apperrors.ErrNotFound)

	_, err = prodRepo.FindByID(ctx, exclusiveProd.ID)
	assert.ErrorIs(t, err, apperrors.ErrNotFound, "unreferenced product must be soft-deleted when CountActiveByProductID == 0")

	finalCart1, err := cartRepo.FindByID(ctx, cart1.ID)
	require.NoError(t, err)
	assert.True(t, finalCart1.IsActive, "checked-out cart must auto-reopen when deleting last item")
	require.NotNil(t, finalCart1.TotalEstimatedBs)
	require.NotNil(t, finalCart1.TotalEstimatedUsd)
	assert.Equal(t, int64(0), *finalCart1.TotalEstimatedBs)
	assert.Equal(t, int64(0), *finalCart1.TotalEstimatedUsd)
}
