import { render } from '@testing-library/react-native';
import { SupermarketHeader } from '@/components/cart/SupermarketHeader';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';

it('keeps the active cart badge separate from the changing product count', () => {
  const header = (count: number) => (
    <SupermarketHeader cartId="local_cart" supermarket="Mercado Central" productCount={count} />
  );
  const ui = render(header(0), { wrapper: MerkiKitProvider });

  expect(ui.getByText('Mercado Central')).toBeTruthy();
  expect(ui.getByLabelText('Carrito activo')).toBeTruthy();
  expect(ui.queryByText(/•/)).toBeNull();
  expect(ui.getByText('0 productos')).toBeTruthy();

  ui.rerender(header(1));
  expect(ui.getByText('1 producto')).toBeTruthy();
  ui.rerender(header(12));
  expect(ui.getByText('12 productos')).toBeTruthy();
  expect(ui.getByLabelText('Carrito activo')).toBeTruthy();
});

it('shows the completed state with the success badge tone', () => {
  const ui = render(
    <SupermarketHeader
      cartId="local_cart"
      supermarket="Mercado Central"
      productCount={4}
      completed
    />,
    { wrapper: MerkiKitProvider }
  );

  expect(ui.getByLabelText('Carrito completado')).toBeTruthy();
  expect(ui.getByText('4 productos')).toBeTruthy();
});
