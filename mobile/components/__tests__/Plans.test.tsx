import React from 'react';
import { Platform } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import Plans from '@/app/(premium)/plans';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';

const mockReplace = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, canGoBack: () => false }),
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it.each([
  ['monthly', /^Mensual,/, '3.99', 'Cada mes', 'Cada mes'],
  ['quarterly', /^3 meses,/, '9.99', 'Cada 3 meses', '$ 3,33 al mes'],
  ['annual', /^Anual,/, '29.99', 'Cada año', '$ 2,50 al mes'],
] as const)(
  'selects the %s total and forwards its payment parameters',
  (billing, name, usdPrice, periodLabel, detail) => {
    jest.replaceProperty(Platform, 'OS', 'android');
    render(<Plans />, { wrapper: MerkiKitProvider });
    const monthly = screen.getByRole('radio', { name: /^Mensual,/ });
    expect(monthly).toBeChecked();
    const option = screen.getByRole('radio', { name });
    if (billing !== 'monthly') {
      fireEvent.press(option);
      expect(monthly).not.toBeChecked();
    }
    expect(option).toBeChecked();
    expect(screen.getByText(detail)).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
    fireEvent.press(screen.getByLabelText('Continuar por $ ' + usdPrice.replace('.', ',')));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/(premium)/pago-movil',
      params: { billing, usdPrice, periodLabel },
    });
  }
);

it('keeps the payment action unavailable on iOS', () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  render(<Plans />, { wrapper: MerkiKitProvider });
  expect(screen.getByText(/disponible próximamente en iOS/)).toBeTruthy();
  expect(screen.queryByLabelText(/^Continuar por/)).toBeNull();
});

it('returns to profile when entering directly', () => {
  render(<Plans />, { wrapper: MerkiKitProvider });
  expect(screen.getByRole('header', { name: 'Premium' })).toBeVisible();
  fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)/profile');
});
