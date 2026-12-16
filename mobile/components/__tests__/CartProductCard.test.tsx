import { act, fireEvent, render } from '@testing-library/react-native';
import { CartProductCard } from '@/components/cart/CartProductCard';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

async function renderCard(quantity = 3) {
  const props = {
    id: 'local_123',
    index: 0,
    name: 'Queso',
    priceBs: 125,
    priceUsd: 2,
    quantity,
    onRemove: jest.fn(),
    onMenuPress: jest.fn(),
    onQuantityChange: jest.fn(),
  };
  const ui = render(<CartProductCard {...props} />, { wrapper: MerkiKitProvider });
  // Flush the kit's asynchronous reduced-motion check.
  await act(async () => {});
  return { ...ui, props };
}

it('shows both unit prices without multiplying them by the quantity', async () => {
  const ui = await renderCard();
  expect(ui.getByText('Queso')).toBeTruthy();
  expect(ui.getByText('Bs. 125,00')).toBeTruthy();
  expect(ui.getByText('$ 2,00')).toBeTruthy();
});

it('cycles through the grocery tiles in list order', async () => {
  const ui = await renderCard();
  const sequence = ['🍎', '🥑', '🥕', '🍌', '🥦', '🍞', '🍇', '🥛', '🍍', '🍓', '🥚', '🧀', '🍎'];
  sequence.forEach((emoji, index) => {
    ui.rerender(<CartProductCard {...ui.props} index={index} />);
    expect(ui.getByText(emoji, { includeHiddenElements: true })).toBeTruthy();
  });
});

it('keeps the decorative emoji after sync and sends the current ID to both actions', async () => {
  const ui = await renderCard();
  const emoji = () =>
    ui.getByText(/\p{Extended_Pictographic}/u, { includeHiddenElements: true }).props.children;
  const before = emoji();
  ui.rerender(<CartProductCard {...ui.props} id="server_987" />);
  expect(emoji()).toBe(before);
  fireEvent.press(ui.getByRole('button', { name: 'Opciones de Queso' }));
  expect(ui.props.onMenuPress).toHaveBeenCalledWith('server_987');
  fireEvent.press(ui.getByLabelText('Aumentar'));
  expect(ui.props.onQuantityChange).toHaveBeenCalledWith('server_987', 4);
});

it('does not change quantity when scrolling cancels a press', async () => {
  const ui = await renderCard();
  const button = ui.getByLabelText('Disminuir');
  fireEvent(button, 'pressIn');
  fireEvent(button, 'pressOut');
  expect(ui.props.onQuantityChange).not.toHaveBeenCalled();
});

it.each([
  ['Aumentar', 4],
  ['Disminuir', 2],
] as const)('requests only one step when holding %s', async (label, next) => {
  const ui = await renderCard();
  const button = ui.getByLabelText(label);
  fireEvent(button, 'pressIn');
  act(() => {
    jest.advanceTimersByTime(600);
  });
  fireEvent(button, 'pressOut');
  expect(ui.props.onQuantityChange).not.toHaveBeenCalled();
  fireEvent.press(button);
  expect(ui.props.onQuantityChange).toHaveBeenCalledTimes(1);
  expect(ui.props.onQuantityChange).toHaveBeenCalledWith(ui.props.id, next);
});

it('removes the last unit only on a completed press and allows retry after failure', async () => {
  const ui = await renderCard(1);
  const trash = ui.getByLabelText('Eliminar');
  fireEvent(trash, 'pressIn');
  fireEvent(trash, 'pressOut');
  expect(ui.props.onRemove).not.toHaveBeenCalled();
  fireEvent.press(trash);
  expect(ui.props.onRemove).toHaveBeenCalledWith(ui.props.id);
  ui.rerender(<CartProductCard {...ui.props} removing />);
  expect(ui.getByLabelText('Eliminar')).toBeDisabled();
  expect(ui.getByLabelText('Aumentar')).toBeDisabled();
  expect(ui.getByLabelText('Opciones de Queso')).toBeDisabled();
  ui.rerender(<CartProductCard {...ui.props} />);
  fireEvent.press(ui.getByLabelText('Eliminar'));
  expect(ui.props.onRemove).toHaveBeenCalledTimes(2);
  expect(ui.props.onQuantityChange).not.toHaveBeenCalled();
});

it('announces removal and handles an accessibility decrement at one', async () => {
  const ui = await renderCard(1);
  const stepper = ui.getByRole('adjustable', { name: 'Cantidad de Queso' });
  expect(stepper.props.accessibilityActions).toContainEqual({
    name: 'decrement',
    label: 'Eliminar',
  });
  fireEvent(stepper, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  expect(ui.props.onRemove).toHaveBeenCalledWith(ui.props.id);
  expect(ui.props.onQuantityChange).not.toHaveBeenCalled();
});

it('respects the upper limit for touch and accessibility actions', async () => {
  const ui = await renderCard(9999);
  const button = ui.getByLabelText('Aumentar');
  expect(button).toBeDisabled();
  fireEvent.press(button);
  const stepper = ui.getByRole('adjustable', { name: 'Cantidad de Queso' });
  expect(stepper).toHaveAccessibilityValue({ min: 0, max: 9999, now: 9999 });
  fireEvent(stepper, 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
  expect(ui.props.onQuantityChange).not.toHaveBeenCalled();
  fireEvent(stepper, 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
  expect(ui.props.onQuantityChange).toHaveBeenCalledWith(ui.props.id, 9998);
});
