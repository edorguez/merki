import { createStyleSheet } from './createStyleSheet';

export const createHomeStyles = createStyleSheet(theme => ({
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
}));
