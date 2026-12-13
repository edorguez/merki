import { safeGetItem } from './storage';
import {
  convertBsToUsd as convertBsToUsdSync,
  convertUsdToBs as convertUsdToBsSync,
  formatAmount,
  formatCurrencyBs as formatBs,
  formatCurrencyUsd as formatUsd,
} from './formatters';
import { detectCurrencyFromText, extractPriceFromText, guessCurrencyFromPrice } from './priceText';

export {
  convertBsToUsdSync,
  convertUsdToBsSync,
  detectCurrencyFromText,
  extractPriceFromText,
  formatAmount,
  formatBs,
  formatUsd,
  guessCurrencyFromPrice,
};

const BCV_RATE_KEY = '@merki_bcv_rate';

interface BCVStorageEntry {
  usdRate: number;
  eurRate: number;
}

/**
 * Returns the cached BCV USD rate, or 0 when unavailable.
 */
export async function getExchangeRate(): Promise<number> {
  try {
    const stored = await safeGetItem(BCV_RATE_KEY);
    if (stored) {
      const parsed: BCVStorageEntry = JSON.parse(stored);
      if (Number.isFinite(parsed.usdRate) && parsed.usdRate > 0) {
        return parsed.usdRate;
      }
    }
  } catch {
    // fall through
  }

  return 0;
}

/**
 * Convert BS to USD using current exchange rate (returns 0 if rate unavailable).
 */
export async function convertBsToUsd(bsAmount: number): Promise<number> {
  const rate = await getExchangeRate();
  return convertBsToUsdSync(bsAmount, rate);
}

/**
 * Convert USD to BS using current exchange rate (returns 0 if rate unavailable).
 */
export async function convertUsdToBs(usdAmount: number): Promise<number> {
  const rate = await getExchangeRate();
  return convertUsdToBsSync(usdAmount, rate);
}
