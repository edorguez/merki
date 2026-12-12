package services

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"github.com/edorguez/merki/internal/server/models"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
	"github.com/edorguez/merki/pkg/session"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func newInMemoryHTTPClient(h http.Handler) *http.Client {
	return &http.Client{
		Transport: roundTripFunc(func(req *http.Request) (*http.Response, error) {
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, req)
			return rec.Result(), nil
		}),
	}
}

// fakeTxManager runs fn synchronously and records commits/rollbacks.
// For rollback tests, onRollback can restore snapshot state.
type fakeTxManager struct {
	mu         sync.Mutex
	commits    int
	rollbacks  int
	onBegin    func()
	onRollback func()
}

func (m *fakeTxManager) WithTx(ctx context.Context, fn func(ctx context.Context) error) error {
	m.mu.Lock()
	begin := m.onBegin
	rollback := m.onRollback
	m.mu.Unlock()

	if begin != nil {
		begin()
	}
	err := fn(ctx)
	m.mu.Lock()
	defer m.mu.Unlock()
	if err != nil {
		m.rollbacks++
		if rollback != nil {
			rollback()
		}
		return err
	}
	m.commits++
	return nil
}

// fakeSessionStore implements session.Store in memory.
type fakeSessionStore struct {
	mu       sync.Mutex
	values   map[string]string
	deleted  []string
	setKeys  []string
	setTTLs  map[string]time.Duration
}

func newFakeSessionStore() *fakeSessionStore {
	return &fakeSessionStore{
		values:  make(map[string]string),
		setTTLs: make(map[string]time.Duration),
	}
}

func (s *fakeSessionStore) Get(_ context.Context, key string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	v, ok := s.values[key]
	if !ok {
		return "", session.ErrNotFound
	}
	return v, nil
}

func (s *fakeSessionStore) Set(_ context.Context, key string, value any, ttl time.Duration) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	str, _ := value.(string)
	s.values[key] = str
	s.setKeys = append(s.setKeys, key)
	s.setTTLs[key] = ttl
	return nil
}

func (s *fakeSessionStore) Del(_ context.Context, keys ...string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, k := range keys {
		delete(s.values, k)
		s.deleted = append(s.deleted, k)
	}
	return nil
}

func (s *fakeSessionStore) Exists(_ context.Context, keys ...string) (int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	var n int64
	for _, k := range keys {
		if _, ok := s.values[k]; ok {
			n++
		}
	}
	return n, nil
}

// fakeEmailService captures sent emails.
type sentEmail struct {
	kind          string
	to            string
	name          string
	premiumUntil  string
	reason        string
	customMessage string
	resetURL      string
}

type fakeEmailService struct {
	mu   sync.Mutex
	sent []sentEmail
	err  error
}

func (e *fakeEmailService) SendWelcome(_ context.Context, to, name string) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.sent = append(e.sent, sentEmail{kind: "welcome", to: to, name: name})
	return e.err
}

func (e *fakeEmailService) SendPaymentApproved(_ context.Context, to, name, premiumUntil string) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.sent = append(e.sent, sentEmail{kind: "approved", to: to, name: name, premiumUntil: premiumUntil})
	return e.err
}

func (e *fakeEmailService) SendPaymentRejected(_ context.Context, to, name, reason, customMessage string) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.sent = append(e.sent, sentEmail{kind: "rejected", to: to, name: name, reason: reason, customMessage: customMessage})
	return e.err
}

func (e *fakeEmailService) SendPasswordReset(_ context.Context, to, name, resetURL string) error {
	e.mu.Lock()
	defer e.mu.Unlock()
	e.sent = append(e.sent, sentEmail{kind: "reset", to: to, name: name, resetURL: resetURL})
	return e.err
}

// fakeUserRepo implements repository.UserRepository in memory.
type fakeUserRepo struct {
	mu                         sync.Mutex
	users                      map[uuid.UUID]*models.User
	updateProfileCalls         []map[string]any
	updateCalls                int
	restoreCalls               int
	transferCalls              [][2]uuid.UUID
	deleteAccountCalls         []uuid.UUID
	deleteByBetterAuthCalls    []string
	deleteCalls                []uuid.UUID
	updateProfileErr           error
	updateErr                  error
	deleteAccountErr           error
	deleteByBetterAuthErr      error
}

