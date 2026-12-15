import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { fetchMyAgency, insertAgency, updateAgency, type AgencyInfo } from '@/data/agenciesRepository';
import { useAuth } from '@/hooks/useAuth';
import type { Agency } from '@/types/event';

interface AgencyResult {
  /** The user's company (at most one), or null. Derived from a row in `agencies`, not a signup-time flag. */
  agency: Agency | null;
  /** False until the initial fetch completes, so callers don't flash "not an agency". */
  hydrated: boolean;
  /** Upgrades the signed-in user to a business account — app/agency-signup.tsx. */
  becomeAgency: (info: AgencyInfo) => Promise<void>;
  /** Edits the signed-in user's existing agency row — app/agency-signup.tsx. Only meaningful when agency isn't null. */
  updateAgency: (info: AgencyInfo) => Promise<void>;
}

/**
 * Plain hook, react-query backed — same shape as useEvents/useEventContent,
 * no Context/Provider.
 */
export function useAgency(): AgencyResult {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const queryClient = useQueryClient();
  const queryKey = ['agency', userId] as const;

  const query = useQuery({
    queryKey,
    queryFn: () => fetchMyAgency(userId as string),
    enabled: userId !== null,
    staleTime: 180_000,
  });

  // Written straight into the cache, so the business space exists as soon as the form closes.
  const store = (agency: Agency) => {
    queryClient.setQueryData(queryKey, agency);
    void queryClient.invalidateQueries({ queryKey });
  };

  const becomeAgencyMutation = useMutation({
    mutationFn: (info: AgencyInfo) => {
      if (userId === null) throw new Error('Not signed in.');
      return insertAgency(userId, info);
    },
    onSuccess: store,
  });

  const updateAgencyMutation = useMutation({
    mutationFn: (info: AgencyInfo) => {
      if (userId === null) throw new Error('Not signed in.');
      return updateAgency(userId, info);
    },
    onSuccess: store,
  });

  return {
    agency: query.data ?? null,
    hydrated: userId === null ? true : query.isFetched,
    becomeAgency: async (info) => {
      await becomeAgencyMutation.mutateAsync(info);
    },
    updateAgency: async (info) => {
      await updateAgencyMutation.mutateAsync(info);
    },
  };
}
