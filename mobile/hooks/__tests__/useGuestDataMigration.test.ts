import { renderHook, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { useGuestDataMigration } from '../useGuestDataMigration';
import { useAuth } from '../../store/authStore';
import { migrationService } from '../../services/migrationService';

jest.mock('../../store/authStore', () => ({
  useAuth: jest.fn(),
}));

jest.mock('../../services/migrationService', () => ({
  migrationService: {
    migrateGuestData: jest.fn(),
  },
}));

const PREV_IDENTITY_KEY = 'merki.prev.identity';

const mockedUseAuth = useAuth as jest.Mock;
const mockedMigrateGuestData = migrationService.migrateGuestData as jest.Mock;
const mockedGetItem = SecureStore.getItemAsync as jest.Mock;
const mockedSetItem = SecureStore.setItemAsync as jest.Mock;
const mockedDeleteItem = SecureStore.deleteItemAsync as jest.Mock;

describe('useGuestDataMigration', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('preserves PREV_IDENTITY_KEY when migrateGuestData() returns { success: false }', async () => {
    const guestIdentity = JSON.stringify({ id: 'guest-1', isAnonymous: true });
    mockedGetItem.mockResolvedValueOnce(guestIdentity);
    mockedMigrateGuestData.mockResolvedValueOnce({ success: false, migratedCarts: 0 });
    mockedUseAuth.mockReturnValue({
      user: { id: 'registered-1', isAnonymous: false },
    });

    renderHook(() => useGuestDataMigration());

    await waitFor(() => {
      expect(mockedMigrateGuestData).toHaveBeenCalledWith('guest-1', 'registered-1');
    });

    expect(mockedDeleteItem).not.toHaveBeenCalled();
    expect(mockedSetItem).not.toHaveBeenCalled();
  });

  it('deletes old guest key and records new identity when migrateGuestData() returns { success: true }', async () => {
    const guestIdentity = JSON.stringify({ id: 'guest-2', isAnonymous: true });
    mockedGetItem.mockResolvedValueOnce(guestIdentity);
    mockedMigrateGuestData.mockResolvedValueOnce({ success: true, migratedCarts: 2 });
    mockedUseAuth.mockReturnValue({
      user: { id: 'registered-2', isAnonymous: false },
    });

    renderHook(() => useGuestDataMigration());

    await waitFor(() => {
      expect(mockedSetItem).toHaveBeenCalledWith(
        PREV_IDENTITY_KEY,
        JSON.stringify({ id: 'registered-2', isAnonymous: false })
      );
    });

    expect(mockedMigrateGuestData).toHaveBeenCalledWith('guest-2', 'registered-2');
    expect(mockedDeleteItem).toHaveBeenCalledWith(PREV_IDENTITY_KEY);
  });
});
