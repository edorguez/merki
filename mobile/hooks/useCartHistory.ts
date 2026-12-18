import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { getCarts, type GetCartsResult } from '@/services/historyService';

interface HistoryState extends GetCartsResult {
  userId?: string;
  loading: boolean;
  failed: boolean;
}
const empty: HistoryState = { carts: [], isOffline: false, loading: false, failed: false };

export function useCartHistory(userId?: string, limit?: number) {
  const [state, setState] = useState<HistoryState>(empty);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++request.current;
    if (!userId) {
      setState(empty);
      return;
    }
    setState(prev => ({
      ...(prev.userId === userId ? prev : empty),
      userId,
      loading: true,
      failed: false,
    }));
    try {
      const result = await getCarts(userId, limit);
      if (id === request.current) setState({ ...result, userId, loading: false, failed: false });
    } catch {
      if (id === request.current) {
        setState(prev => ({
          ...(prev.userId === userId ? prev : empty),
          userId,
          loading: false,
          failed: true,
        }));
      }
    }
  }, [userId, limit]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      return () => {
        request.current++;
      };
    }, [refresh])
  );

  // Never expose a previous account's rows while the new focus effect is pending.
  return { ...(state.userId === userId ? state : { ...empty, loading: !!userId }), refresh };
}
