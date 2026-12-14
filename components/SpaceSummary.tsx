import Feather from '@expo/vector-icons/Feather';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { Button } from '@/components/Button';
import { fetchVenueBooking } from '@/data/venueRepository';
import { useTheme } from '@/hooks/useTheme';
import { useVenueFollowers } from '@/hooks/useVenue';
import type { AppEvent } from '@/types/event';
import { spacing } from '@/utils/theme';
import { themeRadius, typeface } from '@/utils/themeTokens';

function Stat({ value, label, onPress }: { value: string; label: string; onPress?: () => void }) {
  const { tokens } = useTheme();
  return (
    <TouchableOpacity
      disabled={onPress === undefined}
      onPress={onPress}
      activeOpacity={0.8}
      accessible
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={`${value} ${label}`}
      style={[styles.stat, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
    >
      <Text style={[styles.value, { color: tokens.textPrimary, fontFamily: tokens.displayFont }]}>{value}</Text>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: tokens.textSecondary }]}>{label}</Text>
        {onPress !== undefined ? <Feather name="chevron-right" size={16} color={tokens.textSecondary} /> : null}
      </View>
    </TouchableOpacity>
  );
}

/** Venue space: how full the next night is, the subscribers, and inviting them. */
export function VenueSummary({ agencyId, nextEvent }: { agencyId: string; nextEvent: AppEvent | undefined }) {
  const { t } = useTranslation();
  const { followers, loading } = useVenueFollowers(agencyId);
  // Same cache as useVenue, without its 20s polling: Home stays mounted under every screen.
  const { data: venue } = useQuery({
    queryKey: ['venue', nextEvent?.id],
    queryFn: () => fetchVenueBooking(nextEvent?.id as string, null),
    enabled: nextEvent !== undefined,
    staleTime: 15_000,
  });
  const capacity = venue?.zones.reduce((sum, zone) => sum + zone.capacity, 0) ?? 0;

  return (
    <View style={styles.stack}>
      <View style={styles.stats}>
        {nextEvent !== undefined ? (
          <Stat
            value={venue == null ? '—' : capacity > 0 ? `${venue.bookedPeople} / ${capacity}` : `${venue.bookedPeople}`}
            label={t('spaces.bookedNext')}
            onPress={() => router.push(`/venue-bookings/${nextEvent.id}`)}
          />
        ) : null}
        <Stat
          value={loading ? '—' : `${followers.length}`}
          label={t('spaces.subscribers')}
          onPress={() => router.push('/venue-subscribers')}
        />
      </View>
      {nextEvent !== undefined && followers.length > 0 ? (
        <Button label={t('spaces.inviteSubscribers')} onPress={() => router.push(`/venue-send/${nextEvent.id}`)} />
      ) : null}
    </View>
  );
}

/** Planner space: what's still ahead, across every client. */
export function PlannerSummary({ events }: { events: readonly AppEvent[] }) {
  const { t } = useTranslation();
  return (
    <View style={styles.stats}>
      <Stat value={`${events.length}`} label={t('spaces.activeEvents')} />
      <Stat value={`${events.reduce((sum, event) => sum + event.guests.length, 0)}`} label={t('spaces.managedGuests')} />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: spacing.md,
  },
  stats: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  stat: {
    flex: 1,
    borderWidth: 1,
    borderRadius: themeRadius.lg,
    padding: spacing.lg,
    gap: 2,
  },
  value: {
    fontSize: 28,
    lineHeight: 34,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  label: {
    flex: 1,
    fontFamily: typeface.body,
    fontSize: 13,
  },
});
