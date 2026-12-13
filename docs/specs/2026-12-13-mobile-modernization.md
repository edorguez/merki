# Spec: Phase 5 — Mobile App Modernization (`mobile/`)

- **Date:** 2026-12-13
- **Branch:** `audit/mobile-modernization`
- **Stack:** `mobile/` (Expo 55, React Native 0.83, Expo Router, SQLite, Zustand, Better Auth Expo, Reanimated 4, Unity LevelPlay) + `.github/workflows/mobile-ci.yml` + `AGENTS.md`
- **Status:** Implemented

## Locked Business Rules (Human Gate 1)

1. **Offline logout & pending sync:** Block logout when offline with a Spanish internet-required message (matching account deletion). When online, attempt to flush pending `sync_queue` operations before wiping local SQLite, `sync_queue`, `useCartStore` AsyncStorage, `PREV_IDENTITY_KEY`, and preloaded interstitial ads.
2. **Dead-letter failed sync ops:** Never auto-delete `'failed'` rows in `syncAll()`. Retain permanently failed operations in `'failed'` dead-letter state and allow manual retry.
3. **Guest data migration:** Merge local guest carts into the target account on both new registration (`register.tsx`) and sign-in to an existing account (`login.tsx`). Preserve `PREV_IDENTITY_KEY` on migration failure so retries succeed.
4. **OCR `EUR` / `EURO` labels:** Keep mapping `EUR`/`EURO` labels to `'USD'` (intentional for Venezuelan retail shelf tags).
5. **History screen for no-budget carts:** Show spent totals (`Total Bs` / `Total USD`) for all carts unless `hideAmounts` is enabled, even when `hasBudget` is `false`.
6. **Pago Móvil (`pago-movil.tsx`):**
   - Load destination Pago Móvil details from `EXPO_PUBLIC_PAGO_MOVIL_PHONE`, `EXPO_PUBLIC_PAGO_MOVIL_ID`, and `EXPO_PUBLIC_PAGO_MOVIL_BANK` (no dummy placeholder literals).
   - Validate `bcvRate.usdRate > 0`, `usdValue > 0`, `amountBs > 0`, disable non-idempotent POST retries, add `isSubmitting` lock, and prompt confirmation if entered `amountBs` deviates >5% from expected `bsValue`.
7. **Canonical USD locale:** `es-VE` (`$ 1.234,56`) consistently across the mobile app.
8. **LevelPlay SDK init for Premium Android users:** Gate `ensureAdsInitialized()` on `useIsPremium()` returning `{ isResolved: true, isPremium: false }` so verified Premium users never initialize LevelPlay.
9. **Typography:** Keep system fonts on mobile (no custom font bundling in Phase 5).
10. **Unused native deps:** Remove `react-native-unistyles`, `react-native-nitro-modules`, `styles/unistylesConfigured.ts`, its unused import in `app/_layout.tsx`, and the Unistyles/Nitro ProGuard keep rules in `app.json`.
11. **Rapid toast behavior:** Immediately replace the currently visible toast and reset its animation/timer.
12. **Client-wins sync:** Pending local mutations in `sync_queue` always take precedence over server responses in `getCartDetail()` and `getCarts()`.

## Atomic Slice Plan

### Slice 1 — Auth Session, Logout Isolation & Guest Migration
- `mobile/services/api.ts`: Read `__Secure-better-auth.session_token` and `better-auth.session_token` (or any `*.session_token` key); clear cached session token on HTTP `401`; support opting out of retries on non-idempotent POST requests.
- `mobile/store/authStore.ts`: Block logout when offline; flush pending ops (best-effort) when online, then wipe local SQLite, `sync_queue`, `useCartStore` + AsyncStorage, `PREV_IDENTITY_KEY`, and `disposeInterstitial()`. Track `/auth/me` vs offline fallback in `ensureProfileLoaded()` (do not set `internalUserId` to Better Auth ID on fallback), retry on reconnect/foreground, and expose `refreshProfile()`.
- `mobile/hooks/useGuestDataMigration.ts` & `mobile/services/migrationService.ts`: Preserve `PREV_IDENTITY_KEY` when `migrateGuestData()` returns `{ success: false }`; wrap SQLite `user_id` rewrites + `sync_queue` updates in `database.withTransactionAsync(...)`; verify `syncAll()` result and reconcile `useCartStore`.
- `mobile/app/(tabs)/profile.tsx`: Use `useIsPremium()` and `useNetwork()`; guard `user?.userId` before `getPaymentsByUser` and surface errors instead of bypassing the pending-payment check; handle offline logout error gracefully.
- `mobile/app/(onboarding)/{login-choice,login,register,reset-password}.tsx`: Check `signIn.anonymous()` `result?.error` and `waitForSessionToken()` with `finally` reset; clear session token cache and await token in `login.tsx` / `register.tsx`; remove `maxLength={20}` truncation (use consistent `128`); clean up redirect timeout in `reset-password.tsx`.

