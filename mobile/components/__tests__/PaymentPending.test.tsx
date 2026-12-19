import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import PaymentPending from '@/app/(premium)/payment-pending';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));

afterEach(() => {
  jest.useRealTimers();
});

it('shows review as current without route parameters and returns home', () => {
  jest.useFakeTimers();
  render(<PaymentPending />, { wrapper: MerkiKitProvider });
  expect(screen.getByText('Pago en revisión')).toBeTruthy();
  expect(screen.getByText(/No necesitas volver a enviarlos/)).toBeTruthy();
  expect(screen.getByLabelText('Paso 2 de 3, Pago, completado')).toBeTruthy();
  expect(screen.getByLabelText('Paso 3 de 3, Revisión, actual')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Ir al inicio'));
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
});
