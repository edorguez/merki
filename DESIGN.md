# Family — Style Reference
> Pixar storyboard on cream paper — playful illustrated characters inhabit a warm off-white world where fintech feels like an adventure game.

**Theme** — Light on web. Mobile supports Claro (default) and Oscuro.

Family lands like a children's book dropped into a fintech dashboard — warm off-white canvas (#fbfaf9) littered with expressive flat-illustrated characters in vivid primary colors (electric orange, grass green, sky blue, bright yellow) while the typography stays grounded and authoritative. Fraunces Bold at 68px with tight -0.031em tracking carries the hero weight, while Inter handles everything else with progressively tighter letter-spacing as sizes increase. Cards use an inset warm-stone border (a single 1px shadow at #f2f0ed) instead of drop shadows, keeping surfaces flat and tactile. The only dark surface is the 'Get Started' pill button in near-black #121212 against the warm cream background — a single moment of contrast in an otherwise light, airy layout. The illustration vocabulary — wobbly blob creatures with stick legs and expressive faces — is the real identity system, not the color palette alone.

## Brand — Merki

- **Primary / brand color:** `#339933` (green) — the app's main color, used for primary buttons, active/selected states, and accent links/text.
- **Secondary / accent color:** `#F4A261` (warm sand) — secondary actions, selected/active states, link accents, and icon highlights. Used sparingly; never as the dominant surface color.
- **Display font:** `Fraunces Bold` — used for hero and section display headlines only.
- **Logo font:** `Poppins Bold` — used for the Merki logo wordmark.

> **Note:** In the mobile app (`mobile/styles/theme.ts`) the `secondary` token previously mapped to Ember Orange (`#ff3e00`). It now maps to `#F4A261`. Ember Orange remains a distinct token reserved for urgency/status moments (see Color Usage Audit below).

## Tokens — Colors

| Name | Value | Token | Role |
|------|-------|-------|------|
| Primary Green | `#339933` | `--color-primary` | Primary brand color — buttons, active/selected states, links |
| Secondary Sand | `#F4A261` | `--color-secondary` | Secondary actions (buttons, cart-complete FAB), selected/active chips, icon highlights |
| Secondary Pressed | `#E08B3F` | `--color-secondary-pressed` | Pressed/hover state of secondary fills |
| On Secondary | `#2A1C0E` | `--color-on-secondary` | Text/icons on secondary fills (dark warm brown, ≥4.5:1 on `#F4A261`) |
| Secondary Container | `#FBE8D6` | `--color-secondary-container` | Soft 10% tint — selected chip backgrounds, secondary-tinted surfaces |
| On Secondary Container | `#7C3E12` | `--color-on-secondary-container` | Text/icons on secondary container (≥4.5:1 on `#FBE8D6`) |
| Secondary Text | `#A3521B` | `--color-secondary-text` | Link/accent text tone (AA-safe on cream and white; pure `#F4A261` is too low-contrast for text) |
| Warm Canvas | `#fbfaf9` | `--color-warm-canvas` | Page background, nav background, light button fill |
| Stone Surface | `#f2f0ed` | `--color-stone-surface` | Card inset border color, secondary button background, subtle dividers |
| Parchment Card | `#f8f7f4` | `--color-parchment-card` | Feature card backgrounds (display-p3 0.984 0.980 0.976 approximation) |
| Graphite | `#474645` | `--color-graphite` | Body text, nav links, card body copy — the dominant text color across the entire page |
| Charcoal Primary | `#343433` | `--color-charcoal-primary` | Nav text, headings at smaller sizes, links — mapped to --color-primary and --color-text |
| Midnight | `#121212` | `--color-midnight` | Primary CTA button background, high-contrast heading text |
| Obsidian | `#000000` | `--color-obsidian` | Dark card background (phone mockup cards), icon fills |
| Ash | `#848281` | `--color-ash` | Muted body text, secondary nav labels |
| Fog | `#c6c6c6` | `--color-fog` | Footer text, inactive borders, dividers |
| Smoke | `#a7a7a7` | `--color-smoke` | Disabled states, placeholder text, tertiary labels |
| Pepper | `#282624` | `--color-pepper` | Dark nav overlay text, deep secondary labels |
| Ember Orange | `#ff3e00` | `--color-ember-orange` | Reserved for urgency/status and illustration accents — live scan indicator, scan "Volver" after error, login method icons, step/feature icons, warning text. No longer the general warm link accent (that role moved to Secondary Sand). |
| Meadow Green | `#00ca48` | `--color-meadow-green` | Secondary brand accent — success indicators, illustration fills, receive/confirmation states |
| Sky Blue | `#0090ff` | `--color-sky-blue` | Tertiary brand accent — links in body, illustration fills, Ethereum-related UI elements |
| Sunburst Yellow | `#ffbb26` | `--color-sunburst-yellow` | Quaternary brand accent — coin illustrations, star motifs, card highlights |
| Deep Amber | `#d48f00` | `--color-deep-amber` | Yellow shadow/stroke in illustrations, icon outlines on yellow elements |
| Ocean Blue | `#0086fc` | `--color-ocean-blue` | Link color in body copy, stroke on blue illustration elements |
| Ice Blue | `#64c6ff` | `--color-ice-blue` | Illustration fill — lighter blue tones on characters and graphics |
| Spearmint | `#00c978` | `--color-spearmint` | Illustration stroke and fill variant for green characters |
| Flamingo | `#ff58ae` | `--color-flamingo` | Illustration accent — pink character fills, occasional badge backgrounds |
| Violet Pop | `#9f4fff` | `--color-violet-pop` | Illustration accent — purple character/NFT badge backgrounds |
| Coral Red | `#ff2b3a` | `--color-coral-red` | Error state background, destructive action indicator |
| Valid Green | `#00c454` | `--color-valid-green` | Success/valid input state — mapped to --background-valid |

