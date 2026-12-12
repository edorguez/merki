import { Platform } from 'react-native';

const env = (key: string): string | undefined => process.env[key];

function pick(
  android: string | undefined,
  ios: string | undefined,
  androidFallback: string,
  iosFallback: string
) {
  return (
    Platform.select({
      android: android ?? androidFallback,
      ios: ios ?? iosFallback,
    }) ?? androidFallback
  );
}

/**
 * Unity LevelPlay (mediation) app keys.
 * Dashboard: platform.ironsrc.com → LevelPlay → Apps → app → App key.
 */
export const LEVELPLAY_APP_KEY = pick(
  env('EXPO_PUBLIC_LEVELPLAY_APP_KEY_ANDROID'),
  env('EXPO_PUBLIC_LEVELPLAY_APP_KEY_IOS'),
  '2a51c885d',
  '2a51cc1e5'
);

/** Banner ad unit (320x50). LevelPlay → Setup → Ad units. */
export const LEVELPLAY_BANNER_AD_UNIT_ID = pick(
  env('EXPO_PUBLIC_LEVELPLAY_BANNER_UNIT_ANDROID'),
  env('EXPO_PUBLIC_LEVELPLAY_BANNER_UNIT_IOS'),
  '57ju4vp54qbpm772',
  'z9vtymn2y4a1ye9l'
);

/** Interstitial ad unit. LevelPlay → Setup → Ad units. */
export const LEVELPLAY_INTERSTITIAL_AD_UNIT_ID = pick(
  env('EXPO_PUBLIC_LEVELPLAY_INTERSTITIAL_UNIT_ANDROID'),
  env('EXPO_PUBLIC_LEVELPLAY_INTERSTITIAL_UNIT_IOS'),
  'jfqjoia7r8fiacjn',
  'bjgqe87v9o2ldjpk'
);

/**
 * Legacy Unity Ads direct identifiers, kept for reference only.
 *
 * The app no longer talks to the Unity Ads SDK directly — demand arrives
 * through LevelPlay's Unity Ads network instance, which is linked to these
 * apps in the LevelPlay dashboard.
 *
 * Android Game ID: 800417099 · iOS Game ID: 800417100
 * Placements: BP_Banner_{Android,IOS}, BP_Interstitial_{Android,IOS}
 */
export const UNITY_ADS_LEGACY_GAME_IDS = {
  android: '800417099',
  ios: '800417100',
} as const;
