import { StyleSheet, Text, View } from 'react-native';
import { Spinner } from '@/components/kit/ui/spinner';
import { BrandLogo } from '@/components/shared/BrandLogo';
import { theme, useAppTheme } from '@/styles/theme';

export function AppLoadingScreen() {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <BrandLogo style={styles.logo} />
      </View>
      <View style={styles.status}>
        <Spinner size={theme.iconSize.md} track label="Cargando Merki" />
        <Text
          accessible={false}
          importantForAccessibility="no"
          style={[styles.label, { color: colors.text }]}
        >
          Cargando…
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.md,
    padding: theme.spacing.lg,
  },
  logo: { width: 156, aspectRatio: 1300 / 500 },
  status: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  label: { ...theme.typography.label, flexShrink: 1 },
});
