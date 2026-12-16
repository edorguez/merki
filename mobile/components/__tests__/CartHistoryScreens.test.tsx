import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import HistoryTab from '@/app/(tabs)/history';
import {
  LatestCartsSection,
  type LatestCartsSectionRef,
} from '@/components/home/LatestCartsSection';
import { Carousel } from '@/components/kit/ui/carousel';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { getCarts, type GetCartsResult } from '@/services/historyService';
import { historyCart } from './historyFixture';

const mockPush = jest.fn();
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, navigate: mockNavigate }) }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('@/components/ads/AdBanner', () => ({ AdBanner: () => null }));
jest.mock('@/store/authStore', () => ({
  useAuth: () => ({ user: { id: 'user' }, isLoading: false }),
}));
jest.mock('@/services/historyService', () => ({ getCarts: jest.fn() }));

const load = jest.mocked(getCarts);
const active = { ...historyCart, id: 'cart-2', supermarketName: 'Unicasa', isActive: true };
const config = { wrapper: MerkiKitProvider };
beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  load.mockResolvedValue({ carts: [], isOffline: false });
});
afterEach(() => {
  jest.useRealTimers();
});

it('shows a Home hint for zero carts and refreshes into one directly accessible active cart', async () => {
  const ref = React.createRef<LatestCartsSectionRef>();
  const ui = render(<LatestCartsSection ref={ref} userId="user" />, config);
  expect(await ui.findByText('Aún no tienes carritos')).toBeTruthy();
  expect(ui.queryByLabelText('Ver todos')).toBeNull();
  expect(load).toHaveBeenCalledWith('user', 5);
  load.mockResolvedValueOnce({ carts: [active], isOffline: true });
  await act(async () => {
    await ref.current?.refresh();
  });
  expect(ui.UNSAFE_queryByType(Carousel)).toBeNull();
  fireEvent.press(ui.getByText('Continuar compra'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(cart)/[id]', params: { id: active.id } });
  fireEvent.press(ui.getByLabelText('Ver todos'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/history' });
});

it('places all recent carts inside one carousel and opens the right cart', async () => {
  load.mockResolvedValueOnce({ carts: [active, historyCart], isOffline: false });
  const ui = render(<LatestCartsSection userId="user" />, config);
  await ui.findByLabelText('Ver todos');
  const carousel = ui.UNSAFE_getByType(Carousel);
  fireEvent(carousel.findAll(node => typeof node.props.onLayout === 'function')[0], 'layout', {
    nativeEvent: { layout: { width: 320 } },
  });
  expect(ui.getAllByText(active.supermarketName)).toHaveLength(1);
  expect(ui.getAllByText(historyCart.supermarketName)).toHaveLength(1);
  expect(ui.queryByText('Total USD')).toBeNull();
  fireEvent.press(ui.getByText('Ver detalles'));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(cart)/[id]',
    params: { id: historyCart.id },
  });
});

it('ignores a late response after switching accounts', async () => {
  let resolve!: (value: GetCartsResult) => void;
  load.mockImplementationOnce(
    () =>
      new Promise(done => {
        resolve = done;
      })
  );
  const ui = render(<LatestCartsSection userId="user" />, config);
  ui.rerender(<LatestCartsSection userId="another" />);
  await ui.findByText('Aún no tienes carritos');
  await act(async () => resolve({ carts: [historyCart], isOffline: false }));
  expect(ui.queryByText(historyCart.supermarketName)).toBeNull();
  expect(ui.getByText('Aún no tienes carritos')).toBeTruthy();
});

it('distinguishes empty offline history and offers a route home', async () => {
  load.mockResolvedValueOnce({ carts: [], isOffline: true });
  const ui = render(<HistoryTab />, config);
  expect(await ui.findByText('No hay carritos guardados en este dispositivo')).toBeTruthy();
  expect(load).toHaveBeenCalledWith('user', undefined);
  fireEvent.press(ui.getByLabelText('Ir a Inicio'));
  expect(mockNavigate).toHaveBeenCalledWith('/(tabs)');
});

it('retries failed history and opens a cart from the full list', async () => {
  load
    .mockRejectedValueOnce(new Error('Read failed'))
    .mockResolvedValueOnce({ carts: [historyCart, active], isOffline: true });
  const ui = render(<HistoryTab />, config);
  fireEvent.press(await ui.findByLabelText('Reintentar'));
  fireEvent.press(await ui.findByText(historyCart.supermarketName));
  expect(ui.getAllByText('Total USD')).toHaveLength(2);
  expect(ui.getByText('Datos locales sin conexión')).toBeTruthy();
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/(cart)/[id]',
    params: { id: historyCart.id },
  });
});
