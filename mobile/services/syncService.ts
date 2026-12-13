import * as Network from 'expo-network';
import { ApiError, apiPost, getStoredSessionToken } from './api';
import { syncQueue, type SyncQueueItem } from '../lib/local/syncQueue';
import { cartRepository } from '../lib/local/repositories/cartRepository';
import { cartProductRepository } from '../lib/local/repositories/cartProductRepository';
import { supermarketRepository } from '../lib/local/repositories/supermarketRepository';
import { useCartStore } from '../store/cartStore';
import type { ApiResponse } from '../types';
import {
  SYNC_ACTIONS,
  SYNC_TABLES,
  type SyncAction,
  type SyncOperation,
  type SyncResponse,
  type SyncTable,
} from '../types/sync';

export interface SyncAllResult {
  synced: number;
  failed: number;
  serverVersions: Record<string, Record<string, unknown>>;
}

const EMPTY_SYNC_RESULT: SyncAllResult = { synced: 0, failed: 0, serverVersions: {} };

let isSyncing = false;
let isFlushing = false;
let needsResync = false;
let resyncUserId: string | undefined;
let inFlightPromise: Promise<SyncAllResult> | null = null;
let cancelGeneration = 0;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

async function isNetworkReachable(): Promise<boolean> {
  try {
    const state = await Network.getNetworkStateAsync();
    return state.isConnected !== false && state.isInternetReachable !== false;
  } catch {
    return false;
  }
}

function isTransientBatchError(err: unknown): boolean {
  if (!(err instanceof ApiError)) {
    // Network failure, abort, timeout, etc.
    return true;
  }
  return err.status >= 500 || err.status === 401;
}

// Drains the sync queue without blocking callers. Keeps going while work was
// enqueued mid-sync, but never spins forever on repeated failures.
async function drainQueue(userId?: string): Promise<void> {
  if (isFlushing) {
    needsResync = true;
    if (userId !== undefined) resyncUserId = userId;
    if (inFlightPromise) {
      await inFlightPromise.catch(() => {});
    }
    return;
  }

  const generation = cancelGeneration;
  if (!(await isNetworkReachable())) return;
  if (!(await getStoredSessionToken())) return;
  if (generation !== cancelGeneration) return;

  isFlushing = true;
  try {
    for (let i = 0; i < 5; i++) {
      if (generation !== cancelGeneration) break;
      const { synced, failed } = await syncService.syncAll(userId);
      if (generation !== cancelGeneration) break;
      if (failed > 0 || synced === 0) break;
      const pending = await syncQueue.getPendingCount();
      if (pending === 0) break;
    }
  } finally {
    isFlushing = false;
  }
}

