import { act, fireEvent, render, screen } from '@testing-library/react-native';
import CheckoutSuccess from '@/app/(cart)/checkout-success';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { type Cart, useCartStore } from '@/store/cartStore';

const mockReplace = jest.fn();
let mockCartId: string | undefined;
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => ({ cartId: mockCartId }),
}));

const cart: Cart = {
  id: 'local_1',
  name: 'Compras',
  supermarket: 'Mercado',
  supermarketId: 'market',
  products: [
    {
      id: 'line',
      productId: 'product',
      name: 'Arroz',
      supermarket: 'Mercado',
      quantity: 2,
      priceBs: 100,
      priceUsd: 1,
    },
  ],
  totalBs: 200,
  totalUsd: 2,
  hasBudget: false,
  budgetBs: 0,
  budgetUsd: 0,
  completed: true,
  createdAt: '2026-12-19',
};

beforeEach(() => {
  mockReplace.mockClear();
  useCartStore.getState().reset();
  useCartStore.setState({ carts: [cart, { ...cart, id: 'active', completed: false }] });
});

it('keeps the local checkout summary visible when sync replaces the ID', async () => {
  mockCartId = cart.id;
  render(<CheckoutSuccess />, { wrapper: MerkiKitProvider });
  expect(screen.getByText('Mercado')).toBeTruthy();
  expect(screen.getByText('1 producto')).toBeTruthy();
  await act(async () => useCartStore.getState().reconcileCartId(cart.id, 'server_1'));
  expect(screen.getByText('Bs. 200,00')).toBeTruthy();
  expect(screen.getByText('$ 2,00')).toBeTruthy();
  fireEvent.press(screen.getByLabelText('Ir al inicio'));
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
});

it.each([undefined, 'unknown', 'active'])('omits the summary for cart ID %s', id => {
  mockCartId = id;
  render(<CheckoutSuccess />, { wrapper: MerkiKitProvider });
  expect(screen.getByText('¡Carrito completado!')).toBeTruthy();
  expect(screen.queryByText('Total estimado')).toBeNull();
  expect(screen.getByLabelText('Ir al inicio')).toBeEnabled();
});
