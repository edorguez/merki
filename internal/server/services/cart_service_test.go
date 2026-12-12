package services

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/models"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

func setupCartServiceTest() (
	CartService,
	*fakeCartRepo,
	*fakeCartProductRepo,
	*fakeProductRepo,
	*fakeSupermarketRepo,
) {
	cartRepo := newFakeCartRepo()
	cpRepo := newFakeCartProductRepo(cartRepo)
	prodRepo := newFakeProductRepo()
	smRepo := newFakeSupermarketRepo()
	svc := NewCartService(cartRepo, cpRepo, prodRepo, smRepo, &fakeTxManager{})
	return svc, cartRepo, cpRepo, prodRepo, smRepo
}

func TestCartService_BIGINTCentsTotals(t *testing.T) {
	ctx := context.Background()

	tests := []struct {
		name        string
		priceBs     int64
		priceUsd    int64
		quantity    int
		wantTotalBs int64
		wantTotalUs int64
	}{
		{
			name:        "zero cents product",
			priceBs:     0,
			priceUsd:    0,
			quantity:    3,
			wantTotalBs: 0,
			wantTotalUs: 0,
		},
		{
			name:        "single cent boundary",
			priceBs:     1,
			priceUsd:    1,
			quantity:    1,
			wantTotalBs: 1,
			wantTotalUs: 1,
		},
		{
			name:        "large BIGINT cents total without float precision loss",
			priceBs:     9_999_999_999,
			priceUsd:    123_456_789,
			quantity:    9999,
			wantTotalBs: 9_999_999_999 * 9999,
			wantTotalUs: 123_456_789 * 9999,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			svc, cartRepo, _, _, smRepo := setupCartServiceTest()
			userID := uuid.New()
			sm := models.NewSupermarket("Excelsior", false, nil, nil)
			require.NoError(t, smRepo.Create(ctx, sm))

			cart := models.NewCart(userID, sm.ID, true, false, nil, nil)
			require.NoError(t, cartRepo.Create(ctx, cart))

			prod := models.NewProduct(sm.ID, userID, "Item", nil, false, tc.priceUsd, tc.priceBs, 5000, nil)
			_, err := svc.AddProduct(ctx, userID, prod, cart.ID, tc.quantity, true)
			require.NoError(t, err)

			updatedCart, err := cartRepo.FindByID(ctx, cart.ID)
			require.NoError(t, err)
			require.NotNil(t, updatedCart.TotalEstimatedBs)
			require.NotNil(t, updatedCart.TotalEstimatedUsd)
			assert.Equal(t, tc.wantTotalBs, *updatedCart.TotalEstimatedBs)
			assert.Equal(t, tc.wantTotalUs, *updatedCart.TotalEstimatedUsd)
		})
	}
}

