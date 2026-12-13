import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  fromCents,
  fromCentsNullable,
  roundCurrency,
  toCents,
  toCentsNullable,
  transformPrices,
} from '../priceUtils';
import {
  calculateTotal,
  convertBsToUsd,
  convertUsdToBs,
  formatAmount,
  formatCurrencyBs,
  formatCurrencyUsd,
} from '../formatters';
import {
  convertBsToUsd as convertBsToUsdAsync,
  convertUsdToBs as convertUsdToBsAsync,
  formatBs,
  formatUsd,
  getExchangeRate,
} from '../currency';

describe('priceUtils', () => {
  describe('toCents', () => {
    it('handles binary floating-point edge cases without truncation', () => {
      expect(toCents(1.005)).toBe(101);
      expect(toCents(35.855)).toBe(3586);
      expect(toCents(0.1 + 0.2)).toBe(30);
      expect(toCents(19.99)).toBe(1999);
    });

    it('guards null, undefined, NaN, Infinity, and -0', () => {
      expect(toCents(null)).toBe(0);
      expect(toCents(undefined)).toBe(0);
      expect(toCents(NaN)).toBe(0);
      expect(toCents(Infinity)).toBe(0);
      expect(toCents(-Infinity)).toBe(0);
      expect(Object.is(toCents(-0), 0)).toBe(true);
      expect(Object.is(toCents(-0.001), 0)).toBe(true);
    });

    it('handles 0, 1 cent, and large totals', () => {
      expect(toCents(0)).toBe(0);
      expect(toCents(0.01)).toBe(1);
      expect(toCents(123456.78)).toBe(12345678);
    });
  });

  describe('fromCents', () => {
    it('converts integer cents back to decimal currency and guards invalid inputs', () => {
      expect(fromCents(0)).toBe(0);
      expect(fromCents(1)).toBe(0.01);
      expect(fromCents(101)).toBe(1.01);
      expect(fromCents(12345678)).toBe(123456.78);
      expect(fromCents(null)).toBe(0);
      expect(fromCents(undefined)).toBe(0);
      expect(fromCents(NaN)).toBe(0);
      expect(fromCents(Infinity)).toBe(0);
      expect(Object.is(fromCents(-0), 0)).toBe(true);
    });
  });

  describe('nullable helpers and roundCurrency', () => {
    it('returns null for nullish/non-finite inputs in nullable helpers', () => {
      expect(toCentsNullable(null)).toBeNull();
      expect(toCentsNullable(undefined)).toBeNull();
      expect(toCentsNullable(NaN)).toBeNull();
      expect(toCentsNullable(Infinity)).toBeNull();
      expect(toCentsNullable(1.005)).toBe(101);

      expect(fromCentsNullable(null)).toBeNull();
      expect(fromCentsNullable(undefined)).toBeNull();
      expect(fromCentsNullable(NaN)).toBeNull();
      expect(fromCentsNullable(101)).toBe(1.01);
    });

    it('rounds currency values cleanly to 2 decimals', () => {
      expect(roundCurrency(1.005)).toBe(1.01);
      expect(roundCurrency(35.855)).toBe(35.86);
      expect(roundCurrency(0.1 + 0.2)).toBe(0.3);
      expect(Object.is(roundCurrency(-0.001), 0)).toBe(true);
    });

    it('transforms cents fields on price objects', () => {
      const transformed = transformPrices({ id: 'p1', priceBs: 50000, priceUsd: 1000 });
      expect(transformed).toEqual({ id: 'p1', priceBs: 500, priceUsd: 10 });
    });
  });
});

describe('formatters and currency', () => {
  const normalizeSpaces = (value: string) => value.replace(/\u00A0/g, ' ');

  it('formats amounts in canonical es-VE locale with 2 fraction digits', () => {
    const expected1234 = (1234.56).toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    const expectedZero = (0).toLocaleString('es-VE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

    expect(formatAmount(1234.56)).toBe(expected1234);
    expect(normalizeSpaces(formatCurrencyBs(1234.56))).toBe(`Bs. ${expected1234}`);
    expect(normalizeSpaces(formatCurrencyUsd(1234.56))).toBe(`$ ${expected1234}`);
    expect(normalizeSpaces(formatBs(1234.56))).toBe(`Bs. ${expected1234}`);
    expect(normalizeSpaces(formatUsd(1234.56))).toBe(`$ ${expected1234}`);

    // Guards NaN, Infinity, and -0
    expect(formatAmount(NaN)).toBe(expectedZero);
    expect(formatAmount(Infinity)).toBe(expectedZero);
    expect(formatAmount(-0)).toBe(expectedZero);
  });

  it('guards exchangeRate <= 0 and non-finite inputs on sync conversions', () => {
    expect(convertBsToUsd(100, 0)).toBe(0);
    expect(convertBsToUsd(100, -50)).toBe(0);
    expect(convertBsToUsd(100, NaN)).toBe(0);
    expect(convertBsToUsd(NaN, 50)).toBe(0);
    expect(convertBsToUsd(500, 50)).toBe(10);

    expect(convertUsdToBs(10, 0)).toBe(0);
    expect(convertUsdToBs(10, -50)).toBe(0);
    expect(convertUsdToBs(10, Infinity)).toBe(0);
    expect(convertUsdToBs(10, 50.25)).toBe(502.5);
  });

  it('computes multi-item totals in integer cents without float drift', () => {
    const totals = calculateTotal([
      { priceBs: 0.1, priceUsd: 0.1, quantity: 1 },
      { priceBs: 0.2, priceUsd: 0.2, quantity: 1 },
      { priceBs: 1.005, priceUsd: 35.855, quantity: 2 },
    ]);
    expect(totals.totalBs).toBe(2.32);
    expect(totals.totalUsd).toBe(72.02);
  });

  it('reads cached BCV rate in async helpers and returns 0 when unavailable or invalid', async () => {
    await AsyncStorage.clear();
    expect(await getExchangeRate()).toBe(0);
    expect(await convertBsToUsdAsync(500)).toBe(0);
    expect(await convertUsdToBsAsync(10)).toBe(0);

    await AsyncStorage.setItem('@merki_bcv_rate', JSON.stringify({ usdRate: -10, eurRate: 0 }));
    expect(await getExchangeRate()).toBe(0);

    await AsyncStorage.setItem('@merki_bcv_rate', JSON.stringify({ usdRate: 50, eurRate: 55 }));
    expect(await getExchangeRate()).toBe(50);
    expect(await convertBsToUsdAsync(500)).toBe(10);
    expect(await convertUsdToBsAsync(10)).toBe(500);
  });
});
