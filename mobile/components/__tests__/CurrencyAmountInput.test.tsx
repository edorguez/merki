import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { CurrencyAmountInput } from '@/components/shared/CurrencyAmountInput';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';

function renderInput(props: React.ComponentProps<typeof CurrencyAmountInput>) {
  return render(<CurrencyAmountInput {...props} />, { wrapper: MerkiKitProvider });
}

describe('CurrencyAmountInput', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('formats digits using cent precision and thousands dots', () => {
    const onValueChange = jest.fn();
    const ui = renderInput({
      currencySymbol: 'Bs.',
      value: 600,
      onValueChange,
    });

    const input = ui.getByLabelText('Precio unitario (Bs.)');
    expect(input.props.value).toBe('600,00');
    expect(input.props.keyboardType).toBe('number-pad');

    fireEvent.changeText(input, '6000');
    expect(onValueChange).toHaveBeenCalledWith(60);

    fireEvent.changeText(input, '60000');
    expect(onValueChange).toHaveBeenCalledWith(600);

    ui.rerender(
      <MerkiKitProvider>
        <CurrencyAmountInput currencySymbol="Bs." value={1234.56} onValueChange={onValueChange} />
      </MerkiKitProvider>
    );
    expect(ui.getByLabelText('Precio unitario (Bs.)').props.value).toBe('1.234,56');
  });

  it('clears to null when backspacing to all zeros (no 0,00 trap)', () => {
    const onValueChange = jest.fn();
    const ui = renderInput({
      currencySymbol: '$',
      value: 0.01,
      onValueChange,
    });

    const input = ui.getByLabelText('Precio unitario ($)');
    fireEvent.changeText(input, '0');
    expect(onValueChange).toHaveBeenLastCalledWith(null);

    fireEvent.changeText(input, '0,0');
    expect(onValueChange).toHaveBeenLastCalledWith(null);

    fireEvent.changeText(input, '0,00');
    expect(onValueChange).toHaveBeenLastCalledWith(null);
  });

  it('clears the amount via the built-in clearable button', () => {
    const onValueChange = jest.fn();
    const ui = renderInput({
      currencySymbol: 'Bs.',
      value: 25.5,
      onValueChange,
    });

    fireEvent.press(ui.getByLabelText('Borrar Precio unitario'));
    expect(onValueChange).toHaveBeenCalledWith(null);
  });

  it('ignores values exceeding maxValue', () => {
    const onValueChange = jest.fn();
    const ui = renderInput({
      currencySymbol: '$',
      value: 10,
      maxValue: 50,
      onValueChange,
    });

    fireEvent.changeText(ui.getByLabelText('Precio unitario ($)'), '5001');
    expect(onValueChange).not.toHaveBeenCalled();

    fireEvent.changeText(ui.getByLabelText('Precio unitario ($)'), '5000');
    expect(onValueChange).toHaveBeenCalledWith(50);
  });
});