async function runSyncAll(userId: string | undefined, generation: number): Promise<SyncAllResult> {
  const t0 = Date.now();

  if (!(await isNetworkReachable()) || !(await getStoredSessionToken())) {
    return { ...EMPTY_SYNC_RESULT };
  }
  if (generation !== cancelGeneration) {
    return { ...EMPTY_SYNC_RESULT };
  }

  await syncQueue.resetStuck();
  const pending = await syncQueue.getPending(50);

  if (generation !== cancelGeneration) {
    return { ...EMPTY_SYNC_RESULT };
  }

  if (__DEV__) {
    console.log('[syncService] syncAll start', { ops: pending.length, t: Date.now() - t0 });
  }

  if (pending.length === 0) {
    return { ...EMPTY_SYNC_RESULT };
  }

  const validItems: SyncQueueItem[] = [];
  const operations: SyncOperation[] = [];
  let failed = 0;

  for (const item of pending) {
    try {
      const parsedPayload = JSON.parse(item.payload) as Record<string, unknown>;
      validItems.push(item);
      operations.push({
        table: item.tableName,
        action: item.action,
        payload: parsedPayload,
        timestamp: new Date(item.createdAt).getTime(),
        localId: item.localId,
      });
    } catch {
      await syncQueue.markPermanentlyFailed(item.id, 'invalid_json');
      failed++;
    }
  }

  if (validItems.length === 0 || generation !== cancelGeneration) {
    return { synced: 0, failed, serverVersions: {} };
  }

  for (const item of validItems) {
    await syncQueue.markSyncing(item.id);
  }

  let synced = 0;
  const serverVersions: Record<string, Record<string, unknown>> = {};
  let response: ApiResponse<SyncResponse>;

  try {
    response = await apiPost<ApiResponse<SyncResponse>>('/sync', userId, { operations });
  } catch (err) {
    if (generation !== cancelGeneration) {
      return { ...EMPTY_SYNC_RESULT };
    }

    if (__DEV__) {
      console.warn('[syncService] syncAll request error', err);
    }

    if (isTransientBatchError(err)) {
      // Transient network/5xx/401 error: return items to pending without burning retry_count.
      for (const item of validItems) {
        await syncQueue.markPending(item.id);
      }
    } else {
      const message = err instanceof Error ? err.message : 'sync_error';
      for (const item of validItems) {
        await syncQueue.markFailed(item.id, message);
      }
      failed += validItems.length;
    }

    if (__DEV__) {
      console.log('[syncService] syncAll done', {
        ops: pending.length,
        synced,
        failed,
        ms: Date.now() - t0,
      });
    }

    return { synced, failed, serverVersions };
  }

  // Discard response if cancelled while request was in flight — do not touch SQLite or Zustand.
  if (generation !== cancelGeneration) {
    return { ...EMPTY_SYNC_RESULT };
  }

  const results = response.data?.results ?? [];

  for (let i = 0; i < results.length; i++) {
    if (generation !== cancelGeneration) {
      return { ...EMPTY_SYNC_RESULT };
    }

    const result = results[i];
    const item = validItems[i];
    if (!item) continue;

    if (result.success) {
      await syncQueue.markCompleted(item.id);

      if (result.serverVersion) {
        serverVersions[item.localId] = result.serverVersion;
        try {
          await handleServerVersion(item, result.serverVersion);
        } catch (err) {
          if (__DEV__) {
            console.warn('[syncService] handleServerVersion failed', {
              table: item.tableName,
              action: item.action,
              localId: item.localId,
              error: err,
            });
          }
        }
      }

      synced++;
    } else {
      if (__DEV__) {
        console.warn('[syncService] op failed', {
          table: item.tableName,
          action: item.action,
          localId: item.localId,
          error: result.error,
        });
      }
      await syncQueue.markFailed(item.id, result.error || 'Unknown error');
      failed++;
    }
  }

  // Defensive: if the server returned fewer results than ops sent, fail the
  // remaining ops so they are retried instead of being dropped.
  for (let i = results.length; i < validItems.length; i++) {
    await syncQueue.markFailed(validItems[i].id, 'no result from server');
    failed++;
  }

  if (synced > 0 && generation === cancelGeneration) {
    await syncQueue.clearCompleted();
  }

  if (__DEV__) {
    console.log('[syncService] syncAll done', {
      ops: pending.length,
      synced,
      failed,
      ms: Date.now() - t0,
    });
  }

  return { synced, failed, serverVersions };
}