func newFakeUserRepo() *fakeUserRepo {
	return &fakeUserRepo{users: make(map[uuid.UUID]*models.User)}
}

func cloneUser(u *models.User) *models.User {
	if u == nil {
		return nil
	}
	cp := *u
	if u.PremiumUntil != nil {
		t := *u.PremiumUntil
		cp.PremiumUntil = &t
	}
	return &cp
}

func (r *fakeUserRepo) seed(u *models.User) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if u.ID == uuid.Nil {
		u.ID = uuid.New()
	}
	r.users[u.ID] = cloneUser(u)
}

func (r *fakeUserRepo) Create(_ context.Context, user *models.User) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if user.ID == uuid.Nil {
		user.ID = uuid.New()
	}
	r.users[user.ID] = cloneUser(user)
	return nil
}

func (r *fakeUserRepo) FindByID(_ context.Context, id uuid.UUID) (*models.User, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	u, ok := r.users[id]
	if !ok || u.DeletedAt.Valid {
		return nil, apperrors.ErrNotFound
	}
	return cloneUser(u), nil
}

func (r *fakeUserRepo) FindByEmail(_ context.Context, email string) (*models.User, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, u := range r.users {
		if !u.DeletedAt.Valid && u.Email == email {
			return cloneUser(u), nil
		}
	}
	return nil, apperrors.ErrNotFound
}

func (r *fakeUserRepo) FindByBetterAuthUserID(_ context.Context, betterAuthUserID string) (*models.User, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, u := range r.users {
		if !u.DeletedAt.Valid && u.BetterAuthUserID == betterAuthUserID {
			return cloneUser(u), nil
		}
	}
	return nil, apperrors.ErrNotFound
}

func (r *fakeUserRepo) FindByBetterAuthUserIDUnscoped(_ context.Context, betterAuthUserID string) (*models.User, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, u := range r.users {
		if u.BetterAuthUserID == betterAuthUserID {
			return cloneUser(u), nil
		}
	}
	return nil, apperrors.ErrNotFound
}

func (r *fakeUserRepo) Update(_ context.Context, user *models.User) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.updateCalls++
	if r.updateErr != nil {
		return r.updateErr
	}
	r.users[user.ID] = cloneUser(user)
	return nil
}

func (r *fakeUserRepo) UpdateProfile(_ context.Context, id uuid.UUID, updates map[string]any) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	cp := make(map[string]any, len(updates))
	for k, v := range updates {
		cp[k] = v
	}
	r.updateProfileCalls = append(r.updateProfileCalls, cp)
	if r.updateProfileErr != nil {
		return r.updateProfileErr
	}
	u, ok := r.users[id]
	if !ok {
		return apperrors.ErrNotFound
	}
	if v, ok := updates["email"].(string); ok {
		u.Email = v
	}
	if v, ok := updates["name"].(string); ok {
		u.Name = v
	}
	if v, ok := updates["auth_provider"].(string); ok {
		u.AuthProvider = v
	}
	if v, ok := updates["is_anonymous"].(bool); ok {
		u.IsAnonymous = v
	}
	return nil
}

func (r *fakeUserRepo) Restore(_ context.Context, user *models.User) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.restoreCalls++
	user.DeletedAt = gorm.DeletedAt{}
	r.users[user.ID] = cloneUser(user)
	return nil
}

func (r *fakeUserRepo) Delete(_ context.Context, id uuid.UUID) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.deleteCalls = append(r.deleteCalls, id)
	if u, ok := r.users[id]; ok {
		u.DeletedAt = gorm.DeletedAt{Time: time.Now(), Valid: true}
	}
	return nil
}

func (r *fakeUserRepo) TransferUserData(_ context.Context, fromUserID, toUserID uuid.UUID) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.transferCalls = append(r.transferCalls, [2]uuid.UUID{fromUserID, toUserID})
	return nil
}

func (r *fakeUserRepo) DeleteAccount(_ context.Context, userID uuid.UUID) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.deleteAccountCalls = append(r.deleteAccountCalls, userID)
	if r.deleteAccountErr != nil {
		return r.deleteAccountErr
	}
	delete(r.users, userID)
	return nil
}

