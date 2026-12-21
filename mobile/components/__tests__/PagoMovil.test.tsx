import React from 'react';
import { View } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import PagoMovil from '@/app/(premium)/pago-movil';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { showToast } from '@/lib/toast';

const mockReplace = jest.fn();
const mockCreate = jest.fn();
let mockLoading = false;
let mockRate: number | null;
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, canGoBack: () => false }),
  useLocalSearchParams: () => ({
    billing: 'quarterly',
    usdPrice: '3.99',
    periodLabel: 'Cada 3 meses',
  }),
}));
jest.mock('@/store/authStore', () => ({ useAuth: () => ({ user: { id: 'user' } }) }));
jest.mock('@/store/bcvStore', () => ({
  useBCV: () => ({ isLoading: mockLoading, rate: mockRate ? { usdRate: mockRate } : null }),
}));
jest.mock('@/services/paymentService', () => ({
  createPayment: (...args: unknown[]) => mockCreate(...args),
}));
jest.mock('@/lib/toast', () => ({
  showToast: { error: jest.fn(), warning: jest.fn(), fromError: jest.fn() },
}));
jest.mock('@/lib/env', () => ({
  PAGO_MOVIL_INFO: { phone: '04120000000', identification: 'V00000000', bankName: 'Destino' },
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 17, 12));
  jest.clearAllMocks();
  mockLoading = false;
  mockRate = 160;
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function press(label: string) {
  fireEvent.press(screen.getByLabelText(label));
}
async function submit() {
  await act(async () => press('Enviar comprobante'));
}
async function fill(amount = '63840', bankCode = '0105', bankLabel = /Banco Mercantil/i) {
  render(<PagoMovil />, { wrapper: MerkiKitProvider });
  // RN's Jest view does not invoke the native dropdown measurement callback.
  for (const node of screen.UNSAFE_getAllByType(View)) {
    const measure = node.instance?.measureInWindow;
    if (jest.isMockFunction(measure)) measure.mockImplementation(cb => cb(12, 120, 90, 48));
  }
  press('Tipo');
  fireEvent.press(await screen.findByText('J'));
  fireEvent.changeText(screen.getByLabelText('Cédula / RIF'), '00-1234');
  press('Banco de origen');
  const search = await screen.findByLabelText('Buscar por nombre o código');
  fireEvent.changeText(search, bankCode);
  expect(screen.queryByText(/Banesco/i)).toBeNull();
  fireEvent.press(await screen.findByText(bankLabel));
  press('Fecha de pago');
  fireEvent.press(await screen.findByLabelText(/16 de diciembre de 2026/));
  fireEvent.changeText(screen.getByLabelText('Monto pagado (Bs.)'), amount);
  fireEvent.changeText(screen.getByLabelText('N.º de referencia'), '00-123');
}

it('submits the selected local day, original bank value, prefix and zeroes at exactly 5%', async () => {
  await fill('67032');
  await submit();
  expect(screen.queryByText('Monto diferente al esperado')).toBeNull();
  expect(mockCreate).toHaveBeenCalledWith(
    {
      numberOfMonths: 3,
      referenceNumber: '00123',
      identification: 'J001234',
      bankName: '0105 - BANCO MERCANTIL',
      amountBs: 670.32,
      amountUsd: 3.99,
      priceBcv: 160,
      isDiscount: false,
      paidAt: new Date(2026, 11, 16).toISOString(),
    },
    'user'
  );
  expect(mockReplace).toHaveBeenCalledWith('/(premium)/payment-pending');
});

it('validates all required fields after dismissing the calendar without choosing a date', async () => {
  render(<PagoMovil />, { wrapper: MerkiKitProvider });
  press('Fecha de pago');
  fireEvent.press(await screen.findByLabelText('Cerrar'));
  await submit();
  for (const error of [
    'Ingresa tu cédula o RIF',
    'Selecciona el banco de origen',
    'Selecciona la fecha de pago',
    'Ingresa un monto mayor a cero',
    'Ingresa el número de referencia',
  ])
    expect(screen.getByText(error)).toBeTruthy();
  expect(mockCreate).not.toHaveBeenCalled();
});

it('searches bank names without case or accent sensitivity', async () => {
  render(<PagoMovil />, { wrapper: MerkiKitProvider });
  press('Banco de origen');
  const search = await screen.findByLabelText('Buscar por nombre o código');
  fireEvent.changeText(search, 'banesco');
  expect(screen.getByText(/0134 · Banesco/i)).toBeTruthy();
  expect(screen.queryByText(/Banco Mercantil/i)).toBeNull();

  fireEvent.changeText(search, 'credito');
  expect(screen.getByText(/0104 · Banco Venezolano de Crédito/i)).toBeTruthy();
  expect(screen.getByText(/0191 · Banco Nacional de Crédito/i)).toBeTruthy();
  expect(screen.queryByText(/Banesco/i)).toBeNull();
});

it('requires confirmation one cent beyond 5%', async () => {
  await fill('67033');
  await submit();
  expect(screen.getByText('Monto diferente al esperado')).toBeTruthy();
  expect(mockCreate).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText('Cancelar'));
  expect(mockCreate).not.toHaveBeenCalled();
  await submit();
  await act(async () => fireEvent.press(screen.getByText('Enviar de todas formas')));
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ amountBs: 670.33 }), 'user');
});

