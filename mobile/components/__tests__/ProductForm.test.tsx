import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ProductForm } from '@/components/cart/ProductForm';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { useBCV } from '@/store/bcvStore';

jest.mock('@/store/bcvStore', () => ({
  useBCV: jest.fn(),
}));

const mockedUseBCV = jest.mocked(useBCV);

function renderForm(ui: React.ReactElement) {
  return render(ui, { wrapper: MerkiKitProvider });
}

const baseBcvState: ReturnType<typeof useBCV> = {
  rate: { usdRate: 50, eurRate: 55, createdAt: '2026-12-16' },
  lastFetched: '2026-12-16',
  isLoading: false,
  error: null,
  refresh: jest.fn(async () => {}),
  loadRate: jest.fn(async () => {}),
};

describe('ProductForm', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseBCV.mockReturnValue(baseBcvState);
  });

  it('submits a product entered in Bs with live USD conversion and single numeric input', () => {
    const onSubmit = jest.fn();
    const ui = renderForm(<ProductForm supermarket="Excelsior" onSubmit={onSubmit} />);

    fireEvent.changeText(ui.getByLabelText('Nombre del producto'), 'Harina Pan');
    // 10000 digits with 2 decimals => Bs. 100,00 => $2.00 at rate 50
    fireEvent.changeText(ui.getByLabelText('Precio en Bolívares (Bs)'), '10000');

    expect(ui.queryByLabelText('Precio en Dólares ($)')).toBeNull();
    expect(ui.getByText('Equivale a')).toBeTruthy();
    expect(ui.getByLabelText('$ 2,00')).toBeTruthy();
    expect(ui.getByText('BCV 50,00')).toBeTruthy();

    fireEvent.press(ui.getByLabelText('Agregar Producto'));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Harina Pan',
      priceBs: 100,
      priceUsd: 2,
      priceBcv: 50,
      quantity: 1,
      supermarket: 'Excelsior',
    });
  });

  it('switches to USD showing a single $ input with synced value and converts back to Bs', () => {
    const onSubmit = jest.fn();
    const ui = renderForm(<ProductForm supermarket="Central" onSubmit={onSubmit} />);

    fireEvent.changeText(ui.getByLabelText('Nombre del producto'), 'Café');
    fireEvent.changeText(ui.getByLabelText('Precio en Bolívares (Bs)'), '10000');

    fireEvent.press(ui.getByText('USD ($)'));

    expect(ui.queryByLabelText('Precio en Bolívares (Bs)')).toBeNull();
    const usdInput = ui.getByLabelText('Precio en Dólares ($)');
    expect(usdInput.props.value).toBe('2,00');

    // Change USD to $4.50 => Bs. 225,00
    fireEvent.changeText(usdInput, '450');
    expect(ui.getByLabelText('Bs. 225,00')).toBeTruthy();

    fireEvent.press(ui.getByLabelText('Agregar Producto'));

    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Café',
      priceBs: 225,
      priceUsd: 4.5,
      priceBcv: 50,
      quantity: 1,
      supermarket: 'Central',
    });
  });

  it('updates quantity with Stepper and displays the multi-unit total preview', () => {
    const onSubmit = jest.fn();
    const ui = renderForm(<ProductForm supermarket="Excelsior" onSubmit={onSubmit} />);

    fireEvent.changeText(ui.getByLabelText('Nombre del producto'), 'Arroz');
    fireEvent.changeText(ui.getByLabelText('Precio en Bolívares (Bs)'), '10000');

    expect(ui.queryByText(/Total \(/)).toBeNull();

    fireEvent.press(ui.getByLabelText('Aumentar'));

    expect(ui.getByText('Total (2 uds)')).toBeTruthy();
    expect(ui.getByText('Bs. 200,00 · $ 4,00')).toBeTruthy();

    fireEvent.press(ui.getByLabelText('Agregar Producto'));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ quantity: 2 }));
  });

  it('validates missing name, missing price, and unavailable BCV rate', () => {
    const onSubmit = jest.fn();
    const ui = renderForm(<ProductForm supermarket="Excelsior" onSubmit={onSubmit} />);

    fireEvent.press(ui.getByLabelText('Agregar Producto'));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(ui.getByText('El nombre del producto es requerido')).toBeTruthy();
    expect(ui.getByText('Ingresa un precio válido mayor a 0')).toBeTruthy();

    mockedUseBCV.mockReturnValue({ ...baseBcvState, rate: null });
    const offlineUi = renderForm(<ProductForm supermarket="Excelsior" onSubmit={onSubmit} />);
    expect(offlineUi.getByText('Tasa BCV no disponible')).toBeTruthy();
    fireEvent.press(offlineUi.getByLabelText('Agregar Producto'));
    expect(offlineUi.getByText('Tasa de cambio no disponible. Verifica tu conexión.')).toBeTruthy();
  });

  it('pre-populates fields and submits edited values when initialData is provided', () => {
    const onSubmit = jest.fn();
    const ui = renderForm(
      <ProductForm
        supermarket="Excelsior"
        onSubmit={onSubmit}
        initialData={{
          name: 'Leche',
          priceBs: 150,
          priceUsd: 3,
          quantity: 2,
          supermarket: 'Excelsior',
        }}
      />
    );

    expect(ui.getByLabelText('Nombre del producto').props.value).toBe('Leche');
    expect(ui.getByLabelText('Precio en Bolívares (Bs)').props.value).toBe('150,00');
    expect(ui.getByText('Total (2 uds)')).toBeTruthy();

    fireEvent.press(ui.getByLabelText('Guardar cambios'));
    expect(onSubmit).toHaveBeenCalledWith({
      name: 'Leche',
      priceBs: 150,
      priceUsd: 3,
      priceBcv: 50,
      quantity: 2,
      supermarket: 'Excelsior',
    });
  });
});
