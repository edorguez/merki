# Spec: Phase 4 — Web App Hardening, GSAP/Performance Polish, Vitest + RTL & CI

- **Date:** 2026-12-12
- **Status:** Implemented
- **Stack:** Web (`web/`, `.github/workflows/web-ci.yml`)
- **Out of Scope:** Go backend (`cmd/`, `internal/`, `pkg/`), `auth-server/`, `mobile/` (must NOT be modified in Phase 4)

---

## 1. Approved Business Rules & Decisions (Gate 1)

1. **Currency Invariant (`P0`):** `formatAmount(amountBsCents)` in `web/src/utils/format.ts` MUST divide `BIGINT` cents by `100` before `es-VE` formatting (`15000` → `Bs. 150,00`, `1` → `Bs. 0,01`, `0` → `Bs. 0,00`).
2. **Mid-session `401`/`403` handling (Q1):** When an admin API call returns `401` or `403`, immediately sign out (`logout()`) and redirect to `/login` with a Spanish session-expired message (`"Tu sesión expiró o no tienes permisos. Inicia sesión nuevamente."`).
3. **`ContactPage.tsx` WhatsApp card (Q2):** Keep as-is for now.
4. **`ScrollIndicator` (Q3):** Make it an interactive `<a href="#caracteristicas">` anchor link.
5. **MUI `text.secondary` contrast (Q4):** Align `web/src/styles/mui-theme.ts` `text.secondary` from `#848281` to `#6f6e6c` (matching `--color-ash` for WCAG AA contrast).
6. **Testing strictness & P2 scope (Q5):**
   - Enable `"strict": true` in `web/tsconfig.app.json` and `web/tsconfig.node.json`.
   - Add Vitest + `@testing-library/react` + `@testing-library/user-event` + `@testing-library/jest-dom` + `jsdom` + `@vitest/coverage-v8` with `80%` coverage thresholds on tested core modules and run in `.github/workflows/web-ci.yml` (Node 22).
   - Include all P2 cleanup items (P2-1 through P2-7).

---

## 2. Healthy Modules (No Logic Changes Needed)

- `web/src/hooks/auth/useAuth.ts`, `web/src/lib/auth-client.ts`, `web/src/main.tsx`, `web/vite.config.ts`, `web/index.html`
- `web/src/components/admin/payments/PaymentStatusBadge.tsx`, `web/src/components/shared/ErrorBoundary.tsx`
- `web/src/constants/admin/paymentStatus.ts`, `web/src/constants/admin/content.ts`, `web/src/constants/auth/content.ts`, `web/src/types/payment.ts`
- `web/src/hooks/home/useReducedMotion.ts`, `web/src/components/home/DownloadButtons.tsx` (unit tests only)
- `web/src/components/home/{CtaSection,Footer,SocialProofSection}.{tsx,module.scss}`
- `web/src/components/legal/LegalPage.{tsx,module.scss}`, `web/src/components/privacy/PrivacyPage.tsx`, `web/src/components/terms/TermsPage.tsx`
- `web/src/components/contact/ContactPage.tsx` (per Q2)

---

## 3. Atomic Slice Plan

### Slice 1 — Currency Formatter, Typed `api.ts` & `usePayments` Race Fixes
- `web/src/utils/format.ts`: fix `formatAmount(amountBsCents)` to divide by `100` before `toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })`; move shared `formatDate` and `monthsLabel` into `format.ts`.
- `web/src/lib/api.ts`: introduce typed `ApiError` carrying HTTP `status` (with Spanish fallback `'Error del servidor'`), support `signal?: AbortSignal`, register an auth-unauthorized handler (`setUnauthorizedHandler`) invoked on `401`/`403` to trigger sign-out + redirect, and clean up unused exports (`apiPost`/`apiDelete`) if zero callers.
- `web/src/services/paymentService.ts`: pass `signal?: AbortSignal` through `getAllPayments`, `updatePaymentStatus`, `getRejectionReasons`; remove unused `getPaymentStatuses`.
- `web/src/hooks/usePayments.ts`: add `AbortController` + monotonic request-ID guard to discard stale out-of-order responses (ignoring `AbortError`), and explicitly clear `loading: false` when `!token || !userId` so `<SkeletonRows />` never sticks indefinitely.

