import { apiGet } from './api';
import {
  cartRepository,
  type LocalCartWithProducts,
} from '../lib/local/repositories/cartRepository';
import { cartProductRepository } from '../lib/local/repositories/cartProductRepository';
import { syncQueue } from '../lib/local/syncQueue';
import { syncService } from './syncService';
import { generateLocalId } from '../lib/local/database';
import { useCartStore } from '../store/cartStore';
import type {
  ApiCartDetailResponse,
  ApiCartResponse,
  ApiCartProductResponse,
  ApiResponse,
} from '../types';
import { toCents, toCentsNullable, fromCentsNullable, transformPrices } from '../utils/priceUtils';
import { SYNC_ACTIONS, SYNC_TABLES } from '../types/sync';

export interface CreateCartParams {
  supermarketId?: string;
  supermarketName?: string;
  newSupermarket?: { name: string };
  hasBudget: boolean;
  budgetBs: number | null;
  budgetUsd: number | null;
}

export interface CreateCartResponse {
  id: string;
  supermarketId: string;
  userId: string;
  isActive: boolean;
  hasBudget: boolean;
  budgetBs: number;
  budgetUsd: number;
  totalEstimatedBs: number | null;
  totalEstimatedUsd: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface AddCartProductParams {
  cartId: string;
  supermarketId: string;
  name: string;
  barcode?: string | null;
  isWeightBased?: boolean;
  priceUsd: number;
  priceBs: number;
  priceBcv?: number;
  imageUrl?: string | null;
  quantity: number;
  isManualEntry?: boolean;
}

export interface UpdateCartProductParams {
  cartId: string;
  name: string;
  barcode?: string | null;
  isWeightBased?: boolean;
  priceUsd: number;
  priceBs: number;
  priceBcv?: number;
  imageUrl?: string | null;
  quantity: number;
}

export interface UpdateCartProductQuantityParams {
  cartProductId: string;
  cartId: string;
  quantity: number;
}

export interface CartProductResponse {
  id: string;
  cartId: string;
  productId: string;
  name: string;
  priceBs: number;
  priceUsd: number;
  imageUrl: string | null;
  quantity: number;
  isManualEntry: boolean;
  createdAt: string;
  updatedAt: string;
}

function transformCartDetail(response: ApiCartDetailResponse): ApiCartDetailResponse {
  return {
    ...response,
    budgetBs: fromCentsNullable(response.budgetBs),
    budgetUsd: fromCentsNullable(response.budgetUsd),
    totalEstimatedBs: fromCentsNullable(response.totalEstimatedBs),
    totalEstimatedUsd: fromCentsNullable(response.totalEstimatedUsd),
    products: response.products.map(
      (p: ApiCartProductResponse) => transformPrices(p) as ApiCartProductResponse
    ),
  };
}

function mapLocalCartToDetail(localCart: LocalCartWithProducts): ApiCartDetailResponse {
  return {
    id: localCart.id,
    supermarketId: localCart.supermarketId,
    supermarketName: localCart.supermarketName,
    userId: localCart.userId || '',
    isActive: localCart.isActive,
    hasBudget: localCart.hasBudget,
    budgetBs: localCart.hasBudget ? localCart.budgetBs : null,
    budgetUsd: localCart.hasBudget ? localCart.budgetUsd : null,
    totalEstimatedBs: localCart.totalEstimatedBs,
    totalEstimatedUsd: localCart.totalEstimatedUsd,
    createdAt: localCart.createdAt,
    updatedAt: localCart.updatedAt,
    products: localCart.products.map(p => ({
      id: p.id,
      cartId: p.cartId,
      productId: p.productId || '',
      name: p.name,
      priceBs: p.priceBs,
      priceUsd: p.priceUsd,
      imageUrl: p.imageUrl,
      quantity: p.quantity,
      isManualEntry: p.isManualEntry,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    })),
  };
}

export async function getCartDetail(
  cartId: string,
  userId?: string
): Promise<ApiCartDetailResponse> {
  const resolvedCartId = useCartStore.getState().resolveCartId(cartId);

  if (resolvedCartId.startsWith('local_')) {
    const localCart = await cartRepository.getById(resolvedCartId);
    if (localCart) {
      return mapLocalCartToDetail(localCart);
    }
    throw new Error('Error al obtener el carrito');
  }

  try {
    const response = await apiGet<ApiResponse<ApiCartDetailResponse>>(
      `/carts/${resolvedCartId}`,
      userId
    );
    if (response.success) {
      const serverCart = transformCartDetail(response.data);
      const hasPendingCartOp = await syncQueue.hasPendingOp(SYNC_TABLES.CARTS, serverCart.id);
      let hasAnyPendingOp = hasPendingCartOp;

      const serverProductIds = new Set(serverCart.products.map(p => p.id));
      const localProducts = await cartProductRepository.getByCartId(serverCart.id);
      for (const localProduct of localProducts) {
        if (serverProductIds.has(localProduct.id)) continue;
        if (await syncQueue.hasPendingOp(SYNC_TABLES.CART_PRODUCTS, localProduct.id)) {
          hasAnyPendingOp = true;
          break;
        }
      }

      const pendingServerProductIds = new Set<string>();
      for (const product of serverCart.products) {
        const hasPendingProductOp = await syncQueue.hasPendingOp(
          SYNC_TABLES.CART_PRODUCTS,
          product.id
        );
        if (hasPendingProductOp) {
          hasAnyPendingOp = true;
          pendingServerProductIds.add(product.id);
        }
      }

      if (!hasPendingCartOp) {
        const existingLocalCart = hasAnyPendingOp
          ? await cartRepository.getById(serverCart.id)
          : null;
        await cartRepository.upsert({
          id: serverCart.id,
          supermarketId: serverCart.supermarketId,
          supermarketName: serverCart.supermarketName,
          userId,
          isActive: serverCart.isActive,
          hasBudget: serverCart.hasBudget,
          budgetBs: serverCart.budgetBs ?? 0,
          budgetUsd: serverCart.budgetUsd ?? 0,
          totalEstimatedBs: hasAnyPendingOp
            ? (existingLocalCart?.totalEstimatedBs ?? serverCart.totalEstimatedBs)
            : serverCart.totalEstimatedBs,
          totalEstimatedUsd: hasAnyPendingOp
            ? (existingLocalCart?.totalEstimatedUsd ?? serverCart.totalEstimatedUsd)
            : serverCart.totalEstimatedUsd,
          createdAt: serverCart.createdAt,
          updatedAt: serverCart.updatedAt,
        });
      }

      for (const product of serverCart.products) {
        if (pendingServerProductIds.has(product.id)) {
          continue;
        }
        await cartProductRepository.upsert({
          id: product.id,
          cartId: product.cartId,
          productId: product.productId,
          name: product.name,
          priceBs: product.priceBs,
          priceUsd: product.priceUsd,
          quantity: product.quantity,
          isManualEntry: product.isManualEntry,
          imageUrl: product.imageUrl,
        });
      }

      if (hasAnyPendingOp) {
        const localCart = await cartRepository.getById(serverCart.id);
        if (localCart) {
          return mapLocalCartToDetail(localCart);
        }
      }

      return serverCart;
    }
    return transformCartDetail(response.data);
  } catch {
    const localCart =
      (await cartRepository.getById(resolvedCartId)) ??
      (resolvedCartId !== cartId ? await cartRepository.getById(cartId) : null);
    if (localCart) {
      return mapLocalCartToDetail(localCart);
    }
    throw new Error('Error al obtener el carrito');
  }
}

async function recalcCartTotals(cartId: string): Promise<void> {
  try {
    const t0 = Date.now();
    const { totalBs, totalUsd } = await cartProductRepository.getCartTotals(cartId);
    await cartRepository.update(cartId, {
      totalEstimatedBs: totalBs,
      totalEstimatedUsd: totalUsd,
    });
    if (__DEV__) {
      console.log('[cartService] recalcCartTotals', {
        cartId,
        totalBs,
        totalUsd,
        ms: Date.now() - t0,
      });
    }
  } catch (err) {
    if (__DEV__) {
      console.warn('Error al recalcular los totales del carrito', err);
    }
  }
}

export async function createCart(
  params: CreateCartParams,
  userId?: string
): Promise<CreateCartResponse> {
  const t0 = Date.now();
  const localCart = await cartRepository.upsert({
    supermarketId: params.supermarketId || generateLocalId(),
    supermarketName: params.newSupermarket?.name || params.supermarketName || '',
    userId,
    hasBudget: params.hasBudget,
    budgetBs: params.budgetBs ?? 0,
    budgetUsd: params.budgetUsd ?? 0,
  });

  const now = localCart.createdAt || new Date().toISOString();

  const t1 = Date.now();
  await syncService.enqueue(SYNC_TABLES.CARTS, SYNC_ACTIONS.INSERT, localCart.id, {
    id: localCart.id,
    supermarketId: params.supermarketId,
    newSupermarket: params.newSupermarket,
    hasBudget: params.hasBudget,
    budgetBs: toCentsNullable(params.budgetBs),
    budgetUsd: toCentsNullable(params.budgetUsd),
    budgetBsRaw: params.budgetBs,
    budgetUsdRaw: params.budgetUsd,
    userId,
  });
  syncService.flushInBackground(userId);

  if (__DEV__) {
    console.log('[cartService] createCart', {
      cartId: localCart.id,
      hasBudget: params.hasBudget,
      upsertMs: t1 - t0,
      totalMs: Date.now() - t0,
    });
  }

  return {
    id: localCart.id,
    supermarketId: params.supermarketId || localCart.supermarketId,
    userId: userId || '',
    isActive: true,
    hasBudget: params.hasBudget,
    budgetBs: params.budgetBs ?? 0,
    budgetUsd: params.budgetUsd ?? 0,
    totalEstimatedBs: null,
    totalEstimatedUsd: null,
    createdAt: now,
    updatedAt: localCart.updatedAt || now,
  };
}

export async function addCartProduct(
  params: AddCartProductParams,
  userId?: string
): Promise<CartProductResponse> {
  const t0 = Date.now();
  const localProduct = await cartProductRepository.upsert({
    cartId: params.cartId,
    name: params.name,
    priceBs: params.priceBs,
    priceUsd: params.priceUsd,
    quantity: params.quantity,
    isManualEntry: params.isManualEntry ?? true,
    imageUrl: params.imageUrl,
    supermarket: params.supermarketId,
  });

  const t1 = Date.now();
  await syncService.enqueue(SYNC_TABLES.CART_PRODUCTS, SYNC_ACTIONS.INSERT, localProduct.id, {
    id: localProduct.id,
    cartId: params.cartId,
    supermarketId: params.supermarketId,
    name: params.name,
    priceUsd: toCents(params.priceUsd),
    priceBs: toCents(params.priceBs),
    priceBcv: params.priceBcv !== undefined ? toCents(params.priceBcv) : 0,
    quantity: params.quantity,
    isManualEntry: params.isManualEntry ?? true,
    barcode: params.barcode || null,
    isWeightBased: params.isWeightBased,
    imageUrl: params.imageUrl || null,
    userId,
  });
  syncService.flushInBackground(userId);

  const t2 = Date.now();
  await recalcCartTotals(params.cartId);
  if (__DEV__) {
    console.log('[cartService] addCartProduct', {
      cartId: params.cartId,
      productId: localProduct.id,
      enqueueMs: t1 - t0,
      recalcMs: Date.now() - t2,
      totalMs: Date.now() - t0,
    });
  }

  const now = new Date().toISOString();
  return {
    id: localProduct.id,
    cartId: params.cartId,
    productId: localProduct.productId || localProduct.id,
    name: params.name,
    priceBs: params.priceBs,
    priceUsd: params.priceUsd,
    imageUrl: params.imageUrl || null,
    quantity: params.quantity,
    isManualEntry: params.isManualEntry ?? true,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateCartProduct(
  cartProductId: string,
  params: UpdateCartProductParams,
  userId?: string
): Promise<CartProductResponse> {
  await cartProductRepository.update(cartProductId, {
    name: params.name,
    priceBs: params.priceBs,
    priceUsd: params.priceUsd,
    quantity: params.quantity,
    imageUrl: params.imageUrl || null,
  });

  await syncService.enqueue(SYNC_TABLES.CART_PRODUCTS, SYNC_ACTIONS.UPDATE, cartProductId, {
    id: cartProductId,
    cartId: params.cartId,
    name: params.name,
    priceUsd: toCents(params.priceUsd),
    priceBs: toCents(params.priceBs),
    quantity: params.quantity,
    userId,
  });
  syncService.flushInBackground(userId);

  await recalcCartTotals(params.cartId);

  const now = new Date().toISOString();
  return {
    id: cartProductId,
    cartId: params.cartId,
    productId: cartProductId,
    name: params.name,
    priceBs: params.priceBs,
    priceUsd: params.priceUsd,
    imageUrl: params.imageUrl || null,
    quantity: params.quantity,
    isManualEntry: false,
    createdAt: now,
    updatedAt: now,
  };
}

export async function updateCartProductQuantity(
  cartProductId: string,
  params: UpdateCartProductQuantityParams,
  userId?: string
): Promise<CartProductResponse> {
  await cartProductRepository.updateQuantity(cartProductId, params.quantity);

  await syncService.enqueue(SYNC_TABLES.CART_PRODUCTS, SYNC_ACTIONS.UPDATE, cartProductId, {
    id: cartProductId,
    cartId: params.cartId,
    quantity: params.quantity,
    userId,
  });
  syncService.flushInBackground(userId);

  await recalcCartTotals(params.cartId);

  return {
    id: cartProductId,
    cartId: params.cartId,
    productId: cartProductId,
    name: '',
    priceBs: 0,
    priceUsd: 0,
    imageUrl: null,
    quantity: params.quantity,
    isManualEntry: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function checkoutCart(cartId: string, userId?: string): Promise<ApiCartResponse> {
  const now = new Date().toISOString();

  await cartRepository.update(cartId, { isActive: false });

  await syncService.enqueue(SYNC_TABLES.CARTS, SYNC_ACTIONS.UPDATE, cartId, {
    id: cartId,
    isActive: false,
    checkout: true,
    userId,
  });
  syncService.flushInBackground(userId);

  const localCart = await cartRepository.getById(cartId);

  return {
    id: cartId,
    supermarketId: localCart?.supermarketId ?? '',
    supermarketName: localCart?.supermarketName ?? '',
    userId: userId || '',
    isActive: false,
    hasBudget: localCart?.hasBudget ?? false,
    budgetBs: localCart?.budgetBs ?? 0,
    budgetUsd: localCart?.budgetUsd ?? 0,
    totalEstimatedBs: localCart?.totalEstimatedBs ?? null,
    totalEstimatedUsd: localCart?.totalEstimatedUsd ?? null,
    createdAt: localCart?.createdAt ?? now,
    updatedAt: now,
  };
}

export async function deleteCartProduct(cartProductId: string, userId?: string): Promise<void> {
  const existing = await cartProductRepository.getById(cartProductId);
  await cartProductRepository.delete(cartProductId);

  await syncService.enqueue(SYNC_TABLES.CART_PRODUCTS, SYNC_ACTIONS.DELETE, cartProductId, {
    id: cartProductId,
    userId,
  });
  syncService.flushInBackground(userId);

  if (existing) {
    await recalcCartTotals(existing.cartId);
  }
}
