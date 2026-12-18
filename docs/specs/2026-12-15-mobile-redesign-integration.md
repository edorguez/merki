# Mobile redesign · ExpoKit integration progress

Branch: `feat/integration-expokit` (based on `main` at `81f9914`)
Source reference branch: `feat/mobile-expokit` (single commit `673bca5`)

The mobile redesign is **in progress**. ExpoKit changes are being brought over
selectively from `feat/mobile-expokit`, screen by screen, with existing cart,
auth, offline sync, ads, and premium behavior preserved. Do not merge the source
branch wholesale. Review this document and the current branch before continuing.

## Current state

All changes below are integrated, tested and intentionally light-only.

### 1. ExpoKit installation and configuration

- Added `mobile/components.json` (registry manifest + file hashes).
- Added `mobile/lib/kit.tsx` (kit runtime, tokens, `KitProvider`/`useKit`).
- Added all 28 copied primitives under `mobile/components/kit/ui/`.
- Added dependencies in `mobile/package.json` / `package-lock.json`: `expo-blur`,
  `expo-haptics`, `lucide-react-native`, `react-refresh`.
- Added `@/*` path alias in `mobile/tsconfig.json`.
- Updated `mobile/jest.config.js` (`lucide-react-native` and `@/*` mappings) and
  `mobile/jest.setup.ts` (Reanimated, Gesture Handler, worklets mocks) so kit
  components load in Jest.
- Added `web-build/` to `mobile/.eslintignore`.
- Added `opencode.json` registering the ExpoKit MCP server
  (`npx -y @expokit/cli@latest mcp`).
- `mobile/app.json` intentionally remains `userInterfaceStyle: "light"`.

### 2. Kit provider / shared controls

- Added `mobile/components/shared/MerkiKitProvider.tsx`: light-only Merki kit
  palette, accent `#339933`, primary button foreground white, radius 16, and
  Spanish kit labels. Root `mobile/app/_layout.tsx` wraps the app in it.
- `mobile/components/Button.tsx` now wraps ExpoKit `Button` / `StatefulButton`
  while keeping the existing props API used across the app.
- `mobile/components/shared/Icon.tsx` is the Lucide wrapper copied from the
  source branch.
- Password recovery and account deletion now use shared ExpoKit fields.
- `mobile/components/shared/AnimatedAmount.tsx` and `BrandLogo.tsx` were added
  from the source branch; `BrandLogo` was adapted to be light-only (no
  `useAppearance`).

### 3. Local `BottomNav` customizations

`mobile/components/kit/ui/bottom-nav.tsx` was copied from the kit and then
customized locally (its hash in `components.json` is therefore stale — do not
overwrite it blindly):

- Compact floating dimensions: row height `50`, padding `4`, icon `22`, label
  `10`, active lift `-6`, outer bottom margin `10` (capsule height 58pt).
- Floating action button circle: `40pt` with a `20pt` icon.
- No-active mode: passing `value=""` hides the active indicator, shows idle
  labels for all non-action items (`forceLabels`), and exposes them with
  `accessibilityRole="button"` instead of `tab`.
- Existing tab-bar behavior (active indicator/label, long press emits) is
  unchanged when a real active route key is passed.

### 4. Floating tab navbar

- Added `mobile/components/shared/TabsNavigation.tsx`: ExpoKit `BottomNav`
  `variant="floating"` for **Inicio / Historial / Perfil**, transparent absolute
  overlay (`pointerEvents="box-none"`), side padding 16, max width 432, light-only
  `KitProvider` colors.
- Preserves tab behavior: `tabPress` with `canPreventDefault`, navigate only when
  unfocused and not prevented, `tabLongPress`, accessibility labels/selected
  state. Session loading/redirect logic in `mobile/app/(tabs)/_layout.tsx` is
  unchanged.
- Regression test: `mobile/components/__tests__/TabsNavigation.test.tsx`.

### 5. Cart actions navbar

- Added `mobile/components/cart/CartActionsNav.tsx`: same floating capsule design
  as the tabs bar with **Agregar**, center **Completar Carrito** action
  (primary green `#339933` circle, white `shopping-cart` icon), and **Escanear**.
- Replaced the old opaque `buttonBarContainer` in `mobile/app/(cart)/[id].tsx`;
  removed obsolete button-bar styles from `mobile/styles/cartDetailStyles.ts`.
