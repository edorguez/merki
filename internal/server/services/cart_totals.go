package services

import (
	"context"
	"fmt"

	"github.com/google/uuid"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/internal/server/repository"
)

// recalculateCartTotals recomputes the cart's estimated totals in integer cents
// from its active cart products, optionally auto-reopens checked-out carts
// (IsActive = true), and persists the updated cart.
func recalculateCartTotals(
	ctx context.Context,
	cartRepo repository.CartRepository,
	cartProductRepo repository.CartProductRepository,
	productRepo repository.ProductRepository,
	cart *models.Cart,
	reopenIfInactive bool,
) error {
	cartProducts, err := cartProductRepo.FindByCartID(ctx, cart.ID)
	if err != nil {
		return fmt.Errorf("find cart products: %w", err)
	}

	if reopenIfInactive && !cart.IsActive {
		cart.IsActive = true
	}

	if len(cartProducts) == 0 {
		var zeroBs, zeroUsd int64
		cart.TotalEstimatedBs = &zeroBs
		cart.TotalEstimatedUsd = &zeroUsd
		if err := cartRepo.Update(ctx, cart); err != nil {
			return fmt.Errorf("update cart totals: %w", err)
		}
		return nil
	}

	productIDs := make([]uuid.UUID, len(cartProducts))
	for i, cp := range cartProducts {
		productIDs[i] = cp.ProductID
	}

	products, err := productRepo.FindAllByIDs(ctx, productIDs)
	if err != nil {
		return fmt.Errorf("find products for cart totals: %w", err)
	}

	priceMap := make(map[uuid.UUID]struct{ bs, usd int64 }, len(products))
	for _, p := range products {
		priceMap[p.ID] = struct{ bs, usd int64 }{p.PriceBolivares, p.PriceUsd}
	}

	var totalBs, totalUsd int64
	for _, cp := range cartProducts {
		prices := priceMap[cp.ProductID]
		totalBs += prices.bs * int64(cp.Quantity)
		totalUsd += prices.usd * int64(cp.Quantity)
	}

	cart.TotalEstimatedBs = &totalBs
	cart.TotalEstimatedUsd = &totalUsd

	if err := cartRepo.Update(ctx, cart); err != nil {
		return fmt.Errorf("update cart totals: %w", err)
	}
	return nil
}
