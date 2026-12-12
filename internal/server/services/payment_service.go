package services

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"go.uber.org/zap"

	"github.com/edorguez/merki/internal/server/dto"
	"github.com/edorguez/merki/internal/server/email"
	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/internal/server/repository"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

var (
	approvedStatusUUID = uuid.MustParse(models.ApprovedStatusID)
	rejectedStatusUUID = uuid.MustParse(models.RejectedStatusID)

	// ErrRejectionReasonRequired is returned when transitioning a payment to
	// Rejected without specifying a rejection reason ID.
	ErrRejectionReasonRequired = fmt.Errorf("el motivo de rechazo es obligatorio cuando el estado es Rechazado: %w", apperrors.ErrInvalidParams)
)

type PaymentService interface {
	CreatePayment(ctx context.Context, payment *models.Payment) (*models.Payment, error)
	FindByID(ctx context.Context, id uuid.UUID) (*models.Payment, error)
	FindAllPaginated(ctx context.Context, page, pageSize int, sortBy, sortDir string) ([]*models.Payment, int64, error)
	FindByUserID(ctx context.Context, userID uuid.UUID) ([]*models.Payment, error)
	FindByUserIDAndStatus(ctx context.Context, userID uuid.UUID, statusID uuid.UUID) ([]*models.Payment, error)
	FindByEmail(ctx context.Context, email string) ([]*models.Payment, error)
	UpdatePayment(ctx context.Context, paymentID uuid.UUID, req dto.UpdatePaymentRequest) (*models.Payment, error)
	DeletePayment(ctx context.Context, id uuid.UUID) error
	Wait()
}

type paymentService struct {
	paymentRepo         repository.PaymentRepository
	paymentStatusRepo   repository.PaymentStatusRepository
	userRepo            repository.UserRepository
	txManager           repository.TxManager
	authService         AuthService
	emailSvc            email.Service
	rejectionReasonRepo repository.RejectionReasonRepository
	log                 *zap.Logger

	now      func() time.Time
	wg       sync.WaitGroup
	runAsync func(func())
}

func NewPaymentService(
	paymentRepo repository.PaymentRepository,
	paymentStatusRepo repository.PaymentStatusRepository,
	userRepo repository.UserRepository,
	txManager repository.TxManager,
	authService AuthService,
	emailSvc email.Service,
	rejectionReasonRepo repository.RejectionReasonRepository,
	log *zap.Logger,
) PaymentService {
	if log == nil {
		log = zap.NewNop()
	}
	s := &paymentService{
		paymentRepo:         paymentRepo,
		paymentStatusRepo:   paymentStatusRepo,
		userRepo:            userRepo,
		txManager:           txManager,
		authService:         authService,
		emailSvc:            emailSvc,
		rejectionReasonRepo: rejectionReasonRepo,
		log:                 log,
		now:                 time.Now,
	}
	s.runAsync = s.defaultRunAsync
	return s
}

func (s *paymentService) defaultRunAsync(fn func()) {
	s.wg.Add(1)
	go func() {
		defer s.wg.Done()
		fn()
	}()
}

// SetClock overrides the clock used for timestamps and premium calculations
// (intended for deterministic unit tests).
func (s *paymentService) SetClock(fn func() time.Time) {
	if fn == nil {
		s.now = time.Now
		return
	}
	s.now = fn
}

// SetAsyncRunner overrides the async task runner (intended for deterministic unit tests).
func (s *paymentService) SetAsyncRunner(fn func(func())) {
	if fn == nil {
		s.runAsync = s.defaultRunAsync
		return
	}
	s.runAsync = fn
}

// Wait blocks until all tracked background tasks (such as notification emails) finish.
func (s *paymentService) Wait() {
	s.wg.Wait()
}

func (s *paymentService) runInTx(ctx context.Context, fn func(ctx context.Context) error) error {
	if s.txManager == nil {
		return fn(ctx)
	}
	return s.txManager.WithTx(ctx, fn)
}

func (s *paymentService) CreatePayment(ctx context.Context, payment *models.Payment) (*models.Payment, error) {
	if err := s.paymentRepo.Create(ctx, payment); err != nil {
		return nil, fmt.Errorf("create payment: %w", err)
	}
	reloaded, err := s.paymentRepo.FindByID(ctx, payment.ID)
	if err != nil {
		return nil, fmt.Errorf("reload created payment: %w", err)
	}
	return reloaded, nil
}

func (s *paymentService) FindByID(ctx context.Context, id uuid.UUID) (*models.Payment, error) {
	return s.paymentRepo.FindByID(ctx, id)
}

