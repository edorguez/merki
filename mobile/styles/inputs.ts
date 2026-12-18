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
    ...appTheme.typography.body,
    color: appTheme.colors.text,
  },
} as const;
