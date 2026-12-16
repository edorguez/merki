import { View, Text, FlatList, type ListRenderItem } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCartStore, type Cart, type CartProduct } from '../../store/cartStore';
import { theme } from '../../styles/theme';
import { createCartDetailStyles } from '../../styles/cartDetailStyles';
import { CartProductCard } from '../../components/cart/CartProductCard';
import { BudgetSummary } from '../../components/cart/BudgetSummary';
import { SupermarketHeader } from '../../components/cart/SupermarketHeader';
import { TopAppBar } from '../../components/shared/TopAppBar';
import { BottomSheetModal } from '../../components/shared/BottomSheetModal';
import { CartActionSheet } from '../../components/cart/CartActionSheet';
import { Icon } from '../../components/shared/Icon';
import { FadeIn } from '../../components/shared/FadeIn';
import { Skeleton } from '../../components/shared/Skeleton';
import { Toast } from '../../components/shared/Toast';
import { ProductForm } from '../../components/cart/ProductForm';
import { CartActionsNav } from '../../components/cart/CartActionsNav';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { MaterialIcons } from '@expo/vector-icons';
import {
  getCartDetail,
  addCartProduct,
  updateCartProduct,
  updateCartProductQuantity,
  deleteCartProduct,
  checkoutCart,
} from '../../services/cartService';
import { useAuth } from '../../store/authStore';
import { useInterstitialAd } from '../../components/ads/useInterstitialAd';
import { AdBanner } from '../../components/ads/AdBanner';
import type { ApiCartDetailResponse } from '../../types';

const styles = createCartDetailStyles(theme);
const productKeyExtractor = (item: CartProduct) => item.localId ?? item.id;
const productSeparatorStyle = { height: theme.spacing.xs };
const ProductSeparator = () => <View style={productSeparatorStyle} />;

