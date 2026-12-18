# Shared mobile navigation and safe areas

Implemented December 18, 2026 · Mobile · UI refactor and bug fixes

## Goal

Keep Back, titles and branding at predictable positions across screen sizes. Keep the first and last controls reachable on iOS and Android, including devices with a cutout or gesture indicator.

## Acceptance criteria and slices

1. Share one `TopAppBar` with the onboarding arrow, accessible Spanish label, centered content, 48-point touch area and minimum 56-point row. Allow text to grow.
2. Apply each device inset once to the stack. Check scanner controls and checkout success for duplicate bottom spacing. Full-window overlays still need their own insets.
3. Use the same 32-point Merki logo on all tabs. Let the bottom navigation take up its actual layout height so the last item can scroll clear.
4. Keep progress on the tour and Back out of form scroll views. Hide Back on the first step. Preserve invalid reset link recovery.
5. Show centered Carrito, Escanear, Premium and Pago Móvil titles. Keep Back available for missing carts and camera permission states. Prefer navigation history and provide a local destination on direct entry.
6. Add regression tests, verify type checking, lint and Jest, and inspect small and large screens, keyboard access, gesture navigation and system buttons. Document the shared layout rules in DESIGN.md.

## Scope

Keep completion actions, platform restrictions, authentication, offline storage, sync, payment behavior and server contracts unchanged. The visual preview uses sample content. It does not change purchase amounts or product copy.
