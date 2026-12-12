package services

import (
	"context"
	"errors"

	"github.com/google/uuid"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/internal/server/repository"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

// CartService defines shopping cart operations.
type CartService interface {
	CreateCart(ctx context.Context, cart *models.Cart, customSupermarketName, customSupermarketImageURL *string) (*models.Cart, error)
	AddProduct(ctx context.Context, userID uuid.UUID, product *models.Product, cartID uuid.UUID, quantity int, isManualEntry bool) (*models.CartProduct, error)
	UpdateCartProduct(ctx context.Context, userID uuid.UUID, cartProductID uuid.UUID, product *models.Product, cartID uuid.UUID, quantity int) (*models.CartProduct, error)
	UpdateProductQuantity(ctx context.Context, userID uuid.UUID, cartProduct *models.CartProduct) (*models.CartProduct, *models.Product, error)
	RemoveProduct(ctx context.Context, userID uuid.UUID, cartProductID uuid.UUID) error
	GetCartsByUser(ctx context.Context, userID uuid.UUID, limit int) ([]*models.Cart, error)
	GetCartDetail(ctx context.Context, userID uuid.UUID, cartID uuid.UUID) (*models.Cart, []*models.CartProductDetail, error)
	CheckoutCart(ctx context.Context, userID uuid.UUID, cartID uuid.UUID) (*models.Cart, error)
}

type cartService struct {
	cartRepo        repository.CartRepository
	cartProductRepo repository.CartProductRepository
	productRepo     repository.ProductRepository
	supermarketRepo repository.SupermarketRepository
	txManager       repository.TxManager
}

// NewCartService creates a CartService backed by the given repositories and TxManager.
func NewCartService(
	cartRepo repository.CartRepository,
	cartProductRepo repository.CartProductRepository,
	productRepo repository.ProductRepository,
	supermarketRepo repository.SupermarketRepository,
	txManager repository.TxManager,
) CartService {
	return &cartService{
		cartRepo:        cartRepo,
		cartProductRepo: cartProductRepo,
		productRepo:     productRepo,
		supermarketRepo: supermarketRepo,
		txManager:       txManager,
	}
}

func (s *cartService) withTx(ctx context.Context, fn func(ctx context.Context) error) error {
	if s.txManager != nil {
		return s.txManager.WithTx(ctx, fn)
	}
	return fn(ctx)
}

func (s *cartService) requireSupermarketAccess(ctx context.Context, supermarketID, userID uuid.UUID) (*models.Supermarket, error) {
	sm, err := s.supermarketRepo.FindByID(ctx, supermarketID)
	if err != nil {
		return nil, err
	}
	if sm.UserID != nil && *sm.UserID != userID {
		return nil, apperrors.ErrForbidden
	}
	return sm, nil
}

// CreateCart creates a new shopping cart for a user.
func (s *cartService) CreateCart(
	ctx context.Context,
	cart *models.Cart,
	customSupermarketName, customSupermarketImageURL *string,
) (*models.Cart, error) {
	if !cart.HasBudget {
		cart.BudgetBs = nil
		cart.BudgetUsd = nil
	}

	var sm *models.Supermarket
	err := s.withTx(ctx, func(txCtx context.Context) error {
		if cart.SupermarketID == uuid.Nil && customSupermarketName != nil {
			existing, err := s.supermarketRepo.FindByNameAndUserID(txCtx, *customSupermarketName, cart.UserID)
			if err != nil && !errors.Is(err, apperrors.ErrNotFound) {
				return err
			}
			if existing != nil {
				sm = existing
				cart.SupermarketID = existing.ID
			} else {
				ownerID := cart.UserID
				newSM := models.NewSupermarket(*customSupermarketName, true, customSupermarketImageURL, &ownerID)
				if err := s.supermarketRepo.Create(txCtx, newSM); err != nil {
					return err
				}
				sm = newSM
				cart.SupermarketID = newSM.ID
			}
		} else if cart.SupermarketID != uuid.Nil {
			var err error
			sm, err = s.requireSupermarketAccess(txCtx, cart.SupermarketID, cart.UserID)
			if err != nil {
				return err
			}
		}

		// Prevent GORM from attempting to upsert the association on Create.
		cart.Supermarket = nil
		if err := s.cartRepo.Create(txCtx, cart); err != nil {
			return err
		}
		cart.Supermarket = sm
		return nil
	})
	if err != nil {
		return nil, err
	}

	return cart, nil
}

func (s *cartService) requireCartOwnership(ctx context.Context, cartID, userID uuid.UUID) (*models.Cart, error) {
	cart, err := s.cartRepo.FindByID(ctx, cartID)
	if err != nil {
		return nil, err
	}
	if cart.UserID != userID {
		return nil, apperrors.ErrForbidden
	}
	return cart, nil
}

// AddProduct creates a product and adds it to a shopping cart.
func (s *cartService) AddProduct(
	ctx context.Context,
	userID uuid.UUID,
	product *models.Product,
	cartID uuid.UUID,
	quantity int,
	isManualEntry bool,
) (*models.CartProduct, error) {
	var cartProduct *models.CartProduct
	err := s.withTx(ctx, func(txCtx context.Context) error {
		if product.SupermarketID != uuid.Nil {
			if _, err := s.requireSupermarketAccess(txCtx, product.SupermarketID, userID); err != nil {
				return err
			}
		}

		cart, err := s.requireCartOwnership(txCtx, cartID, userID)
		if err != nil {
			return err
		}

		if err := s.productRepo.Create(txCtx, product); err != nil {
			return err
		}

		cartProduct = models.NewCartProduct(cartID, product.ID, quantity, isManualEntry)
		if err := s.cartProductRepo.Create(txCtx, cartProduct); err != nil {
			return err
		}

		return recalculateCartTotals(txCtx, s.cartRepo, s.cartProductRepo, s.productRepo, cart, true)
	})
	if err != nil {
		return nil, err
	}

	return cartProduct, nil
}

// UpdateCartProduct updates a cart product and its associated product.
func (s *cartService) UpdateCartProduct(
	ctx context.Context,
	userID uuid.UUID,
	cartProductID uuid.UUID,
	product *models.Product,
	cartID uuid.UUID,
	quantity int,
) (*models.CartProduct, error) {
	var cartProduct *models.CartProduct
	err := s.withTx(ctx, func(txCtx context.Context) error {
		var err error
		cartProduct, err = s.cartProductRepo.FindByID(txCtx, cartProductID)
		if err != nil {
			return err
		}
		if cartProduct.CartID != cartID {
			return apperrors.ErrForbidden
		}

		cart, err := s.requireCartOwnership(txCtx, cartID, userID)
		if err != nil {
			return err
		}

		existing, err := s.productRepo.FindByID(txCtx, cartProduct.ProductID)
		if err != nil {
			return err
		}
		if existing.UserID != userID {
			return apperrors.ErrForbidden
		}

		existing.Name = product.Name
		existing.Barcode = product.Barcode
		existing.IsWeightBased = product.IsWeightBased
		existing.PriceUsd = product.PriceUsd
		existing.PriceBolivares = product.PriceBolivares
		existing.PriceBcv = product.PriceBcv
		existing.ImageUrl = product.ImageUrl

		if err := s.productRepo.Update(txCtx, existing); err != nil {
			return err
		}

		cartProduct.Quantity = quantity
		if err := s.cartProductRepo.Update(txCtx, cartProduct); err != nil {
			return err
		}

		return recalculateCartTotals(txCtx, s.cartRepo, s.cartProductRepo, s.productRepo, cart, true)
	})
	if err != nil {
		return nil, err
	}

	return cartProduct, nil
}

// UpdateProductQuantity updates the quantity of a cart product and returns the
// updated cart product alongside its underlying product details.
func (s *cartService) UpdateProductQuantity(
	ctx context.Context,
	userID uuid.UUID,
	cartProduct *models.CartProduct,
) (*models.CartProduct, *models.Product, error) {
	if cartProduct.Quantity < 1 || cartProduct.Quantity > 9999 {
		return nil, nil, apperrors.ErrInvalidInput
	}

	var (
		existing *models.CartProduct
		product  *models.Product
	)
	err := s.withTx(ctx, func(txCtx context.Context) error {
		var err error
		existing, err = s.cartProductRepo.FindByID(txCtx, cartProduct.ID)
		if err != nil {
			return err
		}
		if cartProduct.CartID != uuid.Nil && existing.CartID != cartProduct.CartID {
			return apperrors.ErrForbidden
		}

		cart, err := s.requireCartOwnership(txCtx, existing.CartID, userID)
		if err != nil {
			return err
		}

		product, err = s.productRepo.FindByID(txCtx, existing.ProductID)
		if err != nil {
			return err
		}

		existing.Quantity = cartProduct.Quantity
		if err := s.cartProductRepo.Update(txCtx, existing); err != nil {
			return err
		}

		return recalculateCartTotals(txCtx, s.cartRepo, s.cartProductRepo, s.productRepo, cart, true)
	})
	if err != nil {
		return nil, nil, err
	}

	return existing, product, nil
}

// RemoveProduct removes a product from a cart and soft-deletes the underlying
// product only when no other active cart_products reference it.
func (s *cartService) RemoveProduct(ctx context.Context, userID uuid.UUID, cartProductID uuid.UUID) error {
	return s.withTx(ctx, func(txCtx context.Context) error {
		cartProduct, err := s.cartProductRepo.FindByID(txCtx, cartProductID)
		if err != nil {
			return err
		}

		cart, err := s.requireCartOwnership(txCtx, cartProduct.CartID, userID)
		if err != nil {
			return err
		}

		if err := s.cartProductRepo.Delete(txCtx, cartProductID); err != nil {
			return err
		}

		activeCount, err := s.cartProductRepo.CountActiveByProductID(txCtx, cartProduct.ProductID)
		if err != nil {
			return err
		}
		if activeCount == 0 {
			if err := s.productRepo.Delete(txCtx, cartProduct.ProductID); err != nil {
				return err
			}
		}

		return recalculateCartTotals(txCtx, s.cartRepo, s.cartProductRepo, s.productRepo, cart, true)
	})
}

// GetCartsByUser retrieves non-deleted carts for a user. If limit > 0, only the first N are returned.
func (s *cartService) GetCartsByUser(ctx context.Context, userID uuid.UUID, limit int) ([]*models.Cart, error) {
	return s.cartRepo.FindByUserID(ctx, userID, limit)
}

// GetCartDetail retrieves a cart with its products and product details.
func (s *cartService) GetCartDetail(ctx context.Context, userID, cartID uuid.UUID) (*models.Cart, []*models.CartProductDetail, error) {
	cart, err := s.requireCartOwnership(ctx, cartID, userID)
	if err != nil {
		return nil, nil, err
	}

	products, err := s.cartProductRepo.FindByCartIDWithDetails(ctx, cartID)
	if err != nil {
		return nil, nil, err
	}

	return cart, products, nil
}

// CheckoutCart marks a cart as completed.
func (s *cartService) CheckoutCart(ctx context.Context, userID, cartID uuid.UUID) (*models.Cart, error) {
	cart, err := s.requireCartOwnership(ctx, cartID, userID)
	if err != nil {
		return nil, err
	}

	cart.IsActive = false
	if err := s.cartRepo.Update(ctx, cart); err != nil {
		return nil, err
	}

	return cart, nil
}
