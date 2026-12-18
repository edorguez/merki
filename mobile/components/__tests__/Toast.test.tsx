import React from 'react';
import { act, render } from '@testing-library/react-native';
import { Toaster } from '@/components/kit/ui/toast';
import { AppToaster, TOAST_DURATION_MS } from '@/components/shared/AppToaster';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { useUnexpectedErrorToast } from '@/hooks/useUnexpectedErrorToast';
import { showToast, UNEXPECTED_ERROR_MESSAGE } from '@/lib/toast';

function UnexpectedHost() {
  useUnexpectedErrorToast();
  return <AppToaster />;
}

async function renderWithToaster(node: React.ReactElement = <AppToaster />) {
  const ui = render(node, { wrapper: MerkiKitProvider });
  await act(async () => {});
  return ui;
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('AppToaster & showToast', () => {
  it('mounts ExpoKit Toaster at the top with the rich card variant and safe area', async () => {
    const ui = await renderWithToaster();
    const toaster = ui.UNSAFE_getByType(Toaster);
    expect(toaster.props.position).toBe('top');
    expect(toaster.props.variant).toBe('rich');
    expect(toaster.props.safeArea).toBe(true);
    expect(toaster.props.duration).toBe(TOAST_DURATION_MS);
    expect(toaster.props.visibleToasts).toBe(3);
  });

  it('renders nothing when idle and uses a box-none View (no nested GestureHandlerRootView) when active', async () => {
    const ui = await renderWithToaster();
    expect(ui.toJSON()).toBeNull();

    act(() => {
      showToast.info('Probando');
    });

    expect(ui.UNSAFE_getAllByProps({ pointerEvents: 'box-none' }).length).toBeGreaterThan(0);
    const tree = ui.toJSON() as { props?: { pointerEvents?: string } } | null;
    expect(tree?.props?.pointerEvents).toBe('box-none');
  });

  it('shows success, error, warning and info toasts and deduplicates identical repeats', async () => {
    const ui = await renderWithToaster();

    act(() => {
      showToast.success('Producto agregado');
      showToast.warning('Tasa no disponible');
      showToast.error('Correo incorrecto');
      showToast.error('Correo incorrecto');
    });

    expect(ui.getByText('Producto agregado')).toBeTruthy();
    expect(ui.getByText('Tasa no disponible')).toBeTruthy();
    expect(ui.getAllByText('Correo incorrecto')).toHaveLength(1);
  });

  it('uses Error.message in fromError and falls back for blank or non-Error values', async () => {
    const ui = await renderWithToaster();

    act(() => {
      showToast.fromError(new Error('Sin conexión'), 'Error genérico');
      showToast.fromError(new Error('   '), 'Error vacío');
      showToast.fromError('boom', 'Error inesperado');
    });

    expect(ui.getByText('Sin conexión')).toBeTruthy();
    expect(ui.getByText('Error vacío')).toBeTruthy();
    expect(ui.getByText('Error inesperado')).toBeTruthy();
  });

  it('deduplicates repeated unexpected errors into a single generic toast', async () => {
    const ui = await renderWithToaster();

    act(() => {
      showToast.unexpected(new Error('first'));
      showToast.unexpected(new Error('second'));
    });

    expect(ui.getAllByText(UNEXPECTED_ERROR_MESSAGE)).toHaveLength(1);
  });

  it('auto-dismisses after the configured duration', async () => {
    const ui = await renderWithToaster();

    act(() => {
      showToast.info('Sincronizando');
    });
    expect(ui.getByText('Sincronizando')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(TOAST_DURATION_MS + 100);
    });
    expect(ui.queryByText('Sincronizando')).toBeNull();
  });
});

describe('useUnexpectedErrorToast', () => {
  it('shows an unexpected toast for non-fatal JS errors, forwards to previous handler, and restores on unmount', async () => {
    const errorUtils = (
      globalThis as {
        ErrorUtils?: {
          getGlobalHandler: () => ((error: unknown, isFatal?: boolean) => void) | undefined;
          setGlobalHandler: (h: (error: unknown, isFatal?: boolean) => void) => void;
        };
      }
    ).ErrorUtils;

    const previous = jest.fn();
    let registered: ((error: unknown, isFatal?: boolean) => void) | undefined;
    const originalGet = errorUtils?.getGlobalHandler;
    const originalSet = errorUtils?.setGlobalHandler;

    const fakeErrorUtils = {
      getGlobalHandler: () => previous,
      setGlobalHandler: (h: (error: unknown, isFatal?: boolean) => void) => {
        registered = h;
      },
    };
    (globalThis as { ErrorUtils?: typeof fakeErrorUtils }).ErrorUtils = fakeErrorUtils;

    try {
      const ui = await renderWithToaster(<UnexpectedHost />);
      expect(registered).toBeDefined();

      const boom = new Error('Unhandled boom');
      act(() => {
        registered?.(boom, false);
      });
      expect(ui.getByText(UNEXPECTED_ERROR_MESSAGE)).toBeTruthy();
      expect(previous).toHaveBeenCalledWith(boom, false);

      act(() => {
        showToast.dismiss();
      });
      expect(ui.queryByText(UNEXPECTED_ERROR_MESSAGE)).toBeNull();

      const fatal = new Error('Fatal crash');
      act(() => {
        registered?.(fatal, true);
      });
      expect(ui.queryByText(UNEXPECTED_ERROR_MESSAGE)).toBeNull();
      expect(previous).toHaveBeenCalledWith(fatal, true);

      ui.unmount();
      expect(registered).toBe(previous);
    } finally {
      if (errorUtils && originalGet && originalSet) {
        (globalThis as { ErrorUtils?: typeof errorUtils }).ErrorUtils = errorUtils;
      } else {
        delete (globalThis as { ErrorUtils?: unknown }).ErrorUtils;
      }
    }
  });
});