export default function CartDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    carts,
    resolveCartId,
    addCart,
    addProductToCart,
    setActiveCart,
    updateProduct,
    updateProductQuantity,
    removeProductFromCart,
    completeCart,
  } = useCartStore();
  const { user } = useAuth();
  const { show: showInterstitialAd } = useInterstitialAd();
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [isLoadingFromApi, setIsLoadingFromApi] = useState(false);
  const [, setIsSubmitting] = useState(false);
  const [showActionSheet, setShowActionSheet] = useState(false);
  const [showCompleteCartSheet, setShowCompleteCartSheet] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<CartProduct | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<CartProduct | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const resolvedId = id ? resolveCartId(id) : '';
  const cart = carts.find((c: Cart) => c.id === resolvedId || c.id === id || c.localId === id);

  useEffect(() => {
    if (cart?.id) {
      setActiveCart(cart.id);
    } else if (resolvedId) {
      setActiveCart(resolvedId);
    }
  }, [cart?.id, resolvedId, setActiveCart]);

  useEffect(() => {
    if (!id || !user?.id) return;

    const exists = carts.some(c => c.id === resolvedId || c.id === id || c.localId === id);
    if (!exists) {
      setIsLoadingFromApi(true);
      getCartDetail(resolvedId || id, user.id)
        .then((apiCart: ApiCartDetailResponse) => {
          addCart({
            id: apiCart.id,
            localId: apiCart.id.startsWith('local_') ? apiCart.id : undefined,
            name: apiCart.supermarketName,
            supermarket: apiCart.supermarketName,
            supermarketId: apiCart.supermarketId,
            products: apiCart.products.map(product => ({
              id: product.id,
              localId: product.id.startsWith('local_') ? product.id : undefined,
              productId: product.productId,
              name: product.name,
              priceBs: product.priceBs,
              priceUsd: product.priceUsd,
              quantity: product.quantity,
              supermarket: apiCart.supermarketName,
              productImageUrl: product.imageUrl || undefined,
            })),
            totalBs: apiCart.totalEstimatedBs ?? 0,
            totalUsd: apiCart.totalEstimatedUsd ?? 0,
            hasBudget: apiCart.hasBudget,
            budgetBs: apiCart.budgetBs ?? 0,
            budgetUsd: apiCart.budgetUsd ?? 0,
          });
        })
        .catch(() => {})
        .finally(() => setIsLoadingFromApi(false));
    }
  }, [id, resolvedId, user?.id, addCart, carts]);

  const handleScanPress = () => {
    router.push('/(cart)/scan');
  };

  const handleAddProduct = async (product: {
    name: string;
    priceBs: number;
    priceUsd: number;
    priceBcv: number;
    quantity: number;
    supermarket: string;
  }) => {
    if (!cart || !user?.id) return;

    setShowAddProduct(false);

    setIsSubmitting(true);
    try {
      const liveCartId = useCartStore.getState().resolveCartId(cart.id);
      const result = await addCartProduct(
        {
          cartId: liveCartId,
          supermarketId: cart.supermarketId,
          name: product.name,
          priceUsd: product.priceUsd,
          priceBs: product.priceBs,
          priceBcv: product.priceBcv,
          quantity: product.quantity,
          isManualEntry: true,
        },
        user.id
      );

      addProductToCart(liveCartId, {
        id: result.id,
        localId: result.id.startsWith('local_') ? result.id : undefined,
        productId: result.productId,
        name: result.name,
        priceBs: result.priceBs,
        priceUsd: result.priceUsd,
        quantity: result.quantity,
        supermarket: product.supermarket,
        productImageUrl: result.imageUrl || undefined,
      });
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Error al agregar producto');
    } finally {
      setIsSubmitting(false);
    }
  };

  const cartRef = useRef<Cart | null>(null);
  const userRef = useRef(user);

  const syncDebounceMapRef = useRef<
    Map<string, { timer: ReturnType<typeof setTimeout>; flush: () => Promise<void> }>
  >(new Map());

  const cancelPendingQuantitySync = useCallback((productId: string) => {
    const store = useCartStore.getState();
    const resolvedProductId = store.resolveProductId(productId);
    const productObj = cartRef.current?.products.find(
      p =>
        p.id === productId ||
        p.localId === productId ||
        p.id === resolvedProductId ||
        p.localId === resolvedProductId
    );

    const candidateKeys = new Set<string>([productId, resolvedProductId]);
    if (productObj?.id) candidateKeys.add(productObj.id);
    if (productObj?.localId) candidateKeys.add(productObj.localId);

    for (const key of candidateKeys) {
      const pending = syncDebounceMapRef.current.get(key);
      if (pending) {
        clearTimeout(pending.timer);
        syncDebounceMapRef.current.delete(key);
      }
    }
  }, []);

  const flushPendingQuantityUpdates = useCallback(async () => {
    const entries = Array.from(syncDebounceMapRef.current.values());
    syncDebounceMapRef.current.clear();
    for (const entry of entries) {
      clearTimeout(entry.timer);
    }
    await Promise.all(entries.map(entry => entry.flush()));
  }, []);

  useEffect(() => {
    return () => {
      void flushPendingQuantityUpdates();
    };
  }, [flushPendingQuantityUpdates]);

  const handleEditProduct = async (product: {
    name: string;
    priceBs: number;
    priceUsd: number;
    priceBcv: number;
    quantity: number;
    supermarket: string;
  }) => {
    if (!cart || !editingProduct || !user?.id) return;

    setIsSubmitting(true);
    try {
      const store = useCartStore.getState();
      const liveCartId = store.resolveCartId(cart.id);
      const productKey = editingProduct.localId ?? editingProduct.id;
      const liveProductId = store.resolveProductId(productKey);
      cancelPendingQuantitySync(productKey);
      if (editingProduct.id !== productKey) {
        cancelPendingQuantitySync(editingProduct.id);
      }
      const result = await updateCartProduct(
        liveProductId,
        {
          cartId: liveCartId,
          name: product.name,
          priceUsd: product.priceUsd,
          priceBs: product.priceBs,
          priceBcv: product.priceBcv,
          quantity: product.quantity,
        },
        user.id
      );

      updateProduct(liveCartId, liveProductId, {
        name: result.name,
        priceBs: result.priceBs,
        priceUsd: result.priceUsd,
        quantity: result.quantity,
        supermarket: product.supermarket,
      });

      setShowEditModal(false);
      setEditingProduct(null);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Error al editar producto');
    } finally {
      setIsSubmitting(false);
    }
  };

  const pendingRemovals = useRef(new Set<string>());
  const [removingKeys, setRemovingKeys] = useState<ReadonlySet<string>>(new Set());

  const canCheckout = () => {
    if (!pendingRemovals.current.size) return true;
    setToast('Espera a que termine la eliminación de productos');
    return false;
  };

  const handleRemoveProduct = useCallback(
    async (productId: string) => {
      const currentCart = cartRef.current;
      const userId = userRef.current?.id;
      const product = currentCart?.products.find(
        p => p.id === productId || p.localId === productId
      );
      if (!currentCart || !product || !userId) return;

      const key = productKeyExtractor(product);
      if (pendingRemovals.current.has(key)) return;
      pendingRemovals.current.add(key);
      setRemovingKeys(new Set(pendingRemovals.current));

      const pendingQuantity = syncDebounceMapRef.current.get(key);
      try {
        const store = useCartStore.getState();
        const liveCartId = store.resolveCartId(currentCart.id);
        const liveProductId = store.resolveProductId(key);
        cancelPendingQuantitySync(key);
        await deleteCartProduct(liveProductId, userId);
        removeProductFromCart(liveCartId, liveProductId);
      } catch (err) {
        setToast(err instanceof Error ? err.message : 'Error al eliminar producto');
        // Keep the last optimistic quantity if removal failed before it could sync.
        if (userRef.current?.id === userId) await pendingQuantity?.flush();
      } finally {
        pendingRemovals.current.delete(key);
        setRemovingKeys(new Set(pendingRemovals.current));
      }
    },
    [cancelPendingQuantitySync, removeProductFromCart]
  );

  const handleQuantityChange = useCallback(
    (productId: string, newQuantity: number) => {
      const c = cartRef.current;
      const u = userRef.current;
      if (!c || !u) return;

      const productObj = c.products.find(p => p.id === productId || p.localId === productId);
      const debounceKey = productObj?.localId ?? productId;
      if (pendingRemovals.current.has(debounceKey)) return;
      updateProductQuantity(c.id, productId, newQuantity);
      const initialCartKey = c.localId ?? c.id;
      const initialProductKey = productObj?.localId ?? productId;

      const existing = syncDebounceMapRef.current.get(debounceKey);
      if (existing) {
        clearTimeout(existing.timer);
      }

      const flush = async () => {
        syncDebounceMapRef.current.delete(debounceKey);
        const store = useCartStore.getState();
        const liveCartId = store.resolveCartId(initialCartKey);
        const liveProductId = store.resolveProductId(initialProductKey);
        const liveUserId = userRef.current?.id;
        if (!liveUserId) return;

        try {
          await updateCartProductQuantity(
            liveProductId,
            { cartProductId: liveProductId, cartId: liveCartId, quantity: newQuantity },
            liveUserId
          );
        } catch {
          // silent — already committed locally
        }
      };

      const timer = setTimeout(() => {
        void flush();
      }, 800);

      syncDebounceMapRef.current.set(debounceKey, { timer, flush });
    },
    [updateProductQuantity]
  );

  const handleMenuPress = useCallback((productId: string) => {
    const product =
      cartRef.current?.products.find(p => p.id === productId || p.localId === productId) ?? null;
    setSelectedProduct(product);
    setShowActionSheet(true);
  }, []);

  cartRef.current = cart ?? null;
  userRef.current = user;

  const renderProduct: ListRenderItem<CartProduct> = useCallback(
    ({ item: product, index }) => (
      <FadeIn delay={index < 6 ? index * 40 : 0} distance={12}>
        <CartProductCard
          id={product.id}
          name={product.name}
          priceBs={product.priceBs}
          priceUsd={product.priceUsd}
          quantity={product.quantity}
          index={index}
          removing={removingKeys.has(productKeyExtractor(product))}
          onRemove={handleRemoveProduct}
          onMenuPress={handleMenuPress}
          onQuantityChange={handleQuantityChange}
        />
      </FadeIn>
    ),
    [handleMenuPress, handleQuantityChange, handleRemoveProduct, removingKeys]
  );

  const listHeader = useMemo(
    () => <Text style={styles.sectionHeader}>Productos en Carrito</Text>,
    []
  );

  const listEmpty = useMemo(
    () => (
      <View style={styles.emptyState}>
        <View style={{ width: 96, height: 96 }}>
          <View
            style={{
              width: '100%',
              height: '100%',
              backgroundColor: theme.colors.outline + '20',
              borderRadius: theme.borderRadius.md,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <MaterialIcons
              name="shopping-bag"
              size={theme.iconSize.xxxl}
              color={theme.colors.outline}
            />
          </View>
        </View>
        <Text style={styles.emptyStateText}>Sin productos</Text>
      </View>
    ),
    []
  );

  if (!cart) {
    if (isLoadingFromApi) {
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: theme.colors.background,
            paddingHorizontal: theme.spacing.lg,
            paddingTop: theme.spacing.lg,
            gap: theme.spacing.md,
          }}
        >
          <Skeleton height={96} radius={theme.borderRadius.md} />
          <Skeleton height={160} radius={theme.borderRadius.md} />
          <Skeleton height={80} radius={theme.borderRadius.md} />
          <Skeleton height={80} radius={theme.borderRadius.md} />
        </View>
      );
    }
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.colors.background,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <Text>Carrito no encontrado</Text>
      </View>
    );
  }

  const totalBs = cart.totalBs || 0;
  const totalUsd = cart.totalUsd || 0;
  const budgetBs = cart.budgetBs;
  const budgetUsd = cart.budgetUsd;
  const hasBudget = cart.hasBudget;

  return (
    <View style={styles.container}>
      <TopAppBar logo onBackPress={() => router.back()} />
      <View style={styles.headerContainer}>
        <View style={styles.supermarketHeaderContainer}>
          <SupermarketHeader
            cartId={cart.id}
            supermarket={cart.supermarket}
            productCount={cart.products.length}
            completed={cart.completed}
          />
        </View>
        <BudgetSummary
          totalBs={totalBs}
          totalUsd={totalUsd}
          budgetBs={budgetBs}
          budgetUsd={budgetUsd}
          hasBudget={hasBudget}
        />
      </View>

      <AdBanner screen="cart-detail" />

      <FlatList
        data={cart.products}
        renderItem={renderProduct}
        keyExtractor={productKeyExtractor}
        ItemSeparatorComponent={ProductSeparator}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      />

      <CartActionsNav
        onAdd={() => setShowAddProduct(true)}
        onComplete={() => {
          if (canCheckout()) setShowCompleteCartSheet(true);
        }}
        onScan={handleScanPress}
      />

      <BottomSheetModal
        isVisible={showAddProduct}
        onClose={() => setShowAddProduct(false)}
        title="Agregar Producto"
        showBackButton={true}
      >
        {cart && <ProductForm onSubmit={handleAddProduct} supermarket={cart.supermarket} />}
      </BottomSheetModal>

      <BottomSheetModal
        isVisible={showEditModal}
        onClose={() => {
          setShowEditModal(false);
          setEditingProduct(null);
        }}
        title="Editar Producto"
        showBackButton={true}
      >
        {cart && editingProduct && (
          <ProductForm
            onSubmit={handleEditProduct}
            supermarket={cart.supermarket}
            initialData={editingProduct}
          />
        )}
      </BottomSheetModal>

      <CartActionSheet
        open={showActionSheet}
        title={selectedProduct?.name ?? 'Producto'}
        onClose={() => {
          setShowActionSheet(false);
          setSelectedProduct(null);
        }}
        actions={[
          {
            label: 'Editar',
            icon: <Icon name="edit" size={22} color={theme.colors.onSurfaceVariant} />,
            onPress: () => {
              setEditingProduct(selectedProduct);
              setShowEditModal(true);
            },
          },
          {
            label: 'Eliminar',
            icon: <Icon name="delete" size={22} color={theme.colors.error} />,
            destructive: true,
            onPress: () => {
              if (!selectedProduct) return;
              setShowActionSheet(false);
              setSelectedProduct(null);
              void handleRemoveProduct(productKeyExtractor(selectedProduct));
            },
          },
        ]}
      />

      <CartActionSheet
        open={showCompleteCartSheet}
        title="¿Completar carrito?"
        onClose={() => setShowCompleteCartSheet(false)}
        actions={[
          {
            label: 'Sí, completar carrito',
            icon: <Icon name="check-circle" size={22} color={theme.colors.success} />,
            onPress: () => {
              void (async () => {
                if (!cart || !user?.id || !canCheckout()) return;
                setIsSubmitting(true);
                try {
                  await flushPendingQuantityUpdates();
                  const liveCartId = useCartStore.getState().resolveCartId(cart.id);
                  await checkoutCart(liveCartId, user.id);
                  completeCart(liveCartId);
                  setShowCompleteCartSheet(false);
                  await showInterstitialAd();
                  router.push('/(cart)/checkout-success');
                } catch (err) {
                  setToast(err instanceof Error ? err.message : 'Error al completar carrito');
                } finally {
                  setIsSubmitting(false);
                }
              })();
            },
          },
        ]}
      />

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </View>
  );
}
