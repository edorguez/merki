import { StyleSheet } from 'react-native';
import { AppTheme } from './theme';

export function createCartDetailStyles(theme: AppTheme) {
  const buttonBarHeight = theme.sizes.circleButton + theme.spacing.lg * 2;
  const scrollContentPaddingBottom = buttonBarHeight + theme.spacing.md;

  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    headerContainer: {
      backgroundColor: theme.colors.surfaceContainerLowest,
      paddingHorizontal: theme.spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: theme.colors.stoneSurface,
    },
    supermarketHeaderContainer: {
      paddingTop: theme.spacing.sm,
    },
    scrollView: {
      flex: 1,
      paddingTop: theme.spacing.sm,
    },
    scrollContent: {
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: scrollContentPaddingBottom,
    },
    productList: {
      gap: theme.spacing.xxs,
    },
    sectionHeader: {
      fontSize: theme.typography.fontSize.sm,
      fontWeight: '600',
      color: theme.colors.onSurface,
      marginBottom: theme.spacing.md,
      letterSpacing: theme.typography.letterSpacing.lg,
    },
    emptyState: {
      paddingVertical: theme.spacing.lg,
      alignItems: 'center',
      justifyContent: 'center',
      opacity: 0.4,
    },
    emptyStateText: {
      fontSize: theme.typography.fontSize.sm,
      fontWeight: theme.typography.fontWeight.medium,
      color: theme.colors.onSurface,
      marginTop: theme.spacing.md,
    },
  });
}
