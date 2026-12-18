import { AccessibilityInfo, Animated } from 'react-native';
import { act, render } from '@testing-library/react-native';
import { EmptyCartsState } from '@/components/shared/EmptyCartsState';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import {
  CartDetailPlaceholder,
  CreateCartPlaceholder,
} from '@/components/shared/LoadingPlaceholders';

it.each([
  [false, false, 'Aún no tienes carritos'],
  [true, false, 'No hay carritos guardados en este dispositivo'],
  [false, true, 'No pudimos cargar los carritos'],
] as const)('ends loading with offline=%s failed=%s', (isOffline, failed, title) => {
  const props = { isOffline, failed, onRetry: jest.fn() };
  const ui = render(<EmptyCartsState {...props} loading />, { wrapper: MerkiKitProvider });
  expect(ui.getByRole('progressbar', { busy: true, name: 'Cargando carritos' })).toBeTruthy();
  expect(ui.queryByText(title)).toBeNull();
  ui.rerender(<EmptyCartsState {...props} loading={false} />);
  expect(ui.queryByRole('progressbar')).toBeNull();
  expect(ui.getByText(title)).toBeTruthy();
});

it('announces each loading region once even with multiple placeholder rows', () => {
  const ui = render(
    <>
      <CartDetailPlaceholder />
      <CreateCartPlaceholder />
    </>,
    { wrapper: MerkiKitProvider }
  );
  expect(ui.getAllByRole('progressbar', { busy: true })).toHaveLength(2);
  expect(ui.getByLabelText('Cargando carrito')).toBeTruthy();
  expect(ui.getByLabelText('Cargando formulario del carrito')).toBeTruthy();
});

it('stops the shared shimmer when reduced motion is enabled while loading', async () => {
  const motion = jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const loop = jest.spyOn(Animated, 'loop');
  try {
    const ui = render(<CartDetailPlaceholder />, { wrapper: MerkiKitProvider });
    const clock = loop.mock.results[0].value;
    const stop = jest.spyOn(clock, 'stop');
    await act(async () => {
      await Promise.resolve();
    });
    expect(stop).toHaveBeenCalled();
    expect(ui.getByLabelText('Cargando carrito')).toBeTruthy();
  } finally {
    motion.mockRestore();
    loop.mockRestore();
  }
});
