import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { theme, useAppTheme } from '../../styles/theme';
import { Button as KitButton } from '../kit/ui/button';
import { BrandLogo } from './BrandLogo';
import { Icon } from './Icon';

interface TopAppBarProps {
  title?: string;
  logo?: boolean;
  children?: ReactNode;
  onBackPress?: () => void;
}

export function TopAppBar({ title, logo, children, onBackPress }: TopAppBarProps) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.side}>
        {onBackPress && (
          <KitButton
            variant="ghost"
            size="icon"
            accessibilityLabel="Volver"
            onPress={onBackPress}
            style={styles.side}
            hitSlop={theme.spacing.xxs}
          >
            <Icon name="arrow-back" size={theme.iconSize.lg} color={colors.pepper} />
          </KitButton>
        )}
      </View>
      <View style={styles.center}>
        {logo ? (
          <BrandLogo style={styles.logo} />
        ) : title ? (
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.charcoalPrimary }]}
          >
            {title}
          </Text>
        ) : (
          children
        )}
      </View>
      <View style={styles.side} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: theme.sizes.appBar,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: theme.spacing.xxs,
  },
  side: {
    width: theme.sizes.appBarAction,
    height: theme.sizes.appBarAction,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
  },
  title: {
    ...theme.typography.screen,
    textAlign: 'center',
  },
  logo: {
    height: theme.sizes.appBarLogo,
    aspectRatio: 1300 / 500,
  },
});