### Slice 2 — Auth Flow, `LoginPage` & Admin Payment Modals
- `web/src/hooks/auth/AuthContext.ts` & `AuthProvider.tsx`:
  - Route `/auth/me` through `apiGet` (single API seam); add `AbortController` cleanup and `Boolean(token)` guard in `useEffect`.
  - Validate `/auth/me` inside `login()` (wrapped in `try/catch`) so `userId` is always the Go backend UUID (preventing duplicate `GET /payments` fetch on login).
  - Wrap `logout()` in `try/finally` so `setAuth(UNAUTHENTICATED_STATE)` always executes; type `logout: () => Promise<void>`.
  - Wire `setUnauthorizedHandler` so mid-session `401`/`403` signs out and sets a session-expired flag/redirect to `/login`.
- `web/src/components/admin/AdminLayout.tsx`, `Sidebar.tsx`, `HeaderBar.tsx`, `web/src/App.tsx`:
  - Use `useLocation()` in `AdminLayout` instead of `window.location.pathname`.
  - `await onLogout()` in `Sidebar` before navigating.
  - Spanish `aria-label="Abrir menú"` in `HeaderBar`.
  - Add `/admin/*` fallback `<Route path="*" element={<Navigate to="/admin/payments" replace />} />` in `App.tsx`.
- `web/src/components/auth/LoginPage.tsx`:
  - Wrap `login()` in `try/catch/finally` with Spanish fallback `'Error al iniciar sesión'`.
  - Redirect authenticated admins away from `/login`; honor validated relative `location.state?.from`; display session-expired notice when redirected after `401`/`403`.
  - Add accessible `aria-label` on email & password inputs.
- `web/src/components/admin/payments/{PaymentsPage,PaymentDetailModal,ApproveConfirmModal,RejectReasonModal}.tsx`:
  - Conditionally render / key `RejectReasonModal` from `PaymentsPage` (`key={selectedPayment.id}`) so form state resets cleanly on every open.
  - Track `submitting` state in `PaymentsPage` and pass to `ApproveConfirmModal` & `RejectReasonModal` (disable buttons + block backdrop/close during mutations).
  - Guard `handleRejectClick` with loading state + mounted/active modal check (or cache reasons cleanly) so stale fetches never open `RejectReasonModal` with `selectedPayment === null`.
  - Reuse shared `formatDate`, `monthsLabel`, and `paymentModalContent.toastApproved` / `toastRejected`.
  - Add `aria-label="Cerrar"` on close `IconButton`s in all three modals.

### Slice 3 — Landing Page Performance, GSAP Cleanup, A11y & Dead Assets
- `web/src/components/home/HomePage.tsx` & `FeaturesSection.module.scss`:
  - Scope `gsap.context(..., containerRef)` to root ref, use `gsap.matchMedia()` for desktop-only showcase animations, avoid re-hiding `.gsap-reveal` elements already in/above viewport, remove `transform` from `.card` CSS transition.
  - Fix desktop mouse-tilt `rAF` loop: use `IntersectionObserver` to run only while visible, stop `rAF` when idle (`|tx - x| < 0.01 && |ty - y| < 0.01`), clamp tilt angles, clear `phone.style.transform = ''` on cleanup, skip when `reducedMotion`.
  - Call `usePageMeta('Merki - Calcula tu carrito en segundos', ...)` so navigating back to `/` restores title/meta.
- `web/src/components/home/Counter.tsx`:
  - Respect `useReducedMotion()` (render target immediately), store & cancel `rafId` on unmount, use effect-local `started` flag (StrictMode-safe), add `aria-label={`${target}${suffix}`}` with `aria-hidden` display span.
