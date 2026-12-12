package models

import (
	"github.com/edorguez/merki/pkg/models"
	"github.com/google/uuid"
)

// Supermarket represents a supermarket or store
type Supermarket struct {
	models.BaseModel
	Name     string     `gorm:"type:varchar(100);not null"`
	IsCustom bool       `gorm:"default:false"`
	ImageUrl *string    `gorm:"type:varchar(500)"`
	UserID   *uuid.UUID `gorm:"type:uuid"`
}

// NewSupermarket creates a new Supermarket with default values
func NewSupermarket(name string, isCustom bool, imageUrl *string, userId *uuid.UUID) *Supermarket {
	supermarket := &Supermarket{
		Name:     name,
		IsCustom: isCustom,
		ImageUrl: imageUrl,
		UserID:   userId,
	}
	return supermarket
}
