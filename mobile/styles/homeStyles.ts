import { StyleSheet } from 'react-native';
import { AppTheme } from './theme';

export function createHomeStyles(theme: AppTheme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    scrollContent: {
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.lg,
      gap: theme.spacing.md,
    },
    section: {
      gap: theme.spacing.lg,
    },
  });
}