- `web/src/hooks/home/useScrollProgress.ts`, `ProgressBar.tsx`, `ProgressBar.module.scss`:
  - Animate GPU-composited `transform: scaleX(${progress})` instead of `style.width`; add `aria-hidden="true"` and clean `useRef<HTMLDivElement>(null)`.
- `web/src/hooks/usePageMeta.ts`:
  - Fix `upsertMeta(attrKey: 'name' | 'property', attrValue: string, content: string)` so created `<meta>` elements set both identifying attribute and `content`.
- `web/src/components/home/TopNavBar.tsx` & `ScrollIndicator.tsx`:
  - Add `inert={!menuOpen || undefined}` on collapsed `.mobileMenu`, `aria-controls="mobile-nav-menu"`, and `Escape` key dismissal.
  - Convert `ScrollIndicator` to interactive `<a href="#caracteristicas">`.
- `web/src/styles/mui-theme.ts`, `web/src/index.css`, `web/src/components/home/ProductShowcase.module.scss`, `web/src/constants/home/content.ts`, `web/src/components/shared/MaterialIcon.tsx`:
  - Align `mui-theme.ts` `text.secondary` to `#6f6e6c`.
  - Add `animation-delay: 0s !important` in `prefers-reduced-motion` block (`index.css`), scope `will-change: transform` to `@media (min-width: 1024px)` (`ProductShowcase.module.scss`), fix `"productio"` → `"producto"` (`content.ts`).
  - Delete unused `web/src/assets/undefined.webp`, `web/public/icons.svg`, `web/src/components/home/Counter.module.scss`, unused CSS classes (`.badge`, `.subtitle`, `.dark-section`, `.glass-panel`), unused content fields (`badgeIcon`, `chips`, `tagline`), and unused icons (`notifications`, `shopping_cart`).

### Slice 4 — Strict TypeScript, Vitest + RTL Test Suite & `web-ci.yml`
- Enable `"strict": true` in `web/tsconfig.app.json` and `web/tsconfig.node.json` (and exclude `**/*.test.ts(x)` / `src/test/**` from production build tsconfig if needed so `tsc -b` stays clean).
- Install `vitest@^4.1.0`, `@vitest/coverage-v8@^4.1.0`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom`, `jsdom` in `web/package.json`.
- Add `web/vitest.config.ts` (`jsdom`, `src/test/setup.ts`, `v8` coverage with `80%` thresholds on core utilities/services/hooks/admin components) and `test` / `test:coverage` / `test:watch` scripts.
- Write deterministic Vitest + RTL tests:
  - `src/utils/format.test.ts` (0, 1 cent, 15000 cents, large amounts, `formatDate`, `monthsLabel`)
  - `src/lib/api.test.ts` (`ApiError`, `AbortSignal`, `401`/`403` unauthorized callback)
  - `src/services/paymentService.test.ts`
  - `src/hooks/usePayments.test.ts` (race cancellation, missing creds clears loading, pagination/sort reset)
  - `src/hooks/auth/AuthProvider.test.tsx` (admin/staff allowed, non-admin rejected, `/auth/me` error, abort safety, `logout` resilience)
  - `src/components/auth/LoginPage.test.tsx` (accessible labels, error recovery, redirect `from`, already-authenticated redirect, session-expired notice)
  - `src/components/admin/payments/RejectReasonModal.test.tsx` (state reset across reopen, validation, submitting lock)
  - `src/components/admin/payments/ApproveConfirmModal.test.tsx` & `PaymentsPage.test.tsx` (100× cents display fix, double-submit guard, reject flow)
  - `src/hooks/usePageMeta.test.ts`, `src/hooks/home/useReducedMotion.test.ts`, `src/hooks/home/useScrollProgress.test.ts`
  - `src/components/home/Counter.test.tsx` (rAF cancel, reduced motion), `src/components/home/DownloadButtons.test.tsx` (iOS/iPadOS/Android/desktop)
- Update `.github/workflows/web-ci.yml`: Node `22`, `npm run lint`, `npm run test:coverage`, `npm run build`.
