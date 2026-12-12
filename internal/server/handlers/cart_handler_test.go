package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/pkg/constants"
)

type stubCartService struct {
	gotCart             *models.Cart
	gotCustomSMName     *string
	gotCustomSMImageURL *string

	gotQtyCartProduct *models.CartProduct
	qtyReturnCP       *models.CartProduct
	qtyReturnProduct  *models.Product
	err               error
}

func (s *stubCartService) CreateCart(_ context.Context, cart *models.Cart, customName, customImg *string) (*models.Cart, error) {
	s.gotCart = cart
	s.gotCustomSMName = customName
	s.gotCustomSMImageURL = customImg
	if s.err != nil {
		return nil, s.err
	}
	cart.ID = uuid.New()
	return cart, nil
}
func (s *stubCartService) AddProduct(context.Context, uuid.UUID, *models.Product, uuid.UUID, int, bool) (*models.CartProduct, error) {
	return nil, nil
}
func (s *stubCartService) UpdateCartProduct(context.Context, uuid.UUID, uuid.UUID, *models.Product, uuid.UUID, int) (*models.CartProduct, error) {
	return nil, nil
}
func (s *stubCartService) UpdateProductQuantity(_ context.Context, _ uuid.UUID, cp *models.CartProduct) (*models.CartProduct, *models.Product, error) {
	s.gotQtyCartProduct = cp
	if s.err != nil {
		return nil, nil, s.err
	}
	return s.qtyReturnCP, s.qtyReturnProduct, nil
}
func (s *stubCartService) RemoveProduct(context.Context, uuid.UUID, uuid.UUID) error { return nil }
func (s *stubCartService) GetCartsByUser(context.Context, uuid.UUID, int) ([]*models.Cart, error) {
	return nil, nil
}
func (s *stubCartService) GetCartDetail(context.Context, uuid.UUID, uuid.UUID) (*models.Cart, []*models.CartProductDetail, error) {
	return nil, nil, nil
}
func (s *stubCartService) CheckoutCart(context.Context, uuid.UUID, uuid.UUID) (*models.Cart, error) {
	return nil, nil
}

func TestCartHandler_CreateCart_BudgetClearingAndCustomSupermarketImage(t *testing.T) {
	userID := uuid.New()
	svc := &stubCartService{}
	h := NewCartHandler(svc)

	router := gin.New()
	router.POST("/carts", func(c *gin.Context) {
		c.Set(constants.CtxUserIDKey, userID.String())
		c.Next()
	}, h.CreateCart)

	// Send hasBudget=false alongside stale budget amounts and a custom supermarket with imageUrl.
	body, _ := json.Marshal(map[string]any{
		"newSupermarket": map[string]any{
			"name":     "Mi Bodega",
			"imageUrl": "https://img.merki.app/bodega.png",
		},
		"hasBudget": false,
		"budgetBs":  50000,
		"budgetUsd": 1000,
	})

	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/carts", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	require.Equal(t, http.StatusOK, w.Code)
	require.NotNil(t, svc.gotCart)
	assert.False(t, svc.gotCart.HasBudget)
	assert.Nil(t, svc.gotCart.BudgetBs, "BudgetBs must be cleared when hasBudget=false")
	assert.Nil(t, svc.gotCart.BudgetUsd, "BudgetUsd must be cleared when hasBudget=false")
	require.NotNil(t, svc.gotCustomSMName)
	assert.Equal(t, "Mi Bodega", *svc.gotCustomSMName)
	require.NotNil(t, svc.gotCustomSMImageURL)
	assert.Equal(t, "https://img.merki.app/bodega.png", *svc.gotCustomSMImageURL)
}

func TestCartHandler_UpdateProductQuantity_BindsURLParamAndReturnsProductDetails(t *testing.T) {
	userID := uuid.New()
	cartID := uuid.New()
	cartProductID := uuid.New()
	productID := uuid.New()

	retCP := models.NewCartProduct(cartID, productID, 4, true)
	retCP.ID = cartProductID
	retProd := models.NewProduct(uuid.New(), userID, "Mantequilla", nil, false, 350, 17500, 5000, nil)
	retProd.ID = productID

	svc := &stubCartService{
		qtyReturnCP:      retCP,
		qtyReturnProduct: retProd,
	}
	h := NewCartHandler(svc)

	router := gin.New()
	router.PATCH("/carts/products/:cartProductId/quantity", func(c *gin.Context) {
		c.Set(constants.CtxUserIDKey, userID.String())
		c.Next()
	}, h.UpdateProductQuantity)

	// Notice cartProductId is omitted in JSON body — must be bound from URL param.
	body, _ := json.Marshal(map[string]any{
		"cartId":   cartID.String(),
		"quantity": 4,
	})
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPatch, "/carts/products/"+cartProductID.String()+"/quantity", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	router.ServeHTTP(w, req)

	require.Equal(t, http.StatusOK, w.Code)
	require.NotNil(t, svc.gotQtyCartProduct)
	assert.Equal(t, cartProductID, svc.gotQtyCartProduct.ID)
	assert.Equal(t, 4, svc.gotQtyCartProduct.Quantity)

	var envelope struct {
		Data dto.CartProductResponse `json:"data"`
	}
	require.NoError(t, json.Unmarshal(w.Body.Bytes(), &envelope))
	assert.Equal(t, "Mantequilla", envelope.Data.Name)
	assert.Equal(t, int64(17500), envelope.Data.PriceBs)
	assert.Equal(t, int64(350), envelope.Data.PriceUsd)
	assert.Equal(t, 4, envelope.Data.Quantity)
}
