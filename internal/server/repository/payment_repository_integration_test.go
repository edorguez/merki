//go:build integration

package repository

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/models"
	apperrors "github.com/edorguez/merki/pkg/core/errors"
)

func TestPaymentRepository_FindAllPaginated(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	paymentRepo := NewPaymentRepository(db)

	user := createTestUser(t, db)
	approvedID := uuid.MustParse(models.ApprovedStatusID)
	rejectedID := uuid.MustParse(models.RejectedStatusID)
	baseTime := time.Now().UTC().Truncate(time.Second)

	p1 := models.NewPayment(user.ID, 1, "REF-P1-"+uuid.NewString()[:6], "Banesco", 10000, 200, 5000, "V10000001", false, baseTime.Add(-2*time.Hour))
	p2 := models.NewPayment(user.ID, 3, "REF-P2-"+uuid.NewString()[:6], "Mercantil", 30000, 600, 5000, "V10000002", false, baseTime.Add(-1*time.Hour))
	p2.StatusID = approvedID
	p3 := models.NewPayment(user.ID, 6, "REF-P3-"+uuid.NewString()[:6], "Provincial", 60000, 1200, 5000, "V10000003", false, baseTime)
	p3.StatusID = rejectedID

	for _, p := range []*models.Payment{p1, p2, p3} {
		require.NoError(t, paymentRepo.Create(ctx, p))
	}

	t.Run("paginates and returns total count", func(t *testing.T) {
		page1, total, err := paymentRepo.FindAllPaginated(ctx, 1, 2, "amountBs", "asc")
		require.NoError(t, err)
		assert.GreaterOrEqual(t, total, int64(3))
		assert.Len(t, page1, 2)
		assert.LessOrEqual(t, page1[0].AmountBs, page1[1].AmountBs)

		page2, total2, err := paymentRepo.FindAllPaginated(ctx, 2, 2, "amountBs", "asc")
		require.NoError(t, err)
		assert.Equal(t, total, total2)
		assert.NotEmpty(t, page2)
		assert.NotEqual(t, page1[0].ID, page2[0].ID)
	})

	t.Run("normalizes invalid page and caps pageSize at 100", func(t *testing.T) {
		rows, total, err := paymentRepo.FindAllPaginated(ctx, 0, 500, "createdAt", "desc")
		require.NoError(t, err)
		assert.GreaterOrEqual(t, total, int64(3))
		assert.LessOrEqual(t, len(rows), 100)

		rowsDefault, _, err := paymentRepo.FindAllPaginated(ctx, -1, 0, "createdAt", "desc")
		require.NoError(t, err)
		assert.LessOrEqual(t, len(rowsDefault), 10)
	})

	t.Run("supports allowlisted sort columns and falls back safely on unknown sort", func(t *testing.T) {
		cases := []struct {
			sortBy  string
			sortDir string
		}{
			{"amountBs", "desc"},
			{"paidAt", "asc"},
			{"email", "asc"},
			{"status", "asc"},
			{"numberOfMonths", "desc"},
			{"referenceNumber", "asc"},
			{"invalid; DROP TABLE payments;--", "INVALID"},
		}

		for _, tc := range cases {
			rows, total, err := paymentRepo.FindAllPaginated(ctx, 1, 10, tc.sortBy, tc.sortDir)
			require.NoError(t, err, "sortBy=%s sortDir=%s", tc.sortBy, tc.sortDir)
			assert.GreaterOrEqual(t, total, int64(3))
			assert.NotEmpty(t, rows)
		}
	})
}

