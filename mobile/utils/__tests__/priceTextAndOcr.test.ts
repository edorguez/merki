import { detectCurrencyFromText, extractPriceFromText, parseDecimalString } from '../priceText';
import { parseRecognizedText, type TextBlock } from '../../lib/ocrParser';

function makeBlock(text: string, top: number, height: number): TextBlock {
  const frame = { left: 0, top, right: 200, bottom: top + height };
  return {
    text,
    frame,
    recognizedLanguages: ['es'],
    lines: [
      {
        text,
        frame,
        recognizedLanguages: ['es'],
        elements: text.split(/\s+/).map(word => ({
          text: word,
          frame,
        })),
      },
    ],
  };
}

describe('priceText', () => {
  describe('extractPriceFromText & parseDecimalString', () => {
    it('parses Venezuelan and US formatted prices with full digit boundaries', () => {
      expect(extractPriceFromText('Bs 1234,50')).toBe(1234.5);
      expect(extractPriceFromText('12345.67')).toBe(12345.67);
      expect(extractPriceFromText('Bs. 1.234,56')).toBe(1234.56);
      expect(extractPriceFromText('$ 1,234.56')).toBe(1234.56);
      expect(parseDecimalString('1.234,56')).toBe(1234.56);
      expect(parseDecimalString('1.234.56')).toBe(1234.56);
      expect(parseDecimalString('12345.67')).toBe(12345.67);
    });

    it('rejects 3-decimal weights like "0.385 kg"', () => {
      expect(extractPriceFromText('0.385 kg')).toBeNull();
      expect(extractPriceFromText('PESO 1,250 kg')).toBeNull();
    });

    it('maps EUR / EURO labels to USD (Venezuelan retail shelf tags)', () => {
      expect(detectCurrencyFromText('EUR 4,50')).toBe('USD');
      expect(detectCurrencyFromText('EURO 12.00')).toBe('USD');
      expect(detectCurrencyFromText('Bs. 250,00')).toBe('BS');
      expect(detectCurrencyFromText('$ 5.25')).toBe('USD');
    });
  });
});

describe('ocrParser', () => {
  it('handles empty blocks array without producing NaN in globalAvgHeight or confidence', () => {
    const result = parseRecognizedText('HARINA PAN\nBs. 1.234,56', [], 50);

    expect(result.price).toBe(1234.56);
    expect(result.currency).toBe('BS');
    expect(result.priceBs).toBe(1234.56);
    expect(result.priceUsd).toBe(24.69);
    expect(Number.isFinite(result.confidence)).toBe(true);
    expect(Number.isNaN(result.confidence)).toBe(false);
  });

  it('prefers explicit currency price over bare price-only block (hasPricePatternOnly)', () => {
    const blocks: TextBlock[] = [
      makeBlock('ARROZ MARY TRADICIONAL', 0, 32),
      makeBlock('1.234,56', 40, 28),
      makeBlock('Bs. 2.500,00', 80, 28),
    ];

    const result = parseRecognizedText(blocks.map(b => b.text).join('\n'), blocks, 50);

    expect(result.productName).toBe('ARROZ MARY TRADICIONAL');
    expect(result.currency).toBe('BS');
    expect(result.priceBs).toBe(2500);
    expect(result.priceUsd).toBe(50);
  });

  it('converts EUR shelf tag as USD using the BCV rate', () => {
    const blocks: TextBlock[] = [
      makeBlock('QUESO PAISA 250G', 0, 32),
      makeBlock('EUR 4,50', 40, 36),
    ];

    const result = parseRecognizedText(blocks.map(b => b.text).join('\n'), blocks, 50);

    expect(result.currency).toBe('USD');
    expect(result.priceUsd).toBe(4.5);
    expect(result.priceBs).toBe(225);
  });
});
