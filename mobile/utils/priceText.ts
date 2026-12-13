/**
 * Pure text/price parsing helpers with no React Native dependencies so they
 * can be reused by the OCR parser and unit-tested in a Node environment.
 */

/**
 * Matches a 2-decimal price with explicit digit boundaries so multi-digit
 * numbers ("1234,50", "12345.67", "1.234,56") are captured in full and
 * 3-decimal weights ("0.385 kg") are never truncated into a 2-decimal price.
 */
export const PRICE_DECIMAL_REGEX = /(?<!\d)(?:\d{1,3}(?:[.,]\d{3})+|\d+)[.,]\d{2}(?!\d)/;
export const PRICE_DECIMAL_REGEX_GLOBAL = /(?<!\d)(?:\d{1,3}(?:[.,]\d{3})+|\d+)[.,]\d{2}(?!\d)/g;

/**
 * Parse a decimal string supporting Venezuelan ("1.234,56") and US ("1,234.56")
 * thousand/decimal separators as well as OCR dot-for-comma misreads ("1.234.56").
 */
export function parseDecimalString(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return NaN;

  const lastSepIdx = Math.max(trimmed.lastIndexOf('.'), trimmed.lastIndexOf(','));
  if (lastSepIdx === -1) {
    return parseFloat(trimmed);
  }

  const afterSep = trimmed.slice(lastSepIdx + 1);
  if (afterSep.length === 3 && /^[1-9]\d{0,2}(?:[.,]\d{3})+$/.test(trimmed)) {
    return parseFloat(trimmed.replace(/[.,]/g, ''));
  }

  const intPart = trimmed.slice(0, lastSepIdx).replace(/[.,]/g, '');
  return parseFloat(`${intPart}.${afterSep}`);
}

/**
 * Detect currency from text
 * Returns 'BS', 'USD', or null
 * Uses word-boundary regex to avoid false positives on noise text.
 */
export function detectCurrencyFromText(text: string): 'BS' | 'USD' | null {
  const upper = text.toUpperCase();

  if (/\b(BS\.?(?:F\.?)?|BSF|BF|BOL[IÍ]VAR(?:ES)?)\b/.test(upper)) return 'BS';
  if (/\b(USD|U\$S|D[OÓ]LAR(?:ES)?|DLS|REF)\b/.test(upper)) return 'USD';
  if (/\b(EUR|EURO)\b/.test(upper)) return 'USD';
  if (/\$/.test(text)) return 'USD';

  return null;
}

/**
 * Guess currency from price magnitude and format.
 * Used as fallback when no keyword is found.
 * In Venezuelan context:
 *   - Prices >= 300 or with thousand separators → BS
 *   - Small prices ≤ 50 → likely USD
 */
export function guessCurrencyFromPrice(price: number, rawText: string): 'BS' | 'USD' | null {
  const hasThousandSeparator = /\.(?=\d{3})/.test(rawText);
  if (hasThousandSeparator || price >= 300) return 'BS';
  if (price <= 100) return 'USD';
  return null;
}

/**
 * Extract price value from text
 * Handles Venezuelan formatting (comma as decimal separator) and thousand separators.
 */
export function extractPriceFromText(text: string): number | null {
  const match = text.match(PRICE_DECIMAL_REGEX);
  if (!match) return null;

  const price = parseDecimalString(match[0]);
  return isNaN(price) ? null : price;
}
