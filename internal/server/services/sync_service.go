package services

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
	"go.uber.org/zap"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/internal/server/repository"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

const (
	errInternalSyncMsg = "Error interno al sincronizar la operación"
	minSyncQuantity    = 1
	maxSyncQuantity    = 9999
)

// syncUserError carries a sanitized Spanish user-facing message that is safe
// to expose in SyncResult.Error. Any other error returned by an operation
// handler is treated as an internal failure, logged via Zap, and replaced with
// errInternalSyncMsg.
type syncUserError struct {
	msg string
}

func (e *syncUserError) Error() string {
	return e.msg
}

func userErr(msg string) error {
	return &syncUserError{msg: msg}
}

// SyncService defines offline synchronization operations.
type SyncService interface {
	ProcessSync(ctx context.Context, userID uuid.UUID, operations []dto.SyncOperation) (*dto.SyncResponse, error)
	MigrateUserData(ctx context.Context, anonymousUserID uuid.UUID, newUserID uuid.UUID, operations []dto.SyncOperation) (*dto.SyncResponse, error)
}

type syncService struct {
	userRepo        repository.UserRepository
	cartRepo        repository.CartRepository
	cartProductRepo repository.CartProductRepository
	productRepo     repository.ProductRepository
	supermarketRepo repository.SupermarketRepository
	txManager       repository.TxManager
	log             *zap.Logger
}

// NewSyncService creates a SyncService backed by the given repositories,
// transaction manager, and structured logger.
func NewSyncService(
	userRepo repository.UserRepository,
	cartRepo repository.CartRepository,
	cartProductRepo repository.CartProductRepository,
	productRepo repository.ProductRepository,
	supermarketRepo repository.SupermarketRepository,
	txManager repository.TxManager,
	log *zap.Logger,
) SyncService {
	if log == nil {
		log = zap.NewNop()
	}
	return &syncService{
		userRepo:        userRepo,
		cartRepo:        cartRepo,
		cartProductRepo: cartProductRepo,
		productRepo:     productRepo,
		supermarketRepo: supermarketRepo,
		txManager:       txManager,
		log:             log,
	}
}

func (s *syncService) withTx(ctx context.Context, fn func(ctx context.Context) error) error {
	if s.txManager != nil {
		return s.txManager.WithTx(ctx, fn)
	}
	return fn(ctx)
}

// ProcessSync processes a batch of offline sync operations from a mobile client.
// Conflict resolution follows an unconditional client-wins policy (single-device
// MVP): client mutations overwrite server state directly without vector clocks
// or merge prompts, except for server-managed user fields (email, isPremium,
// isAnonymous, premiumUntil, role) which clients can never modify.
func (s *syncService) ProcessSync(ctx context.Context, userID uuid.UUID, operations []dto.SyncOperation) (*dto.SyncResponse, error) {
	results := make([]dto.SyncResult, len(operations))

	for i, op := range operations {
		result := dto.SyncResult{
			LocalID: op.LocalID,
			Success: false,
		}

		var err error
		var serverVersion map[string]any

		switch op.Table {
		case dto.SyncTableUsers:
			err = s.processUserOperation(ctx, userID, op)
		case dto.SyncTableSupermarkets:
			serverVersion, err = s.processSupermarketOperation(ctx, userID, op)
		case dto.SyncTableProducts:
			serverVersion, err = s.processProductOperation(ctx, userID, op)
		case dto.SyncTableCarts:
			serverVersion, err = s.processCartOperation(ctx, userID, op)
		case dto.SyncTableCartProducts:
			serverVersion, err = s.processCartProductOperation(ctx, userID, op)
		default:
			err = userErr("tabla desconocida")
		}

		if err != nil {
			var uErr *syncUserError
			if errors.As(err, &uErr) {
				result.Error = uErr.msg
			} else {
				s.log.Error("sync operation failed",
					zap.String("user_id", userID.String()),
					zap.String("table", string(op.Table)),
					zap.String("action", string(op.Action)),
					zap.String("local_id", op.LocalID),
					zap.Error(err),
				)
				result.Error = errInternalSyncMsg
			}
		} else {
			result.Success = true
			if serverVersion != nil {
				result.ServerVersion = serverVersion
			}
		}

		results[i] = result
	}

	return &dto.SyncResponse{Results: results}, nil
}

