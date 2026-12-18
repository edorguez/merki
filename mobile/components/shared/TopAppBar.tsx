import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { theme } from '../../styles/theme';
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
  return (
    <View style={styles.container}>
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
            <Icon name="arrow-back" size={theme.iconSize.lg} color={theme.colors.pepper} />
          </KitButton>
        )}
      </View>
      <View style={styles.center}>
        {logo ? (
          <BrandLogo style={styles.logo} />
        ) : title ? (
          <Text accessibilityRole="header" style={styles.title}>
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
    backgroundColor: theme.colors.background,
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
    fontSize: theme.typography.fontSize.lg,
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.charcoalPrimary,
    textAlign: 'center',
    letterSpacing: theme.typography.letterSpacing.lg,
  },
  logo: {
    height: theme.sizes.appBarLogo,
    aspectRatio: 1300 / 500,
  },
});
