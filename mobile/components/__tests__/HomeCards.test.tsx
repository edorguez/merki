import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { BCVRateCard } from '@/components/home/BCVRateCard';
import { TipCard } from '@/components/home/TipCard';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { useBCV } from '@/store/bcvStore';
import { formatBs } from '@/utils/currency';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn() }));
jest.mock('@/store/bcvStore', () => ({ useBCV: jest.fn() }));
jest.mock('@/hooks/animations', () => ({
  usePrefersReducedMotion: () => true,
}));

const mockLoadRate = jest.fn(async () => {});
const mockRefresh = jest.fn(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('BCVRateCard', () => {
  it('renders USD and EUR rates with the Tasa BCV badge and date', () => {
    jest.mocked(useBCV).mockReturnValue({
      rate: { usdRate: 52.4, eurRate: 56.8, createdAt: '2026-12-16T12:00:00Z' },
      lastFetched: '2026-12-16T12:00:00Z',
      isLoading: false,
      error: null,
      refresh: mockRefresh,
      loadRate: mockLoadRate,
    });

    const ui = render(<BCVRateCard />, { wrapper: MerkiKitProvider });

    expect(ui.getByText('Tasa BCV')).toBeTruthy();
    expect(ui.getByText('1 USD')).toBeTruthy();
    expect(ui.getByText('1 EUR')).toBeTruthy();
    expect(ui.getByText(formatBs(52.4))).toBeTruthy();
    expect(ui.getByText(formatBs(56.8))).toBeTruthy();
    expect(ui.getByText(/Datos del/)).toBeTruthy();
  });

  it('renders error state and retries when Reintentar is pressed', () => {
    jest.mocked(useBCV).mockReturnValue({
      rate: null,
      lastFetched: null,
      isLoading: false,
      error: new Error('network error'),
      refresh: mockRefresh,
      loadRate: mockLoadRate,
    });

    const ui = render(<BCVRateCard />, { wrapper: MerkiKitProvider });

    expect(ui.getByText('Tasa BCV no disponible')).toBeTruthy();
    fireEvent.press(ui.getByLabelText('Reintentar'));
    expect(mockLoadRate).toHaveBeenCalledWith(true);
  });

  it('renders nothing when rate is absent and not loading or errored', () => {
    jest.mocked(useBCV).mockReturnValue({
      rate: null,
      lastFetched: null,
      isLoading: false,
      error: null,
      refresh: mockRefresh,
      loadRate: mockLoadRate,
    });

    const ui = render(<BCVRateCard />, { wrapper: MerkiKitProvider });
    expect(ui.queryByText('Tasa BCV')).toBeNull();
  });
});

describe('TipCard', () => {
  it('renders title and text and triggers onPress when tapped', () => {
    const onPress = jest.fn();
    const ui = render(
      <TipCard
        title="Tip de Ahorro"
        text="Compara precios por kilo antes de elegir."
        onPress={onPress}
      />,
      { wrapper: MerkiKitProvider }
    );

    expect(ui.getByText('Tip de Ahorro')).toBeTruthy();
    expect(ui.getByText('Compara precios por kilo antes de elegir.')).toBeTruthy();

    fireEvent.press(ui.getByLabelText('Tip de Ahorro: Compara precios por kilo antes de elegir.'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

it('keeps the cached BCV rate visible on refresh and failure', () => {
  const pending = {
    rate: null,
    lastFetched: null,
    isLoading: true,
    error: null,
    refresh: mockRefresh,
    loadRate: mockLoadRate,
  };
  jest.mocked(useBCV).mockReturnValue(pending);
  const ui = render(<BCVRateCard />, { wrapper: MerkiKitProvider });
  expect(ui.getByRole('progressbar', { name: 'Cargando tasa BCV', busy: true })).toBeTruthy();
  const rate = { usdRate: 52.4, eurRate: 56.8, createdAt: '2026-12-16T12:00:00Z' };
  for (const error of [null, new Error('offline')]) {
    jest.mocked(useBCV).mockReturnValue({ ...pending, rate, error, isLoading: !error });
    ui.rerender(<BCVRateCard />);
    expect(ui.queryByRole('progressbar')).toBeNull();
    expect(ui.getByText(formatBs(rate.usdRate))).toBeTruthy();
  }
});