- Add/complete/scan callbacks, sheets, checkout and offline/sync logic untouched.
- Regression test: `mobile/components/__tests__/CartActionsNav.test.tsx`.

### 6. Profile redesign

Brought from `feat/mobile-expokit` and adapted to this branch:

- `mobile/app/(tabs)/profile.tsx`
- `mobile/styles/profileStyles.ts`
- `mobile/components/profile/{AnonymousPromptCard,Avatar,DeleteAccountModal,PremiumActiveCard,PremiumCard,SettingItem}.tsx`

Included behavior/design:

- `BrandLogo` header, kit `Avatar` with name/ring, kit `Card`/`Badge` premium and
  guest cards, kit `ListGroup`/`ListItem` settings rows (`Cerrar Sesión`,
  `Eliminar cuenta`), kit `Dialog` delete-account confirmation with exact
  `"eliminar"` phrase, and animated premium days via `AnimatedAmount`.
- Double-submit guards `loggingOut` and `checking` from the source branch.
- **Modo oscuro option is present but hidden** (`SHOW_APPEARANCE_SETTING = false`
  in `profile.tsx`) with a no-op `Switch`. Dark-mode store/theme/root changes
  were not brought; app stays light-only. Enable once dark mode is implemented.
- **AdBanner is preserved and visible**:
  `<AdBanner screen="profile" style={{ marginVertical: theme.spacing.md }} />`
  remains rendered after the settings group; its internal premium/readiness
  gating is unchanged.
- The [shared navigation update](2026-12-18-mobile-navigation.md) moves the floating
  tab bar into normal layout. All three tabs share the logo header and reserve
  the actual bar height automatically.
- Regression test: `mobile/components/__tests__/ProfileSettings.test.tsx`
  (6 tests: guest sign-up, offline delete/logout guards, exact phrase, premium
  pending/plans routing, iOS premium hidden).

### 7. Cart product cards and status header (merged on `main`)

- `mobile/components/cart/CartProductCard.tsx` is a separate ExpoKit Card for
  each product. It has a 44pt grocery emoji tile, compact dual-currency prices,
  and a small ExpoKit cart Stepper. Emojis follow a fixed 12-item sequence by
  current list position and repeat from the beginning.
- The options menu and the Stepper's trailing plus button share a horizontal
  center. The controls sit 4pt higher in the card. Product edit/remove actions
  stay available from the menu.
- At quantity one, the Stepper shows a trash icon. Completing that tap deletes
  the product through the existing offline-aware cart service. Cancelled scroll
  gestures do not change quantity. The cart prevents duplicate removal and
  checkout while removal is pending.
- `SupermarketHeader` uses the ExpoKit soft Badge. Active carts use the accent
  tone and “Carrito activo”. Completed carts use success tone and “Carrito
  completado”. The product count remains beside the badge.
- `CartActionSheet` is shared by product options and checkout confirmation. Both
  use the ExpoKit list variant and include a final “Cancelar” row. The former
  `mobile/components/shared/ActionSheetModal.tsx` wrapper was removed.
- Regression coverage lives in `mobile/components/__tests__/CartProductCard.test.tsx`,
  `CartProductRemoval.test.tsx`, and `SupermarketHeader.test.tsx`.

### 8. Login & sign-up redesign (merged on `main`)

- `mobile/app/(onboarding)/login.tsx` and `register.tsx` redesigned with compact
  ExpoKit fields, `mobile/components/onboarding/AuthPassword.tsx`, updated
  `mobile/styles/inputs.ts`, and `mobile/components/__tests__/AuthForms.test.tsx`.

### 9. Shared ExpoKit `BottomSheetModal` & `ProductForm` (merged on `main`)

- Replaced the legacy custom Reanimated `mobile/components/shared/BottomSheetModal.tsx`
  with a reusable wrapper around ExpoKit's `BottomSheet`
  (`@/components/kit/ui/bottom-sheet`).
- Defaults to full screen (`snapPoints={['100%']}`) with `useSafeAreaInsets()`,
  `scrollable`, and `avoidKeyboard`, while allowing callers to pass custom
  `snapPoints`, `initialSnap`, `footer`, `headerRight`, `dismissible`, and
  `showClose` when reused.
