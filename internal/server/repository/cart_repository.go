package repository

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/edorguez/merki/internal/server/models"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

type CartRepository interface {
	Create(ctx context.Context, cart *models.Cart) error
	FindByID(ctx context.Context, id uuid.UUID) (*models.Cart, error)
	FindByLocalID(ctx context.Context, userID uuid.UUID, localID string) (*models.Cart, error)
	FindByUserID(ctx context.Context, userID uuid.UUID, limit int) ([]*models.Cart, error)
	Update(ctx context.Context, cart *models.Cart) error
	Delete(ctx context.Context, id uuid.UUID) error
}

type cartRepository struct {
	db *gorm.DB
}

func NewCartRepository(db *gorm.DB) CartRepository {
	return &cartRepository{db: db}
}

// Create inserts a new cart into the database
func (r *cartRepository) Create(ctx context.Context, cart *models.Cart) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Create(cart).Error
}

// FindByID retrieves a cart by ID
func (r *cartRepository) FindByID(ctx context.Context, id uuid.UUID) (*models.Cart, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var cart models.Cart
	if err := dbFromContext(ctx, r.db).Preload("Supermarket").First(&cart, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}

	return &cart, nil
}

// FindByLocalID retrieves a non-deleted cart by its client-side local ID for a
// given user. Used to make sync operations idempotent and to resolve local
// cart references (e.g. "local_...") sent by mobile clients.
func (r *cartRepository) FindByLocalID(ctx context.Context, userID uuid.UUID, localID string) (*models.Cart, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var cart models.Cart
	if err := dbFromContext(ctx, r.db).
		Preload("Supermarket").
		First(&cart, "user_id = ? AND local_id = ? AND deleted_at IS NULL", userID, localID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}

	return &cart, nil
}

// FindByUserID retrieves non-deleted carts for a specific user, ordered by created_at DESC.
// If limit > 0, only the first N carts are returned.
func (r *cartRepository) FindByUserID(ctx context.Context, userID uuid.UUID, limit int) ([]*models.Cart, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	query := dbFromContext(ctx, r.db).
		Where("user_id = ? AND deleted_at IS NULL", userID).
		Preload("Supermarket").
		Order("created_at DESC")

	if limit > 0 {
		query = query.Limit(limit)
	}

	var cartList []models.Cart
	if err := query.Find(&cartList).Error; err != nil {
		return nil, err
	}

	result := make([]*models.Cart, len(cartList))
	for i := range cartList {
		result[i] = &cartList[i]
	}
	return result, nil
}

// Update updates an existing cart without cascading changes to preloaded associations.
func (r *cartRepository) Update(ctx context.Context, cart *models.Cart) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Omit(clause.Associations).Save(cart).Error
}

// Delete deletes a cart by ID (soft delete)
func (r *cartRepository) Delete(ctx context.Context, id uuid.UUID) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Delete(&models.Cart{}, "id = ?", id).Error
}
