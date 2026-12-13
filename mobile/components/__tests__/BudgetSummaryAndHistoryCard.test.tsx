import React from 'react';
import { render } from '@testing-library/react-native';
import { BudgetSummary } from '../cart/BudgetSummary';
import { HistoryCard } from '../history/HistoryCard';
import { formatBs, formatUsd } from '../../utils/currency';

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
  const baseProps = {
    storeName: 'Excelsior Gama',
    date: '13 Dic 2026',
    icon: 'shopping-cart',
    iconColor: '#339933',
    status: 'Completado',
    totalBs: 'Bs. 1.250,00',
    totalUsd: '$ 25,00',
    budgetUsage: 0,
    exceeded: false,
  };

  it('displays spent totals when hasBudget is false', () => {
    const { getByText } = render(<HistoryCard {...baseProps} hasBudget={false} />);

    expect(getByText('Total Bs')).toBeTruthy();
    expect(getByText('Bs. 1.250,00')).toBeTruthy();
    expect(getByText('Total USD')).toBeTruthy();
    expect(getByText('$ 25,00')).toBeTruthy();
    expect(getByText('Sin presupuesto')).toBeTruthy();
  });

  it('hides spent totals when hideAmounts is true', () => {
    const { queryByText, getByText } = render(
      <HistoryCard {...baseProps} hasBudget={false} hideAmounts={true} />
    );

    expect(queryByText('Total Bs')).toBeNull();
    expect(queryByText('Bs. 1.250,00')).toBeNull();
    expect(queryByText('Total USD')).toBeNull();
    expect(queryByText('$ 25,00')).toBeNull();
    expect(getByText('Sin presupuesto')).toBeTruthy();
  });
});
