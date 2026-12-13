import * as Network from 'expo-network';
import { getDb } from '../lib/local/database';
import { cartRepository } from '../lib/local/repositories/cartRepository';
import { cartProductRepository } from '../lib/local/repositories/cartProductRepository';
import { syncQueue } from '../lib/local/syncQueue';
import { syncService } from './syncService';
import { useCartStore, type Cart } from '../store/cartStore';
import { fromCents, toCents } from '../utils/priceUtils';
import { SYNC_ACTIONS, SYNC_TABLES } from '../types/sync';

async function isNetworkReachable(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    return state.isConnected !== false && state.isInternetReachable !== false;
  } catch {
    return false;
  }
}

async function reconcileCartStore(userId: string): Promise<void> {
  const localCarts = await cartRepository.getAll(userId);
  const storeCarts: Cart[] = await Promise.all(
    localCarts.map(async cart => {
      const products = await cartProductRepository.getByCartId(cart.id);
      const mappedProducts = products.map(p => ({
        id: p.id,
        productId: p.productId || p.id,
        name: p.name,
        priceBs: p.priceBs,
        priceUsd: p.priceUsd,
        quantity: p.quantity,
        supermarket: p.supermarket || cart.supermarketName,
        productImageUrl: p.imageUrl ?? undefined,
      }));
      const totalBsCents = mappedProducts.reduce(
        (sum, p) => sum + toCents(p.priceBs) * p.quantity,
        0
      );
      const totalUsdCents = mappedProducts.reduce(
        (sum, p) => sum + toCents(p.priceUsd) * p.quantity,
        0
      );
      return {
        id: cart.id,
        name: cart.supermarketName,
        supermarket: cart.supermarketName,
        supermarketId: cart.supermarketId,
        products: mappedProducts,
        totalBs: fromCents(totalBsCents),
        totalUsd: fromCents(totalUsdCents),
        hasBudget: cart.hasBudget,
        budgetBs: cart.budgetBs,
        budgetUsd: cart.budgetUsd,
        createdAt: cart.createdAt,
        completed: !cart.isActive,
        completedAt: !cart.isActive ? cart.updatedAt : undefined,
      };
    })
  );

  const currentActiveId = useCartStore.getState().activeCartId;
  const activeStillExists = currentActiveId
    ? storeCarts.some(c => c.id === currentActiveId)
    : false;
  const pendingCount = await syncQueue.getPendingCount();

  useCartStore.setState({
    carts: storeCarts,
    activeCartId: activeStillExists ? currentActiveId : null,
    pendingSyncCount: pendingCount,
  });
}

export const migrationService = {
  async migrateGuestData(
    oldUserId: string,
    newUserId: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      const database = await getDb();

      await database.withTransactionAsync(async () => {
        const unsyncedCarts = (await cartRepository.getAll(oldUserId)).filter(
          cart => cart.syncedAt === null && cart.id.startsWith('local_')
        );

        await database.runAsync('UPDATE carts SET user_id = ? WHERE user_id = ?', [
          newUserId,
          oldUserId,
        ]);
        await database.runAsync('UPDATE supermarkets SET user_id = ? WHERE user_id = ?', [
          newUserId,
          oldUserId,
        ]);
        await syncQueue.rewriteUserId(oldUserId, newUserId);

        for (const cart of unsyncedCarts) {
          const alreadyQueued = await syncQueue.hasPendingOp(SYNC_TABLES.CARTS, cart.id);
          if (alreadyQueued) continue;

          const isCustom = cart.supermarketId.startsWith('local_');
          await syncQueue.enqueue(SYNC_TABLES.CARTS, SYNC_ACTIONS.INSERT, cart.id, {
            id: cart.id,
            supermarketId: isCustom ? undefined : cart.supermarketId,
            newSupermarket: isCustom ? { name: cart.supermarketName } : undefined,
            hasBudget: cart.hasBudget,
            budgetBs: cart.hasBudget ? toCents(cart.budgetBs) : null,
            budgetUsd: cart.hasBudget ? toCents(cart.budgetUsd) : null,
            userId: newUserId,
          });

          // Carry the cart's products so migrated carts are not empty.
          const products = await cartProductRepository.getByCartId(cart.id);
          for (const product of products) {
            const productAlreadyQueued = await syncQueue.hasPendingOp(
              SYNC_TABLES.CART_PRODUCTS,
              product.id
            );
            if (productAlreadyQueued) continue;

            await syncQueue.enqueue(SYNC_TABLES.CART_PRODUCTS, SYNC_ACTIONS.INSERT, product.id, {
              id: product.id,
              cartId: cart.id,
              supermarketId: cart.supermarketId,
              name: product.name,
              priceUsd: toCents(product.priceUsd),
              priceBs: toCents(product.priceBs),
              quantity: product.quantity,
              isManualEntry: product.isManualEntry,
              imageUrl: product.imageUrl || null,
              userId: newUserId,
            });
          }
        }
      });

      const online = await isNetworkReachable();
      if (online) {
        const syncResult = await syncService.syncAll(newUserId);
        await reconcileCartStore(newUserId);
        if (syncResult.failed > 0) {
          return {
            success: false,
            error: 'No se pudieron sincronizar todos los datos migrados',
          };
        }
      } else {
        // Offline: local SQLite ownership migration + sync_queue enqueue succeeded
        // and will sync once connectivity is restored.
        await reconcileCartStore(newUserId);
      }

      return { success: true };
    } catch (err) {
      return {
        success: false,
        error: err instanceof Error ? err.message : 'Migration failed',
      };
    }
  },
};
