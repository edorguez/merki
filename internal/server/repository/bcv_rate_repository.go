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

type BCVRateRepository interface {
	GetLatest(ctx context.Context) (*models.BCVRate, error)
	Upsert(ctx context.Context, rate *models.BCVRate) error
}

type bcvRateRepository struct {
	db *gorm.DB
}

func NewBCVRateRepository(db *gorm.DB) BCVRateRepository {
	return &bcvRateRepository{db: db}
}

func (r *bcvRateRepository) GetLatest(ctx context.Context) (*models.BCVRate, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var rate models.BCVRate
	if err := dbFromContext(ctx, r.db).
		Where("deleted_at IS NULL").
		Order("created_at DESC").
		First(&rate).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}
	return &rate, nil
}

// Upsert atomically inserts or updates the BCV rate for the America/Caracas
// calendar day corresponding to rate.CreatedAt (or now UTC if zero).
func (r *bcvRateRepository) Upsert(ctx context.Context, rate *models.BCVRate) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	now := time.Now().UTC()
	createdAt := rate.CreatedAt.UTC()
	if rate.CreatedAt.IsZero() {
		createdAt = now
	}
	id := rate.ID
	if id == uuid.Nil {
		id = uuid.New()
	}

	const query = `
		INSERT INTO bcv_rates (id, usd_rate, eur_rate, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?)
		ON CONFLICT (((created_at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Caracas')::date))
		DO UPDATE SET
			usd_rate = EXCLUDED.usd_rate,
			eur_rate = EXCLUDED.eur_rate,
			updated_at = NOW() AT TIME ZONE 'UTC',
			deleted_at = NULL
		RETURNING id, usd_rate, eur_rate, created_at, updated_at, deleted_at
	`

	return dbFromContext(ctx, r.db).Raw(query, id, rate.UsdRate, rate.EurRate, createdAt, now).Scan(rate).Error
}
