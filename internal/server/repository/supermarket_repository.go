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

type SupermarketRepository interface {
	Create(ctx context.Context, supermarket *models.Supermarket) error
	FindByID(ctx context.Context, id uuid.UUID) (*models.Supermarket, error)
	FindByNameAndUserID(ctx context.Context, name string, userID uuid.UUID) (*models.Supermarket, error)
	FindAll(ctx context.Context, userID uuid.UUID) ([]*models.Supermarket, error)
	Update(ctx context.Context, supermarket *models.Supermarket) error
	Delete(ctx context.Context, id uuid.UUID) error
}

type supermarketRepository struct {
	db *gorm.DB
}

func NewSupermarketRepository(db *gorm.DB) SupermarketRepository {
	return &supermarketRepository{db: db}
}

// Create inserts a new supermarket into the database
func (r *supermarketRepository) Create(ctx context.Context, supermarket *models.Supermarket) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Create(supermarket).Error
}

// FindByID retrieves a supermarket by ID
func (r *supermarketRepository) FindByID(ctx context.Context, id uuid.UUID) (*models.Supermarket, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var supermarket models.Supermarket
	if err := dbFromContext(ctx, r.db).First(&supermarket, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}

	return &supermarket, nil
}

// FindByNameAndUserID retrieves a supermarket by exact name and userID
func (r *supermarketRepository) FindByNameAndUserID(ctx context.Context, name string, userID uuid.UUID) (*models.Supermarket, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var supermarket models.Supermarket
	if err := dbFromContext(ctx, r.db).
		Where("name = ? AND user_id = ? AND deleted_at IS NULL", name, userID).
		First(&supermarket).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}

	return &supermarket, nil
}

// FindAll retrieves all supermarkets belonging to a user or seeded (user_id IS NULL)
func (r *supermarketRepository) FindAll(ctx context.Context, userID uuid.UUID) ([]*models.Supermarket, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var supermarkets []models.Supermarket
	if err := dbFromContext(ctx, r.db).
		Where("(user_id = ? OR user_id IS NULL) AND deleted_at IS NULL", userID).
		Order("user_id IS NOT NULL ASC, name ASC").
		Find(&supermarkets).Error; err != nil {
		return nil, err
	}

	result := make([]*models.Supermarket, len(supermarkets))
	for i := range supermarkets {
		result[i] = &supermarkets[i]
	}
	return result, nil
}

// Update updates an existing supermarket
func (r *supermarketRepository) Update(ctx context.Context, supermarket *models.Supermarket) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Save(supermarket).Error
}

// Delete soft deletes a supermarket by ID
func (r *supermarketRepository) Delete(ctx context.Context, id uuid.UUID) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	return dbFromContext(ctx, r.db).Delete(&models.Supermarket{}, "id = ?", id).Error
}
