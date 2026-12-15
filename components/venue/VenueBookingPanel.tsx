import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/Button';
import { Toggle } from '@/components/Toggle';
import { BookingFields } from '@/components/venue/BookingFields';
import { VenueTicket } from '@/components/venue/VenueTicket';
import { useTheme } from '@/hooks/useTheme';
import { useVenue } from '@/hooks/useVenue';
import type { VenueBooking } from '@/types/venue';
import { confirmDelete } from '@/utils/confirm';
import { haptics } from '@/utils/haptics';
import { typography } from '@/utils/themeTokens';
import { entryText } from '@/utils/venueEntry';

/**
 * The booking form for a venue night, or the ticket once booked (with change /
 * cancel). Used by the public booking page (app/book/[id].tsx) and the Book
 * tab of the night's page. `owner` shows a preview note instead of the form.
 */
export function VenueBookingPanel({ venue, token, owner }: { venue: VenueBooking; token: string | null; owner: boolean }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { book, booking, cancel } = useVenue(venue.eventId, token);
  const mine = venue.myBooking !== null && venue.myBooking.status === 'confirmed' ? venue.myBooking : null;
  const [editing, setEditing] = useState(false);

  const firstOpenZone = venue.zones.find((zone) => zone.capacity - zone.booked > 0) ?? venue.zones[0];
  const [partySize, setPartySize] = useState(mine?.partySize ?? Math.min(2, venue.maxPartySize));
  const [zoneId, setZoneId] = useState<string | null>(mine?.zoneId ?? firstOpenZone?.id ?? null);
  const [time, setTime] = useState<string | null>(mine?.bookingTime ?? venue.bookingTimes[0] ?? null);
  const [follow, setFollow] = useState(false);

  const free = (zone: VenueBooking['zones'][number]) =>
    zone.capacity - zone.booked + (mine !== null && mine.zoneId === zone.id ? (mine.partySize ?? 0) : 0);
  const zone = venue.zones.find((z) => z.id === zoneId) ?? null;
  const fits = zone !== null && free(zone) >= partySize;
  const canBook = !owner && zone !== null && fits && (venue.bookingTimes.length === 0 || time !== null) && !booking;

  const submit = async () => {
    if (zone === null) return;
    try {
      await book({ partySize, zoneId: zone.id, time: time ?? '', follow: mine === null && follow && venue.agencyId !== null });
      haptics.success();
      setEditing(false);
    } catch {
      // useVenue already showed the reason.
    }
  };

  if (owner) {
    return <Text style={[styles.note, styles.center, { color: tokens.textSecondary }]}>{t('venue.book.ownerPreview')}</Text>;
  }

  if (mine !== null && !editing) {
    return (
      <View style={styles.wrap}>
        <VenueTicket venue={venue} booking={mine} />
        <View style={styles.row}>
          <Button label={t('venue.book.change')} variant="secondary" onPress={() => setEditing(true)} style={styles.flex} />
          <Button
            label={t('venue.book.cancel')}
            variant="secondary"
            onPress={() => confirmDelete(t('venue.book.cancelTitle'), t('venue.book.cancelBody'), () => cancel(mine.guestId))}
            style={styles.flex}
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <BookingFields
        zones={venue.zones}
        times={venue.bookingTimes}
        maxPeople={venue.maxPartySize}
        free={free}
        partySize={partySize}
        onPartySize={setPartySize}
        zoneId={zoneId}
        onZone={setZoneId}
        time={time}
        onTime={setTime}
      />

      <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.accentPrimary }]}>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryMeta, { color: tokens.textSecondary }]}>
            {[t('venue.book.people', { count: partySize }), zone?.name, time].filter((part): part is string => part != null && part.length > 0).join(' · ')}
          </Text>
        </View>
        <View style={styles.summaryRow}>
          <Text style={[styles.summaryLabel, { color: tokens.textPrimary }]}>{t('venue.book.entry')}</Text>
          <Text style={[styles.summaryValue, { color: tokens.accentText }]} numberOfLines={2}>
            {entryText(venue.entryType, venue.priceInfo)}
          </Text>
        </View>
        {mine === null && venue.agencyId !== null && !venue.following ? (
          <Toggle label={t('venue.book.optIn', { venue: venue.hostName ?? t('venue.book.thisVenue') })} value={follow} onChange={setFollow} />
        ) : null}
        <Button
          label={booking ? t('venue.book.booking') : mine !== null ? t('venue.book.saveChange') : t('venue.book.cta')}
          disabled={!canBook}
          onPress={() => void submit()}
        />
        {editing ? <Button label={t('common.cancel')} variant="ghost" onPress={() => setEditing(false)} /> : null}
        <Text style={[styles.note, styles.center, { color: tokens.textSecondary }]}>{t('venue.book.payAtVenue')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 14,
  },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryMeta: {
    fontSize: 13.5,
  },
  summaryLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
  summaryValue: {
    ...typography.title2,
    flexShrink: 1,
    textAlign: 'right',
  },
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  flex: {
    flex: 1,
  },
  note: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  center: {
    textAlign: 'center',
  },
});