func TestPaymentRepository_FindByIDForUpdate_InsideTx(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	paymentRepo := NewPaymentRepository(db)
	txManager := NewTxManager(db)

	user := createTestUser(t, db)
	payment := models.NewPayment(user.ID, 2, "REF-TX-"+uuid.NewString()[:6], "Banesco", 20000, 400, 5000, "V22334455", false, time.Now().UTC())
	require.NoError(t, paymentRepo.Create(ctx, payment))

	approvedID := uuid.MustParse(models.ApprovedStatusID)

	// Rollback path: update inside tx followed by error must not persist.
	sentinelErr := errors.New("force rollback")
	err := txManager.WithTx(ctx, func(txCtx context.Context) error {
		locked, lockErr := paymentRepo.FindByIDForUpdate(txCtx, payment.ID)
		if lockErr != nil {
			return lockErr
		}
		locked.StatusID = approvedID
		if updErr := paymentRepo.Update(txCtx, locked); updErr != nil {
			return updErr
		}
		return sentinelErr
	})
	require.ErrorIs(t, err, sentinelErr)

	afterRollback, err := paymentRepo.FindByID(ctx, payment.ID)
	require.NoError(t, err)
	assert.Equal(t, uuid.MustParse(models.PendingStatusID), afterRollback.StatusID)

	// Commit path: update inside tx must persist.
	err = txManager.WithTx(ctx, func(txCtx context.Context) error {
		locked, lockErr := paymentRepo.FindByIDForUpdate(txCtx, payment.ID)
		if lockErr != nil {
			return lockErr
		}
		locked.StatusID = approvedID
		return paymentRepo.Update(txCtx, locked)
	})
	require.NoError(t, err)

	afterCommit, err := paymentRepo.FindByID(ctx, payment.ID)
	require.NoError(t, err)
	assert.Equal(t, approvedID, afterCommit.StatusID)

	// Non-existent ID returns apperrors.ErrNotFound.
	err = txManager.WithTx(ctx, func(txCtx context.Context) error {
		_, lockErr := paymentRepo.FindByIDForUpdate(txCtx, uuid.New())
		return lockErr
	})
	assert.ErrorIs(t, err, apperrors.ErrNotFound)
}

func TestPaymentRepository_FindApprovedByUserID_ChronologicalOrder(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	paymentRepo := NewPaymentRepository(db)

	user := createTestUser(t, db)
	approvedID := uuid.MustParse(models.ApprovedStatusID)
	now := time.Now().UTC().Truncate(time.Second)

	older := models.NewPayment(user.ID, 1, "REF-OLD-"+uuid.NewString()[:6], "Banesco", 10000, 200, 5000, "V33445566", false, now.Add(-2*time.Hour))
	older.StatusID = approvedID
	require.NoError(t, paymentRepo.Create(ctx, older))

	newer := models.NewPayment(user.ID, 3, "REF-NEW-"+uuid.NewString()[:6], "Banesco", 30000, 600, 5000, "V33445566", false, now)
	newer.StatusID = approvedID
	require.NoError(t, paymentRepo.Create(ctx, newer))

	pending := models.NewPayment(user.ID, 1, "REF-PND-"+uuid.NewString()[:6], "Banesco", 10000, 200, 5000, "V33445566", false, now)
	require.NoError(t, paymentRepo.Create(ctx, pending))

	deletedApproved := models.NewPayment(user.ID, 1, "REF-DEL-"+uuid.NewString()[:6], "Banesco", 10000, 200, 5000, "V33445566", false, now)
	deletedApproved.StatusID = approvedID
	require.NoError(t, paymentRepo.Create(ctx, deletedApproved))
	require.NoError(t, paymentRepo.Delete(ctx, deletedApproved.ID))

	// Regression-test COALESCE(approved_at, updated_at) ASC ordering:
	// older has an earlier approved_at than newer, even though older.updated_at is LATER than newer.updated_at.
	require.NoError(t, db.Exec(`UPDATE payments SET approved_at = ?, created_at = ?, updated_at = ? WHERE id = ?`,
		now.Add(-3*time.Hour), now.Add(-2*time.Hour), now.Add(-30*time.Minute), older.ID).Error)
	require.NoError(t, db.Exec(`UPDATE payments SET approved_at = ?, created_at = ?, updated_at = ? WHERE id = ?`,
		now.Add(-1*time.Hour), now.Add(-1*time.Hour), now.Add(-2*time.Hour), newer.ID).Error)

	approved, err := paymentRepo.FindApprovedByUserID(ctx, user.ID, approvedID)
	require.NoError(t, err)
	require.Len(t, approved, 2)
	assert.Equal(t, older.ID, approved[0].ID)
	assert.Equal(t, newer.ID, approved[1].ID)
}

func TestPaymentStatusRepository_FindByID(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	statusRepo := NewPaymentStatusRepository(db)

	status, err := statusRepo.FindByID(ctx, uuid.MustParse(models.PendingStatusID))
	require.NoError(t, err)
	assert.Equal(t, "Pendiente", status.Name)

	_, err = statusRepo.FindByID(ctx, uuid.New())
	assert.ErrorIs(t, err, apperrors.ErrNotFound)
}
