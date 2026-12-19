import { useAppearance } from '@/store/appearanceStore';
import { darkTheme, theme } from '@/styles/theme';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import Login from '@/app/(onboarding)/login';
import Register from '@/app/(onboarding)/register';
import { FloatingInput } from '@/components/kit/ui/floating-input';
import { ToastTestProvider } from '@/components/__tests__/toastTestUtils';

const mockLogin = jest.fn();
const mockRegister = jest.fn();
const mockToken = jest.fn();
const mockReplace = jest.fn();
const mockPush = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockBack = jest.fn();
let mockOnline = true;

jest.mock('expo-network', () => ({
  getNetworkStateAsync: async () => ({ isConnected: mockOnline }),
}));
jest.mock('@/lib/auth-client', () => ({
  signIn: { email: (data: unknown) => mockLogin(data) },
  signUp: { email: (data: unknown) => mockRegister(data) },
}));
jest.mock('@/services/api', () => ({
  clearSessionTokenCache: jest.fn(),
  waitForSessionToken: () => mockToken(),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({
    replace: mockReplace,
    push: mockPush,
    back: mockBack,
    canGoBack: mockCanGoBack,
  }),
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockOnline = true;
  mockLogin.mockResolvedValue({});
  mockRegister.mockResolvedValue({});
  mockToken.mockResolvedValue(true);
});

afterEach(() => {
  jest.useRealTimers();
});

async function openForm(Form: typeof Login) {
  const ui = render(<Form />, { wrapper: ToastTestProvider });
  // Allow the kit to read the native reduced-motion setting.
  await act(async () => {});
  return {
    ...ui,
    fill: (label: string, value: string) => fireEvent.changeText(ui.getByLabelText(label), value),
    press: (label: string) => fireEvent.press(ui.getByLabelText(label)),
  };
}

const nameLabel = 'Nombre (máx. 20)';
const emailLabel = 'Correo electrónico';
const passwordLabel = 'Contraseña';
const confirmLabel = 'Confirmar contraseña';

it.each([Login, Register])('returns to sign-in options on direct entry to %p', async Form => {
  const ui = await openForm(Form);
  mockCanGoBack.mockReturnValueOnce(false);
  ui.press('Volver');
  expect(mockReplace).toHaveBeenCalledWith('/(onboarding)/login-choice');
  expect(mockBack).not.toHaveBeenCalled();
});

it('keeps passwords private until toggled and links to recovery and registration', async () => {
  const ui = await openForm(Login);
  const password = ui.getByLabelText(passwordLabel);
  expect(password.props.secureTextEntry).toBe(true);
  expect(password.props.autoComplete).toBe('current-password');
  ui.press('Mostrar contraseña');
  expect(password.props.secureTextEntry).toBe(false);
  ui.press('Ocultar contraseña');
  expect(password.props.secureTextEntry).toBe(true);
  ui.press('Restablecer contraseña');
  expect(mockPush).toHaveBeenCalledWith('/(onboarding)/forgot-password');
  fireEvent.press(ui.getByText('Regístrate'));
  expect(mockPush).toHaveBeenCalledWith('/(onboarding)/register');
});

it('checks name, password length and confirmation before submitting registration', async () => {
  const ui = await openForm(Register);
  expect(ui.getByLabelText(nameLabel).props.maxLength).toBe(20);
  for (const label of [passwordLabel, confirmLabel]) {
    expect(ui.getByLabelText(label).props.maxLength).toBe(128);
    expect(ui.getByLabelText(label).props.autoComplete).toBe('new-password');
  }
  ui.press('Crear Cuenta');
  expect(ui.getByText('Ingresa tu nombre')).toBeTruthy();
  ui.fill(nameLabel, 'Merki');
  ui.fill(emailLabel, 'test@example.org');
  expect(ui.getByText('Mínimo 8 caracteres')).toBeTruthy();
  ui.fill(passwordLabel, 'abcdefg');
  ui.press('Crear Cuenta');
  expect(ui.getByText('La contraseña debe tener al menos 8 caracteres')).toBeTruthy();
  ui.fill(passwordLabel, 'abcdefgh');
  ui.fill(confirmLabel, 'abcdefgi');
  expect(ui.getByText('Las contraseñas no coinciden')).toBeTruthy();
  ui.press('Crear Cuenta');
  expect(mockRegister).not.toHaveBeenCalled();
  ui.fill(confirmLabel, 'abcdefgh');
  expect(ui.getByText('Las contraseñas coinciden')).toBeTruthy();
  fireEvent.press(ui.getByText('Inicia sesión'));
  expect(mockPush).toHaveBeenCalledWith('/(onboarding)/login');
});

describe.each([
  {
    Form: Login,
    submit: 'Iniciar Sesión',
    send: mockLogin,
    error: 'Correo o contraseña incorrectos',
    offline: 'iniciar sesión',
  },
  {
    Form: Register,
    submit: 'Crear Cuenta',
    send: mockRegister,
    error: 'Error al crear la cuenta',
    offline: 'crear la cuenta',
  },
])('$submit', ({ Form, submit, send, error, offline }) => {
  const registration = Form === Register;
  const credentials = { email: 'test@example.org', password: 'abcdefgh' };

  async function filledForm() {
    const ui = await openForm(Form);
    ui.fill(emailLabel, ' test@example.org ');
    ui.fill(passwordLabel, credentials.password);
    if (registration) {
      ui.fill(nameLabel, ' Merki ');
      ui.fill(confirmLabel, credentials.password);
    }
    return ui;
  }

  it('uses compact fields throughout and supports back navigation', async () => {
    const ui = await openForm(Form);
    const fields = ui.UNSAFE_getAllByType(FloatingInput);
    expect(fields).toHaveLength(registration ? 4 : 2);
    for (const field of fields) expect(field.props.fieldStyle.height).toBe(48);
    ui.press('Volver');
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it('blocks offline submission and submits once on retry', async () => {
    const ui = await filledForm();
    mockOnline = false;
    ui.press(submit);
    await ui.findByText('Se necesita conexión a internet para ' + offline);
    expect(send).not.toHaveBeenCalled();
    mockOnline = true;
    ui.press(submit);
    ui.press(submit);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/(tabs)'));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      registration ? { ...credentials, name: 'Merki' } : credentials
    );
  });

  it('stays on the form after server rejection or missing session', async () => {
    const ui = await filledForm();
    send.mockResolvedValueOnce({ error: true });
    ui.press(submit);
    await ui.findByText(error);
    expect(mockToken).not.toHaveBeenCalled();
    mockToken.mockResolvedValueOnce(false);
    ui.press(submit);
    await ui.findByText('No se pudo verificar la sesión. Inténtalo de nuevo.');
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

it('updates mounted ExpoKit fields without resetting the entered email', async () => {
  const ui = await openForm(Login);
  const input = () => ui.getByLabelText(emailLabel);
  ui.fill(emailLabel, 'ana@example.com');
  expect(input()).toHaveStyle({ color: theme.colors.text });
  await act(async () => useAppearance.getState().setDark(true));
  expect(input()).toHaveStyle({ color: darkTheme.colors.text });
  expect(input().props.value).toBe('ana@example.com');
  await act(async () => useAppearance.getState().setDark(false));
  expect(input()).toHaveStyle({ color: theme.colors.text });
});
