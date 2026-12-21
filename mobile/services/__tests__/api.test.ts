import * as SecureStore from 'expo-secure-store';
import { ApiError, apiGet, apiPost, clearSessionTokenCache, getStoredSessionToken } from '../api';

const mockedGetItemAsync = SecureStore.getItemAsync as jest.MockedFunction<
  typeof SecureStore.getItemAsync
>;

describe('api service', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    jest.clearAllMocks();
    clearSessionTokenCache();
    globalThis.fetch = jest.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    clearSessionTokenCache();
  });

  describe('getStoredSessionToken (cookie extraction)', () => {
    it('reads __Secure-better-auth.session_token with highest priority', async () => {
      mockedGetItemAsync.mockResolvedValueOnce(
        JSON.stringify({
          '__Secure-better-auth.session_token': { value: 'secure-jwt-123' },
          'better-auth.session_token': { value: 'standard-jwt-456' },
        })
      );

      await expect(getStoredSessionToken()).resolves.toBe('secure-jwt-123');
    });

    it('reads better-auth.session_token when __Secure- key is absent', async () => {
      mockedGetItemAsync.mockResolvedValueOnce(
        JSON.stringify({
          'better-auth.session_token': { value: 'standard-jwt-456' },
        })
      );

      await expect(getStoredSessionToken()).resolves.toBe('standard-jwt-456');
    });

    it('falls back to any *.session_token cookie key', async () => {
      mockedGetItemAsync.mockResolvedValueOnce(
        JSON.stringify({
          'custom-prefix.session_token': { value: 'fallback-jwt-789' },
        })
      );

      await expect(getStoredSessionToken()).resolves.toBe('fallback-jwt-789');
    });
  });

  describe('HTTP 401 session token cache invalidation', () => {
    it('clears cached session token on 401 so next request re-reads SecureStore', async () => {
      mockedGetItemAsync.mockResolvedValueOnce(
        JSON.stringify({
          '__Secure-better-auth.session_token': { value: 'stale-token' },
        })
      );

      const mockFetch = globalThis.fetch as jest.Mock;
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        json: async () => ({ error: 'Sesión expirada' }),
      });

      await expect(apiGet('/auth/me')).rejects.toMatchObject({
        name: 'ApiError',
        status: 401,
      });

      // Next request must re-read SecureStore instead of reusing stale-token
      mockedGetItemAsync.mockResolvedValueOnce(
        JSON.stringify({
          '__Secure-better-auth.session_token': { value: 'fresh-token' },
        })
      );
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ success: true }),
      });

      await expect(apiGet('/auth/me')).resolves.toEqual({ success: true });
      expect(mockedGetItemAsync).toHaveBeenCalledTimes(2);
      const secondCallInit = mockFetch.mock.calls[1][1] as RequestInit;
      expect((secondCallInit.headers as Record<string, string>)['Authorization']).toBe(
        'Bearer fresh-token'
      );
    });
  });

  describe('retry: false on POST', () => {
    it('does not retry on 5xx or network failure when retry: false is passed', async () => {
      const mockFetch = globalThis.fetch as jest.Mock;
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
        json: async () => ({ error: 'Servicio no disponible' }),
      });

      await expect(
        apiPost('/payments', 'user-1', { amountBs: 10000 }, { retry: false })
      ).rejects.toBeInstanceOf(ApiError);

      expect(mockFetch).toHaveBeenCalledTimes(1);
    });
  });
});
