package services

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/internal/server/repository"
)

type stubPremiumAuthService struct {
	calls []struct {
		betterAuthUserID string
		isPremium        bool
		premiumUntil     *time.Time
	}
	err error
}

func (s *stubPremiumAuthService) GetOrCreateUser(context.Context, string, string, string, string, bool) (*models.User, error) {
	return nil, nil
}
func (s *stubPremiumAuthService) GetOrCreateUserFromHeaders(context.Context, string, string, string, string, bool) (*models.User, error) {
	return nil, nil
}
func (s *stubPremiumAuthService) UpdateProfile(context.Context, uuid.UUID, *string) (*models.User, error) {
	return nil, nil
}
func (s *stubPremiumAuthService) UpdateUserPremium(_ context.Context, betterAuthUserID string, isPremium bool, premiumUntil *time.Time) error {
	var untilCopy *time.Time
	if premiumUntil != nil {
		t := *premiumUntil
		untilCopy = &t
	}
	s.calls = append(s.calls, struct {
		betterAuthUserID string
		isPremium        bool
		premiumUntil     *time.Time
	}{betterAuthUserID: betterAuthUserID, isPremium: isPremium, premiumUntil: untilCopy})
	return s.err
}
func (s *stubPremiumAuthService) DeleteAccount(context.Context, *models.User, string) error {
	return nil
}
func (s *stubPremiumAuthService) MigrateUserData(context.Context, string, string, string, string, string) (*models.User, *models.User, error) {
	return nil, nil, nil
}
func (s *stubPremiumAuthService) SendPasswordResetEmail(context.Context, string, string, string) error {
	return nil
}
func (s *stubPremiumAuthService) Wait() {}

func newTestPaymentService(
	now time.Time,
	paymentRepo *fakePaymentRepo,
	userRepo *fakeUserRepo,
	tx *fakeTxManager,
	authSvc AuthService,
	emailSvc *fakeEmailService,
	reasonRepo *fakeRejectionReasonRepo,
) *paymentService {
	var rrRepo repository.RejectionReasonRepository
	if reasonRepo != nil {
		rrRepo = reasonRepo
	}
	svc := NewPaymentService(
		paymentRepo,
		newFakePaymentStatusRepo(),
		userRepo,
		tx,
		authSvc,
		emailSvc,
		rrRepo,
		nil,
	).(*paymentService)
	svc.SetClock(func() time.Time { return now })
	svc.SetAsyncRunner(func(fn func()) { fn() }) // synchronous for deterministic tests
	return svc
}

func TestPaymentService_ApprovalSinglePremiumUntilNoDoubleStack(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)

	userRepo := newFakeUserRepo()
	paymentRepo := newFakePaymentRepo()
	authSvc := &stubPremiumAuthService{}
	emailSvc := &fakeEmailService{}

	user := &models.User{BetterAuthUserID: "ba_p1", Email: "luis@merki.app", Name: "Luis"}
	userRepo.seed(user)

	payment := &models.Payment{
		UserID:         user.ID,
		NumberOfMonths: 3,
		StatusID:       uuid.MustParse(models.PendingStatusID),
	}
	require.NoError(t, paymentRepo.Create(ctx, payment))

	svc := newTestPaymentService(now, paymentRepo, userRepo, &fakeTxManager{}, authSvc, emailSvc, nil)

	_, err := svc.UpdatePayment(ctx, payment.ID, dto.UpdatePaymentRequest{
		StatusID: models.ApprovedStatusID,
	})
	require.NoError(t, err)

	expectedUntil := now.AddDate(0, 3, 0) // 12 de marzo de 2027 (NOT 6 months!)
	updatedUser, err := userRepo.FindByID(ctx, user.ID)
	require.NoError(t, err)
	assert.True(t, updatedUser.IsPremium)
	require.NotNil(t, updatedUser.PremiumUntil)
	assert.Equal(t, expectedUntil, *updatedUser.PremiumUntil)

	require.Len(t, emailSvc.sent, 1)
	assert.Equal(t, "approved", emailSvc.sent[0].kind)
	assert.Equal(t, formatPremiumUntil(expectedUntil), emailSvc.sent[0].premiumUntil)
}

