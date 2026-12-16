import { historyCart } from './historyFixture';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { theme } from '@/styles/theme';
import { formatAmount, formatBs, formatUsd } from '@/utils/currency';
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { BudgetSummary } from '../cart/BudgetSummary';
import { HistoryCard } from '../history/HistoryCard';

const mockUseBCV = jest.fn();

jest.mock('../../store/bcvStore', () => ({
  useBCV: () => mockUseBCV(),
}));

describe('BudgetSummary', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseBCV.mockReturnValue({
      rate: { usdRate: 50, eurRate: 55, createdAt: '2026-12-13T00:00:00Z' },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      loadRate: jest.fn(),
    });
  });

  it('divides over-budget Bs by bcvRate.usdRate (never multiplies) for Bs-only budgets', () => {
    const { getByText } = render(
      <BudgetSummary totalBs={1500} totalUsd={30} hasBudget={true} budgetBs={1000} budgetUsd={0} />
    );

    // 1500 - 1000 = 500 Bs; 500 / 50 = 10.00 USD (if multiplied it would be 25.000,00)
    const expected = `Excedido por ${formatBs(500)} / ${formatUsd(10)}`;
    expect(getByText(expected)).toBeTruthy();
  });

  it('computes dual-currency over-budget using budget ratio and 2-decimal es-VE formatting', () => {
    // Implied rate: 2000 / 40 = 50 Bs/USD even if BCV differs
    mockUseBCV.mockReturnValue({
      rate: { usdRate: 100, eurRate: 110, createdAt: '2026-12-13T00:00:00Z' },
      isLoading: false,
      error: null,
      refresh: jest.fn(),
      loadRate: jest.fn(),
    });

    const { getByText } = render(
      <BudgetSummary totalBs={2500} totalUsd={50} hasBudget={true} budgetBs={2000} budgetUsd={40} />
    );

    const expectedLimit = `LÍMITE: ${formatBs(2000)}`;
    const expectedWarning = `Excedido por ${formatBs(500)} / ${formatUsd(10)}`;
    expect(getByText(expectedLimit)).toBeTruthy();
    expect(getByText(`(${formatUsd(40)})`)).toBeTruthy();
    expect(getByText(expectedWarning)).toBeTruthy();
  });
});

describe('HistoryCard', () => {
  function renderCard(variant: 'history' | 'recent', overrides: Partial<typeof historyCart> = {}) {
    const onPress = jest.fn();
    const ui = render(
      <HistoryCard cart={{ ...historyCart, ...overrides }} variant={variant} onPress={onPress} />,
      { wrapper: MerkiKitProvider }
    );
    return { ...ui, onPress };
  }

  it.each([
    ['recent', true, 'Activo', theme.colors.primaryPressed],
    ['recent', false, 'Completado', theme.colors.completedBlue],
    ['history', true, 'Activo', theme.colors.primaryPressed],
    ['history', false, 'Completado', theme.colors.completedBlue],
  ] as const)('uses the status color on %s when isActive=%s', (variant, isActive, label, color) => {
    const ui = renderCard(variant, { isActive });
    expect(ui.getByText(label)).toHaveStyle({ color });
    expect(ui.getByLabelText(label)).toBeTruthy();
  });

  it.each([true, false])('displays actual spent totals in history with hasBudget=%s', hasBudget => {
    const ui = renderCard('history', { hasBudget });
    expect(ui.getByText('Total Bs.')).toBeTruthy();
    expect(ui.getByText(formatAmount(1250))).toBeTruthy();
    expect(ui.getByText('Total USD')).toBeTruthy();
    expect(ui.getByText(formatUsd(25))).toBeTruthy();
    expect(ui.getByText(hasBudget ? '63%' : 'Sin presupuesto')).toBeTruthy();
    fireEvent.press(ui.getByText(historyCart.supermarketName));
    expect(ui.onPress).toHaveBeenCalledWith(historyCart.id);
  });

  it.each([true, false])('keeps amounts private on Home with hasBudget=%s', hasBudget => {
    const ui = renderCard('recent', { hasBudget });
    expect(ui.queryByText(/Total Bs|Total USD|1\.250,00|25,00/)).toBeNull();
    expect(ui.queryByLabelText(/1\.250,00|25,00/)).toBeNull();
    expect(ui.getByText(hasBudget ? '63%' : 'Sin presupuesto')).toBeTruthy();
    expect(ui.getByText('Ver detalles')).toBeTruthy();
  });

  it.each([
    [2000, '100%', false],
    [2000.01, '>100%', true],
    [3000, '150%', true],
    [null, '125%', true],
  ] as const)(
    'checks actual cents before rounding and falls back to USD for a missing total (%s)',
    (totalEstimatedBs, percent, exceeded) => {
      const ui = renderCard('history', { totalEstimatedBs, totalEstimatedUsd: 50 });
      expect(ui.getByText(percent)).toBeTruthy();
      expect(ui.getByText(exceeded ? 'Presupuesto excedido' : 'Presupuesto usado')).toBeTruthy();
    }
  );

  it('uses USD if there is no usable bolívar budget', () => {
    const ui = renderCard('recent', { budgetBs: 0, totalEstimatedUsd: 10 });
    expect(ui.getByText('25%')).toBeTruthy();
  });
});
