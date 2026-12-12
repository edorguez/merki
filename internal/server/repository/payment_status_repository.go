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

type PaymentStatusRepository interface {
	FindAll(ctx context.Context) ([]*models.PaymentStatus, error)
	FindByID(ctx context.Context, id uuid.UUID) (*models.PaymentStatus, error)
}

type paymentStatusRepository struct {
	db *gorm.DB
}

func NewPaymentStatusRepository(db *gorm.DB) PaymentStatusRepository {
	return &paymentStatusRepository{db: db}
}

func (r *paymentStatusRepository) FindAll(ctx context.Context) ([]*models.PaymentStatus, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var statuses []models.PaymentStatus
	if err := dbFromContext(ctx, r.db).Order("name ASC").Find(&statuses).Error; err != nil {
		return nil, err
	}
	result := make([]*models.PaymentStatus, len(statuses))
	for i := range statuses {
		result[i] = &statuses[i]
	}
	return result, nil
}

func (r *paymentStatusRepository) FindByID(ctx context.Context, id uuid.UUID) (*models.PaymentStatus, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var status models.PaymentStatus
	if err := dbFromContext(ctx, r.db).First(&status, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}
	return &status, nil
}
