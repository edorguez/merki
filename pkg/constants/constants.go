package constants

// Application constants.
const (
	// Auth providers
	AuthProviderEmail  = "email"
	AuthProviderGoogle = "google"
	AuthProviderGuest  = "guest"

	// Auth headers (set by clients / better-auth session validation)
	UserIDHeader       = "X-User-ID"
	UserEmailHeader    = "X-User-Email"
	UserProviderHeader = "X-Auth-Provider"

	// Context keys
	CtxUserIDKey     = "userID"
	CtxUserKey       = "user"
	CtxUserRoleKey   = "userRole"
	CtxIsInternalKey = "isInternal"

	// Account deletion
	// DeletedAccountUserID is the fixed UUID of the internal "tombstone" user
	// that absorbs a deleted account's carts/products/supermarkets so they are
	// preserved without any remaining personal data.
	DeletedAccountUserID = "00000000-0000-4000-8000-0000000000de"
	// DeletedAccountBAUserID is the unique better_auth_user_id for that row.
	DeletedAccountBAUserID = "deleted-account"
)