- Redesigned `mobile/components/cart/ProductForm.tsx` with ExpoKit
  `FloatingInput` (`floatingInputProps`), `Stepper` (`variant="filled"`,
  `size="sm"`, leading `numbers` / `Hash` icon in `Icon.tsx`),
  `SegmentedControl` (`variant="outline"`, accent `#339933`), a single numeric
  `mobile/components/shared/CurrencyAmountInput.tsx` (digits-only `0,00`
  formatting, `48pt` height and `14px` regular typography matching
  Login/Register), and a live `mobile/components/cart/PriceConversionCard.tsx`
  (converted `AnimatedAmount`, BCV `Badge`, and multi-unit total preview when
  `quantity > 1`).
- Added `mobile/components/cart/ProductFormSheet.tsx` combining
  `BottomSheetModal` + `ProductForm` + a pinned primary `Button` in the sheet
  footer for **Agregar Producto** and **Editar Producto** in
  `mobile/app/(cart)/[id].tsx`.
- Removed obsolete `mobile/styles/productFormStyles.ts` and unused legacy handle
  size tokens (`handleWidth`, `handleHeight`) from `mobile/styles/theme.ts`.
- Regression coverage lives in `mobile/components/__tests__/BottomSheetModal.test.tsx`
  and `mobile/components/__tests__/ProductForm.test.tsx`.

### 10. Home Create Cart, Latest Carts & History Cart Cards (merged on `main`)

- Extracted `mobile/components/shared/CurrencyFields.tsx` combining ExpoKit
  `SegmentedControl`, `CurrencyAmountInput`, and `PriceConversionCard` (`rateBadge`
  centered) and shared it between `ProductForm` (`kind="price"`) and
  `CreateCartSection` (`kind="budget"`).
- Migrated `mobile/components/home/CreateCartSection.tsx` to ExpoKit `Card`,
  searchable sheet `Select` (with `hideOnSearch` + `renderSearchAction` to add a
  custom supermarket directly from search), `FloatingInput`, `Switch`, and
  `CurrencyFields`. Removed legacy `BudgetFields.tsx`, `SupermarketCarousel.tsx`,
  and `SupermarketSelector.tsx`.
- Migrated `mobile/components/home/LatestCartsSection.tsx` to ExpoKit `Carousel`
  (`height="auto"`, `pagination="expanding"`, `effect="flat"`), `Button`, and
  `HistoryCard` (`variant="recent"`). Removed legacy `CartCard.tsx`,
  `HorizontalScrollWithIndicators.tsx`, and `SectionHeader.tsx`.
- Unified `mobile/components/history/HistoryCard.tsx` (`variant="recent" | "history"`)
  using ExpoKit `Card` (`fillHeight`), `Badge` (active `#339933` / completed
  `completedBlue`), and `Progress` (budget usage & exceeded states). Removed
  `AmountCard.tsx` and `StatusBadge.tsx`.
- Added `mobile/hooks/useCartHistory.ts` for shared, account-safe focus-triggered
  cart loading across Home and History; updated `mobile/app/(tabs)/history.tsx`,
  `mobile/components/history/HeroSection.tsx`, and
  `mobile/components/shared/EmptyCartsState.tsx` (loading skeleton, offline/error
  retry, and empty CTA states; `AdBanner` preserved).
- Local ExpoKit primitive customizations (do not overwrite blindly):
  - `mobile/components/kit/ui/card.tsx`: added `fillHeight` prop.
  - `mobile/components/kit/ui/carousel.tsx`: added `height="auto"` support.
  - `mobile/components/kit/ui/select.tsx`: added `hideOnSearch` option flag and
    `renderSearchAction` callback.
- Regression coverage lives in
  `mobile/components/__tests__/BudgetSummaryAndHistoryCard.test.tsx`,
  `mobile/components/__tests__/CartHistoryScreens.test.tsx`,
  `mobile/components/__tests__/CreateCartSection.test.tsx`, and
  `mobile/components/__tests__/historyFixture.ts`.

### 11. Unified ExpoKit Card System, Home/Budget Cards & Slide-to-Confirm Checkout (merged on `main`)

- Standardized ExpoKit `Card` (`mobile/components/kit/ui/card.tsx`) and
  `ListGroup` (`mobile/components/kit/ui/list-item.tsx`) to one surface across
  the app: `16px` continuous radius, `1px` border (`#f2f0ed`), white default
  background, soft shadow (`0 0 10px rgba(0,0,0,0.08)`), `padding=16`, `gap=12`,
  and `CardTitle` (`16px / 600`, `cardForeground: #282624`).