## Color Usage Audit

Live audit of which tokens are actually rendered in the mobile app (`mobile/`). The web landing (`web/src`) uses only the neutral canvas/stone/parchment scale plus Ember Orange, Deep Amber, Sunburst Yellow, Flamingo, Violet Pop, Coral Red, and Midnight — it does **not** use Primary Green.

### In use (mobile)

| Token | Where |
|-------|-------|
| `primary` / `primaryPressed` / `primaryText` / `onPrimary` | Main CTA buttons, focus states, quantity increment, currency toggle active, budget swap icon, primary links |
| `secondary` / `secondaryPressed` / `onSecondary` | Secondary button variant, cart-complete FAB, selected supermarket chip (border/icon), tab-bar active pill, product-form icon |
| `secondaryContainer` / `onSecondaryContainer` | Selected supermarket chip background + label |
| `secondaryText` | Text-link accents (login / register / forgot-password links) |
| `emberOrange` | Urgency/status + illustration only: scan live pulse + "Volver", login method icons + spinner, onboarding step icons, history hero icon, BCV status indicator/error. Plus sparse ghost-CTA text (`Button` `ghost` variant, e.g., "Entrar como Invitado") — keep ≤1 per screen |
| `meadowGreen` / `success` / `successPressed` | Success semantics — checkout success, verified badges, premium active, receipt icon, complete state |
| `skyBlue` / `iceBlue` | Anonymous prompt card, onboarding feature accent, login method icon |
| `sunburstYellow` / `deepAmber` / `pepper` | Premium/promo cards, tips, payment-pending |
| `coralRed` / `error` / `errorContainer` | Errors, destructive actions, budget warnings |
| `warning` | Pending status badge |
| `graphite` / `charcoalPrimary` / `text` / `textSecondary` / `onSurface*` / `ash` / `outline` | Text, labels, icons |
| `background` / `surfaceContainer*` / `stoneSurface` / `parchmentCard` / `white` / `obsidian` | Surfaces, cards, inputs, borders |
| `midnight` | High-emphasis text, action sheet options |
| `smoke` | Muted/tertiary text (BCV card) |

### Not in use (mobile)

The following tokens are defined in `mobile/styles/theme.ts` (and mirrored in the brand tokens below) but are **not referenced anywhere** in mobile app code. Keep them only if planned for future illustration work; otherwise remove.

| Token | Value | Notes |
|-------|-------|-------|
| `validGreen` | `#00c454` | Duplicate of `success`/`meadowGreen` family — unused |
| `flamingo` | `#ff58ae` | Illustration-only accent — unused in mobile |
| `violetPop` | `#9f4fff` | Illustration-only accent — unused in mobile |
| `spearmint` | `#00c978` | Illustration-only accent — unused in mobile |
| `oceanBlue` | `#0086fc` | Illustration-only accent — unused in mobile |
| `fog` | `#c6c6c6` | Shadow value only — unused as a color token |
| `primaryContainer` / `onPrimaryContainer` | `#e5f2e5` / `#1d5c1d` | Light-green container pair — **became unused** when the secondary button variant moved to `secondary` and the selected supermarket chip moved to `secondaryContainer` |

### Harmony validation (primary + secondary)

- `#339933` (green, ~120°) and `#F4A261` (warm sand, ~28°) sit ~90° apart on the hue wheel — a complementary-adjacent nature pairing (leaves + sunset). **This is a good match; keep both.**
- **Contrast rule:** white text on `#F4A261` fails AA (2.1:1), and `#F4A261` as body/link text on the cream canvas also fails AA (2.1:1). Always pair secondary fills with dark `onSecondary` (`#2A1C0E`, 7.7:1) and use the darker `secondaryText` (`#A3521B`, ≥5.1:1) for link/accent text.
- Ember Orange (`#ff3e00`) and Secondary Sand are both orange-family. To keep the palette tight, **never render both as equal accents on one screen** — Ember is urgency/status only.

## Tokens — Typography

### Fraunces Bold — Hero and section display headlines only. The 68px/700 weight with -0.031em tracking is the signature move — a friendly optical-size serif that reads warmer than Inter but less precious than a display serif. Used sparingly: 2-3 instances per page maximum. · `--font-display`
- **Weights:** 700 (Bold)
- **Sizes:** 44px, 68px
- **Line height:** 1.09–1.10
- **Letter spacing:** -2.11px at 68px, -0.88px at 44px
- **Role:** Hero and section display headlines only. The 68px/700 weight with -0.031em tracking is the signature move — a friendly optical-size serif that reads warmer than Inter but less precious than a display serif. Used sparingly: 2-3 instances per page maximum.

### Inter — All UI text: nav (14px/500), body copy (15-17px/400), card labels (13px/500), buttons (14-15px/500-600), captions (12px/400). Letter-spacing tightens with size — large Inter (44px) gets -0.026em to match the display font's density. · `--font-inter`
- **Substitute:** System UI stack or IBM Plex Sans
- **Weights:** 400, 500, 600
- **Sizes:** 12px, 13px, 14px, 15px, 16px, 17px, 19px, 23px, 44px
- **Line height:** 1.00–1.58
- **Letter spacing:** -1.14px at 44px, -0.44px at 23px, -0.25px at 19px, -0.22px at 17px, -0.16px at 16px, -0.20px at 15px, -0.18px at 14px, -0.17px at 13px, -0.12px at 12px
- **OpenType features:** `normal`
- **Role:** All UI text: nav (14px/500), body copy (15-17px/400), card labels (13px/500), buttons (14-15px/500-600), captions (12px/400). Letter-spacing tightens with size — large Inter (44px) gets -0.026em to match the display font's density.

### Poppins Bold — Logo wordmark only. · `--font-poppins`
- **Weights:** 700 (Bold)
- **Role:** The Merki logo/wordmark font.

