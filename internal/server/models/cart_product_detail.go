package models

import (
	"time"

	"github.com/google/uuid"
)

// CartProductDetail represents a joined cart product and product summary row.
type CartProductDetail struct {
	ID             uuid.UUID
	CartID         uuid.UUID
	ProductID      uuid.UUID
	Name           string
	PriceBolivares int64
	PriceUsd       int64
	ImageUrl       *string
	Quantity       int
	IsManualEntry  bool
	CreatedAt      time.Time
	UpdatedAt      time.Time
}
