import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { OnboardingChrome } from '../OnboardingChrome';

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockRoute: string;
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true }),
  useSegments: () => ['(onboarding)', mockRoute],
}));

function renderRoute(route: string) {
  mockRoute = route;
  return render(
    <OnboardingChrome>
      <Text>Contenido</Text>
    </OnboardingChrome>,
    { wrapper: MerkiKitProvider }
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

it.each([
  { step: 1, next: 'step-2' },
  { step: 2, next: 'step-3' },
  { step: 3, next: 'step-4' },
  { step: 4, next: 'login-choice' },
])('shows step $step and advances to $next', ({ step, next }) => {
  const ui = renderRoute('step-' + step);
  expect(ui.getByText('Paso ' + step + ' de 4')).toBeVisible();
  expect(
    ui.UNSAFE_getByProps({ accessibilityRole: 'progressbar' }).props.accessibilityValue
  ).toMatchObject({
    min: 0,
    now: step,
    max: 4,
  });
  const back = ui.queryByRole('button', { name: 'Volver' });
  if (step === 1) {
    expect(back).toBeNull();
  } else {
    fireEvent.press(ui.getByRole('button', { name: 'Volver' }));
    expect(mockBack).toHaveBeenCalledTimes(1);
  }
  fireEvent.press(ui.getByRole('button', { name: 'Siguiente' }));
  expect(mockPush).toHaveBeenCalledWith('/(onboarding)/' + next);
});

it.each(['login-choice', 'login', 'register', 'forgot-password', 'reset-password'])(
  'keeps %s visible without any tour controls',
  route => {
    const ui = renderRoute(route);
    expect(ui.getByText('Contenido')).toBeVisible();
    expect(ui.queryByRole('button')).toBeNull();
    expect(ui.UNSAFE_queryByProps({ accessibilityRole: 'progressbar' })).toBeNull();
    expect(ui.queryByText(/Paso/)).toBeNull();
  }
);
