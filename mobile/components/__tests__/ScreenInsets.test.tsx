import { useAppearance } from '@/store/appearanceStore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StyleSheet } from 'react-native';
import { render, act } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import RootLayout from '@/app/_layout';
import CheckoutSuccess from '@/app/(cart)/checkout-success';
import { AppLoadingScreen } from '@/components/shared/AppLoadingScreen';
import { TopAppBar } from '@/components/shared/TopAppBar';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { ScannerControls } from '@/components/cart/ScannerControls';
import { theme, darkTheme } from '@/styles/theme';

jest.mock('@/assets/shared/merki_logo_text_horizontal.png', () => 1);
jest.mock('@/assets/shared/merki_logo_text_horizontal_dark.png', () => 2);
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: async () => true,
  hide: jest.fn(),
}));
jest.mock('expo-router', () => ({
  DarkTheme: { dark: true, colors: {} },
  DefaultTheme: { dark: false, colors: {} },
  ThemeProvider: ({ children }: React.PropsWithChildren) => children,
  Stack: Object.assign(() => null, { Screen: () => null }),
  useRouter: () => ({}),
  useLocalSearchParams: () => ({}),
}));
jest.mock('@/store/authStore', () => ({
  useAuth: () => ({}),
  useIsPremium: () => ({ isResolved: false }),
}));
jest.mock('@/store/bcvStore', () => ({ useBCV: jest.fn() }));
jest.mock('@/services/syncService', () => ({}));
jest.mock('@/hooks/useGuestDataMigration', () => ({ useGuestDataMigration: jest.fn() }));
jest.mock('@/hooks/useUnexpectedErrorToast', () => ({ useUnexpectedErrorToast: jest.fn() }));
jest.mock('@/hooks/useNetwork', () => ({
  useNetwork: () => ({ subscribeToReconnect: jest.fn() }),
}));
jest.mock('@/components/shared/AppToaster', () => ({ AppToaster: () => null }));

it('protects the stack from status bar, cutout and system navigation on every edge', async () => {
  await AsyncStorage.setItem('merki-appearance', 'dark');
  const ui = render(<RootLayout />);
  expect(ui.toJSON()).toBeNull();
  expect(SplashScreen.hide).not.toHaveBeenCalled();
  await act(async () => {});
  expect(SplashScreen.hide).toHaveBeenCalledTimes(1);
  const safeArea = ui.root.find(node => typeof node.type === 'string' && node.props.edges != null);
  const navigation = ui.root.findByType(ThemeProvider);
  expect(navigation.props.value).toMatchObject({
    dark: true,
    colors: { background: darkTheme.colors.background },
  });
  expect(safeArea).toHaveStyle({ backgroundColor: darkTheme.colors.background });
  await act(async () => useAppearance.getState().setDark(false));
  expect(navigation.props.value).toMatchObject({
    dark: false,
    colors: { background: theme.colors.background },
  });
  expect(safeArea).toHaveStyle({ backgroundColor: theme.colors.background });
  expect(safeArea.props.edges).toEqual({
    top: 'additive',
    bottom: 'additive',
    left: 'additive',
    right: 'additive',
  });
});

it.each([0, 34])('leaves the bottom inset (%i) to the root on scanner and checkout', bottom => {
  const ui = render(
    <SafeAreaInsetsContext.Provider value={{ top: 59, left: 0, right: 0, bottom }}>
      <ScannerControls busy={false} onFlip={jest.fn()} onCapture={jest.fn()} />
    </SafeAreaInsetsContext.Provider>,
    { wrapper: MerkiKitProvider }
  );
  expect(ui.root).toHaveStyle({ bottom: theme.spacing.md });
  ui.rerender(
    <SafeAreaInsetsContext.Provider value={{ top: 59, left: 0, right: 0, bottom }}>
      <CheckoutSuccess />
    </SafeAreaInsetsContext.Provider>
  );
  expect(StyleSheet.flatten(ui.root.props.style).paddingBottom ?? 0).toBe(0);
});

it('reserves a minimum row, leaves titles scalable and hides absent actions', () => {
  const ui = render(<TopAppBar title="Pago Móvil" onBackPress={jest.fn()} />, {
    wrapper: MerkiKitProvider,
  });
  expect(ui.root).toHaveStyle({ minHeight: 56 });
  expect(ui.getByRole('header', { name: 'Pago Móvil' }).props.allowFontScaling).not.toBe(false);
  const back = ui.getByRole('button', { name: 'Volver' });
  expect(back).toBeEnabled();
  const { width, height } = StyleSheet.flatten(back.props.style);
  expect(Math.min(width, height) + 2 * back.props.hitSlop).toBeGreaterThanOrEqual(48);
  ui.rerender(<TopAppBar logo />);
  expect(ui.getByLabelText('Merki')).toHaveStyle({ height: 32 });
  expect(ui.queryByRole('button')).toBeNull();
});

afterEach(() => {
  jest.useRealTimers();
});

it.each([
  { location: 'header', screen: <TopAppBar logo />, size: { height: 32 } },
  { location: 'loading screen', screen: <AppLoadingScreen />, size: { width: 156 } },
])('swaps the transparent $location logo in place', async ({ screen, size }) => {
  jest.useFakeTimers();
  const ui = render(screen, { wrapper: MerkiKitProvider });
  const getLogo = () => ui.getByLabelText('Merki', { includeHiddenElements: true });
  const original = getLogo();
  const expectedStyle = { ...size, aspectRatio: 1300 / 500 };
  expect(original).toHaveProp('source', 1);
  expect(original).toHaveStyle(expectedStyle);

  for (const dark of [true, false]) {
    await act(async () => useAppearance.getState().setDark(dark));
    const logo = getLogo();
    expect(logo).toBe(original);
    expect(logo).toHaveProp('source', dark ? 2 : 1);
    expect(logo).toHaveStyle(expectedStyle);
    expect(StyleSheet.flatten(logo.props.style).backgroundColor).toBeUndefined();
  }
});
