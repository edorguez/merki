import { useLocalSearchParams, useRouter } from 'expo-router';
import { CartSummaryCard } from '@/components/cart/CartSummaryCard';
import { ResultScreen } from '@/components/shared/ResultScreen';
import { useCartStore } from '@/store/cartStore';

export default function CheckoutSuccessScreen() {
  const router = useRouter();
  const { cartId } = useLocalSearchParams<{ cartId?: string }>();
  const cart = useCartStore(state => {
    if (typeof cartId !== 'string' || !cartId) return undefined;
    const resolvedId = state.resolveCartId(cartId);
    return state.carts.find(
      item => item.completed && (item.id === resolvedId || item.localId === cartId)
    );
  });

  return (
    <ResultScreen
      variant="success"
      title="¡Carrito completado!"
      description={'Guardamos tu compra en Historial.\nAhí puedes consultar los detalles.'}
      onAction={() => router.replace('/(tabs)')}
    >
      {cart ? <CartSummaryCard cart={cart} /> : null}
    </ResultScreen>
  );
}