func (s *syncService) MigrateUserData(
	ctx context.Context,
	anonymousUserID uuid.UUID,
	newUserID uuid.UUID,
	operations []dto.SyncOperation,
) (*dto.SyncResponse, error) {
	newUserIDStr := newUserID.String()
	for i := range operations {
		if operations[i].Payload == nil {
			continue
		}
		if _, ok := operations[i].Payload["userId"]; ok {
			operations[i].Payload["userId"] = newUserIDStr
		}
		if _, ok := operations[i].Payload["user_id"]; ok {
			operations[i].Payload["user_id"] = newUserIDStr
		}
	}

	return s.ProcessSync(ctx, newUserID, operations)
}

// parseCentsField extracts an optional non-negative exact integer-cent value
// from payload[key]. Returns (value, present, error). When the key is absent or
// nil, present is false and err is nil.
func parseCentsField(payload map[string]any, key string) (int64, bool, error) {
	raw, exists := payload[key]
	if !exists || raw == nil {
		return 0, false, nil
	}

	invalid := userErr(fmt.Sprintf("el campo %s debe ser un entero en centavos mayor o igual a 0", key))

	switch v := raw.(type) {
	case float64:
		if math.IsNaN(v) || math.IsInf(v, 0) || v < 0 || v != math.Trunc(v) || v >= float64(math.MaxInt64) {
			return 0, true, invalid
		}
		return int64(v), true, nil
	case int64:
		if v < 0 {
			return 0, true, invalid
		}
		return v, true, nil
	case int:
		if v < 0 {
			return 0, true, invalid
		}
		return int64(v), true, nil
	default:
		return 0, true, invalid
	}
}

// parseQuantityField extracts an optional integer quantity in [1, 9999] from
// payload[key]. Returns (value, present, error). When the key is absent or nil,
// present is false and err is nil.
func parseQuantityField(payload map[string]any, key string) (int, bool, error) {
	raw, exists := payload[key]
	if !exists || raw == nil {
		return 0, false, nil
	}

	invalid := userErr("la cantidad debe ser un entero entre 1 y 9999")

	switch v := raw.(type) {
	case float64:
		if math.IsNaN(v) || math.IsInf(v, 0) || v != math.Trunc(v) || v < minSyncQuantity || v > maxSyncQuantity {
			return 0, true, invalid
		}
		return int(v), true, nil
	case int64:
		if v < minSyncQuantity || v > maxSyncQuantity {
			return 0, true, invalid
		}
		return int(v), true, nil
	case int:
		if v < minSyncQuantity || v > maxSyncQuantity {
			return 0, true, invalid
		}
		return v, true, nil
	default:
		return 0, true, invalid
	}
}

func (s *syncService) processSupermarketOperation(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	switch op.Action {
	case dto.SyncOpInsert:
		return s.handleSupermarketInsert(ctx, userID, op)
	case dto.SyncOpUpdate:
		return s.handleSupermarketUpdate(ctx, userID, op)
	case dto.SyncOpDelete:
		return nil, s.handleSupermarketDelete(ctx, userID, op)
	default:
		return nil, userErr("acción desconocida para supermercados")
	}
}

func (s *syncService) handleSupermarketInsert(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	name, ok := op.Payload["name"].(string)
	if !ok || strings.TrimSpace(name) == "" {
		return nil, userErr("nombre de supermercado requerido")
	}

	// Deduplicate custom supermarkets by exact name per user.
	existing, err := s.supermarketRepo.FindByNameAndUserID(ctx, name, userID)
	if err == nil {
		return map[string]any{
			"id": existing.ID.String(),
		}, nil
	}
	if !errors.Is(err, apperrors.ErrNotFound) {
		return nil, fmt.Errorf("find supermarket by name: %w", err)
	}

	var imageURL *string
	if img, ok := op.Payload["imageUrl"].(string); ok && img != "" {
		imageURL = &img
	}

	// Always force IsCustom = true; clients cannot create seeded global supermarkets.
	ownerID := userID
	supermarket := models.NewSupermarket(name, true, imageURL, &ownerID)
	supermarket.ID = uuid.New()

	if err := s.supermarketRepo.Create(ctx, supermarket); err != nil {
		return nil, fmt.Errorf("create supermarket: %w", err)
	}

	return map[string]any{
		"id": supermarket.ID.String(),
	}, nil
}

