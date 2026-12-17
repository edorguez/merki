import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { CompleteCartSheet } from '@/components/cart/CompleteCartSheet';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { formatBs, formatUsd } from '@/utils/currency';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

describe('CompleteCartSheet', () => {
  it('renders checkout summary, slide-to-confirm track, and cancel button', () => {
    const onClose = jest.fn();
    const onConfirm = jest.fn(async () => {});

    const ui = render(
      <CompleteCartSheet
        open={true}
        onClose={onClose}
        supermarket="Excelsior Gama"
        productCount={3}
        totalBs={800}
        totalUsd={16}
        onConfirm={onConfirm}
      />,
      { wrapper: MerkiKitProvider }
    );

    expect(ui.getByText('¿Completar carrito?')).toBeTruthy();
    expect(ui.getByText('Excelsior Gama · 3 productos')).toBeTruthy();
    expect(ui.getByText(formatBs(800))).toBeTruthy();
    expect(ui.getByText(`(${formatUsd(16)})`)).toBeTruthy();
    expect(ui.getByLabelText('Desliza para completar')).toBeTruthy();

    fireEvent.press(ui.getByLabelText('Cancelar'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('uses singular producto label and triggers onConfirm on activate action', async () => {
    const onConfirm = jest.fn(async () => {});

    const ui = render(
      <CompleteCartSheet
        open={true}
        onClose={jest.fn()}
        supermarket="Central Madeirense"
        productCount={1}
        totalBs={250}
        totalUsd={5}
        onConfirm={onConfirm}
      />,
      { wrapper: MerkiKitProvider }
    );

    expect(ui.getByText('Central Madeirense · 1 producto')).toBeTruthy();

    await act(async () => {
      fireEvent(ui.getByLabelText('Desliza para completar'), 'accessibilityAction', {
        nativeEvent: { actionName: 'activate' },
      });
    });

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
