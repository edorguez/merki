import { apiGet } from './api';
import { getDb } from '../lib/local/database';
import { cartRepository, type LocalCart } from '../lib/local/repositories/cartRepository';
import { syncQueue } from '../lib/local/syncQueue';
import type { ApiCartResponse, ApiResponse } from '../types';
import { SYNC_TABLES } from '../types/sync';
import { fromCentsNullable } from '../utils/priceUtils';

export interface GetCartsResult {
  carts: ApiCartResponse[];
  isOffline: boolean;
}

function transformCartResponse(cart: ApiCartResponse): ApiCartResponse {
  return {
    ...cart,
    budgetBs: fromCentsNullable(cart.budgetBs),
    budgetUsd: fromCentsNullable(cart.budgetUsd),
    totalEstimatedBs: fromCentsNullable(cart.totalEstimatedBs),
    totalEstimatedUsd: fromCentsNullable(cart.totalEstimatedUsd),
  };
}

function mapLocalCart(local: LocalCart, userId?: string): ApiCartResponse {
  return {
    id: local.id,
    supermarketId: local.supermarketId,
    supermarketName: local.supermarketName,
    userId: local.userId || userId || '',
    isActive: local.isActive,
    hasBudget: local.hasBudget,
    budgetBs: local.hasBudget ? local.budgetBs : null,
    budgetUsd: local.hasBudget ? local.budgetUsd : null,
    totalEstimatedBs: local.totalEstimatedBs,
    totalEstimatedUsd: local.totalEstimatedUsd,
    createdAt: local.createdAt,
    updatedAt: local.updatedAt,
  };
}

export async function getCarts(userId?: string, limit?: number): Promise<GetCartsResult> {
  let serverCarts: ApiCartResponse[] = [];
  let isOffline = false;
  const pendingCartIds = new Set<string>();

  try {
    let path = '/carts';
    if (limit && limit > 0) {
      path += `?limit=${limit}`;
    }

    const response = await apiGet<ApiResponse<ApiCartResponse[]>>(path, userId);

    if (response.success && Array.isArray(response.data)) {
      serverCarts = response.data.map(transformCartResponse);

      try {
        const pendingIds = await syncQueue.getPendingLocalIds(SYNC_TABLES.CARTS);
        pendingIds.forEach(id => pendingCartIds.add(id));

        const cartsToUpsert = serverCarts.filter(cart => !pendingCartIds.has(cart.id));
        if (cartsToUpsert.length > 0) {
          const database = await getDb();
          await database.withTransactionAsync(async () => {
            for (const cart of cartsToUpsert) {
              await cartRepository.upsert({
                id: cart.id,
                supermarketId: cart.supermarketId,
                supermarketName: cart.supermarketName,
                userId,
                isActive: cart.isActive,
                hasBudget: cart.hasBudget,
                budgetBs: cart.budgetBs ?? 0,
                budgetUsd: cart.budgetUsd ?? 0,
                totalEstimatedBs: cart.totalEstimatedBs,
                totalEstimatedUsd: cart.totalEstimatedUsd,
                createdAt: cart.createdAt,
                updatedAt: cart.updatedAt,
              });
            }
          });
        }
      } catch {
        // Keep the server data even if a local write fails; don't discard
        // the freshly fetched carts.
      }
    } else {
      isOffline = true;
    }
  } catch {
    isOffline = true;
    serverCarts = [];
  }

  const localCarts = await cartRepository.getAll(userId);
  const localById = new Map(localCarts.map(cart => [cart.id, cart]));
  const serverIds = new Set(serverCarts.map(cart => cart.id));

  // Client-wins: if a cart has pending local operations, prefer the local SQLite record.
  const merged: ApiCartResponse[] = serverCarts.map(serverCart => {
    const local = localById.get(serverCart.id);
    if (local && pendingCartIds.has(serverCart.id)) {
      return mapLocalCart(local, userId);
    }
    return serverCart;
  });

  for (const local of localCarts) {
    if (serverIds.has(local.id)) continue;
    merged.push(mapLocalCart(local, userId));
  }

  const result = merged.map(cart => {
    const local = localById.get(cart.id);
    if (
      local &&
      local.totalEstimatedBs != null &&
      (cart.totalEstimatedBs == null || cart.totalEstimatedUsd == null)
    ) {
      return {
        ...cart,
        totalEstimatedBs: cart.totalEstimatedBs ?? local.totalEstimatedBs,
        totalEstimatedUsd: cart.totalEstimatedUsd ?? local.totalEstimatedUsd,
      };
    }
    return cart;
  });

  result.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    carts: limit ? result.slice(0, limit) : result,
    isOffline,
  };
}
