import { fromCents, roundCurrency, toCents } from './priceUtils';

const CURRENCY_LOCALE = 'es-VE';
const CURRENCY_OPTIONS: Intl.NumberFormatOptions = {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
};

function normalizeAmount(amount: number): number {
  if (!Number.isFinite(amount) || amount === 0) return 0;
  return amount;
}

export function formatAmount(amount: number): string {
  return normalizeAmount(amount).toLocaleString(CURRENCY_LOCALE, CURRENCY_OPTIONS);
}

export function formatCurrencyBs(amount: number): string {
  return `Bs. ${formatAmount(amount)}`;
}

export function formatCurrencyUsd(amount: number): string {
  return `$ ${formatAmount(amount)}`;
}

export function calculateTotal(
  products: Array<{ priceBs: number; priceUsd: number; quantity: number }>
): { totalBs: number; totalUsd: number } {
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

export function convertBsToUsd(bsAmount: number, exchangeRate: number): number {
  if (!Number.isFinite(bsAmount) || !Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    return 0;
  }
  return roundCurrency(bsAmount / exchangeRate);
}

export function convertUsdToBs(usdAmount: number, exchangeRate: number): number {
  if (!Number.isFinite(usdAmount) || !Number.isFinite(exchangeRate) || exchangeRate <= 0) {
    return 0;
  }
  return roundCurrency(usdAmount * exchangeRate);
}
