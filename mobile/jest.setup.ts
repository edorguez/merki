// Ensure __DEV__ is defined in Jest environment
const globalWithDev = globalThis as unknown as { __DEV__?: boolean };
if (typeof globalWithDev.__DEV__ === 'undefined') {
  globalWithDev.__DEV__ = false;
}

// AsyncStorage
jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => (store.has(key) ? store.get(key)! : null)),
      setItem: jest.fn(async (key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn(async (key: string) => {
        store.delete(key);
      }),
      clear: jest.fn(async () => {
        store.clear();
      }),
      getAllKeys: jest.fn(async () => Array.from(store.keys())),
      multiGet: jest.fn(async (keys: string[]) => keys.map(k => [k, store.get(k) ?? null])),
      multiSet: jest.fn(async (pairs: [string, string][]) => {
        for (const [k, v] of pairs) store.set(k, v);
      }),
      multiRemove: jest.fn(async (keys: string[]) => {
        for (const k of keys) store.delete(k);
      }),
    },
  };
});

// expo-secure-store
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

// expo-network
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => ({
    isConnected: true,
    isInternetReachable: true,
    type: 'WIFI',
  })),
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));

// expo-sqlite
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async () => ({
    execAsync: jest.fn(async () => undefined),
    runAsync: jest.fn(async () => ({ changes: 0, lastInsertRowId: 0 })),
    getFirstAsync: jest.fn(async () => null),
    getAllAsync: jest.fn(async () => []),
    withTransactionAsync: jest.fn(async (fn: () => Promise<void>) => fn()),
    closeAsync: jest.fn(async () => undefined),
  })),
}));

// expo-router
jest.mock('expo-router', () => ({
  useRouter: jest.fn(() => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => false),
  })),
  useLocalSearchParams: jest.fn(() => ({})),
  useSegments: jest.fn(() => []),
  usePathname: jest.fn(() => '/'),
  useFocusEffect: jest.fn(),
  useIsFocused: jest.fn(() => true),
  Link: ({ children }: { children: unknown }) => children,
  Redirect: () => null,
}));

// expo-camera
jest.mock('expo-camera', () => ({
  CameraView: 'CameraView',
  useCameraPermissions: jest.fn(() => [{ granted: true }, jest.fn()]),
}));

// expo-image
jest.mock('expo-image', () => ({
  Image: 'Image',
}));

// expo-constants
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    expoConfig: {
      extra: {},
    },
  },
}));

// expo-file-system
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation((uri: string) => ({
    uri,
    exists: true,
  })),
}));

// @infinitered/react-native-mlkit-text-recognition
jest.mock('@infinitered/react-native-mlkit-text-recognition', () => ({
  __esModule: true,
  recognizeText: jest.fn(async () => ({ text: '', blocks: [] })),
}));

// unity-levelplay-mediation
jest.mock('unity-levelplay-mediation', () => ({
  LevelPlay: {
    init: jest.fn(async () => undefined),
    setMetaData: jest.fn(async () => undefined),
    setAdaptersDebug: jest.fn(async () => undefined),
    launchTestSuite: jest.fn(async () => undefined),
    validateIntegration: jest.fn(async () => undefined),
  },
  LevelPlayInitRequest: {
    builder: jest.fn(() => ({
      build: jest.fn(() => ({})),
    })),
  },
  LevelPlayInterstitialAd: jest.fn().mockImplementation(() => ({
    setListener: jest.fn(),
    loadAd: jest.fn(async () => undefined),
    isAdReady: jest.fn(async () => false),
    showAd: jest.fn(async () => undefined),
  })),
  LevelPlayAdView: 'LevelPlayAdView',
  LevelPlayAdSize: {
    BANNER: 'BANNER',
    createAdaptiveAdSize: jest.fn(() => 'ADAPTIVE'),
  },
}));