func TestPaymentService_RenewalStackingVsExpiredRenewal(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	activeUntil := now.AddDate(0, 2, 0)
	expiredUntil := now.AddDate(0, -1, 0)

	tests := []struct {
		name         string
		currentUntil *time.Time
		months       int
		wantUntil    time.Time
	}{
		{
			name:         "active premium stacks from existing PremiumUntil",
			currentUntil: &activeUntil,
			months:       1,
			wantUntil:    activeUntil.AddDate(0, 1, 0),
		},
		{
			name:         "expired premium starts fresh from now",
			currentUntil: &expiredUntil,
			months:       1,
			wantUntil:    now.AddDate(0, 1, 0),
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			userRepo := newFakeUserRepo()
			paymentRepo := newFakePaymentRepo()
			authSvc := &stubPremiumAuthService{}
			emailSvc := &fakeEmailService{}

			user := &models.User{
				BetterAuthUserID: "ba_ren",
				Email:            "ren@merki.app",
				IsPremium:        true,
				PremiumUntil:     tc.currentUntil,
			}
			userRepo.seed(user)

			payment := &models.Payment{
				UserID:         user.ID,
				NumberOfMonths: tc.months,
				StatusID:       uuid.MustParse(models.PendingStatusID),
			}
			require.NoError(t, paymentRepo.Create(ctx, payment))

			svc := newTestPaymentService(now, paymentRepo, userRepo, &fakeTxManager{}, authSvc, emailSvc, nil)
			_, err := svc.UpdatePayment(ctx, payment.ID, dto.UpdatePaymentRequest{StatusID: models.ApprovedStatusID})
			require.NoError(t, err)

			gotUser, err := userRepo.FindByID(ctx, user.ID)
			require.NoError(t, err)
			require.NotNil(t, gotUser.PremiumUntil)
			assert.Equal(t, tc.wantUntil, *gotUser.PremiumUntil)
		})
	}
}

func TestPaymentService_ReapprovingAlreadyApprovedIsNoOp(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	existingUntil := now.AddDate(0, 3, 0)

	userRepo := newFakeUserRepo()
	paymentRepo := newFakePaymentRepo()
	authSvc := &stubPremiumAuthService{}
	emailSvc := &fakeEmailService{}

	user := &models.User{
		BetterAuthUserID: "ba_idem",
		Email:            "idem@merki.app",
		IsPremium:        true,
		PremiumUntil:     &existingUntil,
	}
	userRepo.seed(user)

	approvedAt := now.Add(-time.Hour)
	payment := &models.Payment{
		UserID:         user.ID,
		NumberOfMonths: 3,
		StatusID:       uuid.MustParse(models.ApprovedStatusID),
		ApprovedAt:     &approvedAt,
	}
	require.NoError(t, paymentRepo.Create(ctx, payment))

	svc := newTestPaymentService(now, paymentRepo, userRepo, &fakeTxManager{}, authSvc, emailSvc, nil)
	_, err := svc.UpdatePayment(ctx, payment.ID, dto.UpdatePaymentRequest{StatusID: models.ApprovedStatusID})
	require.NoError(t, err)

	gotUser, err := userRepo.FindByID(ctx, user.ID)
	require.NoError(t, err)
	assert.Equal(t, existingUntil, *gotUser.PremiumUntil, "must not double-stack months")
	assert.Equal(t, 0, paymentRepo.updateCalls, "re-approving an already-approved payment must skip paymentRepo.Update")
	assert.Empty(t, authSvc.calls, "no auth-server sync on no-op re-approval")
	assert.Empty(t, emailSvc.sent, "no duplicate approval email on no-op re-approval")
}

func TestRecomputePremiumUntil_PrefersApprovedAtOverBumpedUpdatedAt(t *testing.T) {
	createdAt := time.Date(2026, 10, 1, 10, 0, 0, 0, time.UTC)
	approvedAt := time.Date(2026, 10, 2, 10, 0, 0, 0, time.UTC)
	bumpedUpdatedAt := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)

	pWithApprovedAt := &models.Payment{
		NumberOfMonths: 1,
		ApprovedAt:     &approvedAt,
	}
	pWithApprovedAt.CreatedAt = createdAt
	pWithApprovedAt.UpdatedAt = bumpedUpdatedAt

	got := recomputePremiumUntil([]*models.Payment{pWithApprovedAt})
	require.NotNil(t, got)
	assert.Equal(t, approvedAt.AddDate(0, 1, 0), *got, "must use ApprovedAt instead of bumped UpdatedAt")

	// Fallback when ApprovedAt is nil: use UpdatedAt, then CreatedAt.
	pFallbackUpdated := &models.Payment{NumberOfMonths: 2}
	pFallbackUpdated.CreatedAt = createdAt
	pFallbackUpdated.UpdatedAt = bumpedUpdatedAt
	gotUpdated := recomputePremiumUntil([]*models.Payment{pFallbackUpdated})
	require.NotNil(t, gotUpdated)
	assert.Equal(t, bumpedUpdatedAt.AddDate(0, 2, 0), *gotUpdated)

	pFallbackCreated := &models.Payment{NumberOfMonths: 1}
	pFallbackCreated.CreatedAt = createdAt
	gotCreated := recomputePremiumUntil([]*models.Payment{pFallbackCreated})
	require.NotNil(t, gotCreated)
	assert.Equal(t, createdAt.AddDate(0, 1, 0), *gotCreated)
}

