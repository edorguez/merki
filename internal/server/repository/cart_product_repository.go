package repository

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/edorguez/merki/internal/server/models"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

type CartProductRepository interface {
	Create(ctx context.Context, cartProduct *models.CartProduct) error
	FindByID(ctx context.Context, id uuid.UUID) (*models.CartProduct, error)
	FindByLocalID(ctx context.Context, userID uuid.UUID, localID string) (*models.CartProduct, error)
	FindByCartID(ctx context.Context, cartID uuid.UUID) ([]*models.CartProduct, error)
	FindByCartIDWithDetails(ctx context.Context, cartID uuid.UUID) ([]*models.CartProductDetail, error)
	CountActiveByProductID(ctx context.Context, productID uuid.UUID) (int64, error)
	Update(ctx context.Context, cartProduct *models.CartProduct) error
	Delete(ctx context.Context, id uuid.UUID) error
	DeleteByCartID(ctx context.Context, cartID uuid.UUID) error
}

type cartProductRepository struct {
	db *gorm.DB
}

// NewCartProductRepository creates a new CartProductRepository
func NewCartProductRepository(db *gorm.DB) CartProductRepository {
	return &cartProductRepository{db: db}
}

// Create inserts a new cart product into the database
func (r *cartProductRepository) Create(ctx context.Context, cartProduct *models.CartProduct) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Create(cartProduct).Error
}

// FindByID retrieves a cart product by ID
func (r *cartProductRepository) FindByID(ctx context.Context, id uuid.UUID) (*models.CartProduct, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var cartProduct models.CartProduct
	if err := dbFromContext(ctx, r.db).First(&cartProduct, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}

	return &cartProduct, nil
}

// FindByLocalID retrieves a non-deleted cart product by its client-side local
// ID, scoped to the owning user through its cart. Used to resolve "local_..."
// ids sent by mobile clients in update/delete sync operations.
func (r *cartProductRepository) FindByLocalID(ctx context.Context, userID uuid.UUID, localID string) (*models.CartProduct, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var cartProduct models.CartProduct
	if err := dbFromContext(ctx, r.db).
		Joins("JOIN carts ON carts.id = cart_products.cart_id").
		Where("cart_products.local_id = ? AND carts.user_id = ? AND cart_products.deleted_at IS NULL AND carts.deleted_at IS NULL", localID, userID).
		First(&cartProduct).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}

	return &cartProduct, nil
}

// FindByCartID retrieves all cart products for a specific cart
func (r *cartProductRepository) FindByCartID(ctx context.Context, cartID uuid.UUID) ([]*models.CartProduct, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var cartProductList []models.CartProduct
	if err := dbFromContext(ctx, r.db).
		Where("cart_id = ?", cartID).
		Order("created_at DESC").
		Find(&cartProductList).Error; err != nil {
		return nil, err
	}

	result := make([]*models.CartProduct, len(cartProductList))
	for i := range cartProductList {
		result[i] = &cartProductList[i]
	}
	return result, nil
}

// CountActiveByProductID returns the number of non-deleted cart_products referencing productID.
func (r *cartProductRepository) CountActiveByProductID(ctx context.Context, productID uuid.UUID) (int64, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var count int64
	if err := dbFromContext(ctx, r.db).
		Model(&models.CartProduct{}).
		Where("product_id = ? AND deleted_at IS NULL", productID).
		Count(&count).Error; err != nil {
		return 0, err
	}
	return count, nil
}

// Update updates an existing cart product
func (r *cartProductRepository) Update(ctx context.Context, cartProduct *models.CartProduct) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Save(cartProduct).Error
}

// Delete deletes a cart product by ID (soft delete)
func (r *cartProductRepository) Delete(ctx context.Context, id uuid.UUID) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Delete(&models.CartProduct{}, "id = ?", id).Error
}

// DeleteByCartID deletes all cart products for a specific cart (soft delete)
func (r *cartProductRepository) DeleteByCartID(ctx context.Context, cartID uuid.UUID) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Delete(&models.CartProduct{}, "cart_id = ?", cartID).Error
}
