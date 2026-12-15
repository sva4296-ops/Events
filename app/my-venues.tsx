import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { ListGroup, ListRow } from '@/components/ListGroup';
import { Screen } from '@/components/Screen';
import { Skeleton } from '@/components/Skeleton';
import { fetchMyVenueSubscriptions, setVenueFollow } from '@/data/venueRepository';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { confirmUnsubscribe } from '@/utils/confirm';
import { reportSupabaseError } from '@/utils/reportError';

/** Profile → the venues this account is subscribed to; tap one to unsubscribe. */
export default function MyVenuesScreen() {
  const { t, i18n } = useTranslation();
  const { tokens } = useTheme();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ['myVenueSubscriptions', user?.id ?? null];
  const query = useQuery({ queryKey, queryFn: fetchMyVenueSubscriptions, enabled: user !== null });
  const unsubscribe = useMutation({
    mutationFn: (agencyId: string) => setVenueFollow(agencyId, false, user?.id ?? ''),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey });
      // Night pages show Subscribe / Subscribed from their own query.
      void queryClient.invalidateQueries({ queryKey: ['venue'] });
    },
    onError: reportSupabaseError,
  });
  const venues = query.data ?? [];

  return (
    <Screen>
      <Header title={t('venue.mySubscriptions.title')} showBack />
      {query.isLoading ? (
        <Skeleton height={160} radius={22} />
      ) : venues.length === 0 ? (
        <EmptyState message={t('venue.mySubscriptions.empty')} />
      ) : (
        <ListGroup>
          {venues.map((venue) => (
            <ListRow
              key={venue.agencyId}
              icon="home"
              label={venue.companyName}
              description={t('venue.mySubscriptions.since', {
                date: new Date(venue.subscribedAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', year: 'numeric' }),
              })}
              trailing={<Text style={[styles.action, { color: tokens.destructive }]}>{t('venue.subscribe.unsubscribe')}</Text>}
              onPress={() => confirmUnsubscribe(venue.companyName, () => unsubscribe.mutateAsync(venue.agencyId))}
            />
          ))}
        </ListGroup>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  action: {
    fontSize: 14,
    fontWeight: '600',
  },
});
