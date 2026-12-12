//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/pkg/constants"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

func TestUserRepository_DeleteAccount_TombstoneAndIdempotency(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	userRepo := NewUserRepository(db)

	user := createTestUser(t, db)
	tombstoneID := uuid.MustParse(constants.DeletedAccountUserID)

	// Create custom supermarket, product, cart, cart_product, and payment owned by user.
	sm := models.NewSupermarket("Mi Bodega "+uuid.NewString()[:8], true, nil, &user.ID)
	require.NoError(t, db.Create(sm).Error)

	prod := models.NewProduct(sm.ID, user.ID, "Harina PAN", nil, false, 250, 12500, 5000, nil)
	require.NoError(t, db.Create(prod).Error)

	cart := models.NewCart(user.ID, sm.ID, true, false, nil, nil)
	require.NoError(t, db.Create(cart).Error)

	cp := models.NewCartProduct(cart.ID, prod.ID, 2, false)
	require.NoError(t, db.Create(cp).Error)

	payment := models.NewPayment(user.ID, 1, "REF-"+uuid.NewString()[:8], "Banesco", 50000, 1000, 5000, "V12345678", false, time.Now().UTC())
	require.NoError(t, db.Create(payment).Error)

	// Clean up preserved rows reassigned to tombstone after test completes.
	t.Cleanup(func() {
		_ = db.Exec(`DELETE FROM cart_products WHERE id = ?`, cp.ID).Error
		_ = db.Exec(`DELETE FROM carts WHERE id = ?`, cart.ID).Error
		_ = db.Exec(`DELETE FROM products WHERE id = ?`, prod.ID).Error
		_ = db.Exec(`DELETE FROM supermarkets WHERE id = ?`, sm.ID).Error
		_ = db.Exec(`DELETE FROM payments WHERE id = ?`, payment.ID).Error
	})

	// First DeleteAccount call.
	require.NoError(t, userRepo.DeleteAccount(ctx, user.ID))

	// Tombstone user must exist.
	tombstone, err := userRepo.FindByID(ctx, tombstoneID)
	require.NoError(t, err)
	assert.Equal(t, constants.DeletedAccountBAUserID, tombstone.BetterAuthUserID)

	// Deleted user row must be hard-deleted (not even found unscoped).
	_, err = userRepo.FindByBetterAuthUserIDUnscoped(ctx, user.BetterAuthUserID)
	assert.ErrorIs(t, err, apperrors.ErrNotFound)

	// Supermarket, product, and cart must be preserved and reassigned to tombstone.
	var gotSM models.Supermarket
	require.NoError(t, db.First(&gotSM, "id = ?", sm.ID).Error)
	require.NotNil(t, gotSM.UserID)
	assert.Equal(t, tombstoneID, *gotSM.UserID)

	var gotProd models.Product
	require.NoError(t, db.First(&gotProd, "id = ?", prod.ID).Error)
	assert.Equal(t, tombstoneID, gotProd.UserID)

	var gotCart models.Cart
	require.NoError(t, db.First(&gotCart, "id = ?", cart.ID).Error)
	assert.Equal(t, tombstoneID, gotCart.UserID)

	var gotCP models.CartProduct
	require.NoError(t, db.First(&gotCP, "id = ?", cp.ID).Error)
	assert.Equal(t, cart.ID, gotCP.CartID)

	// Payment must be hard-deleted.
	var paymentCount int64
	require.NoError(t, db.Unscoped().Model(&models.Payment{}).Where("id = ?", payment.ID).Count(&paymentCount).Error)
	assert.Zero(t, paymentCount)

	// Second DeleteAccount call must be idempotent.
	require.NoError(t, userRepo.DeleteAccount(ctx, user.ID))
}

func TestUserRepository_DeleteByBetterAuthUserID(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	userRepo := NewUserRepository(db)

	user := createTestUser(t, db)
	payment := models.NewPayment(user.ID, 1, "REF-"+uuid.NewString()[:8], "Mercantil", 50000, 1000, 5000, "V87654321", false, time.Now().UTC())
	require.NoError(t, db.Create(payment).Error)
	t.Cleanup(func() {
		_ = db.Exec(`DELETE FROM payments WHERE id = ?`, payment.ID).Error
	})

	require.NoError(t, userRepo.DeleteByBetterAuthUserID(ctx, user.BetterAuthUserID))

	_, err := userRepo.FindByBetterAuthUserIDUnscoped(ctx, user.BetterAuthUserID)
	assert.ErrorIs(t, err, apperrors.ErrNotFound)

	// Idempotent on retry and on unknown ID.
	require.NoError(t, userRepo.DeleteByBetterAuthUserID(ctx, user.BetterAuthUserID))
	require.NoError(t, userRepo.DeleteByBetterAuthUserID(ctx, "ba-nonexistent-"+uuid.NewString()))
}

