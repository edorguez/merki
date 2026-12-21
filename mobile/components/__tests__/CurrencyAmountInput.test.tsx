import React from 'react';
import { Platform, StyleSheet } from 'react-native';
import { dispatchCommand } from 'react-native-reanimated';
import { fireEvent, render } from '@testing-library/react-native';
import { CurrencyAmountInput } from '@/components/shared/CurrencyAmountInput';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';

function renderInput(props: React.ComponentProps<typeof CurrencyAmountInput>) {
  return render(<CurrencyAmountInput {...props} />, { wrapper: MerkiKitProvider });
}

function AmountField() {
  const [value, setValue] = React.useState<number | null>(null);
  return <CurrencyAmountInput currencySymbol="Bs." value={value} onValueChange={setValue} />;
}

describe('CurrencyAmountInput', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(dispatchCommand).mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('keeps raw digits invisible while typing and backspacing through separators', () => {
    const ui = render(<AmountField />, { wrapper: MerkiKitProvider });
    const input = ui.getByLabelText('Precio unitario (Bs.)');
    expect(input.props.keyboardType).toBe('number-pad');
    expect(input.props.caretHidden).toBe(true);
    expect(input).toHaveStyle({ color: 'transparent' });
    if (Platform.OS === 'android') {
      const { opacity } = StyleSheet.flatten(input.props.style);
      expect(opacity).toBeGreaterThan(0);
      expect(Math.round(opacity * 255)).toBe(0);
    }

    for (const [digits, display] of [
      ['5', '0,05'],
      ['50', '0,50'],
      ['500', '5,00'],
      ['5000', '50,00'],
      ['50000', '500,00'],
      ['500000', '5.000,00'],
      ['50000', '500,00'],
    ]) {
      fireEvent(input, 'change', { nativeEvent: { text: digits } });
      expect(dispatchCommand).toHaveBeenLastCalledWith(expect.anything(), 'setTextAndSelection', [
        0,
        display,
        display.length,
        display.length,
      ]);
      fireEvent.changeText(input, digits);
      expect(input.props.value).toBe(digits);
      expect(input.props.selection).toEqual({ start: digits.length, end: digits.length });
      expect(input).toHaveAccessibilityValue({ text: display });
    }

    fireEvent.changeText(input, '');
    expect(input.props.value).toBe('');
    expect(input).toHaveProp('accessibilityValue', { text: '' });
  });

  it('never replays a delayed controlled echo over a newer native edit', () => {
    const ui = render(<AmountField />, { wrapper: MerkiKitProvider });
    const input = ui.getByLabelText('Precio unitario (Bs.)');
    fireEvent(input, 'change', { nativeEvent: { text: '5' } });
    fireEvent(input, 'change', { nativeEvent: { text: '50' } });
    fireEvent.changeText(input, '5');
    fireEvent.changeText(input, '50');

    expect(dispatchCommand).toHaveBeenCalledTimes(2);
    expect(dispatchCommand).toHaveBeenLastCalledWith(expect.anything(), 'setTextAndSelection', [
      0,
      '0,50',
      4,
      4,
    ]);
    fireEvent.press(ui.getByLabelText('Borrar Precio unitario'));
    expect(dispatchCommand).toHaveBeenLastCalledWith(expect.anything(), 'setTextAndSelection', [
      0,
      '',
      0,
      0,
    ]);
  });

  it('normalizes pasted amounts and rejects overflow without replacing the previous amount', () => {
    const ui = render(<AmountField />, { wrapper: MerkiKitProvider });
    const input = ui.getByLabelText('Precio unitario (Bs.)');
    fireEvent.changeText(input, 'Bs. 1.234,56');
    expect(input).toHaveAccessibilityValue({ text: '1.234,56' });
    expect(input.props.value).toBe('123456');

    fireEvent.changeText(input, '99999999999999');
    expect(input).toHaveAccessibilityValue({ text: '999.999.999.999,99' });
    for (const text of ['100000000000000', '9007199254740992', '9'.repeat(310)]) {
      fireEvent(input, 'change', { nativeEvent: { text } });
      fireEvent.changeText(input, text);
      expect(dispatchCommand).not.toHaveBeenCalled();
      expect(input).toHaveAccessibilityValue({ text: '999.999.999.999,99' });
    }
    fireEvent.press(ui.getByLabelText('Borrar Precio unitario'));
    expect(input.props.value).toBe('');
  });

  it('syncs external amounts, explicit zero and resets while disabled', () => {
    const field = (value: number | null) => (
      <CurrencyAmountInput
        editable={false}
        currencySymbol="$"
        value={value}
        onValueChange={jest.fn()}
      />
    );
    const ui = render(field(0.01), { wrapper: MerkiKitProvider });
    expect(ui.getByDisplayValue('0,01')).toBeVisible();
    expect(ui.getByLabelText('Precio unitario ($)')).toBeDisabled();
    expect(ui.queryByLabelText('Borrar Precio unitario')).toBeNull();

    ui.rerender(field(0));
    expect(dispatchCommand).toHaveBeenLastCalledWith(expect.anything(), 'setTextAndSelection', [
      0,
      '0,00',
      4,
      4,
    ]);
    ui.rerender(field(null));
    expect(dispatchCommand).toHaveBeenLastCalledWith(expect.anything(), 'setTextAndSelection', [
      0,
      '',
      0,
      0,
    ]);
    expect(ui.getByLabelText('Precio unitario ($)').props.value).toBe('');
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

    const input = ui.getByLabelText('Precio unitario ($)');
    fireEvent(input, 'change', { nativeEvent: { text: '5001' } });
    fireEvent.changeText(input, '5001');
    expect(onValueChange).not.toHaveBeenCalled();
    expect(dispatchCommand).not.toHaveBeenCalled();

    fireEvent.changeText(input, '5000');
    expect(onValueChange).toHaveBeenCalledWith(50);
    ui.rerender(
      <CurrencyAmountInput
        currencySymbol="$"
        value={10}
        maxValue={51}
        onValueChange={onValueChange}
      />
    );
    fireEvent(input, 'change', { nativeEvent: { text: '5001' } });
    expect(dispatchCommand).toHaveBeenLastCalledWith(expect.anything(), 'setTextAndSelection', [
      0,
      '50,01',
      5,
      5,
    ]);
    fireEvent.changeText(input, '5001');
    expect(onValueChange).toHaveBeenLastCalledWith(50.01);
  });
});
