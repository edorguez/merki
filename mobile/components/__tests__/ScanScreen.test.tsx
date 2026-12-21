import React from 'react';
import { Platform } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import ScanScreen from '@/app/(cart)/scan';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import type { BottomSheetModalProps } from '@/components/shared/BottomSheetModal';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ canGoBack: () => false, replace: mockReplace }),
}));
const mockPermission = jest.fn();
const mockCapture = jest.fn();
const mockScan = jest.fn();
const mockCrop = jest.fn();
const mockAdd = jest.fn();
const mockUpdateCart = jest.fn();
let mockRate: number | null;

jest.mock('expo-camera', () => {
  const React = jest.requireActual('react') as typeof import('react');
  const { View } = jest.requireActual('react-native');
  return {
    Camera: { requestCameraPermissionsAsync: () => mockPermission() },
    CameraView: ({ ref, facing }: { ref: React.Ref<unknown>; facing: string }) => {
      React.useImperativeHandle(ref, () => ({ takePictureAsync: mockCapture }));
      return <View testID={`camera-${facing}`} />;
    },
  };
});
jest.mock('@/lib/ocr', () => ({
  preprocessImage: (...args: unknown[]) => mockCrop(...args),
  scanImage: (...args: unknown[]) => mockScan(...args),
}));
jest.mock('@/store/authStore', () => ({ useAuth: () => ({ user: { id: 'user' } }) }));
jest.mock('@/store/bcvStore', () => ({
  useBCV: () => ({ rate: mockRate ? { usdRate: mockRate } : null }),
}));
jest.mock('@/store/cartStore', () => ({
  useCartStore: () => ({
    activeCartId: 'cart',
    carts: [{ id: 'cart', supermarketId: 'shop' }],
    addProductToCart: mockUpdateCart,
  }),
}));
jest.mock('@/services/cartService', () => ({
  addCartProduct: (...args: unknown[]) => mockAdd(...args),
}));
jest.mock('@/components/ads/useInterstitialAd', () => ({
  useInterstitialAd: () => ({ show: jest.fn() }),
}));
jest.mock('@/utils/storage', () => ({ safeGetItem: jest.fn(), safeSetItem: jest.fn() }));
jest.mock('@/lib/toast', () => ({ showToast: { success: jest.fn(), fromError: jest.fn() } }));
// Simulate native sheet visibility without gesture or animation timing.
jest.mock('@/components/shared/BottomSheetModal', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    BottomSheetModal: ({ open, title, children, footer }: BottomSheetModalProps) =>
      open ? (
        <>
          <Text>{title}</Text>
          {children}
          {footer}
        </>
      ) : null,
  };
});

const product = { productName: 'Arroz', price: 100, priceBs: 100, priceUsd: 2 };

async function mountScanner() {
  render(
    <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}>
      <MerkiKitProvider>
        <ScanScreen />
      </MerkiKitProvider>
    </SafeAreaInsetsContext.Provider>
  );
  await act(async () => {});
}

function capture() {
  fireEvent.press(screen.getByRole('button', { name: /Escanear/ }));
}

async function submit() {
  await act(async () => {
    fireEvent.press(screen.getByLabelText('Añadir al carrito'));
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockRate = 50;
  mockPermission.mockResolvedValue({ status: 'granted' });
  mockCapture.mockResolvedValue({ uri: 'file://photo', width: 1000, height: 2000 });
  mockCrop.mockResolvedValue('file://crop');
  mockScan.mockResolvedValue(product);
  mockAdd.mockImplementation(async data => ({ ...data, id: 'item' }));
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('keeps the camera unavailable when permission is denied', async () => {
  mockPermission.mockResolvedValueOnce({ status: 'denied' });
  await mountScanner();
  expect(screen.getByText('Sin acceso a la cámara')).toBeTruthy();
  expect(screen.getByRole('header', { name: 'Escanear' })).toBeVisible();
  expect(screen.queryByRole('button', { name: /Escanear/ })).toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'Volver' }));
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(cart)/[id]', params: { id: 'cart' } });
});

it('flips before capture, locks controls while processing and uses a centered fallback crop', async () => {
  let finish!: (value: typeof product) => void;
  mockScan.mockReturnValueOnce(
    new Promise(resolve => {
      finish = resolve;
    })
  );
  await mountScanner();
  fireEvent.press(screen.getByLabelText('Cambiar cámara'));
  expect(screen.getByTestId('camera-front')).toBeTruthy();
  await act(async () => capture());
  expect(screen.getByLabelText('Cambiar cámara')).toBeDisabled();
  expect(screen.getByRole('button', { name: /Escanear/ })).toBeDisabled();
  expect(mockCrop).toHaveBeenCalledWith('file://photo', {
    originX: 200,
    originY: 400,
    width: 600,
    height: 1200,
  });
  await act(async () => finish(product));
  fireEvent.press(screen.getByLabelText('Reintentar'));
  expect(screen.getByLabelText('Cambiar cámara')).toBeEnabled();
  expect(mockAdd).not.toHaveBeenCalled();
});

