import { Tabs, useRouter } from 'expo-router';
import { theme } from '../../styles/theme';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { MaterialIcons } from '@expo/vector-icons';
import { PressableScale } from '../../components/shared/PressableScale';
import { useSession } from '../../lib/auth-client';
import { SPLASH_LOGO } from '../../constants/images';
import { useEffect } from 'react';

const tabBarStyles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: theme.spacing.xs,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    width: '80%',
    maxWidth: 400,
    borderRadius: theme.borderRadius.xl,
    paddingHorizontal: theme.spacing.xxs,
    paddingVertical: theme.spacing.xxs,
    backgroundColor: theme.colors.white,
    borderWidth: 1,
    borderColor: theme.colors.stoneSurface,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing.xxs,
    paddingHorizontal: theme.spacing.xs,
    borderRadius: theme.borderRadius.md,
  },
  activeTabItem: {
    backgroundColor: theme.colors.primary,
  },
  tabIcon: {
    marginBottom: theme.spacing.xxs,
  },
  tabLabel: {
    fontSize: theme.typography.fontSize.xxxxs,
    fontWeight: theme.typography.fontWeight.semibold,
  },
});

function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  return (
    <View style={tabBarStyles.container}>
      <View style={tabBarStyles.tabBar}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label = options.title || route.name;
          const isFocused = state.index === index;

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          let iconName = 'circle';
          if (route.name === 'index') iconName = 'home';
          if (route.name === 'history') iconName = 'receipt';
          if (route.name === 'profile') iconName = 'person';

          return (
            <PressableScale
              key={route.key}
              pressedScale={1.06}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel || label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={[tabBarStyles.tabItem, isFocused && tabBarStyles.activeTabItem]}
            >
              <MaterialIcons
                name={iconName as keyof typeof MaterialIcons.glyphMap}
                size={24}
                color={isFocused ? theme.colors.onPrimary : theme.colors.textSecondary}
                style={tabBarStyles.tabIcon}
              />
              <Text
                style={[
                  tabBarStyles.tabLabel,
                  { color: isFocused ? theme.colors.onPrimary : theme.colors.textSecondary },
                ]}
              >
                {label}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.white,
    gap: 24,
  },
  loadingLogo: {
    width: 140,
    height: 140,
  },
});

export default function TabsLayout() {
  const { data: session, isPending } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (!isPending && !session) {
      router.replace('/(onboarding)/step-1');
    }
  }, [isPending, session, router]);

  if (isPending || !session) {
    return (
      <View style={styles.loadingContainer}>
        <Image source={SPLASH_LOGO} style={styles.loadingLogo} contentFit="contain" />
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
      }}
      tabBar={props => <CustomTabBar {...props} />}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inicio',
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'Historial',
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Perfil',
        }}
      />
    </Tabs>
  );
}
