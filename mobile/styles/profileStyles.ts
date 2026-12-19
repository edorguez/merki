import { StyleSheet } from './createStyleSheet';

export const profileStyles = StyleSheet.create(theme => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  content: {
    paddingTop: theme.spacing.lg,
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.lg,
    gap: theme.spacing.md,
    maxWidth: 500,
    alignSelf: 'center',
    width: '100%',
  },
  appearance: { paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm },
  profileHeader: {
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  profileName: { ...theme.typography.title, color: theme.colors.onSurface, textAlign: 'center' },
  profileEmail: {
    ...theme.typography.body,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
  },
  versionText: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    textTransform: 'uppercase',
    marginTop: theme.spacing.xl,
  },
}));
