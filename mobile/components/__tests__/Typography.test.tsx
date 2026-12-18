import { render } from '@testing-library/react-native';
import { Button } from '@/components/Button';
import { Badge } from '@/components/kit/ui/badge';
import { CardTitle, CardDescription } from '@/components/kit/ui/card';
import { TopAppBar } from '@/components/shared/TopAppBar';
import { MerkiKitProvider } from '@/components/shared/MerkiKitProvider';
import { theme } from '@/styles/theme';

it('uses compact roles consistently across headers, cards, badges and different button sizes', () => {
  const ui = render(
    <>
      <TopAppBar title="Carrito" />
      <CardTitle>Presupuesto</CardTitle>
      <CardDescription>Agrega un límite</CardDescription>
      <Badge size="sm">Activo</Badge>
      <Button size="sm" title="Ver todos" onPress={jest.fn()} />
      <Button size="lg" title="Agregar producto" onPress={jest.fn()} />
    </>,
    { wrapper: MerkiKitProvider }
  );
  const { screen, title, body, label, action } = theme.typography;
  expect(ui.getByText('Carrito')).toHaveStyle(screen);
  expect(ui.getByText('Presupuesto')).toHaveStyle(title);
  expect(ui.getByText('Agrega un límite')).toHaveStyle(body);
  expect(ui.getByText('Activo')).toHaveStyle(label);
  for (const text of ['Ver todos', 'Agregar producto'])
    expect(ui.getByText(text)).toHaveStyle(action);
});
