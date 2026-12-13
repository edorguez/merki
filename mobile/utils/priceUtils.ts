export function toCents(amount: number | null | undefined): number {
  if (amount == null || !Number.isFinite(amount)) return 0;
  const rounded = Math.round(Number((amount * 100).toFixed(6)));
  return rounded === 0 ? 0 : rounded;
}

export function fromCents(cents: number | null | undefined): number {
  if (cents == null || !Number.isFinite(cents)) return 0;
  const result = cents / 100;
  return result === 0 ? 0 : result;
}

export function toCentsNullable(amount: number | null | undefined): number | null {
  if (amount == null || !Number.isFinite(amount)) return null;
  const rounded = Math.round(Number((amount * 100).toFixed(6)));
  return rounded === 0 ? 0 : rounded;
}

export function fromCentsNullable(cents: number | null | undefined): number | null {
  if (cents == null || !Number.isFinite(cents)) return null;
  const result = cents / 100;
  return result === 0 ? 0 : result;
}

export function roundCurrency(amount: number): number {
  return fromCents(toCents(amount));
}

interface HasPrices {
  priceBs: number;
  priceUsd: number;
}

export function transformPrices<T extends HasPrices>(obj: T): T {
  return {
    ...obj,
    priceBs: fromCents(obj.priceBs),
    priceUsd: fromCents(obj.priceUsd),
  };
}