it('rejects a cleared amount and submits only the re-entered amount', async () => {
  await fill('500000');
  const amount = screen.getByLabelText('Monto pagado (Bs.)');
  expect(amount).toHaveAccessibilityValue({ text: '5.000,00' });
  press('Borrar Monto pagado');
  expect(amount).toHaveProp('accessibilityValue', { text: '' });
  await submit();
  expect(screen.getByText('Ingresa un monto mayor a cero')).toBeOnTheScreen();
  expect(mockCreate).not.toHaveBeenCalled();

  fireEvent.changeText(amount, '63841');
  expect(amount).toHaveAccessibilityValue({ text: '638,41' });
  await submit();
  expect(mockCreate).toHaveBeenCalledWith(expect.objectContaining({ amountBs: 638.41 }), 'user');
});

it('blocks submission when the BCV rate is unavailable', async () => {
  mockRate = null;
  await fill();
  await submit();
  expect(showToast.error).toHaveBeenCalledWith(expect.stringContaining('Tasa BCV no disponible'));
  expect(mockCreate).not.toHaveBeenCalled();
});

it('blocks repeated sends during a request and permits retry after a failure', async () => {
  let reject!: (reason: Error) => void;
  mockCreate.mockReturnValueOnce(
    new Promise((_, fail) => {
      reject = fail;
    })
  );
  await fill();
  await submit();
  await submit();
  expect(mockCreate).toHaveBeenCalledTimes(1);
  const failure = new Error('offline');
  await act(async () => reject(failure));
  expect(showToast.fromError).toHaveBeenCalledWith(failure, 'Error al procesar el pago');
  expect(mockReplace).not.toHaveBeenCalled();
  await submit();
  expect(mockReplace).toHaveBeenCalledWith('/(premium)/payment-pending');
});

it('submits the original unaccented bank value for an accented selection', async () => {
  await fill('63840', '0191', /Banco Nacional de Crédito/i);
  await submit();
  expect(mockCreate).toHaveBeenCalledWith(
    expect.objectContaining({ bankName: '0191 - BANCO NACIONAL DE CREDITO' }),
    'user'
  );
});

it.each([
  [180, 'La tasa BCV cambió'],
  [null, 'Tasa BCV no disponible'],
] as const)('expires an open confirmation when the BCV rate becomes %s', async (rate, warning) => {
  await fill('67033');
  await submit();
  expect(screen.getByText('Enviar de todas formas')).toBeTruthy();
  mockRate = rate;
  screen.rerender(<PagoMovil />);
  await act(async () => {
    jest.runOnlyPendingTimers();
  });
  expect(screen.queryByText('Enviar de todas formas')).toBeNull();
  expect(showToast.warning).toHaveBeenCalledWith(expect.stringContaining(warning));
  expect(mockCreate).not.toHaveBeenCalled();

  mockRate = 180;
  screen.rerender(<PagoMovil />);
  await submit();
  expect(mockCreate).not.toHaveBeenCalled();
  await act(async () => fireEvent.press(screen.getByText('Enviar de todas formas')));
  expect(mockCreate).toHaveBeenCalledWith(
    expect.objectContaining({ priceBcv: 180, amountBs: 670.33, referenceNumber: '00123' }),
    'user'
  );
});

it('returns to profile when entering directly', () => {
  render(<PagoMovil />, { wrapper: MerkiKitProvider });
  expect(screen.getByRole('header', { name: 'Pago Móvil' })).toBeVisible();
  fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)/profile');
});

it('only masks BCV-dependent values while the initial rate loads', () => {
  mockRate = null;
  mockLoading = true;
  const ui = render(<PagoMovil />, { wrapper: MerkiKitProvider });
  expect(
    ui.getByRole('progressbar', { name: 'Cargando monto en bolívares', busy: true })
  ).toBeTruthy();
  expect(ui.getByText('Destino')).toBeTruthy();
  expect(ui.queryByText('Tasa no disponible')).toBeNull();
  mockRate = 160;
  ui.rerender(<PagoMovil />);
  expect(ui.queryByLabelText('Cargando monto en bolívares')).toBeNull();
  expect(ui.getByText(/638,40/)).toBeTruthy();
  mockRate = null;
  mockLoading = false;
  ui.rerender(<PagoMovil />);
  expect(ui.getByText('Tasa no disponible')).toBeTruthy();
  expect(ui.getByText('Monto no disponible')).toBeTruthy();
});
