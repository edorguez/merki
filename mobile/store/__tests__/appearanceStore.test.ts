import AsyncStorage from '@react-native-async-storage/async-storage';
import { showToast } from '@/lib/toast';
import { createAppearanceStore } from '../appearanceStore';

jest.mock('@/lib/toast', () => ({ showToast: { warning: jest.fn() } }));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.clearAllMocks();
});

it('starts in light mode and restores both choices on subsequent launches', async () => {
  let store = createAppearanceStore();
  expect(store.getState().ready).toBe(false);
  await store.getState().hydrate();
  expect(store.getState()).toMatchObject({ dark: false, ready: true });
  for (const dark of [true, false]) {
    await store.getState().setDark(dark);
    store = createAppearanceStore();
    await store.getState().hydrate();
    expect(store.getState()).toMatchObject({ dark, ready: true });
  }
});

it.each(['corrupt', 'unreadable'])('continues launch with light for %s storage', async reason => {
  const read = jest.mocked(AsyncStorage.getItem);
  if (reason === 'corrupt') read.mockResolvedValueOnce('invalid');
  else read.mockRejectedValueOnce(new Error('Unavailable'));
  const store = createAppearanceStore();
  await store.getState().hydrate();
  expect(store.getState()).toMatchObject({ dark: false, ready: true });
});

it('does not overwrite a manual choice when a pending read completes', async () => {
  const store = createAppearanceStore();
  const launch = store.getState().hydrate();
  const save = store.getState().setDark(true);
  expect(store.getState().dark).toBe(true);
  await Promise.all([launch, save]);
  expect(store.getState().dark).toBe(true);
});

it('serializes rapid choices and ignores an obsolete write failure', async () => {
  let rejectWrite!: (error: Error) => void;
  jest.mocked(AsyncStorage.setItem).mockReturnValueOnce(
    new Promise((_, reject) => {
      rejectWrite = reject;
    })
  );
  const { setDark } = createAppearanceStore().getState();
  const first = setDark(true);
  const latest = setDark(false);
  await Promise.resolve();
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  rejectWrite(new Error('Unavailable'));
  await Promise.all([first, latest]);
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith('merki-appearance', 'light');
  expect(showToast.warning).not.toHaveBeenCalled();
});

it('warns on a failed latest save, keeps the session choice and allows retry', async () => {
  jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('Unavailable'));
  const store = createAppearanceStore();
  await store.getState().setDark(true);
  expect(store.getState().dark).toBe(true);
  expect(showToast.warning).toHaveBeenCalledWith(
    expect.stringContaining('No se pudo guardar el tema')
  );
  await store.getState().setDark(false);
  expect(await AsyncStorage.getItem('merki-appearance')).toBe('light');
});