func TestCartService_RemoveProduct_LastItemResetAndOneToNSafeDelete(t *testing.T) {
	ctx := context.Background()

	t.Run("removing last item resets totals to 0,0 and soft-deletes unreferenced product", func(t *testing.T) {
		svc, cartRepo, _, prodRepo, smRepo := setupCartServiceTest()
		userID := uuid.New()
		sm := models.NewSupermarket("Central Madeirense", false, nil, nil)
		require.NoError(t, smRepo.Create(ctx, sm))

		cart := models.NewCart(userID, sm.ID, true, false, nil, nil)
		require.NoError(t, cartRepo.Create(ctx, cart))

		prod := models.NewProduct(sm.ID, userID, "Harina PAN", nil, false, 150, 7500, 5000, nil)
		cp, err := svc.AddProduct(ctx, userID, prod, cart.ID, 2, false)
		require.NoError(t, err)

		require.NoError(t, svc.RemoveProduct(ctx, userID, cp.ID))

		updatedCart, err := cartRepo.FindByID(ctx, cart.ID)
		require.NoError(t, err)
		require.NotNil(t, updatedCart.TotalEstimatedBs)
		require.NotNil(t, updatedCart.TotalEstimatedUsd)
		assert.Equal(t, int64(0), *updatedCart.TotalEstimatedBs)
		assert.Equal(t, int64(0), *updatedCart.TotalEstimatedUsd)

		_, err = prodRepo.FindByID(ctx, prod.ID)
		assert.ErrorIs(t, err, apperrors.ErrNotFound, "unreferenced product should be soft-deleted")
	})

	t.Run("1:N-safe delete keeps product when still referenced by another active cart_product", func(t *testing.T) {
		svc, cartRepo, cpRepo, prodRepo, smRepo := setupCartServiceTest()
		userID := uuid.New()
		sm := models.NewSupermarket("Gama", false, nil, nil)
		require.NoError(t, smRepo.Create(ctx, sm))

		cart1 := models.NewCart(userID, sm.ID, true, false, nil, nil)
		cart2 := models.NewCart(userID, sm.ID, true, false, nil, nil)
		require.NoError(t, cartRepo.Create(ctx, cart1))
		require.NoError(t, cartRepo.Create(ctx, cart2))

		sharedProd := models.NewProduct(sm.ID, userID, "Arroz", nil, false, 200, 10000, 5000, nil)
		require.NoError(t, prodRepo.Create(ctx, sharedProd))

		cp1 := models.NewCartProduct(cart1.ID, sharedProd.ID, 1, false)
		cp2 := models.NewCartProduct(cart2.ID, sharedProd.ID, 1, false)
		require.NoError(t, cpRepo.Create(ctx, cp1))
		require.NoError(t, cpRepo.Create(ctx, cp2))

		require.NoError(t, svc.RemoveProduct(ctx, userID, cp1.ID))

		// Product must NOT be deleted because cp2 still references it.
		stillThere, err := prodRepo.FindByID(ctx, sharedProd.ID)
		require.NoError(t, err)
		assert.Equal(t, sharedProd.ID, stillThere.ID)
	})
}

func TestCartService_UpdateCartProduct_CrossCartIDORRejected(t *testing.T) {
	ctx := context.Background()
	svc, cartRepo, _, _, smRepo := setupCartServiceTest()

	userID := uuid.New()
	sm := models.NewSupermarket("Plaza's", false, nil, nil)
	require.NoError(t, smRepo.Create(ctx, sm))

	cartA := models.NewCart(userID, sm.ID, true, false, nil, nil)
	cartB := models.NewCart(userID, sm.ID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, cartA))
	require.NoError(t, cartRepo.Create(ctx, cartB))

	prod := models.NewProduct(sm.ID, userID, "Leche", nil, false, 300, 15000, 5000, nil)
	cpA, err := svc.AddProduct(ctx, userID, prod, cartA.ID, 1, false)
	require.NoError(t, err)

	// Attempting to update cpA while passing cartB.ID must be rejected as Forbidden.
	updatedProd := models.NewProduct(sm.ID, userID, "Leche Editada", nil, false, 350, 17500, 5000, nil)
	_, err = svc.UpdateCartProduct(ctx, userID, cpA.ID, updatedProd, cartB.ID, 2)
	assert.ErrorIs(t, err, apperrors.ErrForbidden)

	// Another user attempting to update cpA with cartA.ID must also be rejected.
	otherUser := uuid.New()
	_, err = svc.UpdateCartProduct(ctx, otherUser, cpA.ID, updatedProd, cartA.ID, 2)
	assert.ErrorIs(t, err, apperrors.ErrForbidden)
}