export const syncService = {
  async syncAll(userId?: string): Promise<SyncAllResult> {
    if (inFlightPromise) {
      needsResync = true;
      if (userId !== undefined) resyncUserId = userId;
      return inFlightPromise;
    }

    isSyncing = true;
    const generation = cancelGeneration;

    const promise = (async (): Promise<SyncAllResult> => {
      let totalSynced = 0;
      let totalFailed = 0;
      const mergedServerVersions: Record<string, Record<string, unknown>> = {};
      let currentUserId = userId;

      let shouldContinue = true;

      while (shouldContinue) {
        const result = await runSyncAll(currentUserId, generation);
        totalSynced += result.synced;
        totalFailed += result.failed;
        Object.assign(mergedServerVersions, result.serverVersions);

        if (needsResync && generation === cancelGeneration) {
          needsResync = false;
          if (resyncUserId !== undefined) {
            currentUserId = resyncUserId;
            resyncUserId = undefined;
          }
        } else {
          shouldContinue = false;
        }
      }

      return {
        synced: totalSynced,
        failed: totalFailed,
        serverVersions: mergedServerVersions,
      };
    })().finally(() => {
      needsResync = false;
      resyncUserId = undefined;
      inFlightPromise = null;
      isSyncing = false;
    });

    inFlightPromise = promise;
    return promise;
  },

  async cancelAndWaitForSync(): Promise<void> {
    cancelGeneration++;
    needsResync = false;
    resyncUserId = undefined;

    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }

    if (inFlightPromise) {
      await inFlightPromise.catch(() => {});
    }
  },

  async enqueueAndSync(
    table: SyncTable,
    action: SyncAction,
    localId: string,
    payload: Record<string, unknown>,
    userId?: string
  ): Promise<Record<string, unknown> | undefined> {
    await syncQueue.enqueue(table, action, localId, payload);

    try {
      const t0 = Date.now();
      const reachable = await isNetworkReachable();
      if (__DEV__) {
        console.log('[syncService] enqueueAndSync', {
          table,
          action,
          localId,
          networkMs: Date.now() - t0,
          reachable,
        });
      }
      if (reachable) {
        const result = await this.syncAll(userId);
        return result.serverVersions[localId];
      }
    } catch {
      // offline, will sync later
    }

    return undefined;
  },

  async getPendingCount(): Promise<number> {
    return syncQueue.getPendingCount();
  },

  async getFailedCount(): Promise<number> {
    return syncQueue.getFailedCount();
  },

  async retryFailed(userId?: string): Promise<SyncAllResult> {
    await syncQueue.retryFailed();
    return this.syncAll(userId);
  },

  // Queue a mutation without touching the network. Callers return to the UI
  // immediately; the op is flushed in the background.
  async enqueue(
    table: SyncTable,
    action: SyncAction,
    localId: string,
    payload: Record<string, unknown>
  ): Promise<void> {
    await syncQueue.enqueue(table, action, localId, payload);
  },

  // Fire-and-forget flush so mutations never block on the network. Debounced to
  // coalesce bursts, then drains the queue when connectivity allows.
  flushInBackground(userId?: string): void {
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      flushTimer = null;
      void drainQueue(userId);
    }, 300);
  },

  isSyncing(): boolean {
    return isSyncing;
  },
};

async function handleServerVersion(
  item: { tableName: SyncTable; localId: string; action: SyncAction },
  serverVersion: Record<string, unknown>
): Promise<void> {
  const serverId = serverVersion.id as string;
  if (!serverId) return;

  if (item.tableName === SYNC_TABLES.CARTS && item.action === SYNC_ACTIONS.INSERT) {
    const serverSupermarketId =
      typeof serverVersion.supermarketId === 'string' && serverVersion.supermarketId.length > 0
        ? serverVersion.supermarketId
        : undefined;
    const localCart = await cartRepository.getById(item.localId);
    const localSupermarketId = localCart?.supermarketId;

    await cartRepository.markSynced(item.localId, serverId, {
      supermarketId: serverSupermarketId,
    });

    if (
      localSupermarketId &&
      serverSupermarketId &&
      localSupermarketId !== serverSupermarketId &&
      localSupermarketId.startsWith('local_')
    ) {
      await supermarketRepository.replaceId(localSupermarketId, serverSupermarketId);
    }

    useCartStore.getState().reconcileCartId(item.localId, serverId, serverSupermarketId);
  }

  if (item.tableName === SYNC_TABLES.SUPERMARKETS && item.action === SYNC_ACTIONS.INSERT) {
    await supermarketRepository.replaceId(item.localId, serverId);
    useCartStore.getState().reconcileSupermarketId(item.localId, serverId);
  }

  if (item.tableName === SYNC_TABLES.CART_PRODUCTS && item.action === SYNC_ACTIONS.INSERT) {
    const serverProductId = serverVersion.productId as string | undefined;
    await cartProductRepository.replaceId(item.localId, serverId, serverProductId);
    if (__DEV__) {
      console.log('[syncService] reconcileCartProductId', {
        localId: item.localId,
        serverId,
        serverProductId,
      });
    }
    useCartStore.getState().reconcileProductId(item.localId, serverId, serverProductId);
  }
}