- Unified all app cards onto ExpoKit `Card` `variant="default"` (removing
  `createCardStyles.base` radius overrides and transparent `variant="outline"`
  surfaces on `CartProductCard`, `AnonymousPromptCard`, `PremiumActiveCard`;
  migrated `HeroSection`, `PlansScreen`, and `PagoMovilScreen` cards).
- Migrated `mobile/components/home/BCVRateCard.tsx` to ExpoKit `Card` (preserving
  the 4pt green left accent border), pulsing dot `Badge`, `AnimatedAmount`
  (`NumberTicker`), and a 2-column `parchmentCard` USD/EUR rate tray.
- Migrated `mobile/components/home/TipCard.tsx` to ExpoKit `Card` (preserving the
  `sunburstYellow` fill, `blurCircle`, and white icon tile), shared Lucide
  `Icon`, and tap-to-cycle tips wired in `mobile/app/(tabs)/index.tsx`.
- Migrated `mobile/components/cart/BudgetSummary.tsx` to a compact ExpoKit
  `Card` + `Progress` + `AnimatedAmount` layout with a right-aligned USD column
  across limit, inline total, remaining (`Disponible`), and exceeded rows.
- Installed ExpoKit `SlideToConfirm`
  (`mobile/components/kit/ui/slide-to-confirm.tsx`, Spanish labels in
  `MerkiKitProvider.tsx`) and added `mobile/components/cart/CompleteCartSheet.tsx`
  (content-sized `BottomSheetModal` + mini checkout summary + `SlideToConfirm` +
  Cancelar button) replacing the `CartActionSheet` checkout confirmation in
  `mobile/app/(cart)/[id].tsx`.
- Regression coverage added/updated in
  `mobile/components/__tests__/HomeCards.test.tsx`,
  `mobile/components/__tests__/CompleteCartSheet.test.tsx`,
  `mobile/components/__tests__/BudgetSummaryAndHistoryCard.test.tsx`, and
  `mobile/components/__tests__/CartProductRemoval.test.tsx`.

### 12. Onboarding Tour & Login Choice Redesign (merged on `main`, PR #13)

- Redesigned `mobile/app/(onboarding)/step-1.tsx`–`step-4.tsx` and
  `mobile/app/(onboarding)/login-choice.tsx` around modular, light-only ExpoKit
  components under `mobile/components/onboarding/`:
  - `OnboardingChrome.tsx`, `StepHeader.tsx` (ExpoKit `Progress`
    `variant="steps"` + back `KitButton` on steps 2–4), and `NextButton.tsx`
    (keyed per route).
  - `OnboardingStep.tsx`, `IllustratedHero.tsx` (normalized mascot silhouette
    sizing across all 4 PNGs, compact backdrop mode on `login-choice`, responsive
    `useHeroLayout`), `Sparkle.tsx`, and `StepCopy.tsx` (inline and stacked
    heading variants).
  - `AccountActions.tsx` (primary/outline `Button` with compact label & icon
    hiding on narrow/large-text screens; `StatefulButton` for guest login,
    falling back to `KitButton` when Reduce Motion is enabled) and
    `LegalLinks.tsx`.
- Added `enabled?: boolean` to `useFloat` in `mobile/hooks/animations.ts` so
  off-screen steps pause floating animations via `useIsFocused()`, and disabled
  tour transitions (`animation: 'none'`) in `mobile/app/(onboarding)/_layout.tsx`
  when Reduce Motion is active.
- The tour uses the shared display and body roles from `mobile/styles/typography.ts`.
- Removed unused legacy files left over from the redesign:
  `mobile/components/shared/ProgressBar.tsx` (trimmed `ProgressBar` tests and
  renamed `ToastAndProgressBar.test.tsx` → `Toast.test.tsx`),
  `mobile/components/shared/PressableScale.tsx`,
  `mobile/components/cart/ProductCard.tsx`, `mobile/styles/cards.ts`,
  `mobile/styles/buttons.ts`, and unused `usePressSpring` / `useSway` hooks in
  `mobile/hooks/animations.ts`.
- Regression coverage added in
  `mobile/components/onboarding/__tests__/OnboardingChrome.test.tsx`,
  `OnboardingStep.test.tsx`, and `LoginChoice.test.tsx`.

### 13. Standardized ExpoKit Toast System (merged on `main`)

- Standardized all app toast notifications onto ExpoKit `Toast`
  (`mobile/components/kit/ui/toast.tsx`) with `variant="rich"` (solid tone-filled
  card surface with auto-contrasted text/icon and draining timer) and `position="top"` + `safeArea` so
  toasts never collide with the floating bottom nav bars, sheets, footer CTAs,
  or the keyboard.