func (r *fakeUserRepo) DeleteByBetterAuthUserID(_ context.Context, betterAuthUserID string) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.deleteByBetterAuthCalls = append(r.deleteByBetterAuthCalls, betterAuthUserID)
	if r.deleteByBetterAuthErr != nil {
		return r.deleteByBetterAuthErr
	}
	for id, u := range r.users {
		if u.BetterAuthUserID == betterAuthUserID {
			delete(r.users, id)
		}
	}
	return nil
}

// fakeSupermarketRepo implements repository.SupermarketRepository in memory.
type fakeSupermarketRepo struct {
	mu      sync.Mutex
	items   map[uuid.UUID]*models.Supermarket
	deleted map[uuid.UUID]bool
	createErr error
}

func newFakeSupermarketRepo() *fakeSupermarketRepo {
	return &fakeSupermarketRepo{
		items:   make(map[uuid.UUID]*models.Supermarket),
		deleted: make(map[uuid.UUID]bool),
	}
}

func (r *fakeSupermarketRepo) Create(_ context.Context, sm *models.Supermarket) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.createErr != nil {
		return r.createErr
	}
	if sm.ID == uuid.Nil {
		sm.ID = uuid.New()
	}
	cp := *sm
	r.items[sm.ID] = &cp
	return nil
}

func (r *fakeSupermarketRepo) FindByID(_ context.Context, id uuid.UUID) (*models.Supermarket, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.deleted[id] {
		return nil, apperrors.ErrNotFound
	}
	sm, ok := r.items[id]
	if !ok {
		return nil, apperrors.ErrNotFound
	}
	cp := *sm
	return &cp, nil
}

func (r *fakeSupermarketRepo) FindByNameAndUserID(_ context.Context, name string, userID uuid.UUID) (*models.Supermarket, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for id, sm := range r.items {
		if r.deleted[id] {
			continue
		}
		if sm.Name == name && sm.UserID != nil && *sm.UserID == userID {
			cp := *sm
			return &cp, nil
		}
	}
	return nil, apperrors.ErrNotFound
}

func (r *fakeSupermarketRepo) FindAll(_ context.Context, userID uuid.UUID) ([]*models.Supermarket, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var res []*models.Supermarket
	for id, sm := range r.items {
		if r.deleted[id] {
			continue
		}
		if sm.UserID == nil || *sm.UserID == userID {
			cp := *sm
			res = append(res, &cp)
		}
	}
	return res, nil
}

func (r *fakeSupermarketRepo) Update(_ context.Context, sm *models.Supermarket) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	cp := *sm
	r.items[sm.ID] = &cp
	return nil
}

func (r *fakeSupermarketRepo) Delete(_ context.Context, id uuid.UUID) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.deleted[id] = true
	return nil
}

// fakeCartRepo implements repository.CartRepository in memory.
type fakeCartRepo struct {
	mu      sync.Mutex
	items   map[uuid.UUID]*models.Cart
	deleted map[uuid.UUID]bool
	createErr error
	updateErr error
}

func newFakeCartRepo() *fakeCartRepo {
	return &fakeCartRepo{
		items:   make(map[uuid.UUID]*models.Cart),
		deleted: make(map[uuid.UUID]bool),
	}
}

func cloneCart(c *models.Cart) *models.Cart {
	cp := *c
	if c.BudgetBs != nil {
		v := *c.BudgetBs
		cp.BudgetBs = &v
	}
	if c.BudgetUsd != nil {
		v := *c.BudgetUsd
		cp.BudgetUsd = &v
	}
	if c.TotalEstimatedBs != nil {
		v := *c.TotalEstimatedBs
		cp.TotalEstimatedBs = &v
	}
	if c.TotalEstimatedUsd != nil {
		v := *c.TotalEstimatedUsd
		cp.TotalEstimatedUsd = &v
	}
	return &cp
}

func (r *fakeCartRepo) Create(_ context.Context, cart *models.Cart) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.createErr != nil {
		return r.createErr
	}
	if cart.ID == uuid.Nil {
		cart.ID = uuid.New()
	}
	r.items[cart.ID] = cloneCart(cart)
	return nil
}

func (r *fakeCartRepo) FindByID(_ context.Context, id uuid.UUID) (*models.Cart, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.deleted[id] {
		return nil, apperrors.ErrNotFound
	}
	c, ok := r.items[id]
	if !ok {
		return nil, apperrors.ErrNotFound
	}
	return cloneCart(c), nil
}

