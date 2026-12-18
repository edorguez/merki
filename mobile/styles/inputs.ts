import { theme as appTheme, type AppTheme } from './theme';

function inputSurface(theme: AppTheme) {
  return {
    backgroundColor: theme.colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: theme.colors.stoneSurface,
    borderRadius: theme.borderRadius.md,
    borderCurve: 'continuous' as const,
    boxShadow: theme.shadows.soft,
  };
}

// ExpoKit's small size provides the same 12pt horizontal inset as our standard fields.
export const floatingInputProps = {
  size: 'sm',
  surface: appTheme.colors.surfaceContainerLow,
  fieldStyle: {
    ...inputSurface(appTheme),
    height: appTheme.spacing.xxl,
  },
  inputStyle: {
    fontSize: appTheme.typography.fontSize.sm,
    color: appTheme.colors.text,
  },
} as const;

export function createInputStyles(theme: AppTheme) {
  return {
    base: {
      ...inputSurface(theme),
      paddingHorizontal: theme.spacing.sm,
      paddingVertical: theme.spacing.xs,
      fontSize: theme.typography.fontSize.sm,
      color: theme.colors.text,
    },
    error: {
      borderColor: theme.colors.error,
    },
    focused: {
      borderColor: theme.colors.focus,
    },
  };
}
