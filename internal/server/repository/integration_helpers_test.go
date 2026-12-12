//go:build integration

package repository

import (
	"fmt"
	"os"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"

	"github.com/edorguez/merki/internal/server/models"
	"github.com/edorguez/merki/pkg/constants"
	"github.com/edorguez/merki/pkg/database/postgresql"
)

var seededSupermarketID = uuid.MustParse("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")

func openTestDB(t *testing.T) *gorm.DB {
	t.Helper()

	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		t.Skip("DATABASE_URL not set; skipping Postgres integration test")
	}

	db, err := postgresql.Connect(postgresql.Config{
		URL:          dsn,
		MaxOpenConns: 5,
		MaxIdleConns: 2,
	})
	require.NoError(t, err, "connect to test Postgres")

	sqlDB, err := db.DB()
	require.NoError(t, err, "get underlying sql.DB")
	t.Cleanup(func() {
		_ = sqlDB.Close()
	})

	return db
}

func cleanupUserGraph(t *testing.T, db *gorm.DB, userID uuid.UUID) {
	t.Helper()
	t.Cleanup(func() {
		// Delete in FK-safe order using hard deletes so tests leave no residue.
		_ = db.Exec(`DELETE FROM cart_products WHERE cart_id IN (SELECT id FROM carts WHERE user_id = ?)`, userID).Error
		_ = db.Exec(`DELETE FROM carts WHERE user_id = ?`, userID).Error
		_ = db.Exec(`DELETE FROM products WHERE user_id = ?`, userID).Error
		_ = db.Exec(`DELETE FROM supermarkets WHERE user_id = ?`, userID).Error
		_ = db.Exec(`DELETE FROM payments WHERE user_id = ?`, userID).Error
		_ = db.Exec(`DELETE FROM users WHERE id = ?`, userID).Error
	})
}

func createTestUser(t *testing.T, db *gorm.DB, customize ...func(*models.User)) *models.User {
	t.Helper()

	uid := uuid.New()
	user := models.NewUserFromBetterAuth(
		"ba-it-"+uid.String(),
		fmt.Sprintf("it-%s@example.com", uid.String()[:8]),
		"Test User",
		constants.AuthProviderEmail,
		false,
	)
	for _, fn := range customize {
		fn(user)
	}

	require.NoError(t, db.Create(user).Error)
	cleanupUserGraph(t, db, user.ID)
	return user
}
