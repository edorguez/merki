//go:build integration

package repository

import (
	"context"
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/edorguez/merki/internal/server/models"
)

func TestBCVRateRepository_Upsert_AtomicCaracasDaily(t *testing.T) {
	db := openTestDB(t)
	ctx := context.Background()
	bcvRepo := NewBCVRateRepository(db)

	caracasLoc := time.FixedZone("America/Caracas", -4*60*60)
	// Use an isolated future calendar day in America/Caracas so this test never
	// collides with seeded or current-day rows.
	// 10:00 VET (14:00 UTC) and 22:30 VET (next day 02:30 UTC) fall on the same
	// America/Caracas calendar date (2099-06-15).
	morningCaracas := time.Date(2099, 6, 15, 10, 0, 0, 0, caracasLoc)
	eveningCaracas := time.Date(2099, 6, 15, 22, 30, 0, 0, caracasLoc)

	cleanupDate := func() {
		_ = db.Exec(
			`DELETE FROM bcv_rates WHERE ((created_at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Caracas')::date) = DATE '2099-06-15'`,
		).Error
	}
	cleanupDate()
	t.Cleanup(cleanupDate)

	first := &models.BCVRate{
		UsdRate: 5123, // 51.23 Bs in BIGINT cents
		EurRate: 5540, // 55.40 Bs in BIGINT cents
	}
	first.CreatedAt = morningCaracas
	require.NoError(t, bcvRepo.Upsert(ctx, first))
	firstID := first.ID

	// Backdate updated_at deterministically (no time.Sleep) so we can verify
	// that the second Upsert advances updated_at in place.
	backdated := first.UpdatedAt.Add(-10 * time.Second)
	require.NoError(t, db.Exec(`UPDATE bcv_rates SET updated_at = ? WHERE id = ?`, backdated, firstID).Error)

	second := &models.BCVRate{
		UsdRate: 5250, // 52.50 Bs in BIGINT cents
		EurRate: 5680, // 56.80 Bs in BIGINT cents
	}
	second.CreatedAt = eveningCaracas
	require.NoError(t, bcvRepo.Upsert(ctx, second))

	// Same-day Caracas upsert must update the existing row in place.
	assert.Equal(t, firstID, second.ID)
	assert.Equal(t, int64(5250), second.UsdRate)
	assert.Equal(t, int64(5680), second.EurRate)
	assert.True(t, second.UpdatedAt.After(backdated), "expected updated_at (%v) to advance past %v", second.UpdatedAt, backdated)

	var count int64
	require.NoError(t, db.Raw(
		`SELECT COUNT(*) FROM bcv_rates WHERE ((created_at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Caracas')::date) = DATE '2099-06-15'`,
	).Scan(&count).Error)
	assert.Equal(t, int64(1), count)
}
