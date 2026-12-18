---
name: merki-ui-design
description: >-
  Merki UI, design tokens, typography, GSAP 3.15 animations (web), MUI 9 + SCSS Modules (web),
  and React Native StyleSheet (`createStyleSheet.ts` + `theme.ts`) + Reanimated 4 (mobile) guidelines.
  Use before creating, modifying, or reviewing any UI component, screen, style, or animation in web/ or mobile/.
---

# Merki UI Design & Motion Guidelines

Canonical design specification: [DESIGN.md](../../../DESIGN.md). Always check `DESIGN.md` for full component specs before introducing new visual patterns.

## Shared Brand & Visual Tokens (Non-Negotiable)

- **Light theme only.** Never add dark mode or call `useColorScheme()`.
- **Palette:**
  - Primary brand green: `#339933` (pressed/dark `#287a28`, container `#e5f2e5`, text on container `#1d5c1d`).
  - Secondary warm accent: `#F4A261` (pressed `#E08B3F`, container `#FBE8D6`, text `#A3521B`) — use **sparingly** for highlights/accents.
  - Warm neutral surfaces: canvas `#fbfaf9`, card `#f8f7f4`, stone surface `#f2f0ed`, lowest container `#ffffff`.
  - Ink / text: primary `#474645`, charcoal headings `#343433`, secondary `#848281`, error `#ff2b3a`, success `#00ca48`, warning `#ffbb26`.
- **Typography:** (Custom fonts are bundled on `web/`; `mobile/` currently uses system fonts, with `DESIGN.md` as the target spec.)
  - Display / headings: **Fraunces Bold**
  - UI / body / controls: **Inter**
  - Brand logo: **Poppins Bold**
- **Language:** User-facing copy, labels, empty states, and validation messages are in **Spanish**.

---

## Web App (`web/` — React 19 + Vite + MUI 9 + SCSS Modules + GSAP 3.15)

### Styling & Components
- **Do NOT use Tailwind classes** — `web/` uses MUI 9 (`src/styles/mui-theme.ts`), CSS custom properties (`var(--color-*)`, `var(--radius-*)`), and SCSS Modules (`*.module.scss`).
- Keep admin UI components aligned with `mui-theme.ts` overrides (rounded pill buttons, `Fraunces` dialog titles, `Inter` table cells, warm hover states).
- Reuse shared components (`components/shared/ErrorBoundary.tsx`, `MaterialIcon.tsx`) and formatters (`utils/format.ts`).

### GSAP 3.15 Animation Rules
- **Code-split GSAP on landing routes:** Keep `import('gsap')` and `import('gsap/ScrollTrigger')` dynamically imported after first paint (see `HomePage.tsx`) so animations stay out of the LCP critical path.
- **Never hide LCP text at `opacity: 0`:** Animate hero entrance with transforms (`y`) only so LCP paint timing and contrast stay healthy.
- **Scope & cleanup every GSAP effect:**
  - Wrap all `gsap.from` / `gsap.to` / `ScrollTrigger` registrations in `gsap.context(() => { ... }, containerRef)` and always call `ctx.revert()` in the `useEffect` cleanup (prevents React 19 StrictMode double-init and route-change leaks).
  - Guard async dynamic imports with an `alive` flag before creating `gsap.context()` or calling `ScrollTrigger.refresh()`.
- **Respect reduced motion:** Always check `useReducedMotion()` (`src/hooks/home/useReducedMotion.ts`) and skip/disable motion effects when `true`.
- **GPU-composited properties only:** Animate `transform` (`x`, `y`, `scale`, `rotation*`) and `opacity`. Avoid animating `top`, `left`, `width`, `height`, or `margin`.
- **Throttle/pause `requestAnimationFrame` loops:** Cancel `rAF` on unmount and avoid running infinite `rAF` loops when the target element is off-screen or idle.

---

## Mobile App (`mobile/` — Expo 55 + RN 0.83 + StyleSheet (`createStyleSheet.ts` + `theme.ts`) + Reanimated 4)

### Design Tokens & Layout
- Always import tokens from `mobile/styles/theme.ts` (`theme`, `useAppTheme()`) and use shared controls from `mobile/components/kit/ui/` with the field styles in `mobile/styles/inputs.ts`. Avoid hardcoded colors and spacing.
- Use `react-native-safe-area-context` for top/bottom insets and `expo-image` for remote/cached images.
- Reuse existing shared primitives (`components/shared/TopAppBar`, `BottomSheetModal`, `CurrencyAmountInput`, `CurrencyFields`, `AppToaster` / `lib/toast`, `Skeleton`, `EmptyCartsState`, `FadeIn`).

### Motion & Performance
- Keep animations in `mobile/hooks/animations.ts` or Reanimated 4 shared values/worklets running on the UI thread.
- Keep `FlatList` / `SectionList` render items memoized with stable keys and avoid inline object/function allocations in hot list rows.
- Never gate core features behind `isPremium` UI locks — the only current premium benefit is **ad-free** (hide `AdBanner` and skip interstitial ads when `isPremium === true`).
