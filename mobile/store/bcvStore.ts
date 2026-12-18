import { useEffect, useSyncExternalStore } from 'react';
import { getBCVRates } from '../services/bcvService';
import { fromCents } from '../utils/priceUtils';
import { safeGetItem, safeSetItem } from '../utils/storage';

const STORAGE_KEY = '@merki_bcv_rate';

function localDateStr(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export interface BCVRateData {
  createdAt: string;
  usdRate: number;
  eurRate: number;
}

interface StoreEntry {
  usdRate: number;
  eurRate: number;
  createdAt: string;
  lastFetched: string;
}

interface BCVState {
  rate: BCVRateData | null;
  lastFetched: string | null;
  isLoading: boolean;
  error: Error | null;
}

export interface BCVRateRef {
  refresh: () => Promise<void>;
}

let state: BCVState = {
  rate: null,
  lastFetched: null,
  isLoading: true,
  error: null,
};

const listeners = new Set<() => void>();

function emit(next: BCVState): void {
  state = next;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): BCVState {
  return state;
}

let inFlight: Promise<void> | null = null;
let forceRequested = false;

export function loadRate(force = false): Promise<void> {
  // A pull during the cache read upgrades the same request to a network refresh.
  forceRequested ||= force;
  inFlight ??= readRate();
  return inFlight;
}

async function readRate(): Promise<void> {
  try {
    const today = localDateStr();
    let cachedRate: BCVRateData | null = null;
    let cachedLastFetched: string | null = null;
    try {
      const cached = await safeGetItem(STORAGE_KEY);
      if (cached) {
        const parsed: StoreEntry = JSON.parse(cached);
        if (Number.isFinite(parsed.usdRate) && parsed.usdRate > 0) {
          cachedRate = {
            createdAt: parsed.createdAt,
            usdRate: parsed.usdRate,
            eurRate: Number.isFinite(parsed.eurRate) ? parsed.eurRate : 0,
          };
          cachedLastFetched = typeof parsed.lastFetched === 'string' ? parsed.lastFetched : null;
        }
      }
    } catch {
      // ignore parse errors, fetch fresh
    }

    if (cachedRate && !state.rate) {
      emit({ ...state, rate: cachedRate, lastFetched: cachedLastFetched });
    }

    if (!forceRequested && state.rate && state.lastFetched === today) {
      if (state.isLoading) {
        emit({ ...state, isLoading: false, error: null });
      }
      return;
    }

    emit({ ...state, isLoading: true, error: state.rate ? state.error : null });

    try {
      const response = await getBCVRates();
      if (response.success && response.data && response.data.usdRate > 0) {
        const usdRate = fromCents(response.data.usdRate);
        const eurRate = fromCents(response.data.eurRate);
        if (usdRate > 0) {
          const data: StoreEntry = {
            usdRate,
            eurRate,
            createdAt: response.data.createdAt,
            lastFetched: today,
          };
          await safeSetItem(STORAGE_KEY, JSON.stringify(data));
          emit({
            rate: {
              createdAt: response.data.createdAt,
              usdRate,
              eurRate,
            },
            lastFetched: today,
            isLoading: false,
            error: null,
          });
        } else {
          emit({
            ...state,
            isLoading: false,
            error: state.rate ? state.error : new Error('Tasa BCV inválida'),
          });
        }
      } else {
        emit({
          ...state,
          isLoading: false,
          error: state.rate ? state.error : new Error('No se pudo obtener la tasa BCV'),
        });
      }
    } catch (err) {
      const nextError = err instanceof Error ? err : new Error('Failed to load BCV rate');
      emit({
        ...state,
        isLoading: false,
        error: state.rate ? state.error : nextError,
      });
    }
  } finally {
    inFlight = null;
    forceRequested = false;
  }
}

export const refresh = async (): Promise<void> => {
  await loadRate(true);
};

export function useBCV() {
  const current = useSyncExternalStore(subscribe, getSnapshot);

  useEffect(() => {
    loadRate();
  }, []);

  return {
    rate: current.rate,
    lastFetched: current.lastFetched,
    isLoading: current.isLoading,
    error: current.error,
    refresh,
    loadRate,
  };
}

/** @internal Resets module state for deterministic unit tests. */
export function __resetForTests(): void {
  inFlight = null;
  forceRequested = false;
  state = {
    rate: null,
    lastFetched: null,
    isLoading: true,
    error: null,
  };
  listeners.clear();
}
