# Spec: Phase 2 — Go Backend Modernization, Hardening & Test Suite

- **Date:** 2026-12-12
- **Status:** Implemented
- **Stack:** Go Backend (`cmd/`, `internal/`, `pkg/`, `configs/`, `.github/workflows/backend-ci.yml`, `Makefile`, `.golangci.yml`, `.gitignore`, `go.mod`, `pkg/database/migrations/`)
- **Out of Scope:** `auth-server/`, `web/`, `mobile/` (must NOT be modified in Phase 2; cross-stack contract notes are documented for Phase 3+)

---

## 1. Approved Business Rules & Decisions (Gate 1)

1. **Zero-cent product prices (`priceBs == 0` / `priceUsd == 0`):** Allowed. Use `*int64` with `validate:"required,min=0"` on REST DTOs so `0` is accepted while omitted/`nil` is rejected. Match in `sync_service` (`>= 0`, integer cents).
2. **Weight-based products (`is_weight_based = true`):** Reserved for future use; keep `price * quantity` calculation unchanged.
3. **Checked-out carts (`is_active = false`):** Adding, updating, or removing products on a checked-out cart is **allowed**, and **automatically reopens** the cart (`is_active = true`, `completed_at = nil`) in both `CartService` and `SyncService`.
4. **Payment state machine (`PUT /api/v1/payments/:paymentId`):**
   - Rejecting a renewal payment for a user with existing active premium leaves their existing active premium intact.
   - `rejectionReasonId` is **mandatory** when transitioning to `Rechazado` (HTTP 400 Spanish error if missing); `rejectionNotes` (text message) is optional.
   - Admins **can flip status** (`Pendiente <-> Aprobado <-> Rechazado`).
     - Re-approving an already `Aprobado` payment is a no-op for `premiumUntil` (never double-stacks `NumberOfMonths`).
     - Transitioning `Aprobado -> Rechazado` or `Aprobado -> Pendiente` recomputes `user.IsPremium` and `user.PremiumUntil` from the user's remaining `Aprobado` payments (if any remain active, preserve active premium; otherwise set `is_premium = false, premium_until = nil`).
     - Transitioning `Pendiente -> Rechazado` (or `Rechazado -> Rechazado`) does not touch existing active premium.
   - Approval email MUST reuse the single calculated `premiumUntil` (never call `calculatePremiumUntil` twice).
5. **Payment partial failure (`auth-server` sync):** **Rollback** DB transaction if `authService.UpdateUserPremium` fails so Postgres and `auth-server` stay consistent. Dispatch notification emails only *after* the transaction commits.
6. **Offline sync conflict policy:** Unconditional **client-wins** (single-device MVP).
7. **Offline sync invariants:**
   - Recalculate and persist `carts.total_estimated_bs` and `carts.total_estimated_usd` (and auto-reopen checked-out carts) on every `cart_products` insert/update/delete.
   - Products are currently 1:1 with `cart_products` and planned for 1:N in the future: on `cart_products` delete, soft-delete `cart_product` and only soft-delete the underlying `product` if no other active `cart_products` reference it.
   - Sync `DELETE` targeting an already-deleted/missing record returns `Success: true` (idempotent). Cross-user `DELETE` on an existing record owned by another user (or a seeded global supermarket) returns a Spanish forbidden error.
8. **`POST /api/v1/auth/sync`:** Keep and **fix** — read authenticated `*models.User` from `constants.CtxUserKey`, ignore client-supplied `isAnonymous`/`isPremium`/`email`, allow only safe profile update (`name`), never overwrite `email` with `""`.
9. **`POST /api/v1/auth/internal/migrate-user-data` (Option B — Safe Transition):** Support dual auth in Phase 2 so `auth-server` continues working with zero Phase 2 edits outside Go:
   - If `Authorization: Bearer <INTERNAL_API_KEY>` matches (constant-time), allow as trusted server-to-server call.
   - Otherwise, validate via `AuthMiddleware` session AND strictly enforce `sourceUser.IsAnonymous == true` AND `sourceUser.BetterAuthUserID == req.FromBetterAuthUserId`.
   - Fix `MigrateUserData` to pass `(sourceUser.ID, destUser.ID)` to `syncService.MigrateUserData` (when `operations` is non-empty), propagate errors, default empty `authProvider` to `"email"`, and wrap user migration in a transaction.
   - *(Phase 3 note: once `auth-server/src/auth-config.ts` sends `INTERNAL_API_KEY`, remove the session fallback.)*