- Mapped `success`, `warning`, and `danger` tone tokens in
  `mobile/components/shared/MerkiKitProvider.tsx`.
- Added `mobile/components/shared/AppToaster.tsx` (single root `<Toaster />`
  mounted once in `mobile/app/_layout.tsx`) and `mobile/lib/toast.ts`
  (`showToast.success`, `error`, `warning`, `info`, `fromError`, `unexpected`,
  `dismiss` with tone+title deduplication).
- Locally customized `mobile/components/kit/ui/toast.tsx` (do not overwrite
  blindly): replaced the nested `<GestureHandlerRootView>` host with a
  `pointerEvents="box-none"` `<View>` and returned `null` when no toasts are
  active so the root overlay never intercepts screen touches.
- Added `mobile/hooks/useUnexpectedErrorToast.ts` (mounted in
  `mobile/app/_layout.tsx`) to surface a generic Spanish error toast via
  `ErrorUtils` for uncaught, non-fatal JS errors while handing off to the
  previous handler.
- Migrated all 10 screens (`(cart)/[id]`, `(cart)/scan` — upgrading BCV fallback
  alerts to `showToast.warning`, `(onboarding)/login`, `register`,
  `login-choice`, `forgot-password`, `reset-password`, `(premium)/pago-movil`,
  `(tabs)/index`, and `(tabs)/profile`) and deleted the legacy
  `mobile/components/shared/Toast.tsx`.
- Added `mobile/components/__tests__/toastTestUtils.tsx` (`ToastTestProvider`),
  updated `mobile/jest.setup.ts` (animation completion callbacks & store cleanup
  between tests), updated affected screen tests, and replaced
  `mobile/components/__tests__/Toast.test.tsx` with full coverage of
  `AppToaster`, `showToast`, and `useUnexpectedErrorToast`.

### 14. Scanner and product entry

- `ScannerControls` groups capture and camera switching outside the measured
  frame. Both controls are disabled during recognition. Keep the preview,
  middle row and frame measurements together. Android fits the photo and iOS
  fills the preview. Both use a centered fallback before layout is ready.
- `ProductScanResultModal` shows the crop, read-only product details and a
  quantity adjustment. `NoRecognitionPrompt` and manual entry share one
  `BottomSheetModal` so the transition never stacks native modals.
- `ProductNameField`, `QuantityField` and `CurrencyFields` are shared with
  `ProductForm`. The scanner uses `CartEntryActions` for adaptive footers.
  The cart form retains its 9,999 maximum. Scanner quantities start at one
  and have no new cap.
- `ScanScreen.test.tsx` covers both crop mappings, permissions, fallback,
  flipping, busy states, quantity reset, manual conversion and duplicate taps.

### 15. Pago Móvil and payment review

- The payment screen separates the plan and recipient summary from the
  payer’s form. ExpoKit `Select` handles the ID prefix and searchable bank
  (with accent-insensitive search in `select.tsx`). Keep bank codes as strings
  and submit the original unaccented uppercase code and name.
- Use `FloatingInput` for ID and reference, `CurrencyAmountInput` for the
  amount in Bs, `DatePicker` for the local payment date, and ExpoKit `Dialog`
  for >5% amount difference confirmation. Dismissing the calendar without
  choosing a day leaves an empty field empty. Keep leading zeros in
  references. Compare integer cents so only differences greater than 5%
  require confirmation.
- The pending screen also opens from the profile. Its `ProgressSteps` marks
  review as active. Only the server can activate premium.
- Removed the old `PickerField` and `AmountInput`, the platform date picker
  branches, their unused dependencies and the legacy quantity styles.
- `PagoMovil.test.tsx`, `PagoMovilUnconfigured.test.tsx` and
  `PaymentPending.test.tsx` cover the controls, payload, confirmation
  boundary, error recovery, missing configuration and navigation.

### 16. Premium plan selection

- `plans.tsx` starts with the monthly plan. Each `PlanOptionCard` shows
  the total in USD. The quarterly and annual cards also show the monthly
  equivalent and savings against monthly billing. The footer follows the
  selection and preserves the existing Pago Móvil route parameters.
- The profile and plan screen share `PremiumBenefits`. Only ad removal is
  active today. Purchase remains unavailable on iOS.
