import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { View } from 'react-native';
import { KitProvider } from '@/lib/kit';
import { BottomNav } from '../kit/ui/bottom-nav';
import { Icon } from './Icon';
import { theme } from '../../styles/theme';

const icons: Record<string, string> = { index: 'home', history: 'receipt', profile: 'person' };

export function TabsNavigation({ state, descriptors, navigation }: BottomTabBarProps) {
  const activeKey = state.routes[state.index]?.key;

  return (
    <KitProvider
      scheme="light"
      accent={theme.colors.primaryText}
      colors={{
        light: {
          background: theme.colors.background,
          card: theme.colors.white,
          foreground: theme.colors.text,
          mutedForeground: theme.colors.textSecondary,
          danger: theme.colors.error,
          dangerForeground: theme.colors.onPrimary,
        },
      }}
    >
      <View
        pointerEvents="box-none"
        style={{
          // Keep the floating pill in layout so lists end above its measured height.
          backgroundColor: theme.colors.background,
          alignItems: 'center',
          paddingHorizontal: theme.spacing.md,
        }}
      >
        <BottomNav
          variant="floating"
          homeIndicator={false}
          bottomInset={0}
          value={activeKey}
          accent={theme.colors.primaryText}
          style={{ width: '100%', maxWidth: 432, marginHorizontal: 0 }}
          items={state.routes.map(route => {
            const options = descriptors[route.key].options;
            return {
              key: route.key,
              label: options.title || route.name,
              accessibilityLabel: options.tabBarAccessibilityLabel,
              icon: ({ size, color }) => (
                <Icon name={icons[route.name] ?? 'home'} size={size} color={color} />
              ),
              onLongPress: () => navigation.emit({ type: 'tabLongPress', target: route.key }),
            };
          })}
          onValueChange={key => {
            const route = state.routes.find(r => r.key === key);
            if (!route) return;
            const event = navigation.emit({
              type: 'tabPress',
              target: key,
              canPreventDefault: true,
            });
            if (key !== activeKey && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          }}
        />
      </View>
    </KitProvider>
  );
}