func TestCartService_CustomSupermarketOwnershipEnforced(t *testing.T) {
	ctx := context.Background()
	svc, cartRepo, _, _, smRepo := setupCartServiceTest()

	ownerID := uuid.New()
	attackerID := uuid.New()

	privateSM := models.NewSupermarket("Bodega de Ana", true, nil, &ownerID)
	require.NoError(t, smRepo.Create(ctx, privateSM))

	// Attacker cannot create a cart using owner's private custom supermarket.
	attackerCart := models.NewCart(attackerID, privateSM.ID, true, false, nil, nil)
	_, err := svc.CreateCart(ctx, attackerCart, nil, nil)
	assert.ErrorIs(t, err, apperrors.ErrForbidden)

	// Attacker cannot add a product referencing owner's private custom supermarket.
	globalSM := models.NewSupermarket("Global", false, nil, nil)
	require.NoError(t, smRepo.Create(ctx, globalSM))
	legitCart := models.NewCart(attackerID, globalSM.ID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, legitCart))

	prod := models.NewProduct(privateSM.ID, attackerID, "Café", nil, false, 500, 25000, 5000, nil)
	_, err = svc.AddProduct(ctx, attackerID, prod, legitCart.ID, 1, false)
	assert.ErrorIs(t, err, apperrors.ErrForbidden)
}

func TestCartService_CheckedOutCartAutoReopensOnMutation(t *testing.T) {
	ctx := context.Background()
	userID := uuid.New()

	tests := []struct {
		name   string
		mutate func(t *testing.T, svc CartService, cart *models.Cart, cp *models.CartProduct, smID uuid.UUID)
	}{
		{
			name: "AddProduct reopens checked-out cart",
			mutate: func(t *testing.T, svc CartService, cart *models.Cart, _ *models.CartProduct, smID uuid.UUID) {
				p := models.NewProduct(smID, userID, "Azúcar", nil, false, 100, 5000, 5000, nil)
				_, err := svc.AddProduct(ctx, userID, p, cart.ID, 1, false)
				require.NoError(t, err)
			},
		},
		{
			name: "UpdateCartProduct reopens checked-out cart",
			mutate: func(t *testing.T, svc CartService, cart *models.Cart, cp *models.CartProduct, smID uuid.UUID) {
				p := models.NewProduct(smID, userID, "Pasta Editada", nil, false, 200, 10000, 5000, nil)
				_, err := svc.UpdateCartProduct(ctx, userID, cp.ID, p, cart.ID, 3)
				require.NoError(t, err)
			},
		},
		{
			name: "UpdateProductQuantity reopens checked-out cart",
			mutate: func(t *testing.T, svc CartService, cart *models.Cart, cp *models.CartProduct, _ uuid.UUID) {
				req := &models.CartProduct{CartID: cart.ID, Quantity: 5}
				req.ID = cp.ID
				_, _, err := svc.UpdateProductQuantity(ctx, userID, req)
				require.NoError(t, err)
			},
		},
		{
			name: "RemoveProduct reopens checked-out cart",
			mutate: func(t *testing.T, svc CartService, _ *models.Cart, cp *models.CartProduct, _ uuid.UUID) {
				require.NoError(t, svc.RemoveProduct(ctx, userID, cp.ID))
			},
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			svc, cartRepo, _, _, smRepo := setupCartServiceTest()
			sm := models.NewSupermarket("Fresco", false, nil, nil)
			require.NoError(t, smRepo.Create(ctx, sm))

			cart := models.NewCart(userID, sm.ID, true, false, nil, nil)
			require.NoError(t, cartRepo.Create(ctx, cart))

			initialProd := models.NewProduct(sm.ID, userID, "Pasta", nil, false, 150, 7500, 5000, nil)
			cp, err := svc.AddProduct(ctx, userID, initialProd, cart.ID, 1, false)
			require.NoError(t, err)

			// Checkout the cart so IsActive becomes false.
			checkedOut, err := svc.CheckoutCart(ctx, userID, cart.ID)
			require.NoError(t, err)
			require.False(t, checkedOut.IsActive)

			tc.mutate(t, svc, checkedOut, cp, sm.ID)

			reloaded, err := cartRepo.FindByID(ctx, cart.ID)
			require.NoError(t, err)
			assert.True(t, reloaded.IsActive, "checked-out cart must auto-reopen on mutation")
		})
	}
}
