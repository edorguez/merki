import { act, fireEvent, render } from '@testing-library/react-native';
import * as RN from 'react-native';
import { Linking } from 'react-native';
import * as animations from '@/hooks/animations';
import { StatefulButton } from '@/components/kit/ui/stateful-button';
import LoginChoice from '@/app/(onboarding)/login-choice';
import { ToastTestProvider } from '@/components/__tests__/toastTestUtils';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockNetwork = jest.fn();
const mockGuest = jest.fn();
const mockClearCache = jest.fn();
const mockToken = jest.fn();

jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: mockBack,
    canGoBack: () => true,
  }),
}));
jest.mock('expo-network', () => ({ getNetworkStateAsync: () => mockNetwork() }));
jest.mock('@/lib/auth-client', () => ({ signIn: { anonymous: () => mockGuest() } }));
jest.mock('@/lib/env', () => ({ getWebBaseUrl: () => 'https://merki.test' }));
jest.mock('@/services/api', () => ({
  clearSessionTokenCache: () => mockClearCache(),
  waitForSessionToken: () => mockToken(),
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockNetwork.mockResolvedValue({ isConnected: true });
  mockGuest.mockResolvedValue({});
  mockToken.mockResolvedValue(true);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function openChoice() {
  const ui = render(<LoginChoice />, { wrapper: ToastTestProvider });
  await act(async () => {});
  const button = (name: string | RegExp) => ui.getByRole('button', { name });
  const enterGuest = async () => {
    await act(async () => {
      fireEvent.press(button('Entrar como invitado'));
    });
  };
  return { ...ui, button, enterGuest };
}

it('returns to the previous screen and offers email login and registration', async () => {
  const ui = await openChoice();
  expect(ui.getByRole('header', { name: '¡Vamos de compras!' })).toBeTruthy();
  fireEvent.press(ui.button(/con correo/));
  expect(mockPush).toHaveBeenCalledWith('/(onboarding)/login');
  fireEvent.press(ui.button('Crear una cuenta'));
  expect(mockPush).toHaveBeenCalledWith('/(onboarding)/register');
  fireEvent.press(ui.button('Volver'));
  expect(mockBack).toHaveBeenCalledTimes(1);
  expect(mockGuest).not.toHaveBeenCalled();
});

it.each([true, false])(
  'locks all entry actions until token verification with Reduce Motion %s',
  async reduced => {
    jest.spyOn(animations, 'usePrefersReducedMotion').mockReturnValue(reduced);
    let finish!: (verified: boolean) => void;
    mockToken.mockReturnValueOnce(
      new Promise<boolean>(resolve => {
        finish = resolve;
      })
    );
    const ui = await openChoice();
    await ui.enterGuest();
    expect(ui.UNSAFE_queryAllByType(StatefulButton)).toHaveLength(reduced ? 0 : 1);
    expect(mockClearCache).toHaveBeenCalledTimes(1);
    expect(mockClearCache.mock.invocationCallOrder[0]).toBeLessThan(
      mockToken.mock.invocationCallOrder[0]
    );
    for (const label of [/con correo/, 'Crear una cuenta', 'Entrando…']) {
      const action = ui.button(label);
      expect(action).toBeDisabled();
      fireEvent.press(action);
    }
    expect(mockGuest).toHaveBeenCalledTimes(1);
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    await act(async () => finish(true));
    expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
  }
);

it('requires internet for guest access and allows retry', async () => {
  mockNetwork.mockResolvedValueOnce({ isConnected: false });
  const ui = await openChoice();
  await ui.enterGuest();
  expect(ui.getByText('Se necesita conexión a internet para entrar como invitado')).toBeTruthy();
  expect(mockGuest).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
  await ui.enterGuest();
  expect(mockReplace).toHaveBeenCalledWith('/(tabs)');
});

it.each(['error response', 'rejection'])('recovers from a guest sign-in %s', async failure => {
  if (failure === 'rejection') mockGuest.mockRejectedValueOnce(new Error('request failed'));
  else mockGuest.mockResolvedValueOnce({ error: { code: 'FAILED' } });
  const ui = await openChoice();
  await ui.enterGuest();
  expect(ui.getByText('Error al iniciar sesión como invitado')).toBeTruthy();
  expect(mockClearCache).not.toHaveBeenCalled();
  expect(mockToken).not.toHaveBeenCalled();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(ui.button('Entrar como invitado')).toBeEnabled();
});

it('stays on account choice if token verification fails', async () => {
  mockToken.mockResolvedValueOnce(false);
  const ui = await openChoice();
  await ui.enterGuest();
  expect(ui.getByText('No se pudo verificar la sesión. Inténtalo de nuevo.')).toBeTruthy();
  expect(mockReplace).not.toHaveBeenCalled();
  expect(ui.button(/con correo/)).toBeEnabled();
});

it('opens both legal pages and reports a failed link', async () => {
  const open = jest
    .spyOn(Linking, 'openURL')
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('offline'));
  const ui = await openChoice();
  await act(async () => {
    fireEvent.press(ui.getByRole('link', { name: 'Términos de Servicio' }));
    fireEvent.press(ui.getByRole('link', { name: 'Política de Privacidad' }));
  });
  expect(open).toHaveBeenNthCalledWith(1, 'https://merki.test/terms');
  expect(open).toHaveBeenNthCalledWith(2, 'https://merki.test/privacy');
  expect(ui.getByText('No se pudo abrir el enlace')).toBeTruthy();
  await act(async () => {
    jest.runAllTimers();
  });
});

it('uses compact login copy on narrow, short screens with large text', async () => {
  jest
    .spyOn(RN, 'useWindowDimensions')
    .mockReturnValue({ width: 320, height: 568, scale: 2, fontScale: 1.3 });
  const ui = await openChoice();
  expect(ui.getByRole('button', { name: 'Entrar con correo' })).toBeTruthy();
  expect(ui.queryByRole('button', { name: 'Iniciar sesión con correo' })).toBeNull();
});