func (s *syncService) handleSupermarketUpdate(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	idStr, ok := op.Payload["id"].(string)
	if !ok || idStr == "" {
		return nil, userErr("ID de supermercado requerido")
	}

	id, err := uuid.Parse(idStr)
	if err != nil {
		return nil, userErr("ID de supermercado inválido")
	}

	existing, err := s.supermarketRepo.FindByID(ctx, id)
	if err != nil {
		if errors.Is(err, apperrors.ErrNotFound) {
			return nil, userErr("supermercado no encontrado")
		}
		return nil, fmt.Errorf("find supermarket: %w", err)
	}

	if existing.UserID == nil || *existing.UserID != userID {
		return nil, userErr("no autorizado para modificar este supermercado")
	}

	if name, ok := op.Payload["name"].(string); ok && strings.TrimSpace(name) != "" {
		existing.Name = name
	}
	if rawImg, exists := op.Payload["imageUrl"]; exists {
		if img, ok := rawImg.(string); ok && img != "" {
			existing.ImageUrl = &img
		} else if rawImg == nil || (ok && img == "") {
			existing.ImageUrl = nil
		}
	}

	if err := s.supermarketRepo.Update(ctx, existing); err != nil {
		return nil, fmt.Errorf("update supermarket: %w", err)
	}

	return nil, nil
}

func (s *syncService) handleSupermarketDelete(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) error {
	idStr, ok := op.Payload["id"].(string)
	if !ok || idStr == "" {
		return userErr("ID de supermercado requerido")
	}

	id, err := uuid.Parse(idStr)
	if err != nil {
		return userErr("ID de supermercado inválido")
	}

	existing, err := s.supermarketRepo.FindByID(ctx, id)
	if err != nil {
		if errors.Is(err, apperrors.ErrNotFound) {
			return nil
		}
		return fmt.Errorf("find supermarket: %w", err)
	}

	if existing.UserID == nil || *existing.UserID != userID {
		return userErr("no autorizado para eliminar este supermercado")
	}

	if err := s.supermarketRepo.Delete(ctx, id); err != nil {
		return fmt.Errorf("delete supermarket: %w", err)
	}

	return nil
}

func (s *syncService) processProductOperation(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	switch op.Action {
	case dto.SyncOpInsert:
		return s.handleProductInsert(ctx, userID, op)
	case dto.SyncOpUpdate:
		return s.handleProductUpdate(ctx, userID, op)
	case dto.SyncOpDelete:
		return nil, s.handleProductDelete(ctx, userID, op)
	default:
		return nil, userErr("acción desconocida para productos")
	}
}

func (s *syncService) handleProductInsert(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	name, ok := op.Payload["name"].(string)
	if !ok || strings.TrimSpace(name) == "" {
		return nil, userErr("nombre de producto requerido")
	}

	supermarketIDStr, ok := op.Payload["supermarketId"].(string)
	if !ok || supermarketIDStr == "" {
		return nil, userErr("ID de supermercado requerido")
	}

	supermarketID, err := uuid.Parse(supermarketIDStr)
	if err != nil {
		return nil, userErr("ID de supermercado inválido")
	}

	sm, err := s.supermarketRepo.FindByID(ctx, supermarketID)
	if err != nil {
		if errors.Is(err, apperrors.ErrNotFound) {
			return nil, userErr("supermercado no encontrado")
		}
		return nil, fmt.Errorf("find supermarket: %w", err)
	}
	if sm.UserID != nil && *sm.UserID != userID {
		return nil, userErr("no autorizado para usar este supermercado")
	}

	priceUsd, _, err := parseCentsField(op.Payload, "priceUsd")
	if err != nil {
		return nil, err
	}
	priceBs, _, err := parseCentsField(op.Payload, "priceBs")
	if err != nil {
		return nil, err
	}
	priceBcv, _, err := parseCentsField(op.Payload, "priceBcv")
	if err != nil {
		return nil, err
	}

	product := models.NewProduct(
		supermarketID,
		userID,
		name,
		nil,
		false,
		priceUsd,
		priceBs,
		priceBcv,
		nil,
	)
	product.ID = uuid.New()

	if barcode, ok := op.Payload["barcode"].(string); ok && barcode != "" {
		product.Barcode = &barcode
	}
	if isWeightBased, ok := op.Payload["isWeightBased"].(bool); ok {
		product.IsWeightBased = isWeightBased
	}
	if imageURL, ok := op.Payload["imageUrl"].(string); ok && imageURL != "" {
		product.ImageUrl = &imageURL
	}

	if err := s.productRepo.Create(ctx, product); err != nil {
		return nil, fmt.Errorf("create product: %w", err)
	}

	return map[string]any{
		"id": product.ID.String(),
	}, nil
}

