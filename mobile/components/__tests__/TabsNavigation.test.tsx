import { useAppearance } from '@/store/appearanceStore';
import { darkTheme, theme } from '@/styles/theme';
import React from 'react';
import { act, render, fireEvent } from '@testing-library/react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { TabsNavigation } from '../shared/TabsNavigation';

it('preserves tab press prevention, navigation and long press behavior', async () => {
  const emit = jest.fn(() => ({ defaultPrevented: false }));
  const navigate = jest.fn();
  const routes = ['index', 'history', 'profile'].map(name => ({ key: name, name }));
  const props = {
    state: { index: 0, routes },
    navigation: { emit, navigate },
    descriptors: {
      index: { options: { title: 'Inicio' } },
      history: { options: { title: 'Historial' } },
      profile: { options: { title: 'Perfil' } },
    },
  } as unknown as BottomTabBarProps;

  const ui = render(<TabsNavigation {...props} />);

  expect(ui.root).toHaveStyle({ backgroundColor: theme.colors.background });
  await act(async () => useAppearance.getState().setDark(true));
  expect(ui.root).toHaveStyle({ backgroundColor: darkTheme.colors.background });
  await act(async () => useAppearance.getState().setDark(false));

  // The bar must occupy its own row so content clears it even at larger text sizes.
  expect(ui.root).not.toHaveStyle({ position: 'absolute' });
  fireEvent.press(ui.getByLabelText('Inicio'));
  expect(emit).toHaveBeenCalledWith({ type: 'tabPress', target: 'index', canPreventDefault: true });
  expect(navigate).not.toHaveBeenCalled();

  emit.mockReturnValueOnce({ defaultPrevented: true });
  fireEvent.press(ui.getByLabelText('Historial'));
  expect(emit).toHaveBeenCalledWith({
    type: 'tabPress',
    target: 'history',
    canPreventDefault: true,
  });
  expect(navigate).not.toHaveBeenCalled();

  fireEvent(ui.getByLabelText('Perfil'), 'longPress');
  expect(emit).toHaveBeenCalledWith({ type: 'tabLongPress', target: 'profile' });

  fireEvent.press(ui.getByLabelText('Perfil'));
  expect(navigate).toHaveBeenCalledWith('profile');
  expect(navigate).toHaveBeenCalledTimes(1);
});
