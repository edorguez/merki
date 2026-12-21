import type { ComponentProps } from 'react';
import type { Tabs } from 'expo-router';
import { View } from 'react-native';
import { BottomNav } from '../kit/ui/bottom-nav';
import { Icon } from './Icon';
import { useAppTheme } from '../../styles/theme';

const icons: Record<string, string> = { index: 'home', history: 'receipt', profile: 'person' };

export type TabsNavigationProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export function TabsNavigation({
  state,
  descriptors,
  emitter,
  navigateToTab,
}: TabsNavigationProps) {
  const activeKey = state.routes[state.index]?.key;

  const theme = useAppTheme();
  return (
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
            onLongPress: () => emitter.emit({ type: 'tabLongPress', target: route.key }),
          };
        })}
        onValueChange={key => {
          const route = state.routes.find(r => r.key === key);
          if (!route) return;
          const event = emitter.emit({
            type: 'tabPress',
            target: key,
            canPreventDefault: true,
          });
          if (key !== activeKey && !event.defaultPrevented) {
            navigateToTab(route.key);
          }
        }}
      />
    </View>
  );
}
