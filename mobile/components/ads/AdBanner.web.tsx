import type { StyleProp, ViewStyle } from 'react-native';

export interface AdBannerProps {
  screen?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Web stub: Unity LevelPlay is a native-only SDK, so banners never render on
 * web (same behaviour as before the migration).
 */
export function AdBanner(_props: AdBannerProps) {
  return null;
}
