import { theme, darkTheme, useAppTheme, type AppTheme } from './theme';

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
function createInputProps(appTheme: AppTheme) {
  return {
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
}
const lightProps = createInputProps(theme);
const darkProps = createInputProps(darkTheme);

export function useFloatingInputProps() {
  return useAppTheme().dark ? darkProps : lightProps;
}