func hasProductUpdateFields(payload map[string]any) bool {
	for _, key := range []string{"name", "priceUsd", "priceBs", "priceBcv", "barcode", "isWeightBased", "imageUrl"} {
		if _, exists := payload[key]; exists {
			return true
		}
	}
	return false
}

func applyProductUpdates(product *models.Product, payload map[string]any) error {
	if name, ok := payload["name"].(string); ok && strings.TrimSpace(name) != "" {
		product.Name = name
	}

	if priceUsd, present, err := parseCentsField(payload, "priceUsd"); err != nil {
		return err
	} else if present {
		product.PriceUsd = priceUsd
	}

	if priceBs, present, err := parseCentsField(payload, "priceBs"); err != nil {
		return err
	} else if present {
		product.PriceBolivares = priceBs
	}

	if priceBcv, present, err := parseCentsField(payload, "priceBcv"); err != nil {
		return err
	} else if present {
		product.PriceBcv = priceBcv
	}

	if rawBarcode, exists := payload["barcode"]; exists {
		if barcode, ok := rawBarcode.(string); ok && barcode != "" {
			product.Barcode = &barcode
		} else if rawBarcode == nil || (ok && barcode == "") {
			product.Barcode = nil
		}
	}

	if isWeightBased, ok := payload["isWeightBased"].(bool); ok {
		product.IsWeightBased = isWeightBased
	}

	if rawImg, exists := payload["imageUrl"]; exists {
		if imageURL, ok := rawImg.(string); ok && imageURL != "" {
			product.ImageUrl = &imageURL
		} else if rawImg == nil || (ok && imageURL == "") {
			product.ImageUrl = nil
		}
	}

	return nil
}

func (s *syncService) handleProductUpdate(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	idStr, ok := op.Payload["id"].(string)
	if !ok || idStr == "" {
		return nil, userErr("ID de producto requerido")
	}

	id, err := uuid.Parse(idStr)
	if err != nil {
		return nil, userErr("ID de producto inválido")
	}

	existing, err := s.productRepo.FindByID(ctx, id)
	if err != nil {
		if errors.Is(err, apperrors.ErrNotFound) {
			return nil, userErr("producto no encontrado")
		}
		return nil, fmt.Errorf("find product: %w", err)
	}

	if existing.UserID != userID {
		return nil, userErr("no autorizado para modificar este producto")
	}

	if err := applyProductUpdates(existing, op.Payload); err != nil {
		return nil, err
	}

	if err := s.productRepo.Update(ctx, existing); err != nil {
		return nil, fmt.Errorf("update product: %w", err)
	}

	return nil, nil
}

func (s *syncService) handleProductDelete(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) error {
	idStr, ok := op.Payload["id"].(string)
	if !ok || idStr == "" {
		return userErr("ID de producto requerido")
	}

	id, err := uuid.Parse(idStr)
	if err != nil {
		return userErr("ID de producto inválido")
	}

	existing, err := s.productRepo.FindByID(ctx, id)
	if err != nil {
		if errors.Is(err, apperrors.ErrNotFound) {
			return nil
		}
		return fmt.Errorf("find product: %w", err)
	}

	if existing.UserID != userID {
		return userErr("no autorizado para eliminar este producto")
	}

	if err := s.productRepo.Delete(ctx, id); err != nil {
		return fmt.Errorf("delete product: %w", err)
	}

	return nil
}

func (s *syncService) processCartOperation(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	switch op.Action {
	case dto.SyncOpInsert:
		return s.handleCartInsert(ctx, userID, op)
	case dto.SyncOpUpdate:
		return s.handleCartUpdate(ctx, userID, op)
	case dto.SyncOpDelete:
		return nil, s.handleCartDelete(ctx, userID, op)
	default:
		return nil, userErr("acción desconocida para carritos")
	}
}

func (s *syncService) resolveCart(ctx context.Context, userID uuid.UUID, idStr string) (*models.Cart, error) {
	if id, err := uuid.Parse(idStr); err == nil {
		return s.cartRepo.FindByID(ctx, id)
	}
	return s.cartRepo.FindByLocalID(ctx, userID, idStr)
}

