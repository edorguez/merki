import { StyleSheet as RNStyleSheet } from 'react-native';
import { AppTheme } from './theme';

type StyleFunction<T> = (theme: AppTheme) => T;
type StyleObject = Record<string, object>;

export function createStyleSheet<T extends StyleObject>(styleFunction: StyleFunction<T>) {
  const cache = new WeakMap<AppTheme, RNStyleSheet.NamedStyles<T>>();
  return (theme: AppTheme): RNStyleSheet.NamedStyles<T> => {
    const cached = cache.get(theme);
    if (cached) return cached;
    const styles = RNStyleSheet.create(styleFunction(theme)) as RNStyleSheet.NamedStyles<T>;
    cache.set(theme, styles);
    return styles;
  };
}

// For compatibility with existing code expecting StyleSheet.create pattern
export const StyleSheet = {
  create: createStyleSheet,
};
