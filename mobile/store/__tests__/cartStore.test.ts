import { useCartStore, type Cart } from '../cartStore';

function createBaseCart(overrides: Partial<Omit<Cart, 'createdAt'>> = {}): Omit<Cart, 'createdAt'> {
  return {
    id: 'local_cart_1',
    name: 'Compra semanal',
    supermarket: 'Central Madeirense',
    supermarketId: 'local_sup_1',
    products: [],
    totalBs: 0,
    totalUsd: 0,
    hasBudget: true,
    budgetBs: 5000,
    budgetUsd: 100,
    ...overrides,
  };
}

describe('cartStore', () => {
  beforeEach(() => {
    useCartStore.setState({
      carts: [],
      activeCartId: null,
      idAliases: {},
      productIdAliases: {},
      isLoading: false,
      pendingSyncCount: 0,
      lastSyncedAt: null,
    });
  });

  describe('integer-cent computeCartTotals()', () => {
    it('eliminates binary float drift across add, quantity update, and removal (no -0,00)', () => {
      const store = useCartStore.getState();

      store.addCart(createBaseCart());
      store.addProductToCart('local_cart_1', {
        id: 'local_p1',
        productId: 'prod_1',
        name: 'Harina',
        priceBs: 0.1,
        priceUsd: 0.1,
        quantity: 1,
        supermarket: 'Central Madeirense',
      });
      store.addProductToCart('local_cart_1', {
        id: 'local_p2',
        productId: 'prod_2',
        name: 'Arroz',
        priceBs: 0.2,
        priceUsd: 0.2,
        quantity: 1,
        supermarket: 'Central Madeirense',
      });

      let cart = useCartStore.getState().carts[0];
      expect(cart.totalBs).toBe(0.3);
      expect(cart.totalUsd).toBe(0.3);

      // Update quantity and verify exact cent multiplication
      store.updateProductQuantity('local_cart_1', 'local_p1', 3);
      cart = useCartStore.getState().carts[0];
      expect(cart.totalBs).toBe(0.5);
      expect(cart.totalUsd).toBe(0.5);

      // Remove all products — totals must be exact positive 0 (never -0)
      store.removeProductFromCart('local_cart_1', 'local_p1');
      store.removeProductFromCart('local_cart_1', 'local_p2');
      cart = useCartStore.getState().carts[0];
      expect(cart.totalBs).toBe(0);
      expect(cart.totalUsd).toBe(0);
      expect(Object.is(cart.totalBs, -0)).toBe(false);
      expect(Object.is(cart.totalUsd, -0)).toBe(false);
    });
  });

  describe('reconcileCartId() & resolveCartId()', () => {
    it('preserves localId lookup and updates activeCartId across local_ -> UUID sync', () => {
      const store = useCartStore.getState();

      store.addCart(createBaseCart({ id: 'local_cart_42', supermarketId: 'local_sup_42' }));
      store.setActiveCart('local_cart_42');

      store.reconcileCartId('local_cart_42', 'uuid-server-42', 'uuid-sup-42');

      const state = useCartStore.getState();
      expect(state.resolveCartId('local_cart_42')).toBe('uuid-server-42');
      expect(state.resolveCartId('uuid-server-42')).toBe('uuid-server-42');
      expect(state.activeCartId).toBe('uuid-server-42');
      expect(state.carts[0].id).toBe('uuid-server-42');
      expect(state.carts[0].localId).toBe('local_cart_42');
      expect(state.carts[0].supermarketId).toBe('uuid-sup-42');

      // Mutations targeting the old localId still find and update the reconciled cart
      store.addProductToCart('local_cart_42', {
        id: 'local_prod_1',
        productId: 'p1',
        name: 'Café',
        priceBs: 500,
        priceUsd: 10,
        quantity: 2,
        supermarket: 'Central Madeirense',
      });

      const updatedCart = useCartStore.getState().carts[0];
      expect(updatedCart.products).toHaveLength(1);
      expect(updatedCart.totalBs).toBe(1000);
      expect(updatedCart.totalUsd).toBe(20);
    });
  });
});
