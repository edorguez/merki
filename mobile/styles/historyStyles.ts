import { createStyleSheet } from './createStyleSheet';

export const createHistoryStyles = createStyleSheet(theme => ({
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
}));
