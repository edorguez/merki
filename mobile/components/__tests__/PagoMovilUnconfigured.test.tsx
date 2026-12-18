import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import PagoMovil from '@/app/(premium)/pago-movil';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { createPayment } from '@/services/paymentService';

jest.mock('@/store/authStore', () => ({ useAuth: () => ({ user: { id: 'user' } }) }));
jest.mock('@/store/bcvStore', () => ({ useBCV: () => ({ rate: { usdRate: 160 } }) }));
jest.mock('@/services/paymentService', () => ({ createPayment: jest.fn() }));
jest.mock('@/lib/env', () => ({
  PAGO_MOVIL_INFO: { phone: '', identification: 'V00000000', bankName: 'Destino' },
}));

afterEach(() => {
  jest.useRealTimers();
});

it('hides incomplete recipient details and disables submission', () => {
  jest.useFakeTimers();
  render(<PagoMovil />, { wrapper: MerkiKitProvider });
  expect(screen.getByText(/Los datos de Pago Móvil no están disponibles/)).toBeTruthy();
  expect(screen.queryByText('Destino')).toBeNull();
  const button = screen.getByLabelText('Enviar comprobante');
  expect(button).toBeDisabled();
  fireEvent.press(button);
  expect(createPayment).not.toHaveBeenCalled();
});