func (s *paymentService) FindAllPaginated(ctx context.Context, page, pageSize int, sortBy, sortDir string) ([]*models.Payment, int64, error) {
	return s.paymentRepo.FindAllPaginated(ctx, page, pageSize, sortBy, sortDir)
}

func (s *paymentService) FindByUserID(ctx context.Context, userID uuid.UUID) ([]*models.Payment, error) {
	return s.paymentRepo.FindByUserID(ctx, userID)
}

func (s *paymentService) FindByEmail(ctx context.Context, email string) ([]*models.Payment, error) {
	return s.paymentRepo.FindByEmail(ctx, email)
}

func (s *paymentService) FindByUserIDAndStatus(ctx context.Context, userID uuid.UUID, statusID uuid.UUID) ([]*models.Payment, error) {
	return s.paymentRepo.FindByUserIDAndStatus(ctx, userID, statusID)
}

func userNameFromEmail(userEmail string) string {
	parts := strings.SplitN(userEmail, "@", 2)
	if len(parts) > 0 && parts[0] != "" {
		return parts[0]
	}
	return "Usuario"
}

func formatPremiumUntil(t time.Time) string {
	months := []string{
		"enero", "febrero", "marzo", "abril", "mayo", "junio",
		"julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
	}
	return fmt.Sprintf("%d de %s de %d", t.Day(), months[t.Month()-1], t.Year())
}

func calculatePremiumUntil(current *time.Time, numberOfMonths int, now time.Time) time.Time {
	base := now
	if current != nil && current.After(now) {
		base = *current
	}
	return base.AddDate(0, numberOfMonths, 0)
}

func recomputePremiumUntil(payments []*models.Payment) *time.Time {
	var until *time.Time
	for _, p := range payments {
		var base time.Time
		switch {
		case p.ApprovedAt != nil && !p.ApprovedAt.IsZero():
			base = *p.ApprovedAt
		case !p.UpdatedAt.IsZero():
			base = p.UpdatedAt
		default:
			base = p.CreatedAt
		}
		if until != nil && until.After(base) {
			base = *until
		}
		next := base.AddDate(0, p.NumberOfMonths, 0)
		until = &next
	}
	return until
}