### Slice 2 — Offline-First SQLite, Sync Queue & Cart Reconciliation
- `mobile/lib/local/database.ts`: Remove per-call `SELECT 1` overhead; fix concurrent reconnect race with handle-identity guard; wrap migrations in `withTransactionAsync`.
- `mobile/lib/local/syncQueue.ts`: Atomic SQL `retry_count = retry_count + 1` in `markFailed()`; expose `hasPendingOp()` covering `'pending'` & `'syncing'`; retain `'failed'` dead-letter rows; support retry helper.
- `mobile/lib/local/cleanup.ts`: Cancel and await any in-flight sync (`syncService.cancelAndWaitForSync()`) before wiping/closing SQLite.
- `mobile/lib/local/repositories/{cartRepository,supermarketRepository}.ts`: Transactional `replaceId()`, `markSynced()`, and `delete()`; persist `totalEstimatedBs`, `totalEstimatedUsd`, `createdAt`, `updatedAt` in `cartRepository.upsert()`; scope `supermarketRepository.getAll(userId)` to `user_id IS NULL OR user_id = ?`; fix `supermarketRepository.replaceId()` to `UPDATE`/merge instead of deleting.
- `mobile/services/syncService.ts`: Guard `syncAll()` with `isNetworkReachable()` + authenticated session; never increment `retry_count` on network/offline/5xx/401 errors; remove `clearFailed()` from `syncAll()`; call `clearCompleted()`; wrap `JSON.parse` per-item to quarantine poison pills; add `needsResync` flag + in-flight promise sharing + cancellation generation token; reconcile `serverVersion.supermarketId` and call `cartRepository.markSynced()`.
- `mobile/services/{cartService,historyService}.ts` & `mobile/components/home/CreateCartSection.tsx`: Make `createCart()` non-blocking (`enqueue` + `flushInBackground`), refresh supermarkets asynchronously; guard `getCartDetail()` and `getCarts()` with `syncQueue.hasPendingOp()` so pending local edits are never overwritten; return `{ carts, isOffline }` from `getCarts()`.
- `mobile/app/(cart)/[id].tsx` & `mobile/store/cartStore.ts`: Maintain stable `localId` mapping so `CartDetailScreen` stays valid after `local_ -> UUID` sync reconciliation; replace single `syncDebounceRef` with a per-product debounce map that flushes on unmount/checkout and resolves live IDs.

### Slice 3 — Money Math, OCR Parser, BCV Store & Pago Móvil
- `mobile/utils/priceUtils.ts`: Guard `== null` and `Number.isFinite(...)`; fix binary float rounding (`Math.round(Number((amount * 100).toFixed(6)))`).
- `mobile/utils/{currency,formatters,validation}.ts`: Consolidate formatting/conversion into canonical `es-VE` helpers with `minimumFractionDigits: 2, maximumFractionDigits: 2` and `exchangeRate > 0` guards; remove `setExchangeRate` clobbering, hardcoded `55` fallback, and dead/broken amount helpers in `validation.ts`.
- `mobile/store/cartStore.ts`, `mobile/components/cart/{ProductForm,ManualEntryModal,BudgetSummary,ProductCard}.tsx`, `mobile/components/home/CreateCartSection.tsx`: Round derived currency prices to cents; recompute `totalBs`/`totalUsd` from `products` in integer cents (zero float drift / no `"-0,00"`); fix `BudgetSummary` reciprocal over-budget USD calculation; use canonical `es-VE` formatting everywhere.
- `mobile/app/(tabs)/history.tsx` & `mobile/components/history/HistoryCard.tsx`: Pass `totalEstimatedBs`/`totalEstimatedUsd` to `HistoryCard`; show spent totals for no-budget carts unless `hideAmounts` is true.
- `mobile/utils/priceText.ts`, `mobile/lib/{ocrParser,ocr}.ts`, `mobile/app/(cart)/scan.tsx`: Fix price regex boundaries (`(?<!\d)...(?!\d)`), strip thousand separators in lenient parser, keep `EUR` -> `'USD'`, fix `hasPricePatternOnly` regex and `globalAvgHeight` NaN guard, remove double `preprocessImage` in `scan.tsx`, fix `rate <= 0` check.
- `mobile/store/bcvStore.ts`: Track `lastFetched` in state and refresh on calendar day change or after offline failure; add `else` branch for `!response.success`; validate `usdRate > 0` and use `fromCents()`.
- `mobile/app/(premium)/pago-movil.tsx`, `mobile/services/paymentService.ts`, `mobile/app/(premium)/plans.tsx`: Use `EXPO_PUBLIC_PAGO_MOVIL_*` env vars, `isSubmitting` lock, `bcvRate.usdRate > 0`, `selectedDate` for `paidAt`, >5% amount deviation confirmation, `retry: false` on `POST /payments`, normalize `PaymentResponse` monetary fields or type clearly, and use `es-VE` formatting in `plans.tsx`.

