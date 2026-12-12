# Spec: Phase 3 — Auth Server Hardening, Vitest Suite, ESLint & CI Alignment

- **Date:** 2026-12-12
- **Status:** Implemented
- **Stack:** Auth Server (`auth-server/`, `.github/workflows/auth-server-ci.yml`) + minimal coordinated Go auth middleware/route cutover (`internal/server/middleware/auth.go`, `internal/server/routes.go`, `internal/server/handlers/auth_handler.go` + their tests)
- **Out of Scope:** `web/`, `mobile/` (must NOT be modified in Phase 3)

---

## 1. Approved Business Rules & Decisions (Gate 1)

1. **Service-to-Service Auth Coordination with Go:**
   - **1a.** `POST /api/auth/validate-session` MUST require `INTERNAL_API_KEY` via constant-time `Authorization: Bearer <INTERNAL_API_KEY>` (Go's `AuthMiddleware` sends its server-side `internalAuthSecret`; guest users remain 100% unaffected because mobile never calls `/validate-session` directly).
   - **1b.** `auth-server/src/auth-config.ts` (`onLinkAccount`) sends `Authorization: Bearer ${process.env.INTERNAL_API_KEY}` to Go's `/api/v1/auth/internal/migrate-user-data`, and Go's temporary Phase 2 session fallback is removed (mounted strictly under `InternalAuthMiddleware`).
2. **OAuth host allowlist (`/api/auth/expo-authorization-proxy`):** Allowlist `accounts.google.com` by default, extensible via optional comma-separated `ALLOWED_OAUTH_HOSTS` env var; require `https:` protocol on both server and `expo-auth-proxy.html`.
3. **`onLinkAccount` failure policy:** Log error clearly (never throw/abort account linking) when Go's `/api/v1/auth/internal/migrate-user-data` fails, using `AbortSignal.timeout(10_000)`.
4. **Soft-deleted users (`deletedAt`):** Enforce `"deletedAt" IS NULL` on both fast path and fallback in `POST /api/auth/validate-session`. Return normalized `{ user, expiresAt }` on both paths so Go's `resolveCacheTTL` caps Redis TTL accurately.
5. **CI & Testing scope (`.github/workflows/auth-server-ci.yml`):**
   - Fast unit-only CI (Vitest + `app.request()` with mocked `pg.Pool` & `auth.handler`, no DB container).
   - Node 22 (matching `Dockerfile` & `@types/node`), `npm run typecheck`, `npm run lint` (ESLint), `npm test` (with `>= 80%` coverage threshold via `@vitest/coverage-v8`), and `npm run build`.
6. **Ops script & P2 scope:** Include `scripts/set-role.ts` (`dotenv/config`, `"updatedAt" = NOW()`, exported testable `setUserRole(pool, email, role)`), `trustedOrigins.filter(Boolean)`, `BETTER_AUTH_URL` normalization, production env validation, and `Cache-Control: no-store` / `Referrer-Policy: no-referrer` + trimmed `token` on `GET /reset-password`.

---

## 2. Healthy Modules (No Logic Changes Needed)

- `auth-server/public/reset-password.html`
- `auth-server/public/reset-password-invalid.html`
- Empty JSON POST body normalization to `{}` before `auth.handler(req)`

---

## 3. Atomic Slice Plan

### Slice 1 — `auth-config.ts` Hardening & Factory Seams
- Set `input: false` on all server-managed `user.additionalFields` (`role`, `isPremium`, `premiumUntil`, `authProvider`, `deletedAt`).
- Fix `trustedOrigins` with `.filter(Boolean)` and normalize `BETTER_AUTH_URL` consistently.
- Configure `advanced.ipAddress.ipAddressHeaders` (`['cf-connecting-ip', 'x-real-ip']`).
- Harden `pg.Pool`: attach `pool.on('error', ...)`, set `max: 20`, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 5_000`.
- Extract testable factory helpers: `createSendResetPassword({ fetchFn, env })` (with `encodeURIComponent(token)`, `INTERNAL_API_KEY` guard, `AbortSignal.timeout(10_000)`) and `createOnLinkAccount({ fetchFn, env })` (with `Authorization: Bearer ${INTERNAL_API_KEY}`, `AbortSignal.timeout(10_000)`, log-and-proceed on failure).
- Fail fast in production (`NODE_ENV === 'production'`) if `BETTER_AUTH_SECRET` or `DATABASE_URL` is missing (via exported `validateProductionEnv(env)` called at runtime in `server.ts`, keeping imports side-effect-free for tests!).

### Slice 2 — Extract `src/app.ts` (`createApp`), Harden Custom Routes & Coordinated Go Auth Cutover
- Create `auth-server/src/app.ts` exporting `createApp(deps: AppDeps): Hono` with injectable `pool`, `auth`, `config` (`corsOrigins`, `betterAuthUrl`, `internalApiKey`, `allowedOAuthHosts`, `nodeEnv`), `pages`, and `rateLimiter` options.
- Shared `isValidInternalAuth(authHeader, expected)` using `crypto.timingSafeEqual` on SHA-256 digests (rejects empty/unset secret); enforce on `/api/auth/update-premium`, `/api/auth/delete-account`, and `/api/auth/validate-session`.
- Shared `parseJsonBody(c)` returning `400 { error: 'invalid JSON body' }` + global `app.onError` returning consistent JSON `500`.
- Fix CORS: `.split(',').map(s => s.trim()).filter(Boolean)`; never fall back to `'*'` with `credentials: true` (dev default `['http://localhost:5173']`; fail closed `[]` in production if unset).
- Harden `POST /api/auth/validate-session`: validate `typeof token === 'string'` with no `;`/CR/LF; single-JOIN fast path (`"session" JOIN "user" ... AND s."expiresAt" > NOW() AND u."deletedAt" IS NULL`) returning `{ user, expiresAt }`; fixed fallback URL (`new URL('/api/auth/get-session', origin)`), check `res.ok` and `!data?.user?.deletedAt`, return normalized `{ user, expiresAt }`.
- Harden `POST /api/auth/update-premium`: require internal auth, validate `userId` (non-empty string), `isPremium` (boolean), `premiumUntil` (null/undefined or valid ISO date).
- Harden `GET /api/auth/expo-authorization-proxy` & `auth-server/public/expo-auth-proxy.html`: validate `authorizationURL` (and 302 `Location`) against `https:` + allowlisted OAuth hosts (`accounts.google.com` + `ALLOWED_OAUTH_HOSTS`), set `Cache-Control: no-store`.
- Harden `GET /reset-password`: trim `token`, set `Cache-Control: no-store` and `Referrer-Policy: no-referrer`.
- Add lightweight in-memory rate limiting middleware on public custom routes (`/api/auth/expo-authorization-proxy`, `/reset-password`).
- Keep `auth-server/src/server.ts` as a thin runtime entrypoint loading `dotenv/config`, validating production env, calling `createApp({ auth, pool })`, and handling `SIGTERM`/`SIGINT` graceful shutdown (`server.close()` + `pool.end()`).
- **Coordinated Go backend cutover:**
  - `internal/server/middleware/auth.go`: pass `internalAuthSecret` into `NewAuthMiddleware` and send `Authorization: Bearer <internalAuthSecret>` on `POST /api/auth/validate-session` (updating `routes.go` & `auth_test.go` / `auth_integration_test.go`).
  - `internal/server/routes.go` & `internal/server/handlers/auth_handler.go`: mount `POST /api/v1/auth/internal/migrate-user-data` strictly under `internalAuth` (`InternalAuthMiddleware`), removing the temporary Phase 2 session fallback (`InternalOrSessionMiddleware`) and updating `auth_handler_test.go` / `auth_test.go`.

### Slice 3 — `scripts/set-role.ts` Hygiene, TypeScript Build Split & ESLint Setup
- Update `auth-server/scripts/set-role.ts`: add `import 'dotenv/config'`, set `"updatedAt" = NOW()`, extract exported `setUserRole(pool, email, role)` with entrypoint guard (`import.meta.url`).
- Create `auth-server/tsconfig.build.json` extending `tsconfig.json` (excluding `src/**/*.test.ts`, `src/**/*.spec.ts`, `scripts/**/*`) for `npm run build` (`tsc -p tsconfig.build.json`), and update `tsconfig.json` (`noEmit: true` or include `scripts/**/*`) for `npm run typecheck`.
- Add ESLint 9 flat config (`auth-server/eslint.config.mjs`) with `@eslint/js` + `typescript-eslint` and `"lint": "eslint src scripts"` script.

### Slice 4 — Comprehensive Vitest Suite, Coverage Threshold & `auth-server-ci.yml`
- Install `vitest`, `@vitest/coverage-v8`, `eslint`, `@eslint/js`, `typescript-eslint` in `auth-server/package.json`.
- Add `auth-server/vitest.config.ts` with `v8` coverage and `80%` thresholds (statements, branches, functions, lines).
- Write thorough Vitest unit tests:
  - `auth-server/src/app.test.ts` (all custom routes, constant-time `INTERNAL_API_KEY`, CORS allowlist, malformed JSON 400, global 500 handler, `validate-session` fast path + soft-delete + `expiresAt` + fallback + token injection rejection, `update-premium` validation, `delete-account` idempotency, `expo-authorization-proxy` open-redirect/XSS blocking, `/reset-password` headers & trimming, empty JSON body normalization, custom route rate limiting).
  - `auth-server/src/auth-config.test.ts` (`additionalFields` `input: false`, `trustedOrigins` filtering, `createSendResetPassword` encoding/secret/timeout, `createOnLinkAccount` `INTERNAL_API_KEY` + log-and-proceed on failure, `validateProductionEnv`).
  - `auth-server/scripts/set-role.test.ts` (valid role promotion, invalid role/email rejection, user-not-found error).
- Update `.github/workflows/auth-server-ci.yml`: Node `22`, `npm run typecheck`, `npm run lint`, `npm test` (with coverage thresholds), `npm run build`.
