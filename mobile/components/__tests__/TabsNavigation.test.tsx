import { useAppearance } from '@/store/appearanceStore';
import { darkTheme, theme } from '@/styles/theme';
import React from 'react';
import { act, render, fireEvent } from '@testing-library/react-native';
import { TabsNavigation, type TabsNavigationProps } from '../shared/TabsNavigation';

it('preserves tab press prevention, navigation and long press behavior', async () => {
  const emit = jest.fn(() => ({ defaultPrevented: false }));
  const navigateToTab = jest.fn();
  const routes = ['index', 'history', 'profile'].map(name => ({ key: `${name}-key`, name }));
  const props = {
    state: { index: 0, routes },
    emitter: { emit },
    navigateToTab,
    descriptors: {
      'index-key': { options: { title: 'Inicio' } },
      'history-key': { options: { title: 'Historial' } },
      'profile-key': { options: { title: 'Perfil' } },
    },
  } as unknown as TabsNavigationProps;

  const ui = render(<TabsNavigation {...props} />);

  expect(ui.root).toHaveStyle({ backgroundColor: theme.colors.background });
  await act(async () => useAppearance.getState().setDark(true));
  expect(ui.root).toHaveStyle({ backgroundColor: darkTheme.colors.background });
  await act(async () => useAppearance.getState().setDark(false));

  // The bar must occupy its own row so content clears it even at larger text sizes.
  expect(ui.root).not.toHaveStyle({ position: 'absolute' });
  fireEvent.press(ui.getByLabelText('Inicio'));
  expect(emit).toHaveBeenCalledWith({
    type: 'tabPress',
    target: 'index-key',
    canPreventDefault: true,
  });
  expect(navigateToTab).not.toHaveBeenCalled();

  emit.mockReturnValueOnce({ defaultPrevented: true });
  fireEvent.press(ui.getByLabelText('Historial'));
  expect(emit).toHaveBeenCalledWith({
    type: 'tabPress',
    target: 'history-key',
    canPreventDefault: true,
  });
  expect(navigateToTab).not.toHaveBeenCalled();

  fireEvent(ui.getByLabelText('Perfil'), 'longPress');
  expect(emit).toHaveBeenCalledWith({ type: 'tabLongPress', target: 'profile-key' });

  fireEvent.press(ui.getByLabelText('Perfil'));
  expect(navigateToTab).toHaveBeenCalledWith('profile-key');
  expect(navigateToTab).toHaveBeenCalledTimes(1);
});
