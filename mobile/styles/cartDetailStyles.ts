import { createStyleSheet } from './createStyleSheet';

export const createCartDetailStyles = createStyleSheet(theme => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  loading: {
    flex: 1,
    padding: theme.spacing.lg,
    gap: theme.spacing.md,
  },
  missing: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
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
    paddingBottom: theme.spacing.md,
  },
  productList: {
    gap: theme.spacing.xxs,
  },
  sectionHeader: {
    ...theme.typography.title,
    color: theme.colors.onSurface,
    marginBottom: theme.spacing.md,
  },
  emptyState: {
    paddingVertical: theme.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyStateIllustration: {
    width: 96,
    height: 96,
    opacity: 0.4,
  },
  emptyStateText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.md,
  },
}));
