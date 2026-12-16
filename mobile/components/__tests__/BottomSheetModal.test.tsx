import React from 'react';
import { Modal, TextInput } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import * as Reanimated from 'react-native-reanimated';
import { BottomSheet } from '@/components/kit/ui/bottom-sheet';
import { BottomSheetModal } from '@/components/shared/BottomSheetModal';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';

const insets = { top: 24, left: 0, right: 0, bottom: 16 };

async function renderSheet(ui: React.ReactElement) {
  const result = render(
    <SafeAreaInsetsContext.Provider value={insets}>
      <MerkiKitProvider>{ui}</MerkiKitProvider>
    </SafeAreaInsetsContext.Provider>
  );
  await act(async () => {});
  return result;
}

describe('BottomSheetModal', () => {
  beforeEach(() => {
    jest.spyOn(Reanimated, 'withTiming').mockImplementation(((
      toValue: unknown,
      _config?: unknown,
      callback?: (finished?: boolean) => void
    ) => {
      callback?.(true);
      return toValue;
    }) as typeof Reanimated.withTiming);
    jest.spyOn(Reanimated, 'withSpring').mockImplementation(((
      toValue: unknown,
      _config?: unknown,
      callback?: (finished?: boolean) => void
    ) => {
      callback?.(true);
      return toValue;
    }) as typeof Reanimated.withSpring);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('renders full-screen ExpoKit BottomSheet by default with safe area insets and interactive content', async () => {
    const onChange = jest.fn();
    const ui = await renderSheet(
      <BottomSheetModal open title="Agregar Producto" onClose={jest.fn()}>
        <TextInput placeholder="Nombre del Producto" onChangeText={onChange} />
      </BottomSheetModal>
    );

    const sheet = ui.UNSAFE_getByType(BottomSheet);
    expect(sheet.props.snapPoints).toEqual(['100%']);
    expect(sheet.props.topInset).toBe(24);
    expect(sheet.props.bottomInset).toBe(16);
    expect(sheet.props.scrollable).toBe(true);
    expect(sheet.props.avoidKeyboard).toBe(true);

    expect(ui.getByText('Agregar Producto')).toBeTruthy();
    fireEvent.changeText(ui.getByPlaceholderText('Nombre del Producto'), 'Harina Pan');
    expect(onChange).toHaveBeenCalledWith('Harina Pan');
  });

  it('allows overriding snapPoints for reusable partial sheets', async () => {
    const ui = await renderSheet(
      <BottomSheetModal open title="Filtro" snapPoints={['50%', '90%']} onClose={jest.fn()}>
        <TextInput placeholder="Buscar" />
      </BottomSheetModal>
    );

    const sheet = ui.UNSAFE_getByType(BottomSheet);
    expect(sheet.props.snapPoints).toEqual(['50%', '90%']);
  });

  it('calls onClose when dismissed via close button or Android back requestClose', async () => {
    const onClose = jest.fn();
    const ui = await renderSheet(
      <BottomSheetModal open title="Agregar Producto" onClose={onClose}>
        <TextInput placeholder="Nombre" />
      </BottomSheetModal>
    );

    fireEvent.press(ui.getByLabelText('Cerrar'));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent(ui.UNSAFE_getByType(Modal), 'requestClose');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('does not mount sheet content when closed', async () => {
    const ui = await renderSheet(
      <BottomSheetModal open={false} title="Agregar Producto" onClose={jest.fn()}>
        <TextInput placeholder="Nombre" />
      </BottomSheetModal>
    );

    expect(ui.queryByText('Agregar Producto')).toBeNull();
    expect(ui.queryByPlaceholderText('Nombre')).toBeNull();
  });

  it('hides the close button when dismissible is false', async () => {
    const ui = await renderSheet(
      <BottomSheetModal open title="Guardando" dismissible={false} onClose={jest.fn()}>
        <TextInput placeholder="Nombre" />
      </BottomSheetModal>
    );

    const sheet = ui.UNSAFE_getByType(BottomSheet);
    expect(sheet.props.showClose).toBe(false);
    expect(ui.queryByLabelText('Cerrar')).toBeNull();
  });
});
