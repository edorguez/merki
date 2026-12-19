# Mobile appearance

Implemented December 19, 2026 · Mobile feature

## Goal and behavior

Perfil → Modo oscuro changes the whole app immediately. The ExpoKit switch is available to guests and signed-in users on every plan. Off means Claro, the default. On means Oscuro. The choice belongs to the installation and survives sign-out and account changes.

The Zustand store in `mobile/store/appearanceStore.ts` reads and writes `merki-appearance` as `light` or `dark` in AsyncStorage. There is no API, account field, migration or sync operation. Clearing app storage removes the preference.

## Acceptance checks

- A new installation starts in Claro even if the device uses dark mode. Missing, corrupt or unreadable data also falls back to Claro.
- A change takes effect offline without remounting navigation. The last selection wins during repeated changes or delayed startup reads.
- If the latest save fails, keep the selection in memory and warn “No se pudo guardar el tema. El cambio se mantendrá durante esta sesión.”
- Relaunching restores the saved selection before rendering the first app screen. Expo's native splash uses the vertical logo on soft green in both modes. Regenerate native projects and rebuild to apply splash changes.
- Verify header and loading logos, profile avatar, onboarding illustrations, cart, scanner, forms, navigation, overlays and payment screens in both themes. Preserve camera contrast and onboarding artwork. The transparent horizontal logo switches lettering from black to white without changing its layout or adding a background.

## Implementation

1. Persist the selection locally and serialize writes.
2. Use two stable themes in `mobile/styles/theme.ts`. Set the ExpoKit scheme, navigation colors, status bar and native appearance from the same choice in the root layout.
3. Inherit ExpoKit colors in both navigation bars. Use `BrandLogo` to select `merki_logo_text_horizontal.png` in Claro and `merki_logo_text_horizontal_dark.png` in Oscuro. Keep a soft green backdrop for onboarding illustrations.
4. Use cached theme styles and `useFloatingInputProps()` across forms and screens. Keep static typography and sizing shared.
5. Connect the accessible switch in `mobile/app/(tabs)/profile.tsx`.
6. Verify with `npm run type-check`, `npm run lint`, `npm test -- --runInBand` and native visual checks.

Web, device-following mode, account synchronization and changes to authentication or entitlement rules are outside this feature.
