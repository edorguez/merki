import { Animated } from 'react-native';
import { render } from '@testing-library/react-native';
import Index from '@/app/index';
import TabsLayout from '@/app/(tabs)/_layout';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';

const mockReplace = jest.fn();
const mockSession = { data: null as object | null, isPending: true };
jest.mock('@/lib/auth-client', () => ({ useSession: () => mockSession }));
jest.mock('@/hooks/animations', () => ({ usePrefersReducedMotion: () => true }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  Redirect: ({ href }: { href: string }) =>
    jest.requireActual('react').createElement('Text', null, href),
  Tabs: Object.assign(() => jest.requireActual('react').createElement('Text', null, 'Signed in'), {
    Screen: () => null,
  }),
}));
beforeEach(() => {
  mockSession.isPending = true;
  mockSession.data = null;
  mockReplace.mockClear();
});

it.each([Index, TabsLayout])('shows one static busy status with reduced motion in %p', Screen => {
  const loop = jest.spyOn(Animated, 'loop');
  try {
    const ui = render(<Screen />, { wrapper: MerkiKitProvider });
    expect(ui.getAllByRole('progressbar', { busy: true })).toHaveLength(1);
    expect(ui.getByLabelText('Cargando Merki')).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(loop).not.toHaveBeenCalled();
    mockSession.data = {};
    mockSession.isPending = false;
    ui.rerender(<Screen />);
    expect(ui.queryByRole('progressbar')).toBeNull();
    expect(ui.getByText(Screen === Index ? '/(tabs)' : 'Signed in')).toBeTruthy();
  } finally {
    loop.mockRestore();
  }
});

it('redirects signed-out sessions to the tour', () => {
  mockSession.isPending = false;
  const ui = render(<Index />);
  expect(ui.getByText('/(onboarding)/step-1')).toBeTruthy();
  render(<TabsLayout />, { wrapper: MerkiKitProvider });
  expect(mockReplace).toHaveBeenCalledWith('/(onboarding)/step-1');
});
