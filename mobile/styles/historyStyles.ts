import { StyleSheet } from 'react-native';
import { AppTheme } from './theme';

export function createHistoryStyles(theme: AppTheme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    scrollContent: {
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.lg,
      gap: theme.spacing.xs,
    },
    historyList: {
      gap: theme.spacing.md,
    },
  });
}
