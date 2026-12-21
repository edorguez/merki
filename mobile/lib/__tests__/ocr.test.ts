import { File } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { recognizeText } from '@infinitered/react-native-mlkit-text-recognition';
import { getExchangeRate } from '../../utils/currency';
import { scanImage } from '../ocr';

jest.mock('expo-image-manipulator', () => ({
  manipulateAsync: jest.fn(async (uri: string) => ({
    uri: `${uri}.enhanced.jpg`,
    width: 1200,
    height: 900,
  })),
  SaveFormat: { JPEG: 'jpeg', PNG: 'png' },
}));

jest.mock('../../utils/currency', () => ({
  getExchangeRate: jest.fn(async () => 50),
}));

const MockFile = File as unknown as jest.Mock;
const mockedManipulateAsync = manipulateAsync as jest.Mock;
const mockedRecognizeText = recognizeText as jest.Mock;
const mockedGetExchangeRate = getExchangeRate as jest.Mock;

describe('lib/ocr scanImage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    MockFile.mockImplementation((uri: string) => ({ uri, exists: true }));
    mockedManipulateAsync.mockImplementation(async (uri: string) => ({
      uri: `${uri}.enhanced.jpg`,
      width: 1200,
      height: 900,
    }));
    mockedGetExchangeRate.mockResolvedValue(50);
  });

  it('returns Spanish warning when the image file does not exist', async () => {
    MockFile.mockImplementationOnce((uri: string) => ({ uri, exists: false }));

    const result = await scanImage('file:///missing/tag.jpg');

    expect(result).toEqual({
      productName: null,
      price: 0,
      currency: 'BS',
      priceBs: 0,
      priceUsd: 0,
      confidence: 0,
      warning: 'No se pudo encontrar la imagen. Intenta nuevamente.',
    });
    expect(mockedManipulateAsync).not.toHaveBeenCalled();
    expect(mockedRecognizeText).not.toHaveBeenCalled();
  });

  it('returns Spanish warning when File throws on an invalid URI', async () => {
    MockFile.mockImplementationOnce(() => {
      throw new Error('Invalid URI');
    });

    const result = await scanImage('not-a-valid-uri');

    expect(result.productName).toBeNull();
    expect(result.price).toBe(0);
    expect(result.confidence).toBe(0);
    expect(result.warning).toBe('No se pudo encontrar la imagen. Intenta nuevamente.');
    expect(mockedRecognizeText).not.toHaveBeenCalled();
  });

  it('preprocesses existing image, calls MLKit recognizeText, and parses shelf tag', async () => {
    const makeBlock = (text: string, top: number, height: number) => {
      const frame = { left: 10, top, right: 400, bottom: top + height };
      return {
        text,
        frame,
        recognizedLanguages: ['es'],
        lines: [
          {
            text,
            frame,
            recognizedLanguages: ['es'],
            elements: text.split(/\s+/).map(word => ({ text: word, frame })),
          },
        ],
      };
    };

    mockedRecognizeText.mockResolvedValueOnce({
      text: 'ARROZ MARY TRADICIONAL\nBs. 250,00',
      blocks: [makeBlock('ARROZ MARY TRADICIONAL', 10, 36), makeBlock('Bs. 250,00', 60, 40)],
    });

    const result = await scanImage('file:///cache/shelf-tag.jpg');

    expect(MockFile).toHaveBeenCalledWith('file:///cache/shelf-tag.jpg');
    expect(mockedManipulateAsync).toHaveBeenCalledWith(
      'file:///cache/shelf-tag.jpg',
      [{ resize: { width: 1200 } }],
      { compress: 0.8, format: SaveFormat.JPEG }
    );
    expect(mockedRecognizeText).toHaveBeenCalledWith('file:///cache/shelf-tag.jpg.enhanced.jpg');
    expect(result.productName).toBe('ARROZ MARY TRADICIONAL');
    expect(result.currency).toBe('BS');
    expect(result.priceBs).toBe(250);
    expect(result.priceUsd).toBe(5);
    expect(result.confidence).toBeGreaterThan(0);
    expect(result.warning).toBeUndefined();
  });

  const runWithMLKitMock = async (factory: () => unknown) => {
    jest.resetModules();
    jest.doMock('@infinitered/react-native-mlkit-text-recognition', factory);

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { scanImage: isolatedScanImage } = require('../ocr') as typeof import('../ocr');
      return await isolatedScanImage('file:///cache/shelf-tag.jpg');
    } finally {
      jest.doMock('@infinitered/react-native-mlkit-text-recognition', () => ({
        __esModule: true,
        recognizeText: mockedRecognizeText,
      }));
      jest.resetModules();
    }
  };

  it('returns Spanish warning without fabricating a product when MLKit is unavailable', async () => {
    const isolatedResult = await runWithMLKitMock(() => {
      throw new Error('Native module RNMLKitTextRecognition not found');
    });

    expect(isolatedResult).toEqual({
      productName: null,
      price: 0,
      currency: 'BS',
      priceBs: 0,
      priceUsd: 0,
      confidence: 0,
      warning: 'No se pudo iniciar el reconocimiento de texto. Intenta de nuevo.',
    });
  });

  it('returns Spanish warning when MLKit module is missing named recognizeText export', async () => {
    const isolatedResult = await runWithMLKitMock(() => ({}));

    expect(isolatedResult).toEqual({
      productName: null,
      price: 0,
      currency: 'BS',
      priceBs: 0,
      priceUsd: 0,
      confidence: 0,
      warning: 'No se pudo iniciar el reconocimiento de texto. Intenta de nuevo.',
    });
  });
});
