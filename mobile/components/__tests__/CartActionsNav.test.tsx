import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { CartActionsNav } from '../cart/CartActionsNav';

it('runs each cart action once from the floating nav', () => {
  const onAdd = jest.fn();
  const onComplete = jest.fn();
  const onScan = jest.fn();
  const ui = render(<CartActionsNav onAdd={onAdd} onComplete={onComplete} onScan={onScan} />);

  // The bar must occupy its own row so content clears it even at larger text sizes.
  expect(ui.root).not.toHaveStyle({ position: 'absolute' });
  fireEvent.press(ui.getByLabelText('Agregar'));
  expect(onAdd).toHaveBeenCalledTimes(1);
  expect(onComplete).not.toHaveBeenCalled();
  expect(onScan).not.toHaveBeenCalled();

  fireEvent.press(ui.getByLabelText('Completar Carrito'));
  expect(onComplete).toHaveBeenCalledTimes(1);
  expect(onAdd).toHaveBeenCalledTimes(1);

  fireEvent.press(ui.getByLabelText('Escanear'));
  expect(onScan).toHaveBeenCalledTimes(1);
  expect(onComplete).toHaveBeenCalledTimes(1);
});