### Type Scale

| Role | Size | Line Height | Letter Spacing | Token |
|------|------|-------------|----------------|-------|
| caption | 12px | 1.58 | -0.14px | `--text-caption` |
| body | 15px | 1.47 | -0.2px | `--text-body` |
| heading-sm | 19px | 1.38 | -0.25px | `--text-heading-sm` |
| heading | 23px | 1.2 | -0.44px | `--text-heading` |
| heading-lg | 44px | 1.09 | -1.14px | `--text-heading-lg` |
| display | 68px | 1.09 | -2.11px | `--text-display` |

## Tokens — Spacing & Shapes

**Base unit:** 4px

**Density:** comfortable

### Spacing Scale

| Name | Value | Token |
|------|-------|-------|
| 4 | 4px | `--spacing-4` |
| 8 | 8px | `--spacing-8` |
| 12 | 12px | `--spacing-12` |
| 16 | 16px | `--spacing-16` |
| 20 | 20px | `--spacing-20` |
| 24 | 24px | `--spacing-24` |
| 28 | 28px | `--spacing-28` |
| 32 | 32px | `--spacing-32` |
| 36 | 36px | `--spacing-36` |
| 48 | 48px | `--spacing-48` |
| 60 | 60px | `--spacing-60` |
| 76 | 76px | `--spacing-76` |
| 80 | 80px | `--spacing-80` |
| 92 | 92px | `--spacing-92` |
| 96 | 96px | `--spacing-96` |
| 104 | 104px | `--spacing-104` |

### Border Radius

| Element | Value |
|---------|-------|
| tags | 6px |
| cards | 10px |
| icons | 40px |
| inputs | 10px |
| buttons | 32px |
| cardsLarge | 24px |
| buttonsPill | 32px |
| illustrations | 72px |

### Shadows

| Name | Value | Token |
|------|-------|-------|
| subtle | `color(display-p3 0.94902 0.941176 0.929412) 0px 0px 0px 1...` | `--shadow-subtle` |
| subtle-2 | `color(display-p3 0.94902 0.941176 0.929412) 0px 0px 0px 0...` | `--shadow-subtle-2` |
| subtle-3 | `rgba(0, 0, 0, 0.04) 0px 0px 0px 1px` | `--shadow-subtle-3` |
| lg | `rgba(0, 0, 0, 0.15) 0px 0px 24px 0px` | `--shadow-lg` |
| sm | `rgba(0, 0, 0, 0.04) 0px 1px 6px 0px, rgba(0, 0, 0, 0.05) ...` | `--shadow-sm` |
| soft (mobile) | `0 0 10px rgba(0, 0, 0, 0.08)` | `--shadow-soft` |
| medium (mobile) | `0 0 10px rgba(0, 0, 0, 0.4)` | `--shadow-medium` |
| strong (mobile) | `0 0 10px black` | `--shadow-strong` |

Mobile shadow tokens (`--shadow-soft`, `--shadow-medium`, `--shadow-strong`) are the unified elevation system for the mobile app: `soft` is used on cards, inputs, and quantity controls; `medium` on pill CTA buttons (the shared `Button`) and selected/active chips (e.g., supermarket selection); `strong` is reserved for highest-emphasis states.

### Layout

- **Page max-width:** 1200px
- **Section gap:** 120-180px
- **Card padding:** 32px
- **Element gap:** 8-12px

## Components

### Primary CTA Button (Pill Dark)
**Role:** Main conversion action — 'Get Started', 'Download on iOS'

Background #121212, text #ffffff, border-radius 32px, padding 0px 14px. Inter 14px weight 500-600. The near-black pill floats against #fbfaf9 canvas as the site's only dark punch. Hover state likely lightens to #343433 via 0.2s ease transition. **Mobile:** the primary action maps to the shared `Button` (`primary` green fill) carrying `--shadow-medium`; press feedback spring-scales up to 1.03 (no opacity change) and corners use `borderCurve: 'continuous'`.

### Secondary CTA Button (Pill Light)
**Role:** Alternative actions — 'Log In', 'Watch the Video'

Background #f6f4ef (warm cream), text #121212, border-radius 32px, padding 0px 14px. Inter 14px weight 500. Creates a paired hierarchy with the dark pill without competing — same shape, inverted warmth. **Mobile equivalent:** the shared `Button` component's `secondary` variant uses `secondary` (#F4A261) fill with `onSecondary` (#2A1C0E) text — the warm-sand alternative action against the green primary button.

### Ghost Text Link Button
**Role:** Inline navigation links — 'Watch the demo', section CTAs

Background transparent, text color #ff3e00 (Ember Orange), border-radius 0px, padding 4px 0px. No border. Inter 14-15px weight 500. The underline-less orange text link is the signature inline action — orange on cream reads as warm urgency without a button shell. **Mobile:** inline text links (onboarding auth screens) use the AA-safe `secondaryText` (#A3521B) instead of raw #F4A261, which is too low-contrast on cream. A full-width ghost CTA (shared `Button` variant `ghost`) may use ember text as a sparse alternative action (e.g., login "Entrar como Invitado"); keep it to ≤1 per screen.

### Outlined Navigation Button
**Role:** Tertiary actions in nav or contextual contexts

Background transparent, text #474645 (Graphite), border 1px solid #474645, border-radius 12px, padding 12px 32px 12px 12px. Inter 14px weight 500. Used for modal-adjacent actions that need definition without weight.

### Feature Card (White)
**Role:** Primary content cards — feature descriptions, testimonials