// react-native-reanimated (supports Reanimated 4 .get()/.set() + .value)
jest.mock('react-native-reanimated', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View, Text, Image, ScrollView } = require('react-native');

  const createSharedValue = <T>(initial: T) => {
    let current = initial;
    return {
      get value() {
        return current;
      },
      set value(next: T) {
        current = next;
      },
      get: () => current,
      set: (next: unknown) => {
        current =
          typeof next === 'function' ? (next as (...a: unknown[]) => T)(current) : (next as T);
      },
    };
  };

  return {
    __esModule: true,
    default: {
      View,
      Text,
      Image,
      ScrollView,
      createAnimatedComponent: <T>(Component: T) => Component,
    },
    View,
    Text,
    Image,
    ScrollView,
    useSharedValue: function useSharedValue<T>(initial: T) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { useState } = require('react');
      return useState(() => createSharedValue(initial))[0];
    },
    useAnimatedProps: (fn: () => Record<string, unknown>) => fn(),
    useAnimatedStyle: (fn: () => Record<string, unknown>) => fn(),
    useDerivedValue: <T>(fn: () => T) => createSharedValue(fn()),
    // Animations finish instantly: completion callbacks fire right away (e.g. toasts leave the store).
    withTiming: <T>(toValue: T, _config?: unknown, callback?: (finished: boolean) => void) => {
      callback?.(true);
      return toValue;
    },
    withSpring: <T>(toValue: T, _config?: unknown, callback?: (finished: boolean) => void) => {
      callback?.(true);
      return toValue;
    },
    withDelay: <T>(_delay: number, value: T) => value,
    withRepeat: <T>(value: T) => value,
    withSequence: <T>(...values: T[]) => values[values.length - 1],
    cancelAnimation: jest.fn(),
    Extrapolation: { CLAMP: 'clamp' },
    ReduceMotion: { Never: 'never', Always: 'always' },
    useReducedMotion: () => true,
    useAnimatedRef: () => ({ current: null }),
    useEvent: (handler: (event: unknown) => void) => (event: { nativeEvent: unknown }) =>
      handler(event.nativeEvent),
    dispatchCommand: jest.fn(),
    useAnimatedScrollHandler: () => jest.fn(),
    scrollTo: jest.fn(),
    interpolate: (value: number, input: number[], output: number[]) => {
      if (input.length < 2 || output.length < 2) return output[0] ?? 0;
      const t = (value - input[0]) / (input[1] - input[0]);
      return output[0] + t * (output[1] - output[0]);
    },
    Easing: {
      linear: (t: number) => t,
      ease: (t: number) => t,
      quad: (t: number) => t * t,
      cubic: (t: number) => t * t * t,
      out: (fn: (t: number) => number) => fn,
      in: (fn: (t: number) => number) => fn,
      inOut: (fn: (t: number) => number) => fn,
    },
    runOnJS: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
    runOnUI: <T extends (...args: unknown[]) => unknown>(fn: T) => fn,
  };
});

// react-native-gesture-handler
jest.mock('react-native-gesture-handler', () => {
  function gesture() {
    const chain: Record<string, jest.Mock> = {};
    for (const name of [
      'enabled',
      'activeOffsetY',
      'failOffsetX',
      'minDistance',
      'onStart',
      'onEnd',
      'onFinalize',
      'onChange',
      'onBegin',
      'simultaneousWithExternalGesture',
    ])
      chain[name] = jest.fn(() => chain);
    return chain;
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require('react-native');
  return {
    GestureHandlerRootView: View,
    GestureDetector: View,
    Gesture: { Pan: () => gesture(), Native: () => gesture() },
    Swipeable: View,
    DrawerLayout: View,
    State: {},
    PanGestureHandler: View,
    TapGestureHandler: View,
    FlingGestureHandler: View,
    ForceTouchGestureHandler: View,
    LongPressGestureHandler: View,
    PinchGestureHandler: View,
    RotationGestureHandler: View,
    ScrollView: View,
    FlatList: View,
    RectButton: View,
    BorderlessButton: View,
    BaseButton: View,
    TouchableOpacity: View,
  };
});

// @expo/vector-icons
jest.mock('@expo/vector-icons', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require('react-native');
  const MockIcon = ({ name }: { name?: string }) =>
    React.createElement(Text, { testID: `icon-${name ?? 'unknown'}` }, name ?? '');
  return {
    MaterialIcons: MockIcon,
    Ionicons: MockIcon,
    Feather: MockIcon,
    FontAwesome: MockIcon,
    MaterialCommunityIcons: MockIcon,
  };
});

jest.mock('react-native-worklets', () => ({
  scheduleOnUI: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
  scheduleOnRN: (fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args),
}));

import { act, cleanup } from '@testing-library/react-native';
import { toast } from '@/components/kit/ui/toast';

// Toasts live in one app-wide store: clear it so a toast never leaks into the next test.
afterEach(() => {
  cleanup();
  act(() => {
    toast.dismiss();
  });
});
