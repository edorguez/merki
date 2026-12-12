---
name: better-auth-best-practices
description: >-
  Better Auth 1.6 + Hono + Expo + PostgreSQL security and integration guidelines for Merki.
  Use when modifying auth-server/, mobile/lib/auth-client.ts, web/src/lib/auth-client.ts,
  internal/server/middleware/auth.go, or any session, anonymous, OAuth, or account-deletion flow.
---

# Merki Better Auth Best Practices

Merki delegates all authentication to the standalone Hono + Better Auth service (`auth-server/`), with consumers in `mobile/` (`@better-auth/expo`), `web/` (`better-auth/react`), and `internal/server/middleware/auth.go` (session validation & internal endpoints).

## Architecture Boundaries

1. **Go backend never validates credentials itself.** It validates Better Auth session tokens via `auth-server` (`/api/auth/validate-session` + Redis cache in `pkg/session/cache.go`) and injects the authenticated user via `GetUserIDFromContext(c)`.
2. **Every internal-only endpoint MUST verify `INTERNAL_API_KEY`.**
   - Protected internal routes on `auth-server`: `/api/auth/update-premium`, `/api/auth/delete-account`, and any future service-to-service endpoint.
   - Protected internal routes on Go backend: `/api/v1/auth/internal/*` via `InternalAuthMiddleware` (shared secret).
   - Use constant-time comparison (`crypto.timingSafeEqual` in Node, `subtle.ConstantTimeCompare` in Go) when comparing secrets, and reject when `INTERNAL_API_KEY` is unset/empty.
3. **Never trust client-supplied `isPremium`, `role`, or `isAnonymous`.**
   - `user.additionalFields` (`role`, `isPremium`, `premiumUntil`, `deletedAt`) should mark server-managed fields as `input: false` in Better Auth config so clients cannot overwrite them during sign-up/update-user calls.
   - Entitlement changes happen only server-side after admin payment approval or internal backend calls.

## Better Auth 1.6 + Hono Rules (`auth-server/`)

1. **CORS & `trustedOrigins`:**
   - Never combine `origin: '*'` with `credentials: true` in production CORS middleware — always validate against an explicit allowlist (`CORS_ORIGINS`) with a safe default for local dev only.
   - Keep `trustedOrigins` in `auth-config.ts` strict (`merki://` + explicit env origins, filtering empty strings).
2. **Session lookup & fallback (`/api/auth/validate-session`):**
   - Always check `expiresAt > NOW()` and ensure soft-deleted users (`deletedAt IS NOT NULL`) cannot authenticate.
   - Handle invalid/malformed JSON bodies safely (`try/catch` around `c.req.json()` returning `400`, never unhandled `500`).
   - Normalize empty `application/json` POST bodies to `{}` before forwarding to `auth.handler(req)` (prevents `better-call` JSON parse crashes on anonymous sign-in/sign-out).
3. **Anonymous plugin (`anonymous({ onLinkAccount })`):**
   - Server-to-server calls to Go (`/api/v1/auth/internal/migrate-user-data`) must send the expected internal authentication header (check `InternalAuthMiddleware` in Go — never send a mismatched token type).
   - Propagate or surface migration failures clearly instead of silently swallowing them when data loss could occur.
4. **Password Reset & Expo OAuth Proxy:**
   - Keep rate limiting tight on `/request-password-reset`.
   - Validate `authorizationURL` in `/api/auth/expo-authorization-proxy` against allowed OAuth hosts/schemes to prevent open redirects or XSS in static proxy HTML.
   - Escape or avoid interpolating raw query params into HTML responses.
5. **Account Deletion:**
   - Delete verification tokens for the user's email and rely on `ON DELETE CASCADE` for sessions/accounts. Keep the endpoint idempotent and authenticated with `INTERNAL_API_KEY`.
   - Invalidate cached sessions in Redis on the Go side so revoked tokens do not remain valid until TTL expiry.

## Client Rules (`mobile/` & `web/`)

- **Mobile (`@better-auth/expo`):** Auth sign-in ALWAYS requires internet (no offline guest fallback). Cache the session in `expo-secure-store` afterward, and pass `Authorization: Bearer <token>` + `X-User-ID` to the Go backend.
- **Web (`better-auth`):** Use `credentials: 'include'` with cookie sessions; verify `role === 'admin'` both on the backend (`AdminRoleMiddleware`) and in the frontend route guard (`AuthProvider`).
