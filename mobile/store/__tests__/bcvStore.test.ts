import AsyncStorage from '@react-native-async-storage/async-storage';
import { renderHook, waitFor } from '@testing-library/react-native';
import { __resetForTests, loadRate, useBCV } from '../bcvStore';
import { getBCVRates } from '../../services/bcvService';

jest.mock('../../services/bcvService', () => ({
  getBCVRates: jest.fn(),
}));

const mockedGetBCVRates = getBCVRates as jest.Mock;

describe('bcvStore', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    __resetForTests();
    await AsyncStorage.clear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('upgrades an in-progress cache lookup and waits for one shared network refresh', async () => {
    const response = {
      success: true,
      data: { usdRate: 5000, eurRate: 6000, createdAt: '2026-12-13' },
    };
    mockedGetBCVRates.mockResolvedValueOnce(response);
    await loadRate();
    let finish!: (value: typeof response) => void;
    mockedGetBCVRates.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        })
    );
    const cached = loadRate();
    const pull = loadRate(true);
    await waitFor(() => expect(mockedGetBCVRates).toHaveBeenCalledTimes(2));
    const overlapping = loadRate(true);
    const done = jest.fn();
    void pull.then(done);
    void overlapping.then(done);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    finish(response);
    await Promise.all([cached, pull, overlapping]);
    expect(done).toHaveBeenCalledTimes(2);
    expect(mockedGetBCVRates).toHaveBeenCalledTimes(2);
  });

  it('refreshes from the API when the calendar day changes', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 13, 10, 0, 0));

    mockedGetBCVRates.mockResolvedValueOnce({
      success: true,
      data: {
        id: 'bcv-1',
        createdAt: '2026-12-13T08:00:00Z',
        updatedAt: '2026-12-13T08:00:00Z',
        usdRate: 5000, // 50.00 Bs in cents
        eurRate: 5500, // 55.00 Bs in cents
      },
    });

    await loadRate();
    expect(mockedGetBCVRates).toHaveBeenCalledTimes(1);

    // Same calendar day: uses cached rate without hitting API again
    await loadRate();
    expect(mockedGetBCVRates).toHaveBeenCalledTimes(1);

    // Advance to the next calendar day: must refresh from API
    jest.setSystemTime(new Date(2026, 11, 14, 9, 0, 0));
    mockedGetBCVRates.mockResolvedValueOnce({
      success: true,
      data: {
        id: 'bcv-2',
        createdAt: '2026-12-14T08:00:00Z',
        updatedAt: '2026-12-14T08:00:00Z',
        usdRate: 5250, // 52.50 Bs in cents
        eurRate: 5750,
      },
    });

    await loadRate();
    expect(mockedGetBCVRates).toHaveBeenCalledTimes(2);

    const saved = await AsyncStorage.getItem('@merki_bcv_rate');
    expect(saved).not.toBeNull();
    expect(JSON.parse(saved!)).toMatchObject({
      usdRate: 52.5,
      eurRate: 57.5,
      lastFetched: '2026-12-14',
    });
  });

  it('resets isLoading to false and records error when response.success is false', async () => {
    mockedGetBCVRates.mockResolvedValue({
      success: false,
      error: 'BCV unavailable',
    });

    const { result } = renderHook(() => useBCV());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.rate).toBeNull();
    expect(result.current.error).toBeInstanceOf(Error);
  });

  it('rejects invalid usdRate <= 0 without saving to storage', async () => {
    mockedGetBCVRates.mockResolvedValue({
      success: true,
      data: {
        id: 'bcv-3',
        createdAt: '2026-12-13T08:00:00Z',
        updatedAt: '2026-12-13T08:00:00Z',
        usdRate: 0,
        eurRate: 5500,
      },
    });

    const { result } = renderHook(() => useBCV());

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(await AsyncStorage.getItem('@merki_bcv_rate')).toBeNull();
    expect(result.current.rate).toBeNull();
    expect(result.current.error).toBeInstanceOf(Error);
  });
});