func (r *fakeCartRepo) FindByLocalID(_ context.Context, userID uuid.UUID, localID string) (*models.Cart, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for id, c := range r.items {
		if r.deleted[id] {
			continue
		}
		if c.UserID == userID && c.LocalID == localID {
			return cloneCart(c), nil
		}
	}
	return nil, apperrors.ErrNotFound
}

func (r *fakeCartRepo) FindByUserID(_ context.Context, userID uuid.UUID, limit int) ([]*models.Cart, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var res []*models.Cart
	for id, c := range r.items {
		if r.deleted[id] || c.UserID != userID {
			continue
		}
		res = append(res, cloneCart(c))
		if limit > 0 && len(res) >= limit {
			break
		}
	}
	return res, nil
}

func (r *fakeCartRepo) Update(_ context.Context, cart *models.Cart) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.updateErr != nil {
		return r.updateErr
	}
	r.items[cart.ID] = cloneCart(cart)
	return nil
}

func (r *fakeCartRepo) Delete(_ context.Context, id uuid.UUID) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.deleted[id] = true
	return nil
}

// fakeProductRepo implements repository.ProductRepository in memory.
type fakeProductRepo struct {
	mu      sync.Mutex
	items   map[uuid.UUID]*models.Product
	deleted map[uuid.UUID]bool
}

func newFakeProductRepo() *fakeProductRepo {
	return &fakeProductRepo{
		items:   make(map[uuid.UUID]*models.Product),
		deleted: make(map[uuid.UUID]bool),
	}
}

func (r *fakeProductRepo) Create(_ context.Context, p *models.Product) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if p.ID == uuid.Nil {
		p.ID = uuid.New()
	}
	cp := *p
	r.items[p.ID] = &cp
	return nil
}

func (r *fakeProductRepo) FindByID(_ context.Context, id uuid.UUID) (*models.Product, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.deleted[id] {
		return nil, apperrors.ErrNotFound
	}
	p, ok := r.items[id]
	if !ok {
		return nil, apperrors.ErrNotFound
	}
	cp := *p
	return &cp, nil
}

func (r *fakeProductRepo) FindAllByIDs(_ context.Context, ids []uuid.UUID) ([]*models.Product, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	res := make([]*models.Product, 0, len(ids))
	for _, id := range ids {
		if r.deleted[id] {
			continue
		}
		if p, ok := r.items[id]; ok {
			cp := *p
			res = append(res, &cp)
		}
	}
	return res, nil
}

func (r *fakeProductRepo) Update(_ context.Context, p *models.Product) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	cp := *p
	r.items[p.ID] = &cp
	return nil
}

func (r *fakeProductRepo) Delete(_ context.Context, id uuid.UUID) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.deleted[id] = true
	return nil
}

// fakeCartProductRepo implements repository.CartProductRepository in memory.
type fakeCartProductRepo struct {
	mu       sync.Mutex
	items    map[uuid.UUID]*models.CartProduct
	deleted  map[uuid.UUID]bool
	cartRepo *fakeCartRepo
}

func newFakeCartProductRepo(cartRepo *fakeCartRepo) *fakeCartProductRepo {
	return &fakeCartProductRepo{
		items:    make(map[uuid.UUID]*models.CartProduct),
		deleted:  make(map[uuid.UUID]bool),
		cartRepo: cartRepo,
	}
}

func (r *fakeCartProductRepo) Create(_ context.Context, cp *models.CartProduct) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if cp.ID == uuid.Nil {
		cp.ID = uuid.New()
	}
	clone := *cp
	r.items[cp.ID] = &clone
	return nil
}

func (r *fakeCartProductRepo) FindByID(_ context.Context, id uuid.UUID) (*models.CartProduct, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.deleted[id] {
		return nil, apperrors.ErrNotFound
	}
	cp, ok := r.items[id]
	if !ok {
		return nil, apperrors.ErrNotFound
	}
	clone := *cp
	return &clone, nil
}

func (r *fakeCartProductRepo) FindByLocalID(_ context.Context, userID uuid.UUID, localID string) (*models.CartProduct, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for id, cp := range r.items {
		if r.deleted[id] {
			continue
		}
		if cp.LocalID == localID {
			if r.cartRepo != nil {
				if cart, ok := r.cartRepo.items[cp.CartID]; ok && cart.UserID != userID {
					continue
				}
			}
			clone := *cp
			return &clone, nil
		}
	}
	return nil, apperrors.ErrNotFound
}

