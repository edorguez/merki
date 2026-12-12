package repository

import (
	"context"

	"gorm.io/gorm"
)

type txContextKey struct{}

// TxManager coordinates database transactions across multiple repository calls.
type TxManager interface {
	WithTx(ctx context.Context, fn func(ctx context.Context) error) error
}

type gormTxManager struct {
	db *gorm.DB
}

// NewTxManager creates a GORM-backed TxManager.
func NewTxManager(db *gorm.DB) TxManager {
	return &gormTxManager{db: db}
}

// WithTx executes fn inside a database transaction. If ctx already carries an
// active transaction, WithTx reuses it rather than opening a nested transaction.
func (m *gormTxManager) WithTx(ctx context.Context, fn func(ctx context.Context) error) error {
	if _, ok := txFromContext(ctx); ok {
		return fn(ctx)
	}
	return m.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		return fn(withTxDB(ctx, tx))
	})
}

func withTxDB(ctx context.Context, tx *gorm.DB) context.Context {
	return context.WithValue(ctx, txContextKey{}, tx)
}

func txFromContext(ctx context.Context) (*gorm.DB, bool) {
	if ctx == nil {
		return nil, false
	}
	tx, ok := ctx.Value(txContextKey{}).(*gorm.DB)
	return tx, ok && tx != nil
}

// dbFromContext returns the active transaction bound to ctx if present,
// otherwise falls back to fallback, in both cases bound to ctx via WithContext.
func dbFromContext(ctx context.Context, fallback *gorm.DB) *gorm.DB {
	if tx, ok := txFromContext(ctx); ok {
		return tx.WithContext(ctx)
	}
	return fallback.WithContext(ctx)
}