### Slice 4 — Ads Watchdog, UI Performance, Reanimated & Design Tokens
- `mobile/lib/levelplay.ts`, `mobile/lib/interstitialManager.ts`, `mobile/components/ads/bannerCoordinator.ts`: Fix 10s watchdog calling `finish(false)` and clearing timeout; export `__resetForTests()` helpers.
- `mobile/app/_layout.tsx`: Gate `ensureAdsInitialized()` on `useIsPremium()` (`isResolved && !isPremium`); guard startup/reconnect `syncAll()` behind authenticated session + reachable network; remove unused `unistylesConfigured` import.
- `mobile/styles/createStyleSheet.ts` & screen style hoists: `WeakMap`-cache `RNStyleSheet.create(styleFunction(theme))`; hoist static `StyleSheet.create` calls.
- `mobile/hooks/animations.ts`: Single shared `AccessibilityInfo` store via `useSyncExternalStore`; throttle/isolate `useCountUp` (animate from previous value, memoized leaf or throttled ticks).
- `mobile/app/(cart)/[id].tsx` & `mobile/app/(tabs)/history.tsx`: Virtualize product & history lists with `FlatList` and capped stagger.
- `mobile/components/shared/{BottomSheetModal,ActionSheetModal,HorizontalScrollWithIndicators,ProgressBar,Toast}.tsx` & `mobile/app/(onboarding)/step-3.tsx`: Reset shared values on `!isVisible` + `useWindowDimensions()`; fix scroll arrow worklet; fix `ProgressBar` track & reduced-motion; fix `Toast` immediate replace + `animation.stop()` + `{ finished }` check; fix `step-3.tsx` `sweepContainer` height (`bottom: 0`).
- Design tokens, `expo-image`, copy & hygiene: Replace hardcoded hexes with `theme.colors.*`; switch `resizeMode` → `contentFit` on `expo-image` and migrate `Avatar.tsx`; translate `"Cart not found"` & `"404 - Not Found"` to Spanish; gate debug `console.log` behind `if (__DEV__)`; remove `react-native-unistyles`, `react-native-nitro-modules`, `styles/unistylesConfigured.ts`, and Unistyles/Nitro ProGuard rules in `app.json`.

### Slice 5 — Jest + `jest-expo` + RNTL Test Suite & `mobile-ci.yml`
- Install `jest`, `jest-expo`, `@testing-library/react-native`, `@types/jest` (aligned with Expo 55 / RN 0.83 / React 19).
- Add `mobile/jest.config.js`, `mobile/jest.setup.ts`, `"test": "jest"` and `"test:coverage": "jest --coverage"` scripts.
- Write focused unit & component tests covering: `api.ts` (`__Secure-` cookie + 401 cache clear), `authStore.ts` / `useIsPremium` / `useGuestDataMigration` / `migrationService`, `syncQueue` / `syncService` / `cartStore` / `cleanup`, `priceUtils` / `currency` / `priceText` / `ocrParser` / `bcvStore` / `BudgetSummary` / `HistoryCard`, `levelplay` watchdog, and `Toast` / `ProgressBar`.
- Update `.github/workflows/mobile-ci.yml` (Node 22, `permissions: { contents: read }`, `npm test`) and sync `AGENTS.md`.
