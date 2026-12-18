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
  it.each([1, 1.5])(
    'keeps the formatted total accessible and budget labels wrappable at fontScale %s',
    fontScale => {
      const motion = jest
        .spyOn(
          jest.requireActual<typeof import('@/hooks/animations')>('@/hooks/animations'),
          'usePrefersReducedMotion'
        )
        .mockReturnValue(false);
      const dimensions = jest
        .spyOn(
          jest.requireActual<typeof import('react-native')>('react-native'),
          'useWindowDimensions'
        )
        .mockReturnValue({ width: 320, height: 640, scale: 2, fontScale });
      try {
        const ui = render(
          <BudgetSummary
            totalBs={12567.84}
            totalUsd={62.84}
            hasBudget
            budgetBs={24000}
            budgetUsd={120}
          />,
          { wrapper: MerkiKitProvider }
        );
        const total = ui.getByLabelText(formatBs(12567.84));
        if (fontScale === 1) {
          expect(total).toHaveStyle({ height: theme.typography.display.lineHeight });
        } else {
          expect(ui.getByText(formatBs(12567.84))).toHaveStyle(theme.typography.display);
        }
        for (const text of [`LÍMITE: ${formatBs(24000)}`, `Disponible: ${formatBs(11432.16)}`]) {
          expect(ui.getByText(text).props.numberOfLines).toBeUndefined();
        }
      } finally {
        dimensions.mockRestore();
        motion.mockRestore();
      }
    }
  );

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
      <BudgetSummary totalBs={1500} totalUsd={30} hasBudget={true} budgetBs={1000} budgetUsd={0} />,
      { wrapper: MerkiKitProvider }
    );

    // 1500 - 1000 = 500 Bs; 500 / 50 = 10.00 USD (if multiplied it would be 25.000,00)
    expect(getByText(`Excedido por ${formatBs(500)}`)).toBeTruthy();
    expect(getByText(`(${formatUsd(10)})`)).toBeTruthy();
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
      <BudgetSummary
        totalBs={2500}
        totalUsd={50}
        hasBudget={true}
        budgetBs={2000}
        budgetUsd={40}
      />,
      { wrapper: MerkiKitProvider }
    );

    expect(getByText(`LÍMITE: ${formatBs(2000)}`)).toBeTruthy();
    expect(getByText(`(${formatUsd(40)})`)).toBeTruthy();
    expect(getByText(`Excedido por ${formatBs(500)}`)).toBeTruthy();
    expect(getByText(`(${formatUsd(10)})`)).toBeTruthy();
  });

  it('shows remaining budget in Bs and right-aligned USD when under budget', () => {
    const { getByText, queryByText } = render(
      <BudgetSummary totalBs={800} totalUsd={16} hasBudget={true} budgetBs={1250} budgetUsd={25} />,
      { wrapper: MerkiKitProvider }
    );

    expect(getByText(`LÍMITE: ${formatBs(1250)}`)).toBeTruthy();
    expect(getByText(`(${formatUsd(25)})`)).toBeTruthy();
    expect(getByText(`Disponible: ${formatBs(450)}`)).toBeTruthy();
    expect(getByText(`(${formatUsd(9)})`)).toBeTruthy();
    expect(queryByText(/Excedido/)).toBeNull();
  });

  it('hides limit, progress, and remaining rows when hasBudget is false', () => {
    const { getByText, queryByText } = render(
      <BudgetSummary totalBs={500} totalUsd={10} hasBudget={false} budgetBs={0} budgetUsd={0} />,
      { wrapper: MerkiKitProvider }
    );

    expect(getByText('TOTAL ACUMULADO')).toBeTruthy();
    expect(queryByText(/LÍMITE:/)).toBeNull();
    expect(queryByText(/Disponible:/)).toBeNull();
    expect(queryByText(/Excedido/)).toBeNull();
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