it.each([
  ['ios', { originX: 100, originY: 475, width: 800, height: 450 }],
  ['android', { originX: 43, originY: 400, width: 914, height: 514 }],
] as const)(
  'maps the measured frame to the %s photo and adds the detected product',
  async (os, crop) => {
    jest.replaceProperty(Platform, 'OS', os);
    await mountScanner();
    // 400x700 preview and 1000x2000 photo: iOS fills, Android fits.
    fireEvent(screen.getByTestId('scan-camera'), 'layout', {
      nativeEvent: { layout: { width: 400, height: 700 } },
    });
    fireEvent(screen.getByTestId('scan-row'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 140 } },
    });
    const frame = screen.getByTestId('scan-frame');
    expect(frame).toHaveStyle({ width: '80%', height: 180, maxWidth: 380 });
    fireEvent(frame, 'layout', {
      nativeEvent: { layout: { x: 40, y: 0, width: 320, height: 180 } },
    });
    await act(async () => capture());
    expect(mockCrop).toHaveBeenCalledWith('file://photo', crop);
    expect(mockScan).toHaveBeenCalledWith('file://crop', { skipPreprocess: true });
    expect(screen.getByLabelText('Etiqueta escaneada').props.source.uri).toBe('file://crop');
    expect(screen.getByText('Arroz')).toBeTruthy();
    expect(screen.getByText('Bs. 100,00')).toBeTruthy();
    expect(screen.getByText('$ 2,00')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Aumentar'));
    await submit();
    expect(mockAdd).toHaveBeenCalledWith(
      {
        cartId: 'cart',
        supermarketId: 'shop',
        name: 'Arroz',
        priceBs: 100,
        priceUsd: 2,
        priceBcv: 50,
        quantity: 2,
        isManualEntry: false,
      },
      'user'
    );
    expect(mockUpdateCart).toHaveBeenCalledWith(
      'cart',
      expect.objectContaining({ id: 'item', quantity: 2 })
    );
    expect(screen.queryByText('Producto detectado')).toBeNull();
    await act(async () => capture());
    await submit();
    expect(mockAdd).toHaveBeenLastCalledWith(expect.objectContaining({ quantity: 1 }), 'user');
  }
);

async function manual() {
  await act(async () => capture());
  fireEvent.press(screen.getByLabelText('Ingreso manual'));
}

it.each(['BS', 'USD'])('retries a miss and enters a valid %s price manually', async currency => {
  mockScan.mockResolvedValue({ warning: true });
  await mountScanner();
  await act(async () => capture());
  fireEvent.press(screen.getByLabelText('Reintentar'));
  expect(screen.queryByText('Producto no detectado')).toBeNull();
  await manual();
  fireEvent.changeText(screen.getByLabelText('Nombre del producto'), ' Café ');
  if (currency === 'USD') {
    fireEvent.press(screen.getByText('USD ($)'));
    fireEvent.changeText(screen.getByLabelText('Precio en Dólares ($)'), '200');
    expect(screen.getByLabelText('Precio en Dólares ($)')).toHaveAccessibilityValue({
      text: '2,00',
    });
  } else {
    fireEvent.changeText(screen.getByLabelText('Precio en Bolívares (Bs)'), '10000');
    expect(screen.getByLabelText('Precio en Bolívares (Bs)')).toHaveAccessibilityValue({
      text: '100,00',
    });
  }
  fireEvent.press(screen.getByLabelText('Aumentar'));
  expect(screen.getByText('Bs. 200,00 · $ 4,00')).toBeTruthy();
  await submit();
  expect(mockAdd).toHaveBeenCalledWith(
    {
      cartId: 'cart',
      supermarketId: 'shop',
      name: 'Café',
      priceBs: 100,
      priceUsd: 2,
      priceBcv: 50,
      quantity: 2,
      isManualEntry: true,
    },
    'user'
  );
  expect(screen.queryByText('Ingreso manual')).toBeNull();
  await manual();
  expect(screen.getByLabelText('Nombre del producto').props.value).toBe('');
  expect(screen.getByLabelText('Precio en Bolívares (Bs)')).toHaveDisplayValue('');
  expect(screen.getByLabelText('Precio en Bolívares (Bs)')).toHaveProp('accessibilityValue', {
    text: '',
  });
  expect(screen.queryByText('Total (2 uds)')).toBeNull();
});

it('rejects missing name, zero price, and unavailable rate', async () => {
  mockScan.mockResolvedValue({ price: 0 });
  await mountScanner();
  await manual();
  await submit();
  expect(screen.getByText('El nombre del producto es requerido')).toBeTruthy();
  fireEvent.changeText(screen.getByLabelText('Nombre del producto'), 'Sal');
  fireEvent.changeText(screen.getByLabelText('Precio en Bolívares (Bs)'), '0');
  await submit();
  expect(screen.getByText('Ingresa un precio válido')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Cancelar'));
  mockRate = null;
  await manual();
  fireEvent.changeText(screen.getByLabelText('Nombre del producto'), 'Sal');
  await submit();
  expect(screen.getByText('Tasa de cambio no disponible. Verifica tu conexión.')).toBeTruthy();
  expect(mockAdd).not.toHaveBeenCalled();
});

it.each(['detected', 'manual'])(
  'prevents duplicate writes while adding a %s product',
  async mode => {
    let finish!: () => void;
    const pending = new Promise<void>(resolve => {
      finish = resolve;
    });
    mockAdd.mockImplementationOnce(async data => {
      await pending;
      return { ...data, id: 'item' };
    });
    await mountScanner();
    if (mode === 'manual') {
      mockScan.mockResolvedValueOnce({ warning: true });
      await manual();
      fireEvent.changeText(screen.getByLabelText('Nombre del producto'), 'Arroz');
      fireEvent.changeText(screen.getByLabelText('Precio en Bolívares (Bs)'), '10000');
    } else {
      await act(async () => capture());
    }

    await submit();
    await submit();
    expect(mockAdd).toHaveBeenCalledTimes(1);
    expect(mockUpdateCart).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(mockUpdateCart).toHaveBeenCalledTimes(1);
  }
);