func (s *syncService) handleCartInsert(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	var result map[string]any
	err := s.withTx(ctx, func(txCtx context.Context) error {
		// Idempotency: if a cart with this client-side local id already exists for
		// the user, return it instead of inserting a duplicate (sync ops can be
		// re-sent when a response is lost).
		if op.LocalID != "" {
			existing, err := s.cartRepo.FindByLocalID(txCtx, userID, op.LocalID)
			if err == nil {
				smName := ""
				if existing.Supermarket != nil {
					smName = existing.Supermarket.Name
				}
				result = map[string]any{
					"id":              existing.ID.String(),
					"supermarketId":   existing.SupermarketID.String(),
					"supermarketName": smName,
				}
				return nil
			}
			if !errors.Is(err, apperrors.ErrNotFound) {
				return fmt.Errorf("find cart by local id: %w", err)
			}
		}

		supermarketID, err := s.resolveSupermarketID(txCtx, userID, op)
		if err != nil {
			return err
		}

		hasBudget := true
		if v, ok := op.Payload["hasBudget"].(bool); ok {
			hasBudget = v
		}

		var budgetBs, budgetUsd *int64
		if bs, present, err := parseCentsField(op.Payload, "budgetBs"); err != nil {
			return err
		} else if present {
			budgetBs = &bs
		}
		if usd, present, err := parseCentsField(op.Payload, "budgetUsd"); err != nil {
			return err
		} else if present {
			budgetUsd = &usd
		}

		if !hasBudget {
			budgetBs = nil
			budgetUsd = nil
		} else if dto.MissingBudgetAmounts(hasBudget, budgetBs, budgetUsd) {
			return userErr("budgetBs y budgetUsd son obligatorios cuando el carrito tiene presupuesto")
		}

		cart := models.NewCart(userID, supermarketID, true, hasBudget, budgetBs, budgetUsd)
		cart.ID = uuid.New()
		cart.LocalID = op.LocalID

		if err := s.cartRepo.Create(txCtx, cart); err != nil {
			return fmt.Errorf("create cart: %w", err)
		}

		result = map[string]any{
			"id":              cart.ID.String(),
			"supermarketId":   supermarketID.String(),
			"supermarketName": "",
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return result, nil
}

// resolveSupermarketID resolves the supermarket referenced by a cart sync
// operation. When a valid UUID is provided, ownership/visibility is enforced
// (seeded global supermarkets or the user's own custom supermarkets). Missing,
// non-UUID (e.g. "local_..."), or unknown references fall back to reusing or
// creating a custom supermarket for the user so cart sync remains resilient.
func (s *syncService) resolveSupermarketID(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (uuid.UUID, error) {
	if supermarketIDStr, ok := op.Payload["supermarketId"].(string); ok && supermarketIDStr != "" {
		if id, err := uuid.Parse(supermarketIDStr); err == nil {
			sm, findErr := s.supermarketRepo.FindByID(ctx, id)
			if findErr == nil {
				if sm.UserID != nil && *sm.UserID != userID {
					return uuid.Nil, userErr("no autorizado para usar este supermercado")
				}
				return id, nil
			}
			if !errors.Is(findErr, apperrors.ErrNotFound) {
				return uuid.Nil, fmt.Errorf("find supermarket: %w", findErr)
			}
		}
	}

	name := "Supermercado"
	var imageURL *string
	if newSupermarket, ok := op.Payload["newSupermarket"].(map[string]any); ok {
		if n, ok := newSupermarket["name"].(string); ok && strings.TrimSpace(n) != "" {
			name = n
		}
		if img, ok := newSupermarket["imageUrl"].(string); ok && img != "" {
			imageURL = &img
		}
	}

	existing, err := s.supermarketRepo.FindByNameAndUserID(ctx, name, userID)
	if err == nil {
		return existing.ID, nil
	}
	if !errors.Is(err, apperrors.ErrNotFound) {
		return uuid.Nil, fmt.Errorf("find supermarket by name: %w", err)
	}

	id := uuid.New()
	ownerID := userID
	customSupermarket := models.NewSupermarket(name, true, imageURL, &ownerID)
	customSupermarket.ID = id
	if err := s.supermarketRepo.Create(ctx, customSupermarket); err != nil {
		return uuid.Nil, fmt.Errorf("create custom supermarket: %w", err)
	}

	return id, nil
}

func (s *syncService) handleCartUpdate(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	idStr, ok := op.Payload["id"].(string)
	if !ok || idStr == "" {
		return nil, userErr("ID de carrito requerido")
	}

	existing, err := s.resolveCart(ctx, userID, idStr)
	if err != nil {
		if errors.Is(err, apperrors.ErrNotFound) {
			return nil, userErr("carrito no encontrado")
		}
		return nil, fmt.Errorf("find cart: %w", err)
	}

	if existing.UserID != userID {
		return nil, userErr("no autorizado para modificar este carrito")
	}

	if checkout, ok := op.Payload["checkout"].(bool); ok && checkout {
		existing.IsActive = false
		existing.UpdatedAt = time.Now()

		if err := s.cartRepo.Update(ctx, existing); err != nil {
			return nil, fmt.Errorf("checkout cart: %w", err)
		}
		return nil, nil
	}

	if smIDStr, ok := op.Payload["supermarketId"].(string); ok && smIDStr != "" {
		smID, parseErr := uuid.Parse(smIDStr)
		if parseErr != nil {
			return nil, userErr("ID de supermercado inválido")
		}
		if smID != existing.SupermarketID {
			sm, findErr := s.supermarketRepo.FindByID(ctx, smID)
			if findErr != nil {
				if errors.Is(findErr, apperrors.ErrNotFound) {
					return nil, userErr("supermercado no encontrado")
				}
				return nil, fmt.Errorf("find supermarket: %w", findErr)
			}
			if sm.UserID != nil && *sm.UserID != userID {
				return nil, userErr("no autorizado para usar este supermercado")
			}
			existing.SupermarketID = smID
		}
	}

	if isActive, ok := op.Payload["isActive"].(bool); ok {
		existing.IsActive = isActive
	}

	if hasBudget, ok := op.Payload["hasBudget"].(bool); ok {
		existing.HasBudget = hasBudget
	}
	if bs, present, err := parseCentsField(op.Payload, "budgetBs"); err != nil {
		return nil, err
	} else if present {
		existing.BudgetBs = &bs
	}
	if usd, present, err := parseCentsField(op.Payload, "budgetUsd"); err != nil {
		return nil, err
	} else if present {
		existing.BudgetUsd = &usd
	}

	// Enforce invariant AFTER reading all budget fields so a payload carrying
	// hasBudget=false alongside stale budgetBs/budgetUsd never persists budgets.
	if !existing.HasBudget {
		existing.BudgetBs = nil
		existing.BudgetUsd = nil
	} else if dto.MissingBudgetAmounts(existing.HasBudget, existing.BudgetBs, existing.BudgetUsd) {
		return nil, userErr("budgetBs y budgetUsd son obligatorios cuando el carrito tiene presupuesto")
	}

	if err := s.cartRepo.Update(ctx, existing); err != nil {
		return nil, fmt.Errorf("update cart: %w", err)
	}

	return nil, nil
}

func (s *syncService) handleCartDelete(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) error {
	idStr, ok := op.Payload["id"].(string)
	if !ok || idStr == "" {
		return userErr("ID de carrito requerido")
	}

	existing, err := s.resolveCart(ctx, userID, idStr)
	if err != nil {
		if errors.Is(err, apperrors.ErrNotFound) {
			return nil
		}
		return fmt.Errorf("find cart: %w", err)
	}

	if existing.UserID != userID {
		return userErr("no autorizado para eliminar este carrito")
	}

	if err := s.cartRepo.Delete(ctx, existing.ID); err != nil {
		return fmt.Errorf("delete cart: %w", err)
	}

	return nil
}

func (s *syncService) processCartProductOperation(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	switch op.Action {
	case dto.SyncOpInsert:
		return s.handleCartProductInsert(ctx, userID, op)
	case dto.SyncOpUpdate:
		return s.handleCartProductUpdate(ctx, userID, op)
	case dto.SyncOpDelete:
		return nil, s.handleCartProductDelete(ctx, userID, op)
	default:
		return nil, userErr("acción desconocida para productos de carrito")
	}
}

func (s *syncService) resolveCartProduct(ctx context.Context, userID uuid.UUID, idStr string) (*models.CartProduct, error) {
	if id, err := uuid.Parse(idStr); err == nil {
		return s.cartProductRepo.FindByID(ctx, id)
	}
	return s.cartProductRepo.FindByLocalID(ctx, userID, idStr)
}

func (s *syncService) handleCartProductInsert(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	cartIDStr, ok := op.Payload["cartId"].(string)
	if !ok || cartIDStr == "" {
		return nil, userErr("ID de carrito requerido")
	}

	name, ok := op.Payload["name"].(string)
	if !ok || strings.TrimSpace(name) == "" {
		return nil, userErr("nombre de producto requerido")
	}

	priceUsd, _, err := parseCentsField(op.Payload, "priceUsd")
	if err != nil {
		return nil, err
	}
	priceBs, _, err := parseCentsField(op.Payload, "priceBs")
	if err != nil {
		return nil, err
	}
	priceBcv, _, err := parseCentsField(op.Payload, "priceBcv")
	if err != nil {
		return nil, err
	}

	quantity := 1
	if q, present, err := parseQuantityField(op.Payload, "quantity"); err != nil {
		return nil, err
	} else if present {
		quantity = q
	}

	var barcode *string
	if b, ok := op.Payload["barcode"].(string); ok && b != "" {
		barcode = &b
	}
	isWeightBased := false
	if v, ok := op.Payload["isWeightBased"].(bool); ok {
		isWeightBased = v
	}
	var imageURL *string
	if img, ok := op.Payload["imageUrl"].(string); ok && img != "" {
		imageURL = &img
	}
	isManualEntry := true
	if v, ok := op.Payload["isManualEntry"].(bool); ok {
		isManualEntry = v
	}

	var result map[string]any
	err = s.withTx(ctx, func(txCtx context.Context) error {
		// Idempotency check FIRST inside the transaction: if this localId was
		// already synced, return the existing server IDs without duplicating rows.
		if op.LocalID != "" {
			existing, err := s.cartProductRepo.FindByLocalID(txCtx, userID, op.LocalID)
			if err == nil {
				result = map[string]any{
					"id":        existing.ID.String(),
					"productId": existing.ProductID.String(),
				}
				return nil
			}
			if !errors.Is(err, apperrors.ErrNotFound) {
				return fmt.Errorf("find cart product by local id: %w", err)
			}
		}

		cart, err := s.resolveCart(txCtx, userID, cartIDStr)
		if err != nil {
			if errors.Is(err, apperrors.ErrNotFound) {
				return userErr("carrito no encontrado")
			}
			return fmt.Errorf("find cart: %w", err)
		}
		if cart.UserID != userID {
			return userErr("no autorizado para modificar este carrito")
		}

		// Resolve supermarketId: verify access when a valid UUID is provided,
		// otherwise fall back to the resolved cart's SupermarketID.
		supermarketID := cart.SupermarketID
		if supermarketIDStr, ok := op.Payload["supermarketId"].(string); ok && supermarketIDStr != "" {
			if parsedSMID, parseErr := uuid.Parse(supermarketIDStr); parseErr == nil {
				sm, findErr := s.supermarketRepo.FindByID(txCtx, parsedSMID)
				if findErr == nil {
					if sm.UserID != nil && *sm.UserID != userID {
						return userErr("no autorizado para usar este supermercado")
					}
					supermarketID = parsedSMID
				} else if !errors.Is(findErr, apperrors.ErrNotFound) {
					return fmt.Errorf("find supermarket: %w", findErr)
				}
			}
		}

		product := models.NewProduct(
			supermarketID,
			userID,
			name,
			barcode,
			isWeightBased,
			priceUsd,
			priceBs,
			priceBcv,
			imageURL,
		)
		product.ID = uuid.New()

		cartProduct := models.NewCartProduct(cart.ID, product.ID, quantity, isManualEntry)
		cartProduct.ID = uuid.New()
		cartProduct.LocalID = op.LocalID

		if err := s.productRepo.Create(txCtx, product); err != nil {
			return fmt.Errorf("create product: %w", err)
		}
		if err := s.cartProductRepo.Create(txCtx, cartProduct); err != nil {
			return fmt.Errorf("create cart product: %w", err)
		}
		if err := recalculateCartTotals(txCtx, s.cartRepo, s.cartProductRepo, s.productRepo, cart, true); err != nil {
			return err
		}

		result = map[string]any{
			"id":        cartProduct.ID.String(),
			"productId": product.ID.String(),
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	return result, nil
}

func (s *syncService) handleCartProductUpdate(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) (map[string]any, error) {
	idStr, ok := op.Payload["id"].(string)
	if !ok || idStr == "" {
		return nil, userErr("ID de producto de carrito requerido")
	}

	qty, qtyPresent, err := parseQuantityField(op.Payload, "quantity")
	if err != nil {
		return nil, err
	}

	updateProduct := hasProductUpdateFields(op.Payload)

	err = s.withTx(ctx, func(txCtx context.Context) error {
		existing, err := s.resolveCartProduct(txCtx, userID, idStr)
		if err != nil {
			if errors.Is(err, apperrors.ErrNotFound) {
				return userErr("producto de carrito no encontrado")
			}
			return fmt.Errorf("find cart product: %w", err)
		}

		cart, err := s.cartRepo.FindByID(txCtx, existing.CartID)
		if err != nil {
			if errors.Is(err, apperrors.ErrNotFound) {
				return userErr("carrito no encontrado")
			}
			return fmt.Errorf("find cart: %w", err)
		}
		if cart.UserID != userID {
			return userErr("no autorizado para modificar este carrito")
		}

		if qtyPresent {
			existing.Quantity = qty
			if err := s.cartProductRepo.Update(txCtx, existing); err != nil {
				return fmt.Errorf("update cart product: %w", err)
			}
		}

		if updateProduct {
			product, err := s.productRepo.FindByID(txCtx, existing.ProductID)
			if err != nil {
				if errors.Is(err, apperrors.ErrNotFound) {
					return userErr("producto no encontrado")
				}
				return fmt.Errorf("find product: %w", err)
			}
			if product.UserID != userID {
				return userErr("no autorizado para modificar este producto")
			}
			if err := applyProductUpdates(product, op.Payload); err != nil {
				return err
			}
			if err := s.productRepo.Update(txCtx, product); err != nil {
				return fmt.Errorf("update product: %w", err)
			}
		}

		return recalculateCartTotals(txCtx, s.cartRepo, s.cartProductRepo, s.productRepo, cart, true)
	})
	if err != nil {
		return nil, err
	}

	return nil, nil
}

func (s *syncService) handleCartProductDelete(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) error {
	idStr, ok := op.Payload["id"].(string)
	if !ok || idStr == "" {
		return userErr("ID de producto de carrito requerido")
	}

	return s.withTx(ctx, func(txCtx context.Context) error {
		existing, err := s.resolveCartProduct(txCtx, userID, idStr)
		if err != nil {
			if errors.Is(err, apperrors.ErrNotFound) {
				return nil
			}
			return fmt.Errorf("find cart product: %w", err)
		}

		cart, err := s.cartRepo.FindByID(txCtx, existing.CartID)
		if err != nil {
			if errors.Is(err, apperrors.ErrNotFound) {
				return userErr("carrito no encontrado")
			}
			return fmt.Errorf("find cart: %w", err)
		}
		if cart.UserID != userID {
			return userErr("no autorizado para modificar este carrito")
		}

		if err := s.cartProductRepo.Delete(txCtx, existing.ID); err != nil {
			return fmt.Errorf("delete cart product: %w", err)
		}

		activeCount, err := s.cartProductRepo.CountActiveByProductID(txCtx, existing.ProductID)
		if err != nil {
			return fmt.Errorf("count active cart products: %w", err)
		}
		if activeCount == 0 {
			if err := s.productRepo.Delete(txCtx, existing.ProductID); err != nil {
				return fmt.Errorf("delete unreferenced product: %w", err)
			}
		}

		return recalculateCartTotals(txCtx, s.cartRepo, s.cartProductRepo, s.productRepo, cart, true)
	})
}

func (s *syncService) processUserOperation(ctx context.Context, userID uuid.UUID, op dto.SyncOperation) error {
	opUserID, ok := op.Payload["id"].(string)
	if !ok || opUserID == "" {
		return userErr("ID de usuario inválido")
	}

	parsedUserID, err := uuid.Parse(opUserID)
	if err != nil {
		return userErr("formato de ID de usuario inválido")
	}

	if parsedUserID != userID {
		return userErr("no autorizado")
	}

	switch op.Action {
	case dto.SyncOpInsert:
		return userErr("registro de usuario no permitido via sync")
	case dto.SyncOpUpdate:
		user, err := s.userRepo.FindByID(ctx, parsedUserID)
		if err != nil {
			if errors.Is(err, apperrors.ErrNotFound) {
				return userErr("usuario no encontrado")
			}
			return fmt.Errorf("find user: %w", err)
		}

		// Only name is client-settable via sync. Email, role, premium, and
		// anonymous flags are managed server-side and must never be overwritten
		// from client sync payloads.
		if name, ok := op.Payload["name"].(string); ok {
			truncated := models.TruncateName(name)
			if truncated != user.Name {
				updates := map[string]any{"name": truncated}
				if err := s.userRepo.UpdateProfile(ctx, userID, updates); err != nil {
					return fmt.Errorf("update user profile: %w", err)
				}
			}
		}
		return nil
	case dto.SyncOpDelete:
		_, err := s.userRepo.FindByID(ctx, parsedUserID)
		if err != nil {
			if errors.Is(err, apperrors.ErrNotFound) {
				return nil
			}
			return fmt.Errorf("find user: %w", err)
		}
		if err := s.userRepo.Delete(ctx, parsedUserID); err != nil {
			return fmt.Errorf("delete user: %w", err)
		}
		return nil
	default:
		return userErr("acción desconocida")
	}
}
