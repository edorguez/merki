import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import RootLayout from '@/app/_layout';
import CheckoutSuccess from '@/app/(cart)/checkout-success';
import { TopAppBar } from '@/components/shared/TopAppBar';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { ScannerControls } from '@/components/cart/ScannerControls';
import { theme } from '@/styles/theme';

jest.mock('expo-router', () => ({
  Stack: Object.assign(() => null, { Screen: () => null }),
  useRouter: () => ({}),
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

it('protects the stack from status bar, cutout and system navigation on every edge', () => {
  const ui = render(<RootLayout />);
  const safeArea = ui.root.find(node => typeof node.type === 'string' && node.props.edges != null);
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
