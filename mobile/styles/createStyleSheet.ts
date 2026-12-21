import {
  StyleSheet as RNStyleSheet,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import type { AppTheme } from './theme';

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

export function createStyleSheet<T extends NamedStyles<T>>(styleFunction: (theme: AppTheme) => T) {
  const cache = new WeakMap<AppTheme, Readonly<T>>();
  return (theme: AppTheme): Readonly<T> => {
    const cached = cache.get(theme);
    if (cached) return cached;
    const styles = RNStyleSheet.create(styleFunction(theme));
    cache.set(theme, styles);
    return styles;
  };
}

export const StyleSheet = { create: createStyleSheet };