func TestPaymentService_RejectingPendingRenewalKeepsActivePremiumIntact(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	activeUntil := now.AddDate(0, 2, 0)
	reasonID := uuid.New()

	userRepo := newFakeUserRepo()
	paymentRepo := newFakePaymentRepo()
	paymentRepo.reasons[reasonID] = &models.RejectionReason{Reason: "Referencia no encontrada"}
	authSvc := &stubPremiumAuthService{}
	emailSvc := &fakeEmailService{}

	user := &models.User{
		BetterAuthUserID: "ba_keep",
		Email:            "keep@merki.app",
		Name:             "Sofía",
		IsPremium:        true,
		PremiumUntil:     &activeUntil,
	}
	userRepo.seed(user)

	pendingRenewal := &models.Payment{
		UserID:         user.ID,
		NumberOfMonths: 1,
		StatusID:       uuid.MustParse(models.PendingStatusID),
	}
	require.NoError(t, paymentRepo.Create(ctx, pendingRenewal))

	svc := newTestPaymentService(now, paymentRepo, userRepo, &fakeTxManager{}, authSvc, emailSvc, nil)
	reasonStr := reasonID.String()
	_, err := svc.UpdatePayment(ctx, pendingRenewal.ID, dto.UpdatePaymentRequest{
		StatusID:          models.RejectedStatusID,
		RejectionReasonID: &reasonStr,
	})
	require.NoError(t, err)

	gotUser, err := userRepo.FindByID(ctx, user.ID)
	require.NoError(t, err)
	assert.True(t, gotUser.IsPremium)
	require.NotNil(t, gotUser.PremiumUntil)
	assert.Equal(t, activeUntil, *gotUser.PremiumUntil)
	assert.Empty(t, authSvc.calls)
	require.Len(t, emailSvc.sent, 1)
	assert.Equal(t, "rejected", emailSvc.sent[0].kind)
	assert.Equal(t, "Referencia no encontrada", emailSvc.sent[0].reason)
}

func TestPaymentService_MissingRejectionReasonIDReturnsError(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)

	svc := newTestPaymentService(now, newFakePaymentRepo(), newFakeUserRepo(), &fakeTxManager{}, &stubPremiumAuthService{}, &fakeEmailService{}, nil)

	_, err := svc.UpdatePayment(ctx, uuid.New(), dto.UpdatePaymentRequest{
		StatusID:          models.RejectedStatusID,
		RejectionReasonID: nil,
	})
	assert.ErrorIs(t, err, ErrRejectionReasonRequired)
}

