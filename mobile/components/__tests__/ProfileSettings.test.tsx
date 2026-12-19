import AsyncStorage from '@react-native-async-storage/async-storage';
import React from 'react';
import { act, render, fireEvent, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { ToastTestProvider } from '@/components/__tests__/toastTestUtils';
import Profile from '@/app/(tabs)/profile';
const mockDelete = jest.fn(),
  mockLogout = jest.fn(),
  mockPush = jest.fn(),
  mockReplace = jest.fn(),
  mockPayments = jest.fn();
let mockGuest = false,
  mockOnline = true,
  mockPremium = false;
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace, push: mockPush }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/store/authStore', () => ({
  useAuth: () => ({
    user: {
      id: 'x',
      userId: 'internal',
      name: 'Ana',
      isAnonymous: mockGuest,
      premiumUntil: '2030-01-01',
    },
    logout: mockLogout,
    deleteAccount: mockDelete,
  }),
  useIsPremium: () => ({ isResolved: true, isPremium: mockPremium }),
}));
jest.mock('@/hooks/useNetwork', () => ({
  useNetwork: () => ({ isConnected: mockOnline, isInternetReachable: mockOnline }),
}));
jest.mock('@/components/ads/AdBanner', () => ({ AdBanner: () => null }));
jest.mock('@/lib/levelplay', () => ({ launchTestSuite: jest.fn() }));
jest.mock('@/services/paymentService', () => ({
  getPaymentsByUser: (...args: unknown[]) => mockPayments(...args),
  PENDING_STATUS_ID: 'pending',
}));
const os = Platform.OS;
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockOnline = true;
  mockGuest = false;
  mockPremium = false;
  Platform.OS = 'android';
});
afterEach(() => {
  Platform.OS = os;
  jest.useRealTimers();
});
it('offers sign-up to guests without account removal', () => {
  mockGuest = true;
  const ui = render(<Profile />, { wrapper: ToastTestProvider });
  fireEvent.press(ui.getByLabelText('Registrarse'));
  expect(mockPush).toHaveBeenCalledWith('/(onboarding)/login-choice');
  expect(ui.queryByText('Eliminar cuenta')).toBeNull();
});
it('guards deletion offline and relays an offline logout failure without navigating', async () => {
  mockOnline = false;
  mockLogout.mockRejectedValueOnce(new Error('Sin conexión'));
  const ui = render(<Profile />, { wrapper: ToastTestProvider });
  fireEvent.press(ui.getByText('Eliminar cuenta'));
  expect(ui.getByText('Se necesita conexión a internet para eliminar tu cuenta')).toBeTruthy();
  fireEvent.press(ui.getByText('Cerrar Sesión'));
  await ui.findByText('Sin conexión');
  expect(mockDelete).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
});
it('confirms account deletion via slide-to-confirm and handles errors', async () => {
  mockDelete.mockRejectedValueOnce(new Error('boom'));
  const ui = render(<Profile />, { wrapper: ToastTestProvider });
  expect(ui.getByText('Configuración')).toBeTruthy();
  expect(ui.getByText('Zona de peligro')).toBeTruthy();

  fireEvent.press(ui.getByText('Eliminar cuenta'));
  const slider = ui.getByLabelText('Desliza para eliminar');

  await act(async () => {
    fireEvent(slider, 'accessibilityAction', {
      nativeEvent: { actionName: 'activate' },
    });
  });

  await ui.findByText('No se pudo eliminar tu cuenta. Inténtalo de nuevo.');
  expect(mockDelete).toHaveBeenCalledTimes(1);
  expect(mockReplace).not.toHaveBeenCalled();

  await act(async () => {
    jest.advanceTimersByTime(1000);
  });

  mockDelete.mockResolvedValueOnce(undefined);
  await act(async () => {
    fireEvent(slider, 'accessibilityAction', {
      nativeEvent: { actionName: 'activate' },
    });
  });

  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(onboarding)/step-1'));
  expect(mockDelete).toHaveBeenCalledTimes(2);
});
it.each([true, false])('routes premium through the existing pending check (%s)', async pending => {
  mockPremium = pending;
  mockPayments.mockResolvedValueOnce(pending ? [{}] : []);
  const ui = render(<Profile />, { wrapper: ToastTestProvider });
  fireEvent.press(ui.getByLabelText(pending ? 'Extender premium' : 'Hazte Premium'));
  await waitFor(() =>
    expect(mockPush).toHaveBeenCalledWith(
      pending ? '/(premium)/payment-pending' : '/(premium)/plans'
    )
  );
  expect(mockPayments).toHaveBeenCalledWith('internal', 'pending');
});
it('keeps premium purchases hidden on iOS', () => {
  Platform.OS = 'ios';
  const ui = render(<Profile />, { wrapper: ToastTestProvider });
  expect(ui.queryByText('Hazte Premium')).toBeNull();
});

it.each([true, false])(
  'switches themes offline without leaving profile (guest=%s)',
  async guest => {
    mockGuest = guest;
    mockOnline = false;
    const ui = render(<Profile />, { wrapper: ToastTestProvider });
    const toggle = () => ui.getByRole('switch', { name: 'Modo oscuro' });
    expect(toggle()).not.toBeChecked();
    fireEvent.press(toggle());
    expect(toggle()).toBeChecked();
    await waitFor(async () => expect(await AsyncStorage.getItem('merki-appearance')).toBe('dark'));
    fireEvent.press(toggle());
    expect(toggle()).not.toBeChecked();
    await waitFor(async () => expect(await AsyncStorage.getItem('merki-appearance')).toBe('light'));
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  }
);
