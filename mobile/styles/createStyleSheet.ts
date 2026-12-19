import { StyleSheet as RNStyleSheet } from 'react-native';
import type { AppTheme } from './theme';

export function createStyleSheet<T extends RNStyleSheet.NamedStyles<T>>(
  styleFunction: (theme: AppTheme) => T & RNStyleSheet.NamedStyles<unknown>
) {
  const cache = new WeakMap<AppTheme, T>();
  return (theme: AppTheme): T => {
    const cached = cache.get(theme);
    if (cached) return cached;
    const styles = RNStyleSheet.create<T>(styleFunction(theme));
    cache.set(theme, styles);
    return styles;
  };
}

export const StyleSheet = { create: createStyleSheet };