func TestUserRepository_TransferUserData_Atomicity(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	userRepo := NewUserRepository(db)

	fromUser := createTestUser(t, db, func(u *models.User) {
		u.IsAnonymous = true
		u.AuthProvider = constants.AuthProviderGuest
	})
	toUser := createTestUser(t, db)

	sm := models.NewSupermarket("Guest Store "+uuid.NewString()[:8], true, nil, &fromUser.ID)
	require.NoError(t, db.Create(sm).Error)

	prod := models.NewProduct(sm.ID, fromUser.ID, "Café", nil, false, 400, 20000, 5000, nil)
	require.NoError(t, db.Create(prod).Error)

	cart := models.NewCart(fromUser.ID, sm.ID, true, false, nil, nil)
	require.NoError(t, db.Create(cart).Error)

	payment := models.NewPayment(fromUser.ID, 1, "REF-"+uuid.NewString()[:8], "Provincial", 50000, 1000, 5000, "V11223344", false, time.Now().UTC())
	require.NoError(t, db.Create(payment).Error)

	require.NoError(t, userRepo.TransferUserData(ctx, fromUser.ID, toUser.ID))

	// All 4 tables must now belong to toUser.
	var gotSM models.Supermarket
	require.NoError(t, db.First(&gotSM, "id = ?", sm.ID).Error)
	require.NotNil(t, gotSM.UserID)
	assert.Equal(t, toUser.ID, *gotSM.UserID)

	var gotProd models.Product
	require.NoError(t, db.First(&gotProd, "id = ?", prod.ID).Error)
	assert.Equal(t, toUser.ID, gotProd.UserID)

	var gotCart models.Cart
	require.NoError(t, db.First(&gotCart, "id = ?", cart.ID).Error)
	assert.Equal(t, toUser.ID, gotCart.UserID)

	var gotPayment models.Payment
	require.NoError(t, db.First(&gotPayment, "id = ?", payment.ID).Error)
	assert.Equal(t, toUser.ID, gotPayment.UserID)
}

func TestUserRepository_FindByBetterAuthUserIDUnscoped_AndRestore(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	userRepo := NewUserRepository(db)

	user := createTestUser(t, db)
	require.NoError(t, userRepo.Delete(ctx, user.ID))

	// Normal lookup must not find soft-deleted user.
	_, err := userRepo.FindByBetterAuthUserID(ctx, user.BetterAuthUserID)
	assert.ErrorIs(t, err, apperrors.ErrNotFound)

	// Unscoped lookup must find the soft-deleted user.
	deleted, err := userRepo.FindByBetterAuthUserIDUnscoped(ctx, user.BetterAuthUserID)
	require.NoError(t, err)
	assert.Equal(t, user.ID, deleted.ID)
	assert.True(t, deleted.DeletedAt.Valid)

	// Restore must clear deleted_at and persist updates without unique-key conflict.
	deleted.Name = "Restored"
	require.NoError(t, userRepo.Restore(ctx, deleted))

	restored, err := userRepo.FindByBetterAuthUserID(ctx, user.BetterAuthUserID)
	require.NoError(t, err)
	assert.Equal(t, user.ID, restored.ID)
	assert.Equal(t, "Restored", restored.Name)
	assert.False(t, restored.DeletedAt.Valid)
}

func TestUserRepository_UpdateProfile_PreservesPremiumEntitlement(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	userRepo := NewUserRepository(db)

	premiumUntil := time.Now().UTC().Add(30 * 24 * time.Hour).Truncate(time.Microsecond)
	user := createTestUser(t, db, func(u *models.User) {
		u.IsPremium = true
		u.PremiumUntil = &premiumUntil
	})

	// Empty map should be a safe no-op.
	require.NoError(t, userRepo.UpdateProfile(ctx, user.ID, map[string]any{}))

	// Updating profile name must preserve server-managed premium fields.
	require.NoError(t, userRepo.UpdateProfile(ctx, user.ID, map[string]any{
		"name": "Actualizado",
	}))

	got, err := userRepo.FindByID(ctx, user.ID)
	require.NoError(t, err)
	assert.Equal(t, "Actualizado", got.Name)
	assert.True(t, got.IsPremium)
	require.NotNil(t, got.PremiumUntil)
	assert.WithinDuration(t, premiumUntil, *got.PremiumUntil, time.Second)
}
