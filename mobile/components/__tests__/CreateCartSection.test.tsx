import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { CreateCartSection } from '@/components/home/CreateCartSection';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { createCart } from '@/services/cartService';
import { getAllSupermarkets } from '@/services/supermarketService';
import { useBCV } from '@/store/bcvStore';

const mockAddCart = jest.fn();
const mockSetActiveCart = jest.fn();
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/store/cartStore', () => ({
  useCartStore: () => ({ addCart: mockAddCart, setActiveCart: mockSetActiveCart }),
}));
jest.mock('@/store/bcvStore', () => ({ useBCV: jest.fn() }));
jest.mock('@/services/cartService', () => ({
  createCart: jest.fn(async () => ({ id: 'local_1', supermarketId: 'gama' })),
}));
jest.mock('@/services/supermarketService', () => ({ getAllSupermarkets: jest.fn() }));

async function renderForm(hasRate = true) {
  jest.mocked(useBCV).mockReturnValue({
    rate: hasRate ? { usdRate: 50, eurRate: 55, createdAt: '2026-12-16' } : null,
    lastFetched: '2026-12-16',
    isLoading: false,
    error: null,
    refresh: jest.fn(async () => {}),
    loadRate: jest.fn(async () => {}),
  });
  const onCartCreated = jest.fn();
  const ui = render(<CreateCartSection userId="user" onCartCreated={onCartCreated} />, {
    wrapper: MerkiKitProvider,
  });
  await ui.findByLabelText('Crear carrito');
  return { ...ui, onCartCreated };
}

afterEach(() => {
  jest.useRealTimers();
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.mocked(getAllSupermarkets).mockResolvedValue([
    { id: 'gama', name: 'Excelsior Gama', icon: 'store', selected: false },
    { id: 'other', name: 'Otro', icon: 'add-circle', selected: false },
  ]);
});

it('uses the first store, switches budget currencies and activates the local cart', async () => {
  const ui = await renderForm();
  fireEvent.press(ui.getByLabelText('Crear carrito'));
  expect(ui.getByText('Ingresa un presupuesto en Bolívares')).toBeTruthy();
  expect(createCart).not.toHaveBeenCalled();
  fireEvent.changeText(ui.getByLabelText('Presupuesto en Bolívares (Bs)'), '10000');
  expect(ui.getByLabelText('$ 2,00')).toBeTruthy();
  expect(ui.getByLabelText('BCV 50,00')).toHaveStyle({ alignSelf: 'center' });
  fireEvent.press(ui.getByText('USD ($)'));
  const usd = ui.getByLabelText('Presupuesto en Dólares ($)');
  expect(usd).toHaveAccessibilityValue({ text: '2,00' });
  fireEvent.changeText(usd, '450');
  expect(ui.getByLabelText('Bs. 225,00')).toBeTruthy();
  fireEvent.press(ui.getByLabelText('Crear carrito'));
  await waitFor(() => expect(ui.onCartCreated).toHaveBeenCalledWith('local_1'));
  expect(createCart).toHaveBeenCalledWith(
    {
      supermarketId: 'gama',
      supermarketName: 'Excelsior Gama',
      hasBudget: true,
      budgetBs: 225,
      budgetUsd: 4.5,
    },
    'user'
  );
  expect(mockAddCart).toHaveBeenCalledWith(
    expect.objectContaining({ localId: 'local_1', supermarket: 'Excelsior Gama' })
  );
  expect(mockSetActiveCart).toHaveBeenCalledWith('local_1');
});

it('prefills an unmatched search, validates edits and creates a custom store without a budget', async () => {
  const ui = await renderForm(false);
  fireEvent.press(ui.getByLabelText('Supermercado'));
  fireEvent.changeText(await ui.findByLabelText('Buscar supermercado'), 'Mercado Vecino');
  fireEvent.press(ui.getByLabelText('Agregar supermercado'));
  const field = await ui.findByLabelText('Nombre del supermercado');
  expect(field.props.value).toBe('Mercado Vecino');
  fireEvent.changeText(field, '  ');
  fireEvent.press(ui.getByLabelText('Crear carrito'));
  expect(ui.getByText('El nombre es requerido')).toBeTruthy();
  expect(ui.getByText('Tasa BCV no disponible, intenta de nuevo')).toBeTruthy();
  expect(createCart).not.toHaveBeenCalled();
  fireEvent.changeText(field, '  Mi   Mercado  ');
  fireEvent.press(ui.getByText('Usar presupuesto'));
  expect(ui.queryByText('USD ($)')).toBeNull();
  fireEvent.press(ui.getByLabelText('Crear carrito'));
  await waitFor(() => expect(ui.onCartCreated).toHaveBeenCalledWith('local_1'));
  expect(createCart).toHaveBeenCalledWith(
    {
      newSupermarket: { name: 'Mi Mercado' },
      supermarketName: 'Mi Mercado',
      hasBudget: false,
      budgetBs: null,
      budgetUsd: null,
    },
    'user'
  );
});

it('allows a new supermarket when there are no cached stores', async () => {
  jest.mocked(getAllSupermarkets).mockResolvedValue([]);
  const ui = await renderForm();
  expect(ui.getByLabelText('Nombre del supermercado')).toBeTruthy();
});

it('blocks duplicate submissions while saving and allows a retry after rejection', async () => {
  let rejectSave!: (reason: Error) => void;
  jest.mocked(createCart).mockImplementationOnce(
    () =>
      new Promise((_, reject) => {
        rejectSave = reject;
      })
  );
  const ui = await renderForm();
  fireEvent.press(ui.getByText('Usar presupuesto'));
  const submit = ui.getByLabelText('Crear carrito');
  fireEvent.press(submit);
  fireEvent.press(submit);
  expect(createCart).toHaveBeenCalledTimes(1);
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    await act(async () => rejectSave(new Error('Failed to save')));
  } finally {
    log.mockRestore();
  }
  expect(ui.onCartCreated).not.toHaveBeenCalled();
  expect(mockAddCart).not.toHaveBeenCalled();
  fireEvent.press(ui.getByLabelText('Crear carrito'));
  await waitFor(() => expect(ui.onCartCreated).toHaveBeenCalledTimes(1));
  expect(createCart).toHaveBeenCalledTimes(2);
});

it('offers one add action for partial searches and prefills the new name', async () => {
  const ui = await renderForm();
  fireEvent.press(ui.getByLabelText('Supermercado'));
  const search = await ui.findByLabelText('Buscar supermercado');
  fireEvent.changeText(search, 'mercado');
  expect(ui.queryAllByRole('menuitem')).toHaveLength(0);
  expect(ui.getAllByLabelText('Agregar supermercado')).toHaveLength(1);
  fireEvent.changeText(search, 'Gama');
  expect(ui.getAllByRole('menuitem')).toHaveLength(1);
  fireEvent.press(ui.getByLabelText('Agregar supermercado'));
  expect((await ui.findByLabelText('Nombre del supermercado')).props.value).toBe('Gama');
});

it('hides add for an exact match ignoring case and surrounding spaces', async () => {
  const ui = await renderForm();
  fireEvent.press(ui.getByLabelText('Supermercado'));
  fireEvent.changeText(await ui.findByLabelText('Buscar supermercado'), '  EXCELSIOR gama ');
  expect(ui.getAllByRole('menuitem')).toHaveLength(1);
  expect(ui.queryByLabelText('Agregar supermercado')).toBeNull();
});
