import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useAgency } from '@/hooks/useAgency';
import { useAuth } from '@/hooks/useAuth';
import { resolveSpace, type SpaceId } from '@/utils/spaces';

const storageKey = (userId: string | null) => `povesteanoastra:space:v1:${userId ?? ''}`;

/** The space Home is showing, remembered per account on this device. */
export function useSpace() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { agency, hydrated } = useAgency();
  const queryClient = useQueryClient();

  const saved = useQuery({
    queryKey: ['space', userId],
    queryFn: () => AsyncStorage.getItem(storageKey(userId)),
    enabled: userId !== null,
    staleTime: Infinity,
    gcTime: Infinity,
    // Device storage, not the network: must also run offline.
    networkMode: 'always',
  });

  const setSpace = useCallback(
    (space: SpaceId) => {
      queryClient.setQueryData(['space', userId], space);
      AsyncStorage.setItem(storageKey(userId), space).catch((error: unknown) => console.warn('space not saved', error));
    },
    [queryClient, userId],
  );

  return {
    space: resolveSpace(saved.data ?? null, agency),
    agency,
    setSpace,
    hydrated: userId === null || (hydrated && saved.isFetched),
  };
}
