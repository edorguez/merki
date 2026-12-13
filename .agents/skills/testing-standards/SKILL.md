---
name: testing-standards
description: >-
  Testing conventions, frameworks, mocking patterns, and verification commands across
  Merki's four stacks (Go backend, Hono auth-server, React/Vite web, Expo React Native mobile).
  Use when writing, reviewing, or debugging unit, component, API, or integration tests.
---

# Merki Testing Standards

Tests prove business rules work and prevent regressions. Never write tautological tests that only assert a mock returned what it was configured to return. Test real behavior, invariants, and edge cases.

---

## Universal Testing Rules

1. **Test every Merki business invariant explicitly:**
   - **Money is `BIGINT` in cents (× 100):** Always include boundary cases (`0`, `1` cent, large totals, multi-item quantity × unit price, BS ↔ USD/EUR conversions with BCV rate, rounding/truncation rules).
   - **Never trust client `isPremium` / `isAnonymous`:** Verify server rejects or ignores client-supplied entitlement overrides.
   - **Auth & ownership (IDOR):** Verify unauthenticated requests get `401`, non-admin requests to admin endpoints get `403`, and User A cannot read/mutate User B's carts or payments.
   - **Offline-first on mobile:** Verify mutations write locally + enqueue a `SyncOperation` even when offline, and sync replay handles retries/idempotency cleanly.
   - **Spanish validation errors:** Verify Go DTO validation failures return expected Spanish messages.
2. **Bug fix rule:** Every bug fix MUST include a regression test that reproduces the bug condition and passes only with the fix.
3. **Deterministic & isolated:** No flakiness, no hardcoded wall-clock races (`time.Sleep` / `setTimeout`), no real network calls in unit tests.

---

## Stack 1: Go Backend (`cmd/`, `internal/`, `pkg/`)

- **Tools:** Standard `testing`, `github.com/stretchr/testify` (`assert` / `require`), `net/http/httptest`.
- **Layout:** Co-locate `*_test.go` next to source files (`cart_service_test.go`, `sync_service_test.go`, `auth_test.go`).
- **Unit tests (default, fast, no DB required):**
  - Use table-driven tests (`t.Run(tc.name, func(t *testing.T) { ... })`).
  - Depend on small repository/external-client interfaces in services so services and handlers can be unit-tested with lightweight fakes/mocks.
  - Test Gin middleware and handlers with `gin.SetMode(gin.TestMode)` + `httptest.NewRecorder()`.
- **Integration tests (Postgres + Redis):**
  - Guard with build tag `//go:build integration` at the top of `*_integration_test.go`.
  - Use `DATABASE_URL` / `REDIS_URL` (matches `.github/workflows/backend-ci.yml` Postgres 15 + Redis 7 services).
  - Clean up or run inside isolated transactions/schemas so tests are order-independent.
- **Commands:**
  - Unit: `go test -v -race ./...`
  - Integration: `go test -tags=integration -v -race ./...`
  - Lint: `make lint` (`golangci-lint run ./...`)
  - Coverage: `make coverage`

---

## Stack 2: Auth Server (`auth-server/`)

- **Tools:** `vitest` + Hono's built-in `app.request()` (no live TCP port needed).
- **Architecture seam:** Export the Hono `app` (or a `createApp(deps)` factory) separately from `serve(...)` so tests can inject a mocked `pg.Pool`, mocked `auth.handler`, and controlled `process.env` without starting a server.
- **Priority coverage:**
  - `POST /api/auth/validate-session` (fast DB path, expired session, fallback to `auth.handler`, missing token → 400).
  - `POST /api/auth/update-premium` (internal API key enforcement, missing `userId` → 400, valid update).
  - `POST /api/auth/delete-account` (`INTERNAL_API_KEY` missing/wrong → 401, valid deletion + verification cleanup, idempotency).
  - `GET /reset-password` (missing token → 400 invalid HTML, valid token → 200).
  - `POST /api/auth/*` empty JSON body normalization.
- **Commands:**
  - `cd auth-server && npm test`
  - `cd auth-server && npm run typecheck && npm run lint && npm run build`

---

## Stack 3: Web App (`web/`)

- **Tools:** `vitest` + `@testing-library/react` + `@testing-library/user-event` + `@testing-library/jest-dom` + `jsdom`.
- **Conventions:**
  - Mock `src/lib/api.ts`, `src/lib/auth-client.ts`, and `gsap` / `window.matchMedia` in `src/test/setup.ts`.
  - Query DOM by accessible roles/labels (`getByRole`, `getByLabelText`, `findByText`) — never brittle CSS module class names.
- **Priority coverage:**
  - Formatting & cents utilities (`src/utils/format.ts`).
  - Admin payment workflows (`usePayments.ts`, `paymentService.ts`, `PaymentsPage.tsx`, `ApproveConfirmModal.tsx`, `RejectReasonModal.tsx`).
  - Auth protection (`AuthProvider.tsx`, `LoginPage.tsx`, non-admin redirect/rejection).
  - Reduced-motion & GSAP cleanup hooks (`useReducedMotion.ts`, `useScrollProgress.ts`).
- **Commands:**
  - `cd web && npm test`
  - `cd web && npm run lint && npm run build`

---

## Stack 4: Mobile App (`mobile/`)

- **Tools:** `jest` + `jest-expo` + `@testing-library/react-native`.
- **Standard Mocks (`mobile/jest.setup.ts`):**
  - Mock native/Expo modules cleanly: `expo-sqlite`, `expo-secure-store`, `expo-network`, `expo-router`, `expo-camera`, `@infinitered/react-native-mlkit-text-recognition`, `unity-levelplay-mediation`, `react-native-reanimated`.
- **Priority coverage (highest business risk first):**
  1. Pure utilities: `utils/currency.ts`, `utils/priceUtils.ts`, `utils/priceText.ts`, `utils/validation.ts`, `lib/ocrParser.ts`.
  2. Offline-first engine: `lib/local/syncQueue.ts`, `lib/local/repositories/*`, `services/syncService.ts`.
  3. Zustand stores: `store/cartStore.ts`, `store/bcvStore.ts`, `store/authStore.ts`.
  4. Migration & entitlement gating: `hooks/useGuestDataMigration.ts`, `components/ads/*`, `lib/interstitialManager.ts`.
  5. Core interactive components (`BudgetSummary`, `ProductForm`, `ManualEntryModal`).
- **Commands:**
  - `cd mobile && npm test`
  - `cd mobile && npm run type-check && npm run lint`
