import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useRef, useState } from 'react';

export function usePullToRefresh(refresh: () => Promise<unknown>, accountId?: string) {
  const [refreshing, setRefreshing] = useState(false);
  const active = useRef<{ accountId?: string } | null>(null);

  useFocusEffect(
    useCallback(() => {
      setRefreshing(false);
      return () => {
        if (active.current?.accountId === accountId) active.current = null;
      };
    }, [accountId])
  );

  const onRefresh = useCallback(async () => {
    if (active.current) return;
    const request = { accountId };
    active.current = request;
    setRefreshing(true);
    try {
      await refresh();
    } catch {
      // Each data source owns its error and retry presentation.
    } finally {
      // A pull on a different tab visit or account owns its own indicator.
      if (active.current === request) {
        active.current = null;
        setRefreshing(false);
      }
    }
  }, [refresh, accountId]);

  return { refreshing, onRefresh };
}