Background white (display-p3 1 1 1), border via inset box-shadow: color(display-p3 0.949 0.941 0.929) 0px 0px 0px 1px inset (warm stone border, ~#f2f0ed), border-radius 10px, padding 32px all sides. The inset shadow technique keeps borders off-layout-flow — cards look hand-placed on the canvas. **Mobile equivalent:** cards use a 1px stone-surface CSS border (`borderColor: stoneSurface`) plus the `--shadow-soft` drop shadow instead of the inset technique.

### Feature Card (Warm Cream)
**Role:** Secondary content panels — screenshot containers, demo previews

Background #f8f7f4 (display-p3 0.984 0.980 0.976), no box-shadow, border-radius 12px, padding 0px 22.8px 14px 22.8px. Slightly sunken into the page — the warm tint against #fbfaf9 creates a 1-level depth shift without any shadow.

### Dark Phone Mockup Card
**Role:** Product screenshot showcase — wallet UI demonstrations

Background #000000, border-radius 24px (top) 0px 0px 24px (bottom), box-shadow rgba(0,0,0,0.15) 0px 0px 24px 0px, padding 4px 0px 4px 4px. The only true drop shadow on the page — reserved for the product hero moment, making the dark phone pop off the cream background.

### Testimonial Card
**Role:** Social proof — Twitter/X quotes in 'Friends of Family' section

Background white, border via inset stone shadow (same as Feature Card White), border-radius 10px, padding 32px. Contains avatar (circular, ~40px), handle in Inter 13px #848281, body in Inter 15px #474645, X logo icon in top-right. Horizontally scrolling or grid-arranged.

### Illustration Character
**Role:** Decorative brand mascots — blob creatures, emoji animals scattered in hero

Flat illustrated characters using brand palette: Ember Orange, Meadow Green, Sky Blue, Sunburst Yellow, Flamingo. Contained in 72px radius rounded containers or free-floating. No shadow, no border. Characters have expressive faces (dot eyes, smile curves) and stick limbs. Sized 60-120px, clustered around headline.

### Navigation Bar
**Role:** Sticky top navigation

Background #fbfaf9 (canvas), height ~64px, box-shadow rgba(0,0,0,0.04) 0px 0px 0px 1px (barely-there outline). Logo left, nav links center in Inter 14px #343433 weight 500, 'Log In' ghost pill and 'Get Started' dark pill right. Dropdown chevrons on Developers/Resources.

### Section Heading
**Role:** Page section titles

Fraunces Bold 700 at 68px with -2.11px letter-spacing and line-height 1.09 for hero. Inter 600 at 44px with -1.14px letter-spacing for sub-section heads. Color #343433 or #121212. Always left-aligned or centered — no right-aligned headlines.

### Colored Action Badge
**Role:** Transaction type labels inside wallet UI mockups — Send, Receive, Purchase

Circular icon badge: background in brand color (Meadow Green for Receive, Flamingo for Purchase), icon in white, border-radius 40px, ~40px diameter. Acts as the only iconographic navigation within the dark phone card context.

## Mobile Surfaces & Interaction

### Mobile appearance

Use `useAppTheme()` for colors. Pass that theme to cached style factories and use the root `MerkiKitProvider` for ExpoKit controls. Static imports are suitable for shared dimensions and typography. Keep foreground and background pairs together, including pressed, selected and error states.

| Role | Claro | Oscuro |
| --- | --- | --- |
| Canvas | `#FBFAF9` | `#191816` |
| Card | `#FFFFFF` | `#272522` |
| Field | `#F8F7F4` | `#302E2B` |
| Text | `#474645` | `#F6F3EF` |
| Secondary text | `#848281` | `#C4BFB8` |
| Green text | `#287A28` | `#8EDD89` |

For new screens, prefer semantic roles such as `textSecondary`, `alertText`, `primaryText` and `surfaceContainerLowest`. Let ExpoKit inherit `focus` for selected labels and field accents. Use `primary` with `onPrimary` for solid actions. Define new color pairs in both palettes before using them in a component.

Use `BrandLogo` for horizontal logos in headers, loading states and payment screens. It selects transparent artwork with black lettering in Claro and white lettering in Oscuro. Keep the canvas visible behind the logo. Use the green illustration backdrop for the onboarding mascot. Preserve the camera overlay’s own contrast independently of the page. The native splash uses the vertical logo on `#E5F2E5` in both modes.

### Mobile typography

Use the platform system font. Choose a role from `theme.typography` and spread the whole style before adding color or alignment. ExpoKit controls import the same roles directly from `mobile/styles/typography.ts`. Keep text scaling enabled and let content wrap or stack on narrow screens. Icon and illustration sizes are independent of the text scale.

| Role | Use | Size / line height (pt) | Weight | Letter spacing |
| --- | --- | --- | --- | --- |
| `caption` | Metadata, timestamps, supporting hints | 12 / 16 | 400 | 0 |
| `label` | Labels, navigation, badges | 13 / 18 | 500 | 0 |
| `body` | Paragraphs, subtitles, field values, messages | 14 / 20 | 400 | 0 |
| `action` | Button labels, links, toast titles | 14 / 20 | 600 | 0 |
| `title` | Section, card, dialog and sheet titles | 16 / 22 | 600 | −0.2 |
| `screen` | Screen headings and navigation titles | 18 / 24 | 600 | −0.2 |
| `display` | Tour headlines and primary totals | 22 / 28 | 700 | −0.3 |

### Mobile loading states

Compose the local ExpoKit `Skeleton` in `mobile/components/shared/LoadingPlaceholders.tsx`. Match the shape of the pending content, expose a single Spanish loading announcement per region, and respect reduced motion. Keep cached values visible during a refresh. Once a request settles, show the data, empty state or error. Keep session checks and button progress separate from content loading.

Use `AppLoadingScreen` while resolving a session at launch or on entry to the tabs. Keep the horizontal Merki logo centered on the active canvas, with a small green ExpoKit ring and “Cargando…” below it. Expose one busy status to screen readers. Respect reduced motion. The OS splash retains the vertical logo. Login and other explicit submissions show progress in the initiating button.

### Pull to refresh

Use `AppRefreshControl` with `usePullToRefresh` in the scroll view or list. Keep the native pull gesture and one green platform indicator. On Android, forward the style and children that React Native supplies to the control. Identify the current account so a previous pull cannot clear a newer indicator. Only a manual pull starts the indicator. Focus updates and initial data loads keep their own feedback.

Home refreshes recent carts and the BCV rate in parallel and waits for both. History refreshes the complete list. Keep available data visible during the request. Never carry rows across accounts.

### Mobile navigation and safe areas

Use `mobile/components/shared/TopAppBar.tsx` above the scroll view or list. The themed canvas row starts below the system area and grows from 56 points. Equal 48-point side slots keep the middle centered. Pass `onBackPress` for an ExpoKit ghost arrow labeled “Volver”. Use `useBackOrReplace` with a local fallback when a screen can open without history.

- Tabs use `logo` for the 32-point horizontal Merki mark.
- Cart, scanner and Premium screens use `title`, including loading and permission states.
- The tour supplies progress as children and hides Back on step one. Account forms use Back alone and keep the heading in the form.

The root `SafeAreaView` protects all four edges of the navigation stack. Keep ordinary headers and footers inside it. Avoid adding the device inset again to their spacing. Overlays that cover the entire window, including modal sheets and the toast host, handle their own insets. Floating navigation stays in normal layout so its height and margin reserve space for the last list item.

### Shared controls

The mobile app (Expo/React Native) implements the same token system (`styles/theme.ts`) and maps those tokens into the local ExpoKit components through `MerkiKitProvider`. Use the existing shared field styles in `styles/inputs.ts`.

- **Fields** use ExpoKit `FloatingInput` with `useFloatingInputProps()` from `mobile/styles/inputs.ts` for the 48 pt product and payment fields. Use `ProductNameField` for product names, `CurrencyAmountInput` for a single amount and `CurrencyFields` for product prices with currency switching and a conversion preview. Keep labels and validation messages in Spanish.
- **Quantity** uses `components/shared/QuantityField.tsx` with a filled, small ExpoKit `Stepper`. The minimum is one. `ProductForm` sets its existing 9,999 limit. Scanner results and manual entry leave the maximum unset. Keep the cart list’s removal stepper separate.
- **Scanner** keeps the camera and measured overlay in the same coordinate system. The frame is 80% wide up to 380 pt and 180 pt tall. Keep the pulsing white corners clear. Place guidance above the frame and `ScannerControls` below it. The recovery prompt and manual form share one keyboard-aware sheet.
- **Premium plans** show all three prices together. Use `PremiumBenefits` on the profile and plan picker. Give each plan a selectable card with an accessible checked state. Show the total prominently and the monthly equivalent and savings for longer periods. Keep the selected price visible in the payment button and allow the cards to scroll on small screens.
- **Payment** separates recipient information from the payer’s details. Give the exact bolívar amount priority, with the plan price in USD and BCV rate alongside. Use ExpoKit `Select` for the identification prefix and searchable bank, and `DatePicker` with a Spanish calendar for the payment date. In `ProgressSteps`, “Revisión” remains active while approval is pending.
- **Actions** use the shared `Button` wrapper for ExpoKit `Button` and `StatefulButton`. Use `CartEntryActions` for the scanner footer. It stacks the buttons on narrow screens or at larger font scales. Disable repeated actions during capture and submission.
- **Cards**: white cards use a 1px `stoneSurface` CSS border plus `--shadow-soft` (instead of the web's inset-border technique); colorful/featured cards that clip decorative blobs (`overflow: hidden`) intentionally skip the outer shadow.
- **Carousels**: horizontally scrolling chips/cards bleed to the screen edge via a negative-margin ScrollView; the content container carries the padding so the final item scrolls fully into view. Use the searchable ExpoKit `Select` for supermarket selection.

## Do's and Don'ts

### Do
- Use #fbfaf9 as page background — never pure white (#ffffff) at canvas level; the warm cream cast is the foundation of the tactile feel.
- Apply the inset stone border (box-shadow: color(display-p3 0.949 0.941 0.929) 0px 0px 0px 1px inset) on all white cards instead of a CSS border property — keeps cards off-layout-flow. On mobile, white cards use a 1px stone-surface CSS border (`borderColor: stoneSurface`) plus `--shadow-soft` instead of the inset technique.
- Use border-radius 32px for all pill buttons (both #121212 dark and #f6f4ef light variants) — the pill shape is non-negotiable for interactive elements.
- Apply tight negative letter-spacing to all large text: -2.11px at 68px display, -1.14px at 44px heading-lg, scaling to near-zero at body sizes.
- Restrict the Fraunces display typeface to display and large section headings only (44px and 68px) — Inter handles all UI text regardless of weight.
- Use Ember Orange (#ff3e00) exclusively for urgency/status moments (live scan indicator, error-ish warnings, method icons) and illustration accents — never as a general warm link/button accent; that role belongs to Secondary Sand (#F4A261).
- Use #F4A261 for secondary actions (secondary button variant, cart-complete FAB), selected/active states (supermarket chip, tab-bar active pill), and icon highlights — keep it to a few spots per screen, never as a page background.
- Pair #F4A261 with dark text (#2A1C0E) on its fills, and use #A3521B for any secondary-colored link/accent text — the raw sand fails 4.5:1 contrast on cream/white.
- Space illustration characters asymmetrically around hero text — overlap the headline bounding box with characters to create depth through layering, not z-index stacking.

### Don't
- Don't use raw #F4A261 as paragraph or link text on cream/white — contrast is ~2.1:1 (fails AA). Use #A3521B.
- Don't render Ember Orange (#ff3e00) and Secondary Sand (#F4A261) as equal accents on the same screen — Ember is urgency/status only, Sand is the general secondary accent.
- Don't use drop shadows on content cards on the web landing — the inset warm-stone border is the surface definition mechanism there; shadows appear only on the dark phone mockup and hover-elevated states. On mobile, surfaces use the unified `--shadow-soft` elevation on cards, buttons, inputs, and quantity controls, with `--shadow-medium`/`--shadow-strong` reserved for selected states and emphasis.
- Don't use pure #ffffff as a page background — it breaks the warm cream identity; #fbfaf9 is the minimum warmth threshold.
- Don't use the illustration characters as pure decoration at small sizes — below 60px they lose their expressive faces and become abstract blobs.
- Don't mix Inter weight 700+ with the Fraunces display typeface — the site uses Inter max weight 600; heavier weights fight the display font's personality.
- Don't apply Ember Orange (#ff3e00) to more than one UI element per viewport — its rarity is what creates urgency; overuse collapses the hierarchy.
- Don't use border-radius below 10px on cards — the minimum card radius is 10px; anything sharper breaks the soft-edged system.
- Don't use the Violet Pop (#9f4fff), Flamingo (#ff58ae), or Coral Red (#ff2b3a) colors in UI chrome — these are illustration-only accents and have no role in buttons, nav, or body text.

## Surfaces

| Level | Name | Value | Purpose |
|-------|------|-------|---------|
| 1 | Canvas | `#fbfaf9` | Page background — warm off-white with a faint cream cast, not pure white |
| 2 | Card Surface | `#ffffff` | White card faces with a warm inset stone border — floats 1px above canvas visually |
| 3 | Recessed Panel | `#f8f7f4` | Screenshot and demo container backgrounds — slightly warmer than white, sits below card level |
| 4 | Stone Tint | `#f2f0ed` | Button backgrounds (secondary), inset border reference color, hover states on cream |
| 5 | Dark Shell | `#000000` | Phone mockup cards — full inversion for product showcase moments |

## Elevation

- **Feature Card (White):** `color(display-p3 0.949 0.941 0.929) 0px 0px 0px 1px inset`
- **Dark Phone Mockup Card:** `rgba(0, 0, 0, 0.15) 0px 0px 24px 0px`
- **Navigation Bar:** `rgba(0, 0, 0, 0.04) 0px 0px 0px 1px`
- **Elevated Card (hover/active):** `rgba(0, 0, 0, 0.04) 0px 1px 6px 0px, rgba(0, 0, 0, 0.05) 0px 0px 24px 0px`

## Imagery

Exclusively custom flat illustration — no photography anywhere on the page. Characters are organic blob-shaped creatures with stick limbs, dot eyes, and emoji-like expressions, rendered in vivid primaries (orange, green, blue, yellow) against the warm cream canvas. Illustration density is highest in the hero: 12-15 characters and objects scattered asymmetrically around the headline, creating a 'spilled toy box' composition. Product screenshots appear inside dark rounded phone mockups (border-radius 24px) — contained and framed, never bleeding to page edge. Icons are filled monochrome at small sizes; action badges use filled circles with white icon glyphs. The illustration style is the primary brand differentiator: deliberately childlike but executed with precision — consistent stroke weights, flat shading with no gradients, expressive character design that makes crypto feel approachable rather than intimidating.

## Layout

Max-width ~1200px centered on the active canvas. Hero is full-viewport with centered headline text (Fraunces Bold), flanked by illustration characters positioned left and right of the text column — not a split layout but a 'headline-surrounded-by-friends' composition. Below hero: alternating sections with generous vertical gaps (120-180px). Feature section uses a 3-column card grid (white cards with inset borders). Phone mockup sections show 2-3 device frames side by side on white or cream bands. Social proof section ('Friends of Family') uses a horizontal scrolling card row. Navigation is a fixed top bar with logo left, links center, actions right. Footer is minimal — link grid on canvas background. No sidebar, no mega-menu. Page is text-dominant with illustrations as punctuation, not wallpaper.

## Agent Prompt Guide

**Quick Color Reference**
- Page background: #fbfaf9 (warm cream, never pure white)
- Primary text: #474645 (Graphite)
- Heading text: #343433 (Charcoal Primary)
- CTA button (dark): #121212 background, #ffffff text
- CTA button (light): #f6f4ef background, #121212 text
- Primary accent / action: #339933 (green)
- Secondary accent: #F4A261 (warm sand) — secondary actions, selected/active states
- Link / accent text: #A3521B (Secondary Text — AA-safe)
- Urgency / status accent: #ff3e00 (Ember Orange) — scan pulse, warnings, method icons
- Card border: box-shadow inset ~#f2f0ed 1px
- Muted text: #848281

**Example Component Prompts**

1. **Hero Section**: Background #fbfaf9. Center-aligned headline in Fraunces Bold 700 at 68px, color #343433, letter-spacing -2.11px, line-height 1.09. Subtext at 16px Inter 400, color #474645, max-width 480px. Two pill buttons below: dark (#121212 background, #ffffff text, 32px radius, 0px 14px padding) and light (#f6f4ef background, #121212 text, 32px radius, 0px 14px padding). Surround headline with flat illustrated characters in orange, green, blue, yellow at sizes 60-120px positioned asymmetrically.

2. **Feature Card Grid (3-column)**: Each card: background #ffffff, box-shadow color(display-p3 0.949 0.941 0.929) 0px 0px 0px 1px inset, border-radius 10px, padding 32px. Heading in Inter 600 19px #343433. Body in Inter 400 15px #474645 line-height 1.47. Product screenshot or illustration inside card on #f8f7f4 panel with border-radius 12px.

3. **Testimonial Card**: Background #ffffff, inset stone border same as Feature Card, border-radius 10px, padding 32px. Top-right: X/Twitter icon in #474645. User row: circular avatar 40px, name in Inter 500 14px #343433, handle in Inter 400 13px #848281. Quote in Inter 400 15px #474645 letter-spacing -0.20px. Arrange in horizontally scrolling row with 12px gap.

4. **Navigation Bar**: Background #fbfaf9, height 64px, box-shadow rgba(0,0,0,0.04) 0px 0px 0px 1px. Logo (square icon + 'Family' wordmark) at left in #343433 Inter 500 15px. Center links: Inter 500 14px #343433 with dropdown chevrons. Right: 'Log In' light pill + 'Get Started' dark pill (#121212, 32px radius).

5. **Section Heading Block**: Inter 600 at 44px, color #121212, letter-spacing -1.14px, line-height 1.09. Optional orange accent word in same size but color #ff3e00. Supporting body text below at Inter 400 17px #474645, letter-spacing -0.22px, max-width 560px. Section gap above: 120-180px.

## Illustration System

The illustration system IS the brand identity — not a decoration layer. Key rules:

**Character vocabulary**: Organic blob shapes (no hard geometric forms) with stick limbs, expressive dot eyes, and simple mouth curves. Each character uses one dominant brand color (Ember Orange, Meadow Green, Sky Blue, Sunburst Yellow) with a darker shade for depth stroke.

**Object vocabulary**: Coins (gold #ffbb26 with amber stroke #d48f00), hearts (red #ff2b3a), stars (yellow), lock icons (gold), magnifying glass (blue), arrows (teal/green). All flat-filled, no gradients.

**Placement rule**: Hero characters bleed INTO the headline bounding box — the blue blob character's arm overlaps the 'Y' of 'Your'. This intentional overlap is the signature composition move.

**Color usage in illustration**: Maximum 4-5 brand colors per scene. Each character claims one color family. Avoid two characters of the same hue adjacent.

**CSS token reference for illustration colors**: --graphic-orange, --graphic-green, --graphic-blue, --graphic-yellow, --graphic-gold, --graphic-purple — all defined as display-p3 for wide-gamut screens.

## Motion Philosophy

Motion personality is 'expressive' with 0.2s ease as the base duration (123 instances). Key patterns:

**Micro-interactions**: 0.1-0.2s ease for hover states on buttons (background color, box-shadow). Buttons likely scale or lighten slightly.

**Illustration animation**: 1s duration with cubic-bezier(0.19, 1, 0.22, 1) — the 'snappy overshoot' easing suggests characters bounce or spring into position on scroll entry.

**Transition properties**: Transform (103×) and opacity (44×) dominate — elements slide or fade in rather than recoloring. Box-shadow transitions (33×) animate card hover elevations.

**Named animation 'hdKGda'**: Custom keyframe animation, likely the floating/bobbing motion on hero illustration characters.

**Rule**: Never use linear easing on visible UI — the brand is expressive, and linear motion reads as mechanical. Default to ease or the cubic-bezier(0.19, 1, 0.22, 1) spring curve.

## Similar Brands

- **Lunchbox** — Same warm off-white canvas with flat illustrated characters as primary brand expression — both use illustration density to make a transactional product feel playful
- **Linear** — Shares the tight negative letter-spacing system and custom display typeface approach, though Linear goes dark where Family stays cream
- **Notionforms** — Same inset-border card technique (1px warm-toned inner ring) and Inter-based UI text system on warm-white backgrounds
- **Superhuman** — Pill buttons in near-black paired with a secondary cream pill — identical button pairing strategy and tight tracking on Inter headings
- **Raycast** — Custom display typeface reserved for hero scale while Inter handles all functional UI text — same typographic division of labor

## Quick Start

### CSS Custom Properties

```css
:root {
  /* Colors */
  --color-warm-canvas: #fbfaf9;
  --color-stone-surface: #f2f0ed;
  --color-parchment-card: #f8f7f4;
  --color-graphite: #474645;
  --color-charcoal-primary: #343433;
  --color-midnight: #121212;
  --color-obsidian: #000000;
  --color-ash: #848281;
  --color-fog: #c6c6c6;
  --color-smoke: #a7a7a7;
  --color-pepper: #282624;
  --color-secondary: #F4A261;
  --color-secondary-pressed: #E08B3F;
  --color-on-secondary: #2A1C0E;
  --color-secondary-container: #FBE8D6;
  --color-on-secondary-container: #7C3E12;
  --color-secondary-text: #A3521B;
  --color-ember-orange: #ff3e00;
  --color-meadow-green: #00ca48;
  --color-sky-blue: #0090ff;
  --color-sunburst-yellow: #ffbb26;
  --color-deep-amber: #d48f00;
  --color-ocean-blue: #0086fc;
  --color-ice-blue: #64c6ff;
  --color-spearmint: #00c978;
  --color-flamingo: #ff58ae;
  --color-violet-pop: #9f4fff;
  --color-coral-red: #ff2b3a;
  --color-valid-green: #00c454;

  /* Typography — Font Families */
  --font-family: 'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-inter: 'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-display: 'Fraunces', ui-serif, Georgia, serif;

  /* Typography — Scale */
  --text-caption: 12px;
  --leading-caption: 1.58;
  --tracking-caption: -0.14px;
  --text-body: 15px;
  --leading-body: 1.47;
  --tracking-body: -0.2px;
  --text-heading-sm: 19px;
  --leading-heading-sm: 1.38;
  --tracking-heading-sm: -0.25px;
  --text-heading: 23px;
  --leading-heading: 1.2;
  --tracking-heading: -0.44px;
  --text-heading-lg: 44px;
  --leading-heading-lg: 1.09;
  --tracking-heading-lg: -1.14px;
  --text-display: 68px;
  --leading-display: 1.09;
  --tracking-display: -2.11px;

  /* Typography — Weights */
  --font-weight-regular: 400;
  --font-weight-medium: 500;
  --font-weight-semibold: 600;

  /* Spacing */
  --spacing-unit: 4px;
  --spacing-4: 4px;
  --spacing-8: 8px;
  --spacing-12: 12px;
  --spacing-16: 16px;
  --spacing-20: 20px;
  --spacing-24: 24px;
  --spacing-28: 28px;
  --spacing-32: 32px;
  --spacing-36: 36px;
  --spacing-48: 48px;
  --spacing-60: 60px;
  --spacing-76: 76px;
  --spacing-80: 80px;
  --spacing-92: 92px;
  --spacing-96: 96px;
  --spacing-104: 104px;

  /* Layout */
  --page-max-width: 1200px;
  --section-gap: 120-180px;
  --card-padding: 32px;
  --element-gap: 8-12px;

  /* Border Radius */
  --radius-sm: 2px;
  --radius-md: 6px;
  --radius-lg: 10px;
  --radius-2xl: 17px;
  --radius-3xl: 24px;
  --radius-3xl-2: 32px;
  --radius-3xl-3: 40px;
  --radius-full: 72px;

  /* Named Radii */
  --radius-tags: 6px;
  --radius-cards: 10px;
  --radius-icons: 40px;
  --radius-inputs: 10px;
  --radius-buttons: 32px;
  --radius-cardslarge: 24px;
  --radius-buttonspill: 32px;
  --radius-illustrations: 72px;

  /* Shadows */
  --shadow-subtle: color(display-p3 0.94902 0.941176 0.929412) 0px 0px 0px 1px inset;
  --shadow-subtle-2: color(display-p3 0.94902 0.941176 0.929412) 0px 0px 0px 0px inset;
  --shadow-subtle-3: rgba(0, 0, 0, 0.04) 0px 0px 0px 1px;
  --shadow-lg: rgba(0, 0, 0, 0.15) 0px 0px 24px 0px;
  --shadow-sm: rgba(0, 0, 0, 0.04) 0px 1px 6px 0px, rgba(0, 0, 0, 0.05) 0px 0px 24px 0px;

  /* Surfaces */
  --surface-canvas: #fbfaf9;
  --surface-card-surface: #ffffff;
  --surface-recessed-panel: #f8f7f4;
  --surface-stone-tint: #f2f0ed;
  --surface-dark-shell: #000000;
}
```

### Tailwind v4

```css
@theme {
  /* Colors */
  --color-warm-canvas: #fbfaf9;
  --color-stone-surface: #f2f0ed;
  --color-parchment-card: #f8f7f4;
  --color-graphite: #474645;
  --color-charcoal-primary: #343433;
  --color-midnight: #121212;
  --color-obsidian: #000000;
  --color-ash: #848281;
  --color-fog: #c6c6c6;
  --color-smoke: #a7a7a7;
  --color-pepper: #282624;
  --color-secondary: #F4A261;
  --color-secondary-pressed: #E08B3F;
  --color-on-secondary: #2A1C0E;
  --color-secondary-container: #FBE8D6;
  --color-on-secondary-container: #7C3E12;
  --color-secondary-text: #A3521B;
  --color-ember-orange: #ff3e00;
  --color-meadow-green: #00ca48;
  --color-sky-blue: #0090ff;
  --color-sunburst-yellow: #ffbb26;
  --color-deep-amber: #d48f00;
  --color-ocean-blue: #0086fc;
  --color-ice-blue: #64c6ff;
  --color-spearmint: #00c978;
  --color-flamingo: #ff58ae;
  --color-violet-pop: #9f4fff;
  --color-coral-red: #ff2b3a;
  --color-valid-green: #00c454;

  /* Typography */
  --font-family: 'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-inter: 'Inter', ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  --font-display: 'Fraunces', ui-serif, Georgia, serif;

  /* Typography — Scale */
  --text-caption: 12px;
  --leading-caption: 1.58;
  --tracking-caption: -0.14px;
  --text-body: 15px;
  --leading-body: 1.47;
  --tracking-body: -0.2px;
  --text-heading-sm: 19px;
  --leading-heading-sm: 1.38;
  --tracking-heading-sm: -0.25px;
  --text-heading: 23px;
  --leading-heading: 1.2;
  --tracking-heading: -0.44px;
  --text-heading-lg: 44px;
  --leading-heading-lg: 1.09;
  --tracking-heading-lg: -1.14px;
  --text-display: 68px;
  --leading-display: 1.09;
  --tracking-display: -2.11px;

  /* Spacing */
  --spacing-4: 4px;
  --spacing-8: 8px;
  --spacing-12: 12px;
  --spacing-16: 16px;
  --spacing-20: 20px;
  --spacing-24: 24px;
  --spacing-28: 28px;
  --spacing-32: 32px;
  --spacing-36: 36px;
  --spacing-48: 48px;
  --spacing-60: 60px;
  --spacing-76: 76px;
  --spacing-80: 80px;
  --spacing-92: 92px;
  --spacing-96: 96px;
  --spacing-104: 104px;

  /* Border Radius */
  --radius-sm: 2px;
  --radius-md: 6px;
  --radius-lg: 10px;
  --radius-2xl: 17px;
  --radius-3xl: 24px;
  --radius-3xl-2: 32px;
  --radius-3xl-3: 40px;
  --radius-full: 72px;

  /* Shadows */
  --shadow-subtle: color(display-p3 0.94902 0.941176 0.929412) 0px 0px 0px 1px inset;
  --shadow-subtle-2: color(display-p3 0.94902 0.941176 0.929412) 0px 0px 0px 0px inset;
  --shadow-subtle-3: rgba(0, 0, 0, 0.04) 0px 0px 0px 1px;
  --shadow-lg: rgba(0, 0, 0, 0.15) 0px 0px 24px 0px;
  --shadow-sm: rgba(0, 0, 0, 0.04) 0px 1px 6px 0px, rgba(0, 0, 0, 0.05) 0px 0px 24px 0px;
}
```