10. **RBAC & Payment Eligibility:**
    - `staff` retains full admin privileges (create/update/delete) alongside `admin`.
    - Anonymous guest users (`isAnonymous == true`) are **blocked** from submitting payment reports (`POST /api/v1/payments` returns `403 Forbidden` with Spanish error).
11. **Custom supermarket privacy (`is_custom = true`):** Strictly private to owning user (`user_id IS NULL || user_id == authUserID`) in `GET /supermarkets/:id`, `CartService`, and `SyncService`.
12. **BCV rate scraping & timezone:**
    - Morning-only daily cron at `04:00 America/Caracas` (UTC-4) and daily deduplication by `America/Caracas` calendar day (`(created_at AT TIME ZONE 'America/Caracas')::date`).
    - Keep `InsecureSkipVerify: true` (documented workaround for BCV's broken cert chain), while fixing exact integer-cents `parseRate`, `ctx`/timeout propagation, `scrapeMu` on `ScrapeAndStore`, and `UpdatedAt` staleness.
13. **CI & P2 Scope:**
    - Run both fast unit tests (`go test -v -race ./...`) and migrated Postgres 15 + Redis 7 integration tests (`go test -tags=integration -v -race ./...`) in `.github/workflows/backend-ci.yml`.
    - Include all P2 items (P2-1 through P2-7).

---

## 2. Healthy Modules (No Logic Changes Needed)

- `internal/server/dto/{bcv_rate_dto,paginated,supermarket_dto}.go`
- `internal/server/handlers/{bind,payment_status_handler,rejection_reason_handler,sync_handler}.go`
- `internal/server/middleware/internal_auth.go` (unit tests only)
- `internal/server/models/{bcv_rate,cart,cart_product,payment,product}.go`
- `internal/server/repository/{cart_product_detail_repository,cart_product_repository,rejection_reason_repository,supermarket_repository}.go`
- `internal/server/services/{payment_status_service,rejection_reason_service,supermarket_service}.go`
- `internal/server/email/templates/*.gohtml`
- `pkg/database/postgresql/postgresql.go`, `pkg/utils/uuid.go`, `pkg/models/base.go`

---

## 3. Atomic Slice Plan

### Slice 1 — Build Hygiene, Config & Infra Seams
- Remove tracked 35.7 MB `server` binary (`git rm --cached server`, delete file) and add `server` and `bin/` to `.gitignore`.
- Refactor `configs/server/config.go` to use local `viper.New()` (no global state), separate `.env` loading from env-var binding (`LoadFrom`/`LoadEnvOnly`), remove dead `AWSConfig`, `BetterAuthSecret`, `IsProduction`/`IsDevelopment`.
- Fix `pkg/database/redis/redis.go` so `REDIS_PASSWORD` (if URL has none) and `REDIS_DB` (if non-zero) are applied after `goredis.ParseURL`.
- Add `github.com/stretchr/testify` to `go.mod` / `go.sum`.
- Update `.golangci.yml` (add `bodyclose`, `errorlint`, `noctx`, `nilerr`) and `Makefile` (add `test-integration`, `vet`, fix `migrate` `-tags 'postgres'`, add `-race` to `coverage`, remove `coverage.html` in `clean`, remove deprecated `generate`).
- Remove genuinely dead unused helpers in `pkg/constants/constants.go`, `pkg/core/errors/errors.go`, `pkg/logger/logger.go`.

### Slice 2 — Models, Migrations & Repository Hardening + Transaction Seam
- Align `internal/server/models/supermarket.go` (`UserID *uuid.UUID`, `Name varchar(100)`) and `internal/server/models/user.go` (`AuthProvider varchar(20)`, `IsActivePremiumAt(now time.Time)` seam, remove unused `IsGuest`).
- Move `CartProductDetail` struct from `repository` to `internal/server/models/cart_product_detail.go` (preserving exact fields/tags).
- Add migration `pkg/database/migrations/002_bcv_rate_daily_unique.{up,down}.sql` with unique index on `((created_at AT TIME ZONE 'America/Caracas')::date)` (and clean up any duplicate same-day rows safely before creating index).
- Add transaction runner seam (`pkg/database/tx.go` or `repository.TxManager` using context-propagated `*gorm.DB` so existing repository interfaces work seamlessly inside transactions without breaking mocks!).
- Fix `PaymentStatusRepository.FindByID` (`errors.Is(err, gorm.ErrRecordNotFound)` → `apperrors.ErrNotFound`).
- Fix `PaymentRepository.FindAllPaginated` (clamp `pageSize` max 100, return normalized `page`/`pageSize`), `Omit(clause.Associations)` on `Update`, and add `FindByIDForUpdate` + `FindApprovedByUserID` for payment recomputation.
- Fix `CartRepository.Update` (`Omit(clause.Associations)`), fix misleading `(hard delete)` comments, use `errors.Is(err, gorm.ErrRecordNotFound)` across repositories.
- Fix `ProductRepository.FindAllByIDs` (return `[]*models.Product{}, nil` for empty input).
- Add `CountActiveByProductID` to `CartProductRepository` (for 1:N-safe product soft-delete).
- Fix `BCVRateRepository.Upsert` to use atomic `America/Caracas` date conflict upsert.
- Add targeted-column `UpdateProfile` and `DeleteByBetterAuthUserID` to `UserRepository` (avoiding full-row `Save` clobbering `is_premium`).

### Slice 3 — Middleware, CORS, Rate Limiter & `main.go` Lifecycle
- Define narrow `pkg/session/Store` interface (`Get`, `Set`, `Del` + `SetNX`/revocation marker) wrapping `goredis.Cmdable`.
- Fix `internal/server/middleware/auth.go`:
  - Ignore untrusted `X-User-Email` (always use verified `betterAuthEmail`), validate `X-Auth-Provider` against allowlist.
  - Stop sliding `Expire` on cache hits; use fixed short TTL (e.g. 2m) capped by optional `expiresAt` if present.
  - Check `revoked_user:<betterAuthUserID>` marker in Redis to prevent multi-device resurrection after account deletion.
  - Inject `*http.Client` (10s timeout) instead of `http.DefaultClient`.
  - Use comma-ok type assertions in `GetUserIDFromContext` / `GetUserRoleFromContext`.
- Fix `pkg/middleware/ratelimit.go`: accept `context.Context` (or `Close()`), injectable clock, cap `visitors` map size (e.g., 10,000) to prevent OOM.
- Fix `internal/server/routes.go`: configure `SetTrustedProxies` (from env/nil default), proper CORS using `cfg.App.AllowedOrigins` (never `*` with `Allow-Credentials: true`), request body size cap (`MaxBytesReader`, e.g., 1MB), and dual-auth route for `/auth/internal/migrate-user-data`.
- Fix `pkg/middleware/logging.go`: log `c.FullPath()` (or redacted path) so `/payments/by-email/:email` does not leak raw email in access logs.
- Fix `cmd/server/main.go`: wire `ImageBaseURL`, `AppURL`, `SupportEmail`, `SupportPhone` into `email.Config`; apply `ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, `IdleTimeout` on `http.Server`; use `signal.NotifyContext` for graceful shutdown of cron, rate limiter, async email WaitGroup, `*sql.DB`, and `log.Sync()`.

### Slice 4 — Auth Service, Auth Handler & Email Seams
- Refactor `internal/server/email/email.go`: inject `emailSender` interface, mask/redact email addresses in Zap logs.
- Fix `internal/server/services/auth_service.go`:
  - Dirty-flag + targeted `UpdateProfile` in `GetOrCreateUserFromHeaders` / `GetOrCreateUser` (never overwrite `is_premium`/`premium_until` or write when unchanged; never overwrite `Email` with `""`; default empty `authProvider`).
  - `UpdateUserPremium`: require non-empty `internalAuthSecret`, send `Authorization: Bearer <internalAuthSecret>`, use injected `*http.Client` with timeout.
  - `DeleteAccount`: set `revoked_user:<betterAuthUserID>` in Redis (TTL >= session cache TTL), purge session token, call `deleteIdentity`, and clean up by `better_auth_user_id`.
  - `MigrateUserData`: wrap in DB transaction, return destination `*models.User`, verify `sourceUser.IsAnonymous`, recover soft-deleted destination user if needed, default `authProvider` to `"email"`.
  - Track async welcome emails via injectable runner/WaitGroup and mask PII in logs.
- Fix `internal/server/handlers/auth_handler.go`:
  - `SyncUser`: use `middleware.GetUserFromContext(c)`, ignore client `isAnonymous`/`isPremium`/`email`, update only safe profile fields (`name`).
  - `MigrateUserData`: enforce Option B dual-auth (internal API key OR verified anonymous session matching `fromBetterAuthUserId`), pass `(sourceUser.ID, destUser.ID)` to `syncService.MigrateUserData` if `operations` non-empty, propagate errors and return sync result.

### Slice 5 — Cart Service, Cart Handler, DTOs & Supermarket Privacy
- Fix `internal/server/dto/validator.go` (numeric `max` → `"debe ser menor o igual a <param>"`), `internal/server/dto/cart_dto.go` (`*int64` with `required,min=0` for prices, `max=9999` on all `Quantity`), `pkg/utils/http.go` & `bcv_rate_handler.go` (Spanish error messages).
- Fix `internal/server/handlers/supermarket_handler.go` (`GET /supermarkets/:id` enforces `UserID == nil || UserID == authUserID`).
- Fix `internal/server/services/cart_service.go`:
  - Enforce custom supermarket ownership on `CreateCart`/`AddProduct`.
  - `UpdateCartProduct`: verify `cartProduct.CartID == cart.ID` and `existing.UserID == userID`.
  - `RemoveProduct` & `updateCartTotals`: short-circuit empty `cartProducts` to set `0, 0`; soft-delete `product` only when unreferenced by other active `cart_products`.
  - Auto-reopen checked-out cart (`IsActive = true`, `CompletedAt = nil`) on `AddProduct`, `UpdateCartProduct`, `UpdateProductQuantity`, `RemoveProduct`.
  - Wrap multi-table writes (`AddProduct`, `UpdateCartProduct`, `RemoveProduct`) in `txManager.WithTx`.
- Fix `internal/server/handlers/cart_handler.go`: pass `req.NewSupermarket.ImageUrl`, clear `BudgetBs`/`BudgetUsd` when `!hasBudget`, bind `:cartProductId` from URL in `UpdateProductQuantity`, consistent `toCartResponse` with timestamps/`SupermarketName`, complete product fields in `UpdateProductQuantity` response.

### Slice 6 — Payment Service & Payment Handler Hardening
- Fix `internal/server/handlers/payment_handler.go`:
  - `CreatePayment`: block anonymous guests (`user.IsAnonymous == true` → `403 Forbidden` Spanish message); reload associations on response.
  - `GetPaymentByID`: enforce `h.isAdminOrOwner(c, payment.UserID)`.
  - `GetAllPayments`: return normalized `page`/`pageSize` from service/repo.
  - `toPaymentResponse`: use `p.User.IsActivePremium()`.
- Fix `internal/server/services/payment_service.go`:
  - Require `RejectionReasonID != nil` when transitioning to `Rechazado` (400 Spanish error).
  - Run `UpdatePayment` inside `txManager.WithTx` with row lock (`FindByIDForUpdate`):
    - Compute state transitions cleanly:
      - `-> Aprobado`: if previously NOT `Aprobado`, extend `premiumUntil` from `max(now, user.PremiumUntil)` + `NumberOfMonths`; if already `Aprobado`, no-op on `premiumUntil`.
      - `Aprobado -> Rechazado` or `Aprobado -> Pendiente`: recompute `user.IsPremium` & `user.PremiumUntil` from remaining `Aprobado` payments.
      - `Pendiente -> Rechazado` or `Rechazado -> Rechazado`: leave existing active premium untouched.
    - Call `authService.UpdateUserPremium` inside the transaction before commit (so failure rolls back Postgres cleanly).
    - Reload payment associations (`User`, `PaymentStatus`, `RejectionReason`) for response.
  - Fix approval email to reuse the single computed `premiumUntil` (never double-count).
  - Inject clock (`now func() time.Time`) and tracked async email runner; remove duplicate PII email logs.

### Slice 7 — Sync Service Overhaul
- Add `max=100` validation cap on `SyncRequest.Operations` in `internal/server/dto/sync_dto.go`.
- Fix `internal/server/services/sync_service.go`:
  - Ownership checks on ALL 6 mutation paths (`handleSupermarketDelete`, `handleProductDelete`, `handleCartDelete`, `handleCartProductInsert`, `handleCartProductUpdate`, `handleCartProductDelete`), forbidding deletion of seeded supermarkets (`UserID == nil`), forcing `IsCustom = true` on insert, verifying supermarket ownership on cart/product linking.
  - Idempotent `DELETE` returning `Success: true` when record is already deleted/missing.
  - `handleCartProductInsert`: `FindByLocalID` idempotency guard + fallback to resolved cart's `SupermarketID`.
  - `handleCartUpdate` & `handleCartDelete`: fallback to `FindByLocalID` for `local_...` IDs; clear `BudgetBs`/`BudgetUsd` after reading when `!existing.HasBudget`.
  - `handleCartProductUpdate` & `handleProductUpdate`: update all `Product` fields (`name`, `priceUsd`, `priceBs`, `priceBcv`, `barcode`, `isWeightBased`, `imageUrl`).
  - Recalculate & persist `carts.total_estimated_bs` / `total_estimated_usd` AND auto-reopen checked-out carts on every `cart_products` insert/update/delete; soft-delete `product` on delete only if unreferenced.
  - Validate integer non-negative cents (`>= 0`, no fraction) and quantity (`1..9999`).
  - Deduplicate custom supermarkets via `FindByNameAndUserID`.
  - Disallow client `email` overwrites in `processUserOperation`.
  - Sanitize all `SyncResult.Error` strings (log raw DB errors server-side, return Spanish user-facing errors).

### Slice 8 — BCV Rate Service & Cron Resilience
- Fix `internal/server/services/bcv_rate_service.go`:
  - Replace float `parseRate` with pure string/integer decimal parsing (half-up rounding on 3rd decimal digit, reject empty/non-numeric/zero/negative).
  - Propagate `ctx` and `scrapeTimeout` into scrape HTTP request (keep `InsecureSkipVerify: true` as documented workaround; reuse transport / close idle connections).
  - Acquire `scrapeMu` in `ScrapeAndStore`.
  - Check `rate.UpdatedAt` for staleness.
  - Inject clock, durations, and fetcher seam for deterministic unit tests.
- Fix `internal/cron/bcv_rate_cron.go`:
  - Accept `ctx context.Context` and injectable scheduler options (clock, `after`, `retryInterval`, `maxRetries`).
  - Schedule `04:00` in `America/Caracas` (`time.LoadLocation("America/Caracas")` with fixed `-4*3600` fallback if tzdata missing).

### Slice 9 — Comprehensive Unit Test Suite (`*_test.go`, `-race`)
- Table-driven unit tests across:
  - `configs/server/config_test.go`
  - `pkg/middleware/ratelimit_test.go`
  - `internal/server/models/user_test.go`
  - `internal/server/dto/validator_test.go`
  - `internal/server/email/email_test.go`
  - `internal/server/middleware/auth_test.go` & `internal_auth_test.go`
  - `internal/server/services/{auth,cart,payment,sync,bcv_rate}_service_test.go`
  - `internal/server/handlers/{auth,cart,payment,supermarket,bcv_rate,sync}_handler_test.go`
  - `internal/cron/bcv_rate_cron_test.go`

### Slice 10 — Postgres 15 & Redis 7 Integration Tests & CI Alignment
- `//go:build integration` tests against migrated Postgres 15 & Redis 7:
  - `internal/server/repository/user_repository_integration_test.go` (`DeleteAccount` tombstone + idempotency, `TransferUserData`, soft-delete restore)
  - `internal/server/repository/payment_repository_integration_test.go` (pagination, allowlisted sort, `FindByIDForUpdate`, `FindApprovedByUserID`)
  - `internal/server/repository/cart_repository_integration_test.go` (`FindByLocalID`, `cart_product_detail` joins, `CountActiveByProductID`)
  - `internal/server/repository/bcv_rate_repository_integration_test.go` (atomic `America/Caracas` daily upsert)
  - `internal/server/middleware/auth_integration_test.go` (Redis session cache + revocation marker)
- Update `.github/workflows/backend-ci.yml`:
  - `go-version-file: go.mod`
  - Add `pkg/database/migrations/**`, `.golangci.yml`, `Dockerfile` to paths
  - Pin `golangci-lint` version via `golangci/golangci-lint-action`
  - Add `go vet ./...`
  - Run unit tests (`go test -v -race ./...`) + apply migrations & run integration tests (`go test -tags=integration -v -race ./...`)
  - Replace unused `JWT_SECRET` with `INTERNAL_API_KEY`; set `fail_ci_if_error: false` on codecov.