- If the BCV rate changes during amount confirmation, the user must review
  the updated quote before submitting. Keep the entered fields intact.
- The plan picker no longer needs the animated price counter. The shared
  select and payment form use the same accent removal for searches and
  bank payloads. Keep the original bank code and uppercase name on the wire.

### 17. Compact typography and loading states

- Screen styles and local ExpoKit controls share seven system-font roles. See the mobile typography table in `DESIGN.md`. Preserve these adaptations when updating kit sources.
- The custom skeleton and legacy input were removed. Home, History, cart details and the payment summary use the installed ExpoKit skeleton. Cached data stays visible during refresh.

### 18. Shared refresh and session loading

- Home and History share a native pull gesture through `AppRefreshControl` and `usePullToRefresh`. The native indicator uses Merki green. Home waits for both the rate and recent carts.
- Root and tab session checks share `AppLoadingScreen`, which combines the horizontal logo with ExpoKit’s ring spinner. Keep the native splash asset and the sign-in button’s progress state.

## Verification

Run before extending:

```bash
cd mobile
npm run type-check
npm run lint
npm test -- --runInBand
```

Last verified state: type-check passes, lint reports only the pre-existing
`expo-env.d.ts` prettier warning, **39 test suites / 229 tests pass**, and
Android, iOS and web (CI Metro) bundles export successfully. Web export
warns about the existing missing favicon. Verify camera alignment and sheet
gestures on devices before release. The native arm64 iOS simulator build
remains blocked by the MLImage framework’s device-only arm64 slice.

## Rules and decisions for future sessions

- Every change must be verified with targeted tests plus `type-check`, `lint`, and
  the full Jest suite. Do not break existing functionality while restyling.
- **Light theme only**: `AGENTS.md` forbids `useColorScheme()` / dark mode for now;
  keep `MerkiKitProvider` and nav providers pinned to `scheme="light"`.
- Bring changes from `feat/mobile-expokit` selectively by file/hunk. Preserve
  existing callbacks, navigation, auth/session, offline SQLite/queue, sync,
  payments, ads and premium rules.
- Keep the AdBanner mounted on profile; do not hide it behind redesign changes.
- Don't blindly overwrite locally customized kit files (`bottom-nav.tsx`,
  `card.tsx`, `list-item.tsx`, `carousel.tsx`, `select.tsx`, `toast.tsx`, `spinner.tsx`, and any
  source-branch component adaptions). `components.json` hashes may be stale.
- For new ExpoKit controls use the ExpoKit MCP registry; imports use `@/`.

## Remaining work from `feat/mobile-expokit` (not yet integrated)

Still on commit `673bca5` on `feat/mobile-expokit`; evaluate and bring selectively:

- **Home:** `mobile/app/(tabs)/index.tsx` (Create Cart and Latest Carts sections
  are migrated on `feat/expokit-create-cart`; evaluate remaining
  BCV card / layout polish).
- **Shopping/cart:** Review `mobile/app/(cart)/{_layout,[id],checkout-success}.tsx`
  against `feat/mobile-expokit`. Product card,
  header badge, action sheet, and `ProductForm`/`BottomSheetModal` are already
  merged on `main`; `BudgetSummary` is migrated on `feat/expokit-create-cart`.
- **History:** Migrated on `feat/expokit-create-cart` (`history.tsx`,
  `HeroSection`, `HistoryCard`, `EmptyCartsState`, `useCartHistory`).
- **Premium/payment:** The existing `mobile/app/(premium)/_layout.tsx` still enforces the platform and network checks.
- **Theme/dark mode:** `styles/theme.ts` `useAppearance`/dark palette/`kitOptions`,
  `app/_layout.tsx` appearance, `app.json` automatic appearance,
  `KitProvider` labels already partly reproduced in `MerkiKitProvider`.
- **Other branch tests:** `KitFields`, `KitOverlays`, `KitProvider`,
  `AuthForms`, `Onboarding`, `HistoryPrivacy`,
  `Checkout`, `ProductForm`, `RecentCarts`, etc.
- **Docs:** branch `AGENTS.md`/`DESIGN.md`/`docs/specs/2026-12-15-mobile-expokit.md`
  changes (not brought; current `AGENTS.md` light-only rule wins).
- **Not yet reviewed:** branch `app/(tabs)/profile.tsx` original included dark-mode
  switch and `profileStyles` etc. — already integrated/adjusted here minus dark mode.