func (s *paymentService) UpdatePayment(ctx context.Context, paymentID uuid.UUID, req dto.UpdatePaymentRequest) (*models.Payment, error) {
	statusID, err := uuid.Parse(req.StatusID)
	if err != nil {
		return nil, fmt.Errorf("invalid statusId: %w", apperrors.ErrInvalidParams)
	}

	paymentStatus, err := s.paymentStatusRepo.FindByID(ctx, statusID)
	if err != nil {
		return nil, err
	}

	var rejectionReasonID *uuid.UUID
	if statusID == rejectedStatusUUID {
		if req.RejectionReasonID == nil || strings.TrimSpace(*req.RejectionReasonID) == "" {
			return nil, ErrRejectionReasonRequired
		}
		parsedID, err := uuid.Parse(*req.RejectionReasonID)
		if err != nil {
			return nil, fmt.Errorf("invalid rejectionReasonId: %w", apperrors.ErrInvalidParams)
		}
		rejectionReasonID = &parsedID
	}

	now := s.now()

	var (
		updatedPayment *models.Payment
		notifyUser     *models.User
		notifyApproved bool
		approvedUntil  time.Time
		notifyRejected bool
	)

	if err := s.runInTx(ctx, func(txCtx context.Context) error {
		payment, err := s.paymentRepo.FindByIDForUpdate(txCtx, paymentID)
		if err != nil {
			return err
		}

		prevStatusID := payment.StatusID

		if statusID == approvedStatusUUID && prevStatusID == approvedStatusUUID && payment.ApprovedAt != nil {
			// Already approved with ApprovedAt set: true no-op that never bumps UpdatedAt.
			reloaded, err := s.paymentRepo.FindByID(txCtx, paymentID)
			if err != nil {
				return fmt.Errorf("reload updated payment: %w", err)
			}
			updatedPayment = reloaded
			return nil
		}

		switch statusID {
		case approvedStatusUUID:
			if prevStatusID != approvedStatusUUID || payment.ApprovedAt == nil {
				approvedAt := now
				payment.ApprovedAt = &approvedAt
			}
			payment.RejectedAt = nil
			payment.RejectionReasonID = nil
			payment.RejectionMessage = nil

		case rejectedStatusUUID:
			rejectedAt := now
			payment.RejectedAt = &rejectedAt
			payment.ApprovedAt = nil
			payment.RejectionReasonID = rejectionReasonID
			payment.RejectionMessage = req.RejectionMessage

		default:
			payment.ApprovedAt = nil
			payment.RejectedAt = nil
			payment.RejectionReasonID = nil
			payment.RejectionMessage = nil
		}

		payment.StatusID = statusID
		payment.PaymentStatus = *paymentStatus

		if err := s.paymentRepo.Update(txCtx, payment); err != nil {
			return fmt.Errorf("update payment: %w", err)
		}

		user, err := s.userRepo.FindByID(txCtx, payment.UserID)
		if err != nil {
			return fmt.Errorf("find payment user: %w", err)
		}

		switch {
		case statusID == approvedStatusUUID && prevStatusID != approvedStatusUUID:
			approvedUntil = calculatePremiumUntil(user.PremiumUntil, payment.NumberOfMonths, now)
			user.IsPremium = true
			user.PremiumUntil = &approvedUntil

			if err := s.userRepo.Update(txCtx, user); err != nil {
				return fmt.Errorf("update user premium: %w", err)
			}
			if err := s.authService.UpdateUserPremium(txCtx, user.BetterAuthUserID, true, &approvedUntil); err != nil {
				return fmt.Errorf("sync user premium to auth-server: %w", err)
			}
			notifyApproved = true
			notifyUser = user

		case statusID == approvedStatusUUID && prevStatusID == approvedStatusUUID:
			// Already approved: no-op on premiumUntil and no duplicate email.

		case prevStatusID == approvedStatusUUID && statusID != approvedStatusUUID:
			remaining, err := s.paymentRepo.FindApprovedByUserID(txCtx, user.ID, approvedStatusUUID)
			if err != nil {
				return fmt.Errorf("find remaining approved payments: %w", err)
			}
			until := recomputePremiumUntil(remaining)
			if until != nil && until.After(now) {
				user.IsPremium = true
				user.PremiumUntil = until
			} else {
				user.IsPremium = false
				user.PremiumUntil = nil
			}

			if err := s.userRepo.Update(txCtx, user); err != nil {
				return fmt.Errorf("update user premium after reversal: %w", err)
			}
			if err := s.authService.UpdateUserPremium(txCtx, user.BetterAuthUserID, user.IsPremium, user.PremiumUntil); err != nil {
				return fmt.Errorf("sync user premium reversal to auth-server: %w", err)
			}
			if statusID == rejectedStatusUUID {
				notifyRejected = true
				notifyUser = user
			}

		case statusID == rejectedStatusUUID:
			// Pending -> Rejected or Rejected -> Rejected: leave existing active premium untouched.
			if prevStatusID != rejectedStatusUUID {
				notifyRejected = true
				notifyUser = user
			}
		}

		reloaded, err := s.paymentRepo.FindByID(txCtx, paymentID)
		if err != nil {
			return fmt.Errorf("reload updated payment: %w", err)
		}
		updatedPayment = reloaded
		return nil
	}); err != nil {
		return nil, err
	}

	if notifyUser != nil && s.emailSvc != nil {
		userName := notifyUser.Name
		if userName == "" {
			userName = userNameFromEmail(notifyUser.Email)
		}
		to := notifyUser.Email

		switch {
		case notifyApproved:
			until := approvedUntil
			s.runAsync(func() {
				s.sendApprovedEmail(to, userName, until)
			})

		case notifyRejected:
			reasonText := ""
			if updatedPayment != nil && updatedPayment.RejectionReason != nil {
				reasonText = updatedPayment.RejectionReason.Reason
			} else if rejectionReasonID != nil && s.rejectionReasonRepo != nil {
				reason, err := s.rejectionReasonRepo.FindByID(ctx, *rejectionReasonID)
				if err == nil {
					reasonText = reason.Reason
				} else {
					s.log.Error("failed to fetch rejection reason", zap.Error(err))
				}
			}
			customMsg := ""
			if req.RejectionMessage != nil {
				customMsg = *req.RejectionMessage
			}
			s.runAsync(func() {
				s.sendRejectedEmail(to, userName, reasonText, customMsg)
			})
		}
	}

	return updatedPayment, nil
}

func (s *paymentService) sendApprovedEmail(to, userName string, premiumUntil time.Time) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	if err := s.emailSvc.SendPaymentApproved(ctx, to, userName, formatPremiumUntil(premiumUntil)); err != nil {
		s.log.Error("failed to send approved email", zap.String("to", email.MaskEmail(to)), zap.Error(err))
	}
}

func (s *paymentService) sendRejectedEmail(to, userName, reason, customMessage string) {
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()

	if err := s.emailSvc.SendPaymentRejected(ctx, to, userName, reason, customMessage); err != nil {
		s.log.Error("failed to send rejected email", zap.String("to", email.MaskEmail(to)), zap.Error(err))
	}
}

func (s *paymentService) DeletePayment(ctx context.Context, id uuid.UUID) error {
	return s.paymentRepo.Delete(ctx, id)
}
