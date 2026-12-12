package repository

import (
	"context"
	"time"

	"github.com/google/uuid"

	"github.com/edorguez/merki/internal/server/models"
)

func (r *cartProductRepository) FindByCartIDWithDetails(ctx context.Context, cartID uuid.UUID) ([]*models.CartProductDetail, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	var results []models.CartProductDetail
	if err := dbFromContext(ctx, r.db).
		Table("cart_products").
		Select(`cart_products.id, cart_products.cart_id, cart_products.product_id,
			COALESCE(products.name, '') as name,
			COALESCE(products.price_bolivares, 0) as price_bolivares,
			COALESCE(products.price_usd, 0) as price_usd,
			products.image_url,
			cart_products.quantity, cart_products.is_manual_entry,
			cart_products.created_at, cart_products.updated_at`).
		Joins("LEFT JOIN products ON products.id = cart_products.product_id").
		Where("cart_products.cart_id = ? AND cart_products.deleted_at IS NULL", cartID).
		Order("cart_products.created_at DESC").
		Scan(&results).Error; err != nil {
		return nil, err
	}

	pointers := make([]*models.CartProductDetail, len(results))
	for i := range results {
		pointers[i] = &results[i]
	}
	return pointers, nil
}
