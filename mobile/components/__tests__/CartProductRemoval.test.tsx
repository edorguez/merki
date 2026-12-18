import { act, fireEvent, render } from '@testing-library/react-native';
import CartDetail from '@/app/(cart)/[id]';
import { ToastTestProvider } from '@/components/__tests__/toastTestUtils';
import { useCartStore } from '@/store/cartStore';
import {
  deleteCartProduct,
  getCartDetail,
  updateCartProductQuantity,
} from '@/services/cartService';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'local_cart' }),
  useRouter: () => ({ canGoBack: () => false, replace: mockReplace }),
}));
jest.mock('expo-network', () => ({ getNetworkStateAsync: async () => ({ isConnected: false }) }));
jest.mock('@/store/authStore', () => ({ useAuth: () => ({ user: { id: 'user' } }) }));
jest.mock('@/services/cartService', () => ({
  deleteCartProduct: jest.fn(),
  getCartDetail: jest.fn(),
  updateCartProductQuantity: jest.fn(),
}));
jest.mock('@/components/ads/useInterstitialAd', () => ({ useInterstitialAd: () => ({}) }));
jest.mock('@/components/ads/AdBanner', () => ({ AdBanner: () => null }));
jest.mock('@/components/cart/BudgetSummary', () => ({ BudgetSummary: () => null }));
jest.mock('@/components/cart/SupermarketHeader', () => ({ SupermarketHeader: () => null }));
jest.mock('@/components/cart/CartActionsNav', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    CartActionsNav: ({ onComplete }: { onComplete: () => void }) => (
      <Text onPress={onComplete}>Completar carrito</Text>
    ),
  };
});
jest.mock('@/components/cart/ProductForm', () => ({ ProductForm: () => null }));
jest.mock('@/components/shared/BottomSheetModal', () => ({ BottomSheetModal: () => null }));
jest.mock('@/components/cart/CompleteCartSheet', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    CompleteCartSheet: ({ open }: { open: boolean }) =>
      open ? <Text>Desliza para completar</Text> : null,
  };
});
jest.mock('@/components/cart/CartActionSheet', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    CartActionSheet: ({
      open,
      title,
      actions,
    }: {
      open: boolean;
      title: string;
      actions: { label: string; onPress?: () => void }[];
    }) =>
      open ? (
        <>
          <Text>{title}</Text>
          {actions.map(action => (
            <Text key={action.label} onPress={action.onPress}>
              {action.label}
            </Text>
          ))}
          <Text>Cancelar</Text>
        </>
      ) : null,
  };
});

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  useCartStore.setState({ carts: [], activeCartId: null, idAliases: {}, productIdAliases: {} });
  const store = useCartStore.getState();
  store.addCart({
    id: 'local_cart',
    name: 'Compra',
    supermarket: 'Mercado',
    supermarketId: 'market',
    products: [],
    totalBs: 0,
    totalUsd: 0,
    hasBudget: false,
    budgetBs: 0,
    budgetUsd: 0,
  });
  store.addProductToCart('local_cart', {
    id: 'local_item',
    productId: 'product',
    name: 'Arroz',
    supermarket: 'Mercado',
    priceBs: 125,
    priceUsd: 2,
    quantity: 2,
  });
});
afterEach(() => {
  jest.useRealTimers();
});

async function decreaseToOne() {
  const ui = render(<CartDetail />, { wrapper: ToastTestProvider });
  await act(async () => {});
  fireEvent.press(ui.getByLabelText('Disminuir'));
  expect(useCartStore.getState().carts[0].products[0].quantity).toBe(1);
  return ui;
}

it('deletes offline using reconciled IDs and cancels the pending quantity write', async () => {
  const ui = await decreaseToOne();
  act(() => {
    const store = useCartStore.getState();
    store.reconcileCartId('local_cart', 'server_cart', 'market');
    store.reconcileProductId('local_item', 'server_item');
  });
  fireEvent.press(ui.getByLabelText('Eliminar'));
  await ui.findByText('Sin productos');
  expect(deleteCartProduct).toHaveBeenCalledWith('server_item', 'user');
  expect(useCartStore.getState().carts[0]).toMatchObject({ products: [], totalBs: 0, totalUsd: 0 });
  act(() => {
    jest.advanceTimersByTime(1000);
  });
  expect(updateCartProductQuantity).not.toHaveBeenCalled();
});

it('blocks duplicate removal and checkout until deletion finishes', async () => {
  const ui = await decreaseToOne();
  let finish!: () => void;
  const pending = new Promise<void>(resolve => {
    finish = resolve;
  });
  jest.mocked(deleteCartProduct).mockReturnValueOnce(pending);
  fireEvent.press(ui.getByLabelText('Eliminar'));
  expect(ui.getByLabelText('Eliminar')).toBeDisabled();
  fireEvent.press(ui.getByLabelText('Eliminar'));
  expect(deleteCartProduct).toHaveBeenCalledTimes(1);
  fireEvent.press(ui.getByText('Completar carrito'));
  expect(ui.getByText('Espera a que termine la eliminación de productos')).toBeTruthy();
  expect(ui.queryByText('Desliza para completar')).toBeNull();
  await act(async () => {
    finish();
    await pending;
  });
  fireEvent.press(ui.getByText('Completar carrito'));
  expect(ui.getByText('Desliza para completar')).toBeTruthy();
});

it('keeps the last positive quantity after failure and allows retry without writing zero', async () => {
  const ui = await decreaseToOne();
  jest.mocked(deleteCartProduct).mockRejectedValueOnce(new Error('No se pudo eliminar'));
  fireEvent.press(ui.getByLabelText('Eliminar'));
  await ui.findByText('No se pudo eliminar');
  expect(useCartStore.getState().carts[0].products[0].quantity).toBe(1);
  expect(updateCartProductQuantity).toHaveBeenCalledWith(
    'local_item',
    expect.objectContaining({ quantity: 1 }),
    'user'
  );
  fireEvent.press(ui.getByLabelText('Eliminar'));
  await ui.findByText('Sin productos');
  expect(deleteCartProduct).toHaveBeenCalledTimes(2);
  expect(updateCartProductQuantity).toHaveBeenCalledTimes(1);
});

it('keeps Back available while loading a missing cart and after failure', async () => {
  useCartStore.setState({ carts: [] });
  jest.mocked(getCartDetail).mockRejectedValueOnce(new Error('Offline'));
  const ui = render(<CartDetail />, { wrapper: ToastTestProvider });
  expect(ui.getByRole('header', { name: 'Carrito' })).toBeVisible();
  expect(ui.getByRole('button', { name: 'Volver' })).toBeEnabled();
  expect(await ui.findByText('Carrito no encontrado')).toBeVisible();
  fireEvent.press(ui.getByRole('button', { name: 'Volver' }));
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
});
