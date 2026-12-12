package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"github.com/edorguez/merki/internal/server/models"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

const (
	defaultPaymentsPageSize = 10
	maxPaymentsPageSize     = 100
)

type PaymentRepository interface {
	Create(ctx context.Context, payment *models.Payment) error
	FindByID(ctx context.Context, id uuid.UUID) (*models.Payment, error)
	FindByIDForUpdate(ctx context.Context, id uuid.UUID) (*models.Payment, error)
	FindAllPaginated(ctx context.Context, page, pageSize int, sortBy, sortDir string) ([]*models.Payment, int64, error)
	FindByUserID(ctx context.Context, userID uuid.UUID) ([]*models.Payment, error)
	FindByUserIDAndStatus(ctx context.Context, userID uuid.UUID, statusID uuid.UUID) ([]*models.Payment, error)
	FindApprovedByUserID(ctx context.Context, userID uuid.UUID, approvedStatusID uuid.UUID) ([]*models.Payment, error)
	FindByEmail(ctx context.Context, email string) ([]*models.Payment, error)
	Update(ctx context.Context, payment *models.Payment) error
	Delete(ctx context.Context, id uuid.UUID) error
}

type paymentRepository struct {
	db *gorm.DB
}

func NewPaymentRepository(db *gorm.DB) PaymentRepository {
	return &paymentRepository{db: db}
}

func (r *paymentRepository) Create(ctx context.Context, payment *models.Payment) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return dbFromContext(ctx, r.db).Create(payment).Error
}

func (r *paymentRepository) FindByID(ctx context.Context, id uuid.UUID) (*models.Payment, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var payment models.Payment
	if err := dbFromContext(ctx, r.db).
		Preload("User").
		Preload("PaymentStatus").
		Preload("RejectionReason").
		Where("deleted_at IS NULL").
		First(&payment, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}
	return &payment, nil
}

// FindByIDForUpdate retrieves a payment by ID while acquiring a row-level
// FOR UPDATE lock inside the current transaction.
func (r *paymentRepository) FindByIDForUpdate(ctx context.Context, id uuid.UUID) (*models.Payment, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var payment models.Payment
	if err := dbFromContext(ctx, r.db).
		Clauses(clause.Locking{Strength: "UPDATE"}).
		Preload("User").
		Preload("PaymentStatus").
		Preload("RejectionReason").
		Where("deleted_at IS NULL").
		First(&payment, "id = ?", id).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, apperrors.ErrNotFound
		}
		return nil, err
	}
	return &payment, nil
}

var sortFieldMap = map[string]string{
	"paidAt":          "payments.paid_at",
	"email":           "users.email",
	"numberOfMonths":  "payments.number_of_months",
	"amountBs":        "payments.amount_bs",
	"referenceNumber": "payments.reference_number",
	"status":          "payment_statuses.name",
	"createdAt":       "payments.created_at",
}

func (r *paymentRepository) FindAllPaginated(ctx context.Context, page, pageSize int, sortBy, sortDir string) ([]*models.Payment, int64, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	if page < 1 {
		page = 1
	}
	if pageSize <= 0 {
		pageSize = defaultPaymentsPageSize
	} else if pageSize > maxPaymentsPageSize {
		pageSize = maxPaymentsPageSize
	}

	sortDir = strings.ToLower(sortDir)
	if sortDir != "asc" && sortDir != "desc" {
		sortDir = "desc"
	}

	sortColumn, ok := sortFieldMap[sortBy]
	if !ok {
		sortColumn = sortFieldMap["createdAt"]
		sortDir = "desc"
	}

	var total int64
	countDb := dbFromContext(ctx, r.db).Model(&models.Payment{}).Where("payments.deleted_at IS NULL")
	if err := countDb.Count(&total).Error; err != nil {
		return nil, 0, fmt.Errorf("count payments: %w", err)
	}

	db := dbFromContext(ctx, r.db).
		Preload("User").
		Preload("PaymentStatus").
		Preload("RejectionReason").
		Where("payments.deleted_at IS NULL")

	switch sortBy {
	case "email":
		db = db.Joins("JOIN users ON users.id = payments.user_id")
	case "status":
		db = db.Joins("JOIN payment_statuses ON payment_statuses.id = payments.status_id")
	}

	var payments []models.Payment
	if err := db.
		Order(fmt.Sprintf("%s %s", sortColumn, sortDir)).
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&payments).Error; err != nil {
		return nil, 0, fmt.Errorf("find payments paginated: %w", err)
	}

	result := make([]*models.Payment, len(payments))
	for i := range payments {
		result[i] = &payments[i]
	}
	return result, total, nil
}

func (r *paymentRepository) FindByUserID(ctx context.Context, userID uuid.UUID) ([]*models.Payment, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var payments []models.Payment
	if err := dbFromContext(ctx, r.db).
		Preload("User").
		Preload("PaymentStatus").
		Preload("RejectionReason").
		Where("user_id = ? AND deleted_at IS NULL", userID).
		Order("created_at DESC").
		Find(&payments).Error; err != nil {
		return nil, err
	}
	result := make([]*models.Payment, len(payments))
	for i := range payments {
		result[i] = &payments[i]
	}
	return result, nil
}

func (r *paymentRepository) FindByUserIDAndStatus(ctx context.Context, userID uuid.UUID, statusID uuid.UUID) ([]*models.Payment, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var payments []models.Payment
	if err := dbFromContext(ctx, r.db).
		Preload("User").
		Preload("PaymentStatus").
		Preload("RejectionReason").
		Where("user_id = ? AND status_id = ? AND deleted_at IS NULL", userID, statusID).
		Order("created_at DESC").
		Find(&payments).Error; err != nil {
		return nil, err
	}
	result := make([]*models.Payment, len(payments))
	for i := range payments {
		result[i] = &payments[i]
	}
	return result, nil
}

// FindApprovedByUserID returns all non-deleted approved payments for userID
// ordered chronologically (COALESCE(approved_at, updated_at) ASC, created_at ASC)
// for entitlement recomputation.
func (r *paymentRepository) FindApprovedByUserID(ctx context.Context, userID uuid.UUID, approvedStatusID uuid.UUID) ([]*models.Payment, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var payments []models.Payment
	if err := dbFromContext(ctx, r.db).
		Where("user_id = ? AND status_id = ? AND deleted_at IS NULL", userID, approvedStatusID).
		Order("COALESCE(approved_at, updated_at) ASC, created_at ASC").
		Find(&payments).Error; err != nil {
		return nil, err
	}
	result := make([]*models.Payment, len(payments))
	for i := range payments {
		result[i] = &payments[i]
	}
	return result, nil
}

func (r *paymentRepository) FindByEmail(ctx context.Context, email string) ([]*models.Payment, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	var payments []models.Payment
	if err := dbFromContext(ctx, r.db).
		Preload("User").
		Preload("PaymentStatus").
		Preload("RejectionReason").
		Joins("JOIN users ON users.id = payments.user_id").
		Where("users.email = ? AND payments.deleted_at IS NULL", email).
		Order("payments.created_at DESC").
		Find(&payments).Error; err != nil {
		return nil, err
	}
	result := make([]*models.Payment, len(payments))
	for i := range payments {
		result[i] = &payments[i]
	}
	return result, nil
}

func (r *paymentRepository) Update(ctx context.Context, payment *models.Payment) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return dbFromContext(ctx, r.db).Omit(clause.Associations).Save(payment).Error
}

func (r *paymentRepository) Delete(ctx context.Context, id uuid.UUID) error {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return dbFromContext(ctx, r.db).Delete(&models.Payment{}, "id = ?", id).Error
}