func (r *fakeCartProductRepo) FindByCartID(_ context.Context, cartID uuid.UUID) ([]*models.CartProduct, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var res []*models.CartProduct
	for id, cp := range r.items {
		if r.deleted[id] || cp.CartID != cartID {
			continue
		}
		clone := *cp
		res = append(res, &clone)
	}
	return res, nil
}

func (r *fakeCartProductRepo) FindByCartIDWithDetails(_ context.Context, _ uuid.UUID) ([]*models.CartProductDetail, error) {
	return []*models.CartProductDetail{}, nil
}

func (r *fakeCartProductRepo) CountActiveByProductID(_ context.Context, productID uuid.UUID) (int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var n int64
	for id, cp := range r.items {
		if !r.deleted[id] && cp.ProductID == productID {
			n++
		}
	}
	return n, nil
}

func (r *fakeCartProductRepo) Update(_ context.Context, cp *models.CartProduct) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	clone := *cp
	r.items[cp.ID] = &clone
	return nil
}

func (r *fakeCartProductRepo) Delete(_ context.Context, id uuid.UUID) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.deleted[id] = true
	return nil
}

func (r *fakeCartProductRepo) DeleteByCartID(_ context.Context, cartID uuid.UUID) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	for id, cp := range r.items {
		if cp.CartID == cartID {
			r.deleted[id] = true
		}
	}
	return nil
}

// fakePaymentRepo implements repository.PaymentRepository in memory.
type fakePaymentRepo struct {
	mu          sync.Mutex
	items       map[uuid.UUID]*models.Payment
	deleted     map[uuid.UUID]bool
	reasons     map[uuid.UUID]*models.RejectionReason
	updateCalls int
}

func newFakePaymentRepo() *fakePaymentRepo {
	return &fakePaymentRepo{
		items:   make(map[uuid.UUID]*models.Payment),
		deleted: make(map[uuid.UUID]bool),
		reasons: make(map[uuid.UUID]*models.RejectionReason),
	}
}

func clonePayment(p *models.Payment) *models.Payment {
	cp := *p
	if p.ApprovedAt != nil {
		t := *p.ApprovedAt
		cp.ApprovedAt = &t
	}
	if p.RejectedAt != nil {
		t := *p.RejectedAt
		cp.RejectedAt = &t
	}
	if p.RejectionReasonID != nil {
		id := *p.RejectionReasonID
		cp.RejectionReasonID = &id
	}
	if p.RejectionMessage != nil {
		m := *p.RejectionMessage
		cp.RejectionMessage = &m
	}
	if p.RejectionReason != nil {
		rr := *p.RejectionReason
		cp.RejectionReason = &rr
	}
	return &cp
}

func (r *fakePaymentRepo) Create(_ context.Context, p *models.Payment) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if p.ID == uuid.Nil {
		p.ID = uuid.New()
	}
	r.items[p.ID] = clonePayment(p)
	return nil
}

func (r *fakePaymentRepo) FindByID(_ context.Context, id uuid.UUID) (*models.Payment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.deleted[id] {
		return nil, apperrors.ErrNotFound
	}
	p, ok := r.items[id]
	if !ok {
		return nil, apperrors.ErrNotFound
	}
	cp := clonePayment(p)
	if cp.RejectionReasonID != nil {
		if rr, ok := r.reasons[*cp.RejectionReasonID]; ok {
			rrCopy := *rr
			cp.RejectionReason = &rrCopy
		}
	}
	return cp, nil
}

func (r *fakePaymentRepo) FindByIDForUpdate(ctx context.Context, id uuid.UUID) (*models.Payment, error) {
	return r.FindByID(ctx, id)
}

func (r *fakePaymentRepo) FindAllPaginated(_ context.Context, _, _ int, _, _ string) ([]*models.Payment, int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var res []*models.Payment
	for id, p := range r.items {
		if !r.deleted[id] {
			res = append(res, clonePayment(p))
		}
	}
	return res, int64(len(res)), nil
}

func (r *fakePaymentRepo) FindByUserID(_ context.Context, userID uuid.UUID) ([]*models.Payment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var res []*models.Payment
	for id, p := range r.items {
		if !r.deleted[id] && p.UserID == userID {
			res = append(res, clonePayment(p))
		}
	}
	return res, nil
}

