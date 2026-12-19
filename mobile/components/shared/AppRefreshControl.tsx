import { RefreshControl, type RefreshControlProps } from 'react-native';
import { theme, useAppTheme } from '@/styles/theme';

const colors = [theme.colors.primary];

export function AppRefreshControl(props: RefreshControlProps) {
  const theme = useAppTheme();

  // ScrollView injects its own style and children into the control on Android.
  return (
    <RefreshControl
      accessibilityLabel="Actualizar"
      accessibilityState={{ busy: props.refreshing }}
      tintColor={theme.colors.primary}
      colors={colors}
      progressBackgroundColor={theme.colors.surfaceContainerLowest}
      {...props}
    />
  );
}
