import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fromCents, toCents } from '../utils/priceUtils';

export interface CartProduct {
  id: string;
  localId?: string;
  productId: string;
  name: string;
  priceBs: number;
  priceUsd: number;
  quantity: number;
  supermarket: string;
  productImageUrl?: string;
}

export interface Cart {
  id: string;
  localId?: string;
  name: string;
  supermarket: string;
  supermarketId: string;
  products: CartProduct[];
  totalBs: number;
  totalUsd: number;
  hasBudget: boolean;
  budgetBs: number;
  budgetUsd: number;
  createdAt: string;
  completed?: boolean;
  completedAt?: string;
}

interface CartState {
  carts: Cart[];
  activeCartId: string | null;
  idAliases: Record<string, string>;
  productIdAliases: Record<string, string>;
  isLoading: boolean;
  pendingSyncCount: number;
  lastSyncedAt: string | null;
  setPendingSyncCount: (count: number) => void;
  setLastSyncedAt: (date: string) => void;
  resolveCartId: (id: string) => string;
  resolveProductId: (id: string) => string;
  reconcileCartId: (oldId: string, newId: string, serverSupermarketId?: string) => void;
  reconcileProductId: (oldId: string, newId: string, serverProductId?: string) => void;
  reconcileSupermarketId: (oldId: string, newId: string) => void;
  addCart: (cart: Omit<Cart, 'createdAt'>) => void;
  updateCart: (id: string, updates: Partial<Cart>) => void;
  deleteCart: (id: string) => void;
  setActiveCart: (id: string | null) => void;
  addProductToCart: (cartId: string, product: CartProduct | Omit<CartProduct, 'id'>) => void;
  removeProductFromCart: (cartId: string, productId: string) => void;
  updateProductQuantity: (cartId: string, productId: string, newQuantity: number) => void;
  updateProduct: (cartId: string, productId: string, updates: Partial<CartProduct>) => void;
  completeCart: (id: string) => void;
  reset: () => void;
}

const storage = createJSONStorage(() => AsyncStorage);

const matchesCart = (cart: Cart, id: string): boolean => cart.id === id || cart.localId === id;
const matchesProduct = (product: CartProduct, id: string): boolean =>
  product.id === id || product.localId === id;

