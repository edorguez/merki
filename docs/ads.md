# Ads & Monetization Status

> Living checklist. Tracks the **Unity LevelPlay** mediation integration so
> nothing is forgotten between releases.

## Status

- **Mediation:** Unity LevelPlay (ironSource) via the official
  [`unity-levelplay-mediation`](https://www.npmjs.com/package/unity-levelplay-mediation)
  SDK (v9.5.0, wrapped in `mobile/lib/levelplay.ts`).
- **Networks active:** Unity Ads (demand carried over from the previous direct
  integration) + ironSource Ads (iSX exchange). ironSource's *direct* demand was
  sunset in April 2026; the exchange and mediated networks are what fill.
- **Premium model:** free users see ads; premium users see **no ads**.
  Expiry-aware via `GET /api/v1/auth/me` + `useIsPremium()` in `authStore.ts`.
  Both ad rendering and SDK initialization (`ensureAdsInitialized()` in
  `mobile/app/_layout.tsx`) are gated on `useIsPremium()`
  (`isResolved && !isPremium`), so verified Premium Android users never
  initialize the LevelPlay SDK.
- **iOS:** ads are **non-personalized** (no ATT prompt, no
  `NSUserTrackingUsageDescription`, IDFA unavailable). The iOS app does not
  apply the premium entitlement (`useIsPremium()` returns false), so ads always
  render there and no externally purchased content is accessed (App Store
  Guidelines 3.1.1 / 3.1.3(b)).

### History: Unity Ads direct (removed)

Before LevelPlay, the app talked to the **Unity Ads SDK directly** through a
custom local Expo module (`mobile/modules/unity-ads`) plus `lib/unityAds.ts`.
Real inventory only filled interstitials; banners returned `NO_FILL` on every
request in production (Venezuela has almost no Unity-direct banner demand).

The custom module and its JS wrapper were **deleted** after the LevelPlay
migration: Unity demand now arrives through LevelPlay's Unity Ads adapter, so
keeping a second Unity SDK in the binary would only duplicate code and pin an
older SDK version.

## LevelPlay account & identifiers

Dashboard: `platform.ironsrc.com` (Unity SSO) → Unity LevelPlay.

### App keys (in `mobile/lib/ads.ts`, env-overridable)

| Platform | App key |
|----------|---------|
| Android  | `2a51c885d` |
| iOS      | `2a51cc1e5` |

Env overrides: `EXPO_PUBLIC_LEVELPLAY_APP_KEY_{ANDROID,IOS}`.

### Ad units (LevelPlay → Setup → Ad units)

| Platform | Banner | Interstitial |
|----------|--------|--------------|
| Android | `57ju4vp54qbpm772` | `jfqjoia7r8fiacjn` |
| iOS | `z9vtymn2y4a1ye9l` | `bjgqe87v9o2ldjpk` |

Env overrides: `EXPO_PUBLIC_LEVELPLAY_{BANNER,INTERSTITIAL}_UNIT_{ANDROID,IOS}`.

### Unity Ads network link

LevelPlay → Setup → Networks → Unity Ads is linked to the legacy Unity Ads
apps (Game IDs `800417099` / `800417100`, placements `BP_*`). Unity demand and
reporting continue there; the app does not use those IDs directly anymore.

## Ad placements (premium-gated)

| Placement | Format | Location |
|-----------|--------|----------|
| Home in-feed | Banner 320x50 | `app/(tabs)/index.tsx` (`AdBanner`) |
| History in-feed | Banner 320x50 | `app/(tabs)/history.tsx` (`AdBanner`) |
| Profile | Banner 320x50 | `app/(tabs)/profile.tsx` (`AdBanner`) |
| Cart detail | Banner 320x50 | `app/(cart)/[id].tsx` (`AdBanner`) |
| After checkout | Interstitial | `app/(cart)/[id].tsx` (`useInterstitialAd`) |
| Every 10 scans | Interstitial | `app/(cart)/scan.tsx` (`useInterstitialAd`) |

**No ad, no card.** Banners render bare — no card, border, or padding —
centered in the available width. The component listens to
`onAdLoaded` / `onAdLoadFailed`; the slot stays collapsed (`height: 0`,
`overflow: 'hidden'`, `justifyContent: 'flex-start'`) until a creative loads,
so free users never see an empty slot and expanding to 50px never shifts the
child's `y` coordinate or re-triggers `loadAd()`.

**One banner per screen, coordinated handoff.** `AdBanner` explicitly calls
`destroy()` on blur/unmount while the native ref is live, and
`bannerCoordinator.ts` enforces a 180ms handoff settle window before the next
focused screen mounts a fresh `LevelPlayBannerAdView` (`key={mountKey}`). Each
instance invokes `loadAd()` at most once (guarded on `onLayout`), never
collapses an already-loaded creative on a failed background refresh, and retries
initial load failures up to 2 times.

**Interstitials** are managed by a single shared instance in
`lib/interstitialManager.ts` (consumed via `useInterstitialAd`) so Cart Detail
and Scan never create competing native instances for the same ad unit. Retries
run asynchronously from `onAdLoadFailed` with backoff (`5s / 15s / 30s`), re-arm
when returning to the foreground, and preload again after `onAdClosed`.

## Native configuration

- **Android:** `com.google.android.gms.permission.AD_ID` in `app.json` and
  `android/app/src/main/AndroidManifest.xml`; `ACCESS_NETWORK_STATE` permission;
  `play-services-ads-identifier`, `play-services-appset` and
  `com.unity3d.ads-mediation:unityads-adapter:5.17.0` (bundles Unity Ads SDK
  4.22) in `android/app/build.gradle`; ProGuard keeps for
  `com.unity3d.reactnative.**`, `com.ironsource.**`,
  `com.unity3d.mediation.**` plus `-dontwarn` rules in `app.json`.
- **iOS:** `SKAdNetworkItems` (76 IDs, matching the Unity Ads dashboard list)
  already in `app.json` + `ios/Merki/Info.plist`; the
  `IronSourceUnityAdsAdapter` pod (5.14.0.0, bundles Unity Ads SDK 4.22) in the
  Podfile; `NSAdvertisingAttributionReportEndpoint = https://postbacks-is.com`
  added. `NSAllowsArbitraryLoads` is intentionally **left off** (App Store
  review risk); enable it only if a mediated network shows delivery problems
  that require it.
- `android/` and `ios/` are **gitignored** (CNG/prebuild): the adapter
  dependencies are injected by `plugins/withLevelPlayAdapters.js` at prebuild
  time, so EAS production builds get them automatically. The
  `android/`/`ios/` folders present locally are for local dev builds only.
- `plugins/withRaisedPodDeploymentTargets.js` raises ad SDK pod deployment
  targets to 15.0 (UnityAds/IronSource pods still declare iOS 13).
- The old custom `ExpoUnityAds` module was removed; the Unity Ads SDK (4.22) is
  bundled by the mediator's adapter on both platforms.

## app-ads.txt

Unity crawls `app-ads.txt` at the root of the developer website listed on the
store listings and in the Unity organization settings.

- File: `web/public/app-ads.txt` → served at `https://somosmerki.app/app-ads.txt`
  (Caddy `try_files` serves the real file before the SPA fallback). Verified
  live (HTTP 200) on 2026-11-23.
- Includes both Unity Ads (`unity.com, 159982081, DIRECT, 96cabb5fbdde37a7` +
  resellers) and ironSource/LevelPlay (`ironsrc.com, 708721, DIRECT`). Redeploy
  the web app so the updated file goes live, and append lines for any future
  networks activated in LevelPlay.

## Testing

- Dev builds (`__DEV__`) set `is_test_suite` metadata and call
  `LevelPlay.setAdaptersDebug(true)` before init. **Long-press the version text
  at the bottom of the Profile tab** to open the LevelPlay Integration Test
  Suite (dev builds only).
- Add your device's GAID/IDFA under LevelPlay → Setup → Test devices to receive
  real test ads from the mediated networks.
- Production builds serve real ads — never click your own live ads.
- Android verified (dev build, test-mode): banners render on
  home/history/profile/cart after each tab switch, interstitial loads on the
  cart screen and shows after checkout / every 10 scans.

## Debugging ads

- Android: `adb logcat -v time | grep -iE "ReactNativeJS|levelplay|ironsource|unityads"`
- iOS: Xcode console / `Console.app` filtered on `LevelPlay` / `IronSource`
- `LevelPlay.validateIntegration()` (`lib/levelplay.ts`) checks the integration.

Failure modes worth remembering:

1. **SDK readiness race.** Ad views must not mount before init finishes;
   `AdBanner` / `useInterstitialAd` wait for `useAdsReady()`. Failed init is not
   cached forever — the root layout retries on foreground.
2. **Never toggle `position` to hide a banner.** RN re-inserts absolutely
   positioned views, detaching the native banner (it renders empty afterwards).
   Collapse with height/opacity.
3. **Never reuse a shown banner.** Both Unity Ads and LevelPlay end the
   impression when the view leaves the window; each visit needs a fresh load.
4. **No fill is a demand problem, not a bug.** `NO_FILL` with a working client
   means the activated networks have nothing for that placement/region —
   activate more networks (LevelPlay → Setup → Networks) rather than changing
   code.

## TODO — before / at launch

- [x] **LevelPlay apps + ad units + app keys** created (both platforms).
- [x] **Unity Ads network linked** in LevelPlay (legacy Game IDs).
- [ ] **Add more networks** (Meta Audience Network, Pangle, Mintegral…) to
      improve banner fill beyond Unity/iSX exchange.
- [x] **app-ads.txt**: `ironsrc.com, 708721, DIRECT` added (redeploy `web/` to publish).
- [ ] **LevelPlay Payments / company info** completed in the dashboard.
- [ ] **Test devices**: register the Android GAID / iOS IDFA for test ads.
- [ ] **Test on iOS device** (dev build with the Integration Test Suite).
- [ ] **Build + submit** Android (AAB) and iOS with the LevelPlay SDK.
- [ ] **Verify production delivery** in the LevelPlay dashboard
      (requests → fill → impressions → eCPM) for at least a week.
- [ ] **Google Play Console → Data safety**: advertising + ad/device IDs
      (partners: Unity/ironSource and any other activated networks).
- [ ] **App Store Connect → App Privacy**: Device ID for third-party
      advertising, **without** "used for tracking".
- [ ] **Privacy policy URL**: `https://somosmerki.app/privacy` live and linked in
      both store listings (and in-app).

## Not a secret

App keys, ad unit IDs and Game IDs are **public by design** — they are embedded
in the app binary. Only API keys/secrets, account credentials and
bank/payment details must stay private (never in the repo or env files).
