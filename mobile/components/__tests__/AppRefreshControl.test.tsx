import { act, renderHook } from '@testing-library/react-native';
import { usePullToRefresh } from '@/hooks/usePullToRefresh';

jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));

it('prevents a late response from clearing a different account’s pull', async () => {
  let done!: () => void;
  let finish!: () => void;
  const first = new Promise<void>(resolve => {
    done = resolve;
  });
  const second = new Promise<void>(resolve => {
    finish = resolve;
  });
  const { result, rerender } = renderHook(
    (id: string) => usePullToRefresh(() => (id === 'a' ? first : second), id),
    { initialProps: 'a' }
  );
  act(() => {
    void result.current.onRefresh();
  });
  rerender('b');
  expect(result.current.refreshing).toBe(false);
  act(() => {
    void result.current.onRefresh();
  });
  await act(async () => done());
  expect(result.current.refreshing).toBe(true);
  await act(async () => finish());
  expect(result.current.refreshing).toBe(false);
});