func (r *fakePaymentRepo) FindByUserIDAndStatus(_ context.Context, userID uuid.UUID, statusID uuid.UUID) ([]*models.Payment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var res []*models.Payment
	for id, p := range r.items {
		if !r.deleted[id] && p.UserID == userID && p.StatusID == statusID {
			res = append(res, clonePayment(p))
		}
	}
	return res, nil
}

func (r *fakePaymentRepo) FindApprovedByUserID(_ context.Context, userID uuid.UUID, approvedStatusID uuid.UUID) ([]*models.Payment, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var res []*models.Payment
	for id, p := range r.items {
		if !r.deleted[id] && p.UserID == userID && p.StatusID == approvedStatusID {
			res = append(res, clonePayment(p))
		}
	}
	return res, nil
}

func (r *fakePaymentRepo) FindByEmail(_ context.Context, _ string) ([]*models.Payment, error) {
	return []*models.Payment{}, nil
}

func (r *fakePaymentRepo) Update(_ context.Context, p *models.Payment) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.updateCalls++
	r.items[p.ID] = clonePayment(p)
	return nil
}

func (r *fakePaymentRepo) Delete(_ context.Context, id uuid.UUID) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.deleted[id] = true
	return nil
}

// fakePaymentStatusRepo implements repository.PaymentStatusRepository.
type fakePaymentStatusRepo struct {
	statuses map[uuid.UUID]*models.PaymentStatus
}

func newFakePaymentStatusRepo() *fakePaymentStatusRepo {
	pendingID := uuid.MustParse(models.PendingStatusID)
	approvedID := uuid.MustParse(models.ApprovedStatusID)
	rejectedID := uuid.MustParse(models.RejectedStatusID)
	return &fakePaymentStatusRepo{
		statuses: map[uuid.UUID]*models.PaymentStatus{
			pendingID:  {Name: "Pendiente"},
			approvedID: {Name: "Aprobado"},
			rejectedID: {Name: "Rechazado"},
		},
	}
}

func (r *fakePaymentStatusRepo) FindAll(_ context.Context) ([]*models.PaymentStatus, error) {
	var res []*models.PaymentStatus
	for id, st := range r.statuses {
		cp := *st
		cp.ID = id
		res = append(res, &cp)
	}
	return res, nil
}

func (r *fakePaymentStatusRepo) FindByID(_ context.Context, id uuid.UUID) (*models.PaymentStatus, error) {
	st, ok := r.statuses[id]
	if !ok {
		return nil, apperrors.ErrNotFound
	}
	cp := *st
	cp.ID = id
	return &cp, nil
}

// fakeRejectionReasonRepo implements repository.RejectionReasonRepository.
type fakeRejectionReasonRepo struct {
	reasons map[uuid.UUID]*models.RejectionReason
}

func (r *fakeRejectionReasonRepo) FindAll(_ context.Context) ([]*models.RejectionReason, error) {
	var res []*models.RejectionReason
	for _, rr := range r.reasons {
		cp := *rr
		res = append(res, &cp)
	}
	return res, nil
}

func (r *fakeRejectionReasonRepo) FindByID(_ context.Context, id uuid.UUID) (*models.RejectionReason, error) {
	rr, ok := r.reasons[id]
	if !ok {
		return nil, apperrors.ErrNotFound
	}
	cp := *rr
	return &cp, nil
}

// fakeBCVRateRepo implements repository.BCVRateRepository.
type fakeBCVRateRepo struct {
	mu          sync.Mutex
	latest      *models.BCVRate
	getErr      error
	upsertErr   error
	upsertCalls int
	now         func() time.Time
}

func (r *fakeBCVRateRepo) GetLatest(_ context.Context) (*models.BCVRate, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.getErr != nil {
		return nil, r.getErr
	}
	if r.latest == nil {
		return nil, apperrors.ErrNotFound
	}
	cp := *r.latest
	return &cp, nil
}

func (r *fakeBCVRateRepo) Upsert(_ context.Context, rate *models.BCVRate) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.upsertCalls++
	if r.upsertErr != nil {
		return r.upsertErr
	}
	ts := time.Now()
	if r.now != nil {
		ts = r.now()
	}
	cp := *rate
	if cp.CreatedAt.IsZero() {
		cp.CreatedAt = ts
	}
	cp.UpdatedAt = ts
	r.latest = &cp
	return nil
}
