//go:build integration

package repository

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/models"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

func TestCartProductRepository_FindByLocalID_UserScopedIsolation(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()

	cartRepo := NewCartRepository(db)
	productRepo := NewProductRepository(db)
	cartProductRepo := NewCartProductRepository(db)

	userA := createTestUser(t, db)
	userB := createTestUser(t, db)

	sharedLocalID := "local_cp_" + uuid.NewString()

	cartA := models.NewCart(userA.ID, seededSupermarketID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, cartA))
	prodA := models.NewProduct(seededSupermarketID, userA.ID, "Producto A", nil, false, 150, 7500, 5000, nil)
	require.NoError(t, productRepo.Create(ctx, prodA))
	cpA := models.NewCartProduct(cartA.ID, prodA.ID, 1, false)
	cpA.LocalID = sharedLocalID
	require.NoError(t, cartProductRepo.Create(ctx, cpA))

	cartB := models.NewCart(userB.ID, seededSupermarketID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, cartB))
	prodB := models.NewProduct(seededSupermarketID, userB.ID, "Producto B", nil, false, 300, 15000, 5000, nil)
	require.NoError(t, productRepo.Create(ctx, prodB))
	cpB := models.NewCartProduct(cartB.ID, prodB.ID, 2, false)
	cpB.LocalID = sharedLocalID
	require.NoError(t, cartProductRepo.Create(ctx, cpB))

	// Each user must resolve only their own cart_product for the same local_id.
	gotA, err := cartProductRepo.FindByLocalID(ctx, userA.ID, sharedLocalID)
	require.NoError(t, err)
	assert.Equal(t, cpA.ID, gotA.ID)
	assert.Equal(t, cartA.ID, gotA.CartID)

	gotB, err := cartProductRepo.FindByLocalID(ctx, userB.ID, sharedLocalID)
	require.NoError(t, err)
	assert.Equal(t, cpB.ID, gotB.ID)
	assert.Equal(t, cartB.ID, gotB.CartID)

	// Soft-deleting userA's cart_product hides it for userA without affecting userB.
	require.NoError(t, cartProductRepo.Delete(ctx, cpA.ID))
	_, err = cartProductRepo.FindByLocalID(ctx, userA.ID, sharedLocalID)
	assert.ErrorIs(t, err, apperrors.ErrNotFound)

	stillB, err := cartProductRepo.FindByLocalID(ctx, userB.ID, sharedLocalID)
	require.NoError(t, err)
	assert.Equal(t, cpB.ID, stillB.ID)

	// Soft-deleting userB's cart must also exclude its cart_products via JOIN filter.
	require.NoError(t, cartRepo.Delete(ctx, cartB.ID))
	_, err = cartProductRepo.FindByLocalID(ctx, userB.ID, sharedLocalID)
	assert.ErrorIs(t, err, apperrors.ErrNotFound)
}

func TestCartProductDetailRepository_FindByCartID_LeftJoinAndSoftDeleteExclusion(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()

	cartRepo := NewCartRepository(db)
	productRepo := NewProductRepository(db)
	cartProductRepo := NewCartProductRepository(db)

	user := createTestUser(t, db)
	cart := models.NewCart(user.ID, seededSupermarketID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, cart))

	activeProd := models.NewProduct(seededSupermarketID, user.ID, "Harina PAN", nil, false, 250, 12500, 5000, nil)
	require.NoError(t, productRepo.Create(ctx, activeProd))
	deletedProd := models.NewProduct(seededSupermarketID, user.ID, "Arroz", nil, false, 180, 9000, 5000, nil)
	require.NoError(t, productRepo.Create(ctx, deletedProd))

	activeCP := models.NewCartProduct(cart.ID, activeProd.ID, 3, true)
	require.NoError(t, cartProductRepo.Create(ctx, activeCP))

	deletedCP := models.NewCartProduct(cart.ID, deletedProd.ID, 1, false)
	require.NoError(t, cartProductRepo.Create(ctx, deletedCP))
	require.NoError(t, cartProductRepo.Delete(ctx, deletedCP.ID))

	details, err := cartProductRepo.FindByCartIDWithDetails(ctx, cart.ID)
	require.NoError(t, err)
	require.Len(t, details, 1)

	assert.Equal(t, activeCP.ID, details[0].ID)
	assert.Equal(t, cart.ID, details[0].CartID)
	assert.Equal(t, activeProd.ID, details[0].ProductID)
	assert.Equal(t, "Harina PAN", details[0].Name)
	assert.Equal(t, int64(12500), details[0].PriceBolivares)
	assert.Equal(t, int64(250), details[0].PriceUsd)
	assert.Equal(t, 3, details[0].Quantity)
	assert.True(t, details[0].IsManualEntry)
}

func TestCartProductRepository_CountActiveByProductID(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()

	cartRepo := NewCartRepository(db)
	productRepo := NewProductRepository(db)
	cartProductRepo := NewCartProductRepository(db)

	user := createTestUser(t, db)
	cart1 := models.NewCart(user.ID, seededSupermarketID, true, false, nil, nil)
	cart2 := models.NewCart(user.ID, seededSupermarketID, true, false, nil, nil)
	require.NoError(t, cartRepo.Create(ctx, cart1))
	require.NoError(t, cartRepo.Create(ctx, cart2))

	sharedProd := models.NewProduct(seededSupermarketID, user.ID, "Leche", nil, false, 350, 17500, 5000, nil)
	require.NoError(t, productRepo.Create(ctx, sharedProd))

	cp1 := models.NewCartProduct(cart1.ID, sharedProd.ID, 1, false)
	cp2 := models.NewCartProduct(cart2.ID, sharedProd.ID, 2, false)
	require.NoError(t, cartProductRepo.Create(ctx, cp1))
	require.NoError(t, cartProductRepo.Create(ctx, cp2))

	count, err := cartProductRepo.CountActiveByProductID(ctx, sharedProd.ID)
	require.NoError(t, err)
	assert.Equal(t, int64(2), count)

	require.NoError(t, cartProductRepo.Delete(ctx, cp1.ID))
	count, err = cartProductRepo.CountActiveByProductID(ctx, sharedProd.ID)
	require.NoError(t, err)
	assert.Equal(t, int64(1), count)

	require.NoError(t, cartProductRepo.Delete(ctx, cp2.ID))
	count, err = cartProductRepo.CountActiveByProductID(ctx, sharedProd.ID)
	require.NoError(t, err)
	assert.Equal(t, int64(0), count)
}

func TestProductRepository_FindAllByIDs_EmptySlice(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()

	productRepo := NewProductRepository(db)

	gotNil, err := productRepo.FindAllByIDs(ctx, nil)
	require.NoError(t, err)
	assert.NotNil(t, gotNil)
	assert.Empty(t, gotNil)

	gotEmpty, err := productRepo.FindAllByIDs(ctx, []uuid.UUID{})
	require.NoError(t, err)
	assert.NotNil(t, gotEmpty)
	assert.Empty(t, gotEmpty)

	user := createTestUser(t, db)
	p := models.NewProduct(seededSupermarketID, user.ID, "Pasta", nil, false, 199, 9950, 5000, nil)
	require.NoError(t, productRepo.Create(ctx, p))

	got, err := productRepo.FindAllByIDs(ctx, []uuid.UUID{p.ID})
	require.NoError(t, err)
	require.Len(t, got, 1)
	assert.Equal(t, p.ID, got[0].ID)
	assert.Equal(t, int64(199), got[0].PriceUsd)
}
