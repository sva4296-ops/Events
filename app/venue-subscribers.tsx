import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { runWithBusy } from '@/components/BusyOverlay';
import { Button, buttonLabelColor } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Header } from '@/components/Header';
import { Screen } from '@/components/Screen';
import { Avatar } from '@/components/spontaneous/parts';
import { fetchVenueConsentLog, setVenueFollow } from '@/data/venueRepository';
import { useAgency } from '@/hooks/useAgency';
import { useTheme } from '@/hooks/useTheme';
import { useVenueFollowers } from '@/hooks/useVenue';
import type { VenueFollower } from '@/types/venue';
import { confirmRemoveSubscriber } from '@/utils/confirm';
import { formatPhoneDisplay } from '@/utils/countryCodes';
import { shareConsentWorkbook } from '@/utils/guestExport';
import { reportSupabaseError } from '@/utils/reportError';
import { spacing } from '@/utils/theme';

/**
 * Venue owner: everyone subscribed to the venue (venue_followers), newest
 * first, with where they subscribed and when, plus the consent-proof export.
 * The owner can take someone off the list (RLS "venue owner removes follower";
 * the log trigger records it as an unsubscribe by the venue).
 * Reached from Profile and from a venue night's "Send to customers".
 */
export default function VenueSubscribersScreen() {
  const { t, i18n } = useTranslation();
  const { tokens } = useTheme();
  const { agency, hydrated } = useAgency();
  const { followers, loading } = useVenueFollowers(agency?.id ?? null);
  const queryClient = useQueryClient();
  // The log is oldest first, so the first consent per customer is the night they first subscribed from.
  const logQuery = useQuery({
    queryKey: ['venueConsentLog', agency?.id ?? null],
    queryFn: () => fetchVenueConsentLog(agency?.id as string),
    enabled: agency !== null,
    staleTime: 60_000,
  });
  const firstEvent = new Map<string, string>();
  for (const entry of logQuery.data ?? []) {
    if (entry.action === 'consent' && entry.eventName !== null && !firstEvent.has(entry.userId)) {
      firstEvent.set(entry.userId, entry.eventName);
    }
  }

  if (hydrated && agency === null) {
    return (
      <Screen>
        <Header title={t('common.notAvailable')} showBack />
      </Screen>
    );
  }

  const sourceLabel = (source: VenueFollower['source']) =>
    source === 'table' ? t('venue.send.sourceTable') : source === 'booking' ? t('venue.send.sourceBooking') : t('venue.send.sourceFollow');

  const exportConsent = () => {
    if (agency === null) return;
    void runWithBusy(
      fetchVenueConsentLog(agency.id).then((entries) => shareConsentWorkbook(agency.companyName, entries, t)),
      t('export.exporting'),
    ).catch(reportSupabaseError);
  };

  const remove = (follower: VenueFollower) => {
    if (agency === null) return;
    const label = follower.name ?? (follower.phone !== null ? formatPhoneDisplay(follower.phone) : '—');
    confirmRemoveSubscriber(label, () =>
      runWithBusy(setVenueFollow(agency.id, false, follower.userId), t('venue.subscribers.removing'))
        .then(() => queryClient.invalidateQueries({ queryKey: ['venueFollowers', agency.id] }))
        .catch(reportSupabaseError),
    );
  };

  return (
    <Screen contentStyle={styles.content}>
      <Header
        title={t('venue.subscribers.title')}
        subtitle={loading ? t('rsvp.openingTitle') : t('venue.subscribers.count', { count: followers.length })}
        showBack
      />

      <Button
        label={t('venue.consent.export')}
        variant="secondary"
        icon={<Feather name="file-text" size={18} color={buttonLabelColor('secondary', tokens)} />}
        onPress={exportConsent}
      />

      {!loading && followers.length === 0 ? <EmptyState message={t('venue.send.noCustomers')} /> : null}

      {followers.length > 0 ? (
        <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
          {followers.map((follower, index) => (
            <View key={follower.userId} style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: tokens.border }]}>
              <Avatar name={follower.name ?? '?'} index={index} size={36} />
              <View style={styles.rowText}>
                <Text style={[styles.rowName, { color: tokens.textPrimary }]} numberOfLines={1}>
                  {follower.name ?? '—'}
                </Text>
                {follower.phone !== null ? (
                  <Text style={[styles.rowSub, { color: tokens.textSecondary }]}>{formatPhoneDisplay(follower.phone)}</Text>
                ) : null}
                <Text style={[styles.rowSub, { color: tokens.textSecondary }]}>
                  {sourceLabel(follower.source)} · {new Date(follower.createdAt).toLocaleDateString(i18n.language)}
                </Text>
                {firstEvent.has(follower.userId) ? (
                  <Text style={[styles.rowSub, { color: tokens.textSecondary }]}>
                    {t('venue.subscribers.firstAt', { event: firstEvent.get(follower.userId) })}
                  </Text>
                ) : null}
              </View>
              <TouchableOpacity
                onPress={() => remove(follower)}
                accessibilityRole="button"
                accessibilityLabel={t('venue.subscribers.removeA11y', { name: follower.name ?? '' })}
                hitSlop={8}
                style={[styles.remove, { backgroundColor: tokens.surface2 }]}
              >
                <Feather name="user-x" size={17} color={tokens.destructive} />
              </TouchableOpacity>
            </View>
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: spacing.lg,
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 18,
    paddingVertical: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12.5,
  },
  remove: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