function computeCartTotals(products: CartProduct[]): { totalBs: number; totalUsd: number } {
  let totalBsCents = 0;
  let totalUsdCents = 0;
  for (const product of products) {
    totalBsCents += toCents(product.priceBs) * product.quantity;
    totalUsdCents += toCents(product.priceUsd) * product.quantity;
  }
  return {
    totalBs: fromCents(totalBsCents),
    totalUsd: fromCents(totalUsdCents),
  };
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      carts: [],
      activeCartId: null,
      idAliases: {},
      productIdAliases: {},
      isLoading: false,
      pendingSyncCount: 0,
      lastSyncedAt: null,

      setPendingSyncCount: count => set({ pendingSyncCount: count }),
      setLastSyncedAt: date => set({ lastSyncedAt: date }),

      resolveCartId: id => {
        if (!id) return id;
        const state = get();
        const aliased = state.idAliases[id];
        if (aliased) return aliased;
        const matched = state.carts.find(c => c.localId === id);
        return matched ? matched.id : id;
      },

      resolveProductId: id => {
        if (!id) return id;
        const state = get();
        const aliased = state.productIdAliases[id];
        if (aliased) return aliased;
        for (const cart of state.carts) {
          const matched = cart.products.find(p => p.localId === id);
          if (matched) return matched.id;
        }
        return id;
      },

      reconcileCartId: (oldId, newId, serverSupermarketId) =>
        set(state => ({
          idAliases: oldId !== newId ? { ...state.idAliases, [oldId]: newId } : state.idAliases,
          carts: state.carts.map(cart =>
            matchesCart(cart, oldId)
              ? {
                  ...cart,
                  id: newId,
                  localId: cart.localId ?? oldId,
                  supermarketId: serverSupermarketId ?? cart.supermarketId,
                }
              : cart
          ),
          activeCartId: state.activeCartId === oldId ? newId : state.activeCartId,
        })),

      reconcileProductId: (oldId, newId, serverProductId) =>
        set(state => ({
          productIdAliases:
            oldId !== newId
              ? { ...state.productIdAliases, [oldId]: newId }
              : state.productIdAliases,
          carts: state.carts.map(cart => {
            if (!cart.products.some(p => matchesProduct(p, oldId))) return cart;
            return {
              ...cart,
              products: cart.products.map(p =>
                matchesProduct(p, oldId)
                  ? {
                      ...p,
                      id: newId,
                      localId: p.localId ?? oldId,
                      productId: serverProductId || p.productId,
                    }
                  : p
              ),
            };
          }),
        })),

      reconcileSupermarketId: (oldId, newId) =>
        set(state => ({
          carts: state.carts.map(cart =>
            cart.supermarketId === oldId ? { ...cart, supermarketId: newId } : cart
          ),
        })),

      addCart: cart =>
        set(state => {
          const totals = computeCartTotals(cart.products);
          return {
            carts: [
              ...state.carts,
              {
                ...cart,
                totalBs: totals.totalBs,
                totalUsd: totals.totalUsd,
                localId: cart.localId ?? (cart.id.startsWith('local_') ? cart.id : undefined),
                createdAt: new Date().toISOString(),
              },
            ],
          };
        }),
      updateCart: (id, updates) =>
        set(state => ({
          carts: state.carts.map(cart => {
            if (!matchesCart(cart, id)) return cart;
            const next = { ...cart, ...updates };
            if (updates.products) {
              const totals = computeCartTotals(updates.products);
              next.totalBs = totals.totalBs;
              next.totalUsd = totals.totalUsd;
            }
            return next;
          }),
        })),
      deleteCart: id =>
        set(state => {
          const target = state.carts.find(cart => matchesCart(cart, id));
          const resolvedTargetId = target?.id ?? id;
          return {
            carts: state.carts.filter(cart => !matchesCart(cart, id)),
            activeCartId:
              state.activeCartId === id || state.activeCartId === resolvedTargetId
                ? null
                : state.activeCartId,
          };
        }),
      setActiveCart: id => set({ activeCartId: id }),
      addProductToCart: (cartId, product) =>
        set(state => ({
          carts: state.carts.map(cart => {
            if (!matchesCart(cart, cartId)) return cart;
            const productId = (product as CartProduct).id || Date.now().toString();
            const existingLocalId = (product as CartProduct).localId;
            const updatedProducts: CartProduct[] = [
              ...cart.products,
              {
                ...product,
                id: productId,
                localId:
                  existingLocalId ?? (productId.startsWith('local_') ? productId : undefined),
              },
            ];
            const { totalBs, totalUsd } = computeCartTotals(updatedProducts);
            return {
              ...cart,
              products: updatedProducts,
              totalBs,
              totalUsd,
            };
          }),
        })),
      removeProductFromCart: (cartId, productId) =>
        set(state => ({
          carts: state.carts.map(cart => {
            if (!matchesCart(cart, cartId)) return cart;

            const productToRemove = cart.products.find(p => matchesProduct(p, productId));
            if (!productToRemove) return cart;

            const updatedProducts = cart.products.filter(p => !matchesProduct(p, productId));
            const { totalBs, totalUsd } = computeCartTotals(updatedProducts);

            return {
              ...cart,
              products: updatedProducts,
              totalBs,
              totalUsd,
            };
          }),
        })),
      updateProductQuantity: (cartId, productId, newQuantity) =>
        set(state => {
          if (__DEV__) {
            const target = state.carts.find(c => matchesCart(c, cartId));
            const idx = target?.products.findIndex(p => matchesProduct(p, productId)) ?? -1;
            console.log('[store] updateProductQuantity', {
              cartId,
              productId,
              newQuantity,
              found: idx !== -1,
              cartTotalBs: target?.totalBs,
              oldQty: idx !== -1 ? target!.products[idx].quantity : undefined,
              priceBs: idx !== -1 ? target!.products[idx].priceBs : undefined,
            });
          }
          return {
            carts: state.carts.map(cart => {
              if (!matchesCart(cart, cartId)) return cart;

              const productIdx = cart.products.findIndex(p => matchesProduct(p, productId));
              if (productIdx === -1) return cart;

              const oldProduct = cart.products[productIdx];
              const updatedProducts = [...cart.products];
              updatedProducts[productIdx] = { ...oldProduct, quantity: newQuantity };
              const { totalBs, totalUsd } = computeCartTotals(updatedProducts);

              return {
                ...cart,
                products: updatedProducts,
                totalBs,
                totalUsd,
              };
            }),
          };
        }),
      updateProduct: (cartId, productId, updates) =>
        set(state => ({
          carts: state.carts.map(cart => {
            if (!matchesCart(cart, cartId)) return cart;

            const idx = cart.products.findIndex(p => matchesProduct(p, productId));
            if (idx === -1) return cart;

            const oldProduct = cart.products[idx];
            const newProduct = { ...oldProduct, ...updates };
            const updatedProducts = [...cart.products];
            updatedProducts[idx] = newProduct;
            const { totalBs, totalUsd } = computeCartTotals(updatedProducts);

            return {
              ...cart,
              products: updatedProducts,
              totalBs,
              totalUsd,
            };
          }),
        })),
      completeCart: id =>
        set(state => ({
          carts: state.carts.map(cart =>
            matchesCart(cart, id)
              ? { ...cart, completed: true, completedAt: new Date().toISOString() }
              : cart
          ),
        })),
      reset: () =>
        set({
          carts: [],
          activeCartId: null,
          idAliases: {},
          productIdAliases: {},
          isLoading: false,
          pendingSyncCount: 0,
          lastSyncedAt: null,
        }),
    }),
    {
      name: '@merki_cart_store',
      version: 2,
      storage,
      partialize: state => ({
        carts: state.carts,
        activeCartId: state.activeCartId,
        lastSyncedAt: state.lastSyncedAt,
      }),
      migrate: (persisted: unknown) => {
        const state = persisted as Record<string, unknown>;
        if (state.carts && Array.isArray(state.carts)) {
          for (const cart of state.carts as Array<Record<string, unknown>>) {
            if (cart.createdAt instanceof Date) {
              cart.createdAt = (cart.createdAt as Date).toISOString();
            }
            if (cart.completedAt instanceof Date) {
              cart.completedAt = (cart.completedAt as Date).toISOString();
            }
            if (typeof cart.hasBudget !== 'boolean') {
              cart.hasBudget = true;
            }
          }
        }
        return persisted as CartState;
      },
    }
  )
);
