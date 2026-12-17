import { render, act } from '@testing-library/react-native';
import { AccessibilityInfo, ScrollView, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';
import { useIsFocused } from '@react-navigation/native';
import Step1 from '@/app/(onboarding)/step-1';
import Step2 from '@/app/(onboarding)/step-2';
import Step3 from '@/app/(onboarding)/step-3';
import Step4 from '@/app/(onboarding)/step-4';
import welcome from '@/assets/onboarding/merki.png';
import calculator from '@/assets/onboarding/merki_calculator.png';
import scan from '@/assets/onboarding/merki_scan.png';
import checkout from '@/assets/onboarding/merki_checkout.png';
import { IllustratedHero } from '../IllustratedHero';

// jest-expo assigns every PNG the same ID. Distinct IDs catch swapped illustrations.
jest.mock('@/assets/onboarding/merki.png', () => 1);
jest.mock('@/assets/onboarding/merki_calculator.png', () => 2);
jest.mock('@/assets/onboarding/merki_scan.png', () => 3);
jest.mock('@/assets/onboarding/merki_checkout.png', () => 4);
jest.mock('@react-navigation/native', () => ({ useIsFocused: jest.fn(() => true) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  default: () => ({ width: 320, height: 568, fontScale: 2, scale: 2 }),
  __esModule: true,
}));

const subscribe = jest.spyOn(AccessibilityInfo, 'addEventListener') as unknown as jest.SpyInstance<
  unknown,
  [string, (enabled: boolean) => void]
>;
const repeat = jest.spyOn(Reanimated, 'withRepeat');

it.each([
  { Step: Step1, name: '¡Hola! Soy Merki', image: welcome, copy: /Agrega productos/ },
  { Step: Step2, name: 'Tu total en Bs y dólares', image: calculator, copy: /dos monedas/ },
  { Step: Step3, name: 'Registra precios con una foto', image: scan, copy: /Bs o USD/ },
  { Step: Step4, name: 'Sin sorpresas en la caja', image: checkout, copy: /Antes de pagar/ },
])(
  'presents $name with local art and scrollable copy on a compact phone',
  ({ Step, name, image, copy }) => {
    const ui = render(<Step />);
    // Jest evaluates animated styles on render, after the previous frame set its final values.
    ui.rerender(<Step />);
    expect(ui.getByRole('header', { name })).toBeVisible();
    expect(ui.getByText(copy)).toBeVisible();
    expect(ui.UNSAFE_getByType(ScrollView)).toBeTruthy();
    const hero = ui.UNSAFE_getByType(IllustratedHero);
    expect(hero.props.image).toBe(image);
    expect(hero.props.size).toBeLessThan(150);
  }
);

// Measured from opaque pixels in the original PNGs, excluding the thought bubble and cart.
// Keep these landmarks independent of the bounds supplied by each route.
it.each([
  { Step: Step1, asset: 'welcome', sourceHeight: 4096, handles: 21, feet: 4058 },
  { Step: Step2, asset: 'calculator', sourceHeight: 4096, handles: 651, feet: 4085 },
  { Step: Step3, asset: 'photo', sourceHeight: 2286, handles: 7, feet: 2255 },
  { Step: Step4, asset: 'checkout', sourceHeight: 2286, handles: 9, feet: 1837 },
])(
  'aligns the mascot to the checkout silhouette for $asset',
  ({ Step, sourceHeight, handles, feet }) => {
    const ui = render(<Step />);
    ui.rerender(<Step />);
    const size = ui.UNSAFE_getByType(IllustratedHero).props.size;
    const image = ui.UNSAFE_getByProps({ contentFit: 'contain' });
    // The floating layer fills the artwork frame. Compare the resting positions before bobbing.
    let frame: { width: number; height: number; top: number } | undefined;
    for (let layer = image.parent; layer; layer = layer.parent) {
      const style = StyleSheet.flatten(layer.props.style);
      if (
        typeof style?.width === 'number' &&
        typeof style.height === 'number' &&
        typeof style.top === 'number'
      ) {
        frame = style;
        break;
      }
    }
    if (!frame) throw new Error('Missing artwork frame');
    expect(frame.width / frame.height).toBeCloseTo(4096 / sourceHeight);
    expect(frame.width).toBeLessThanOrEqual(size);
    const y = (row: number) => (frame.top + (row * frame.height) / sourceHeight) / size;
    expect(y(handles)).toBeCloseTo(0.267);
    expect(y(feet)).toBeCloseTo(0.713);
  }
);

it('runs a single floating animation on the photo step and stops it when unfocused', () => {
  repeat.mockClear();
  const ui = render(<Step3 />);
  expect(repeat).toHaveBeenCalledTimes(1);
  jest.mocked(Reanimated.cancelAnimation).mockClear();
  jest.mocked(useIsFocused).mockReturnValue(false);
  ui.rerender(<Step3 />);
  expect(ui.UNSAFE_getByType(IllustratedHero).props.active).toBe(false);
  expect(Reanimated.cancelAnimation).toHaveBeenCalled();
  jest.mocked(useIsFocused).mockReturnValue(true);
});

it('skips repeated motion and keeps copy visible when Reduce Motion is enabled', () => {
  const first = render(<Step1 />);
  const listener = subscribe.mock.calls.find(([event]) => event === 'reduceMotionChanged')![1];
  act(() => listener(true));
  repeat.mockClear();
  first.unmount();
  const ui = render(<Step3 />);
  expect(repeat).not.toHaveBeenCalled();
  expect(ui.getByText('Registra precios')).toBeVisible();
  act(() => listener(false));
});