func TestPaymentService_FlipApprovedToRejectedOrPendingRecomputesPremium(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)
	reasonID := uuid.New()
	reasonStr := reasonID.String()

	t.Run("Approved -> Rejected with no remaining approved payments revokes premium", func(t *testing.T) {
		userRepo := newFakeUserRepo()
		paymentRepo := newFakePaymentRepo()
		authSvc := &stubPremiumAuthService{}
		emailSvc := &fakeEmailService{}

		until := now.AddDate(0, 1, 0)
		user := &models.User{BetterAuthUserID: "ba_rev1", Email: "rev1@merki.app", IsPremium: true, PremiumUntil: &until}
		userRepo.seed(user)

		p1 := &models.Payment{
			UserID:         user.ID,
			NumberOfMonths: 1,
			StatusID:       uuid.MustParse(models.ApprovedStatusID),
		}
		p1.UpdatedAt = now.Add(-time.Hour)
		require.NoError(t, paymentRepo.Create(ctx, p1))

		svc := newTestPaymentService(now, paymentRepo, userRepo, &fakeTxManager{}, authSvc, emailSvc, nil)
		_, err := svc.UpdatePayment(ctx, p1.ID, dto.UpdatePaymentRequest{
			StatusID:          models.RejectedStatusID,
			RejectionReasonID: &reasonStr,
		})
		require.NoError(t, err)

		gotUser, err := userRepo.FindByID(ctx, user.ID)
		require.NoError(t, err)
		assert.False(t, gotUser.IsPremium)
		assert.Nil(t, gotUser.PremiumUntil)
		require.Len(t, authSvc.calls, 1)
		assert.False(t, authSvc.calls[0].isPremium)
		assert.Nil(t, authSvc.calls[0].premiumUntil)
	})

	t.Run("Approved -> Pending preserves remaining active approved payment", func(t *testing.T) {
		userRepo := newFakeUserRepo()
		paymentRepo := newFakePaymentRepo()
		authSvc := &stubPremiumAuthService{}
		emailSvc := &fakeEmailService{}

		until := now.AddDate(0, 3, 0)
		user := &models.User{BetterAuthUserID: "ba_rev2", Email: "rev2@merki.app", IsPremium: true, PremiumUntil: &until}
		userRepo.seed(user)

		p1ApprovedAt := now.AddDate(0, 0, -5)
		p1 := &models.Payment{
			UserID:         user.ID,
			NumberOfMonths: 2,
			StatusID:       uuid.MustParse(models.ApprovedStatusID),
		}
		p1.UpdatedAt = p1ApprovedAt
		require.NoError(t, paymentRepo.Create(ctx, p1))

		p2 := &models.Payment{
			UserID:         user.ID,
			NumberOfMonths: 1,
			StatusID:       uuid.MustParse(models.ApprovedStatusID),
		}
		p2.UpdatedAt = now.Add(-time.Hour)
		require.NoError(t, paymentRepo.Create(ctx, p2))

		svc := newTestPaymentService(now, paymentRepo, userRepo, &fakeTxManager{}, authSvc, emailSvc, nil)
		_, err := svc.UpdatePayment(ctx, p2.ID, dto.UpdatePaymentRequest{
			StatusID: models.PendingStatusID,
		})
		require.NoError(t, err)

		expectedRemainingUntil := p1ApprovedAt.AddDate(0, 2, 0)
		gotUser, err := userRepo.FindByID(ctx, user.ID)
		require.NoError(t, err)
		assert.True(t, gotUser.IsPremium)
		require.NotNil(t, gotUser.PremiumUntil)
		assert.Equal(t, expectedRemainingUntil, *gotUser.PremiumUntil)
		require.Len(t, authSvc.calls, 1)
		assert.True(t, authSvc.calls[0].isPremium)
		assert.Empty(t, emailSvc.sent, "Approved -> Pending must not send rejection email")
	})
}

func TestPaymentService_UpdateUserPremiumFailureRollsBackAndSkipsEmail(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 12, 10, 0, 0, 0, time.UTC)

	userRepo := newFakeUserRepo()
	paymentRepo := newFakePaymentRepo()
	authErr := errors.New("auth-server down")
	authSvc := &stubPremiumAuthService{err: authErr}
	emailSvc := &fakeEmailService{}

	user := &models.User{BetterAuthUserID: "ba_rb", Email: "rb@merki.app", IsPremium: false}
	userRepo.seed(user)

	payment := &models.Payment{
		UserID:         user.ID,
		NumberOfMonths: 1,
		StatusID:       uuid.MustParse(models.PendingStatusID),
	}
	require.NoError(t, paymentRepo.Create(ctx, payment))

	var savedUser *models.User
	var savedPayment *models.Payment
	tx := &fakeTxManager{
		onBegin: func() {
			savedUser = cloneUser(userRepo.users[user.ID])
			savedPayment = clonePayment(paymentRepo.items[payment.ID])
		},
		onRollback: func() {
			userRepo.users[user.ID] = savedUser
			paymentRepo.items[payment.ID] = savedPayment
		},
	}

	svc := newTestPaymentService(now, paymentRepo, userRepo, tx, authSvc, emailSvc, nil)
	_, err := svc.UpdatePayment(ctx, payment.ID, dto.UpdatePaymentRequest{StatusID: models.ApprovedStatusID})
	require.ErrorIs(t, err, authErr)

	assert.Equal(t, 1, tx.rollbacks)
	assert.Equal(t, 0, tx.commits)
	assert.Empty(t, emailSvc.sent, "email must NOT be dispatched when transaction rolls back")

	gotUser, err := userRepo.FindByID(ctx, user.ID)
	require.NoError(t, err)
	assert.False(t, gotUser.IsPremium)
	assert.Nil(t, gotUser.PremiumUntil)

	gotPayment, err := paymentRepo.FindByID(ctx, payment.ID)
	require.NoError(t, err)
	assert.Equal(t, uuid.MustParse(models.PendingStatusID), gotPayment.StatusID)
}
