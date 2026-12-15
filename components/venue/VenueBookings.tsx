import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { showActionSheet, type SheetAction } from '@/components/ActionSheet';
import { GuestScreen } from '@/components/guest/GuestScreen';
import { Header } from '@/components/Header';
import { GradientAddButton, TabHeader } from '@/components/HomeShell';
import { Screen } from '@/components/Screen';
import { Avatar, Bar } from '@/components/spontaneous/parts';
import { LinkCard, Stat, StatRow } from '@/components/venue/parts';
import { useEvents } from '@/hooks/useEvents';
import { useTheme } from '@/hooks/useTheme';
import { useVenue } from '@/hooks/useVenue';
import type { Guest } from '@/types/event';
import { confirmCancelBooking } from '@/utils/confirm';
import { parseIsoDate } from '@/utils/dateInput';
import { compareEventsByDate } from '@/utils/eventOrder';
import { daysUntilEvent, isEventFinished } from '@/utils/format';
import { haptics } from '@/utils/haptics';
import { spacing } from '@/utils/theme';
import { themeRadius } from '@/utils/themeTokens';
import { bookingsOf, isDoorOpen, isNightOver } from '@/utils/venueStats';

/**
 * Venue owner: occupancy per zone and every booking, with check-in at the
 * door on the day (search by name or ticket code), phone bookings, walk-ins and
 * cancelling someone's booking. Bookings are the event's
 * event_guests rows, already in the organizer's events cache. `embedded` is
 * the Bookings tab (the tabs layout owns the header); otherwise a full screen,
 * with the other nights as chips.
 */
export function VenueBookings({
  id,
  embedded = false,
  onPickNight,
}: {
  id: string | undefined;
  embedded?: boolean;
  /** Set when shown as the venue home's Bookings tab, which keeps the picked night and has no back. */
  onPickNight?: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const { tokens } = useTheme();
  const { events, getEvent, isOwner } = useEvents();
  const event = getEvent(id);
  const { venue, setCheckedIn, cancelAsVenue } = useVenue(id ?? '');
  const [query, setQuery] = useState('');

  if (event === undefined || event.type !== 'venue' || !isOwner(event)) {
    return (
      <Screen>
        <Header title={t('common.notAvailable')} showBack />
      </Screen>
    );
  }

  const zones = venue?.zones ?? [];
  const zoneName = new Map(zones.map((zone) => [zone.id, zone.name]));
  const bookings = bookingsOf(event);
  const finished = isEventFinished(event);
  const doorOpen = isDoorOpen(daysUntilEvent(event.date), finished);
  const editable = !finished || doorOpen;
  const nights = events
    .filter((e) => e.type === 'venue' && isOwner(e) && (e.id === event.id || !isNightOver(daysUntilEvent(e.endDate ?? e.date), e.closedAt !== null)))
    .sort(compareEventsByDate);
  const people = bookings.reduce((sum, guest) => sum + (guest.partySize ?? 0), 0);
  const capacity = zones.reduce((sum, zone) => sum + zone.capacity, 0);
  const inside = bookings.filter((guest) => guest.checkedInAt !== null).reduce((sum, guest) => sum + (guest.partySize ?? 0), 0);
  const needle = query.trim().toLowerCase();
  const visible = bookings
    .filter(
      (guest) =>
        needle.length === 0 ||
        guest.name.toLowerCase().includes(needle) ||
        (guest.bookingCode ?? '').toLowerCase().includes(needle),
    )
    .sort((a, b) => (a.bookingTime ?? '').localeCompare(b.bookingTime ?? '') || a.name.localeCompare(b.name));

  const longDay = parseIsoDate(event.date)?.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' });
  const askCancel = (guest: Guest) =>
    confirmCancelBooking(guest.name, guest.userId !== null, () => cancelAsVenue(guest.id));
  const openMenu = (guest: Guest) => {
    const phone = guest.phone;
    const actions: SheetAction[] = [];
    if (phone !== null) {
      actions.push({
        label: t('venue.cancelBooking.call'),
        icon: 'phone',
        onPress: () => void Linking.openURL(`tel:+${phone}`).catch(() => undefined),
      });
    }
    actions.push({
      label: t('venue.cancelBooking.action'),
      tone: 'delete',
      icon: 'x',
      onPress: () => askCancel(guest),
    });
    showActionSheet({ title: guest.name, actions });
  };

  const card = [styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }];

  const body = (
    <>
      <TabHeader
        overline={[daysUntilEvent(event.date) === 0 ? t('venue.bookings.today') : null, longDay].filter(Boolean).join(' · ')}
        title={t('venue.bookings.title')}
        back={!embedded && onPickNight === undefined}
        right={
          <View style={styles.headerActions}>
            {!finished ? (
              <TouchableOpacity
                onPress={() => router.push(`/venue-setup/${event.id}`)}
                accessibilityRole="button"
                accessibilityLabel={t('venue.bookings.editSetup')}
                style={[styles.headerButton, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
              >
                <Feather name="sliders" size={19} color={tokens.textPrimary} />
              </TouchableOpacity>
            ) : null}
            {editable ? (
              <GradientAddButton icon="phone" label={t('venue.add.phoneTitle')} onPress={() => router.push(`/venue-add/${event.id}`)} />
            ) : null}
          </View>
        }
      />

      {!embedded && nights.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.nights}>
          {nights.map((night) => {
            const on = night.id === event.id;
            const day = parseIsoDate(night.date)?.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' });
            return (
              <TouchableOpacity
                key={night.id}
                onPress={() => (onPickNight !== undefined ? onPickNight(night.id) : router.setParams({ id: night.id }))}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                style={[
                  styles.night,
                  on ? { backgroundColor: tokens.accentFill, borderColor: tokens.accentFill } : { backgroundColor: tokens.surface, borderColor: tokens.border },
                ]}
              >
                <Text style={[styles.nightText, { color: on ? tokens.onAccent : tokens.textPrimary }]} numberOfLines={1}>
                  {day === undefined ? night.name : `${night.name} · ${day}`}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      <StatRow>
        <Stat value={String(bookings.length)} label={t('venue.bookings.statBookings')} />
        <Stat value={String(people)} label={t('venue.bookings.statPeople')} />
        {doorOpen || finished ? (
          <Stat value={String(inside)} label={t('venue.bookings.statInside')} color={tokens.statusConfirmed} />
        ) : (
          <Stat value={capacity > 0 ? String(Math.max(0, capacity - people)) : '—'} label={t('venue.bookings.statFree')} />
        )}
      </StatRow>

      {doorOpen ? (
        <LinkCard
          icon="user-plus"
          title={t('venue.add.walkInTitle')}
          body={t('venue.bookings.walkInBody')}
          onPress={() => router.push(`/venue-add/${event.id}?walkIn=1`)}
        />
      ) : null}

      {bookings.length > 5 ? (
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('venue.bookings.search')}
          placeholderTextColor={tokens.textMuted}
          accessibilityLabel={t('venue.bookings.search')}
          autoCorrect={false}
          style={[styles.search, { borderColor: tokens.border, color: tokens.textPrimary, backgroundColor: tokens.surface }]}
        />
      ) : null}

      {bookings.length > 0 ? (
      <View style={[card, styles.list]}>
        {visible.length === 0 ? (
          <Text style={[styles.empty, { color: tokens.textSecondary }]}>{t('venue.bookings.noMatch')}</Text>
        ) : null}
        {visible.map((guest, index) => {
          const inNow = guest.checkedInAt !== null;
          const canChange = editable && !inNow;
          return (
            <View key={guest.id} style={[styles.row, index > 0 && { borderTopWidth: 1, borderTopColor: tokens.border }]}>
              {/* Call or cancel; the button on the right is only the night's main action. */}
              <TouchableOpacity
                onPress={() => openMenu(guest)}
                disabled={!canChange}
                activeOpacity={0.7}
                accessibilityRole={canChange ? 'button' : undefined}
                accessibilityHint={canChange ? t('venue.cancelBooking.options', { name: guest.name }) : undefined}
                style={styles.person}
              >
                <Avatar name={guest.name} index={index} size={40} />
                <View style={styles.rowText}>
                  <Text style={[styles.rowName, { color: tokens.textPrimary }]} numberOfLines={1}>
                    {guest.name}
                  </Text>
                  <Text style={[styles.rowSub, { color: tokens.textSecondary }]} numberOfLines={2}>
                    {[
                      t('venue.book.people', { count: guest.partySize ?? 0 }),
                      guest.zoneId !== null ? zoneName.get(guest.zoneId) : null,
                      guest.bookingTime,
                      guest.bookingCode,
                    ]
                      .filter((part): part is string => part !== null && part !== undefined && part.length > 0)
                      .join(' · ')}
                  </Text>
                </View>
              </TouchableOpacity>
              {doorOpen || inNow ? (
                <TouchableOpacity
                  disabled={!doorOpen}
                  onPress={() => {
                    haptics.tap();
                    setCheckedIn({ guestId: guest.id, checkedIn: !inNow });
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityState={{ selected: inNow }}
                  accessibilityLabel={`${t(inNow ? 'venue.bookings.inside' : 'venue.bookings.checkIn')}, ${guest.name}`}
                  style={[styles.action, { backgroundColor: inNow ? tokens.statusConfirmedSoft : tokens.accentFill }]}
                >
                  {inNow ? <Feather name="check" size={14} color={tokens.statusConfirmed} /> : null}
                  <Text style={[styles.actionText, { color: inNow ? tokens.statusConfirmed : tokens.onAccent }]}>
                    {t(inNow ? 'venue.bookings.inside' : 'venue.bookings.checkIn')}
                  </Text>
                </TouchableOpacity>
              ) : canChange ? (
                <TouchableOpacity
                  onPress={() => askCancel(guest)}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('venue.cancelBooking.action')}, ${guest.name}`}
                  style={[styles.action, { backgroundColor: tokens.surface2 }]}
                >
                  <Text style={[styles.actionText, { color: tokens.textPrimary }]}>{t('venue.bookings.cancelShort')}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          );
        })}
      </View>
      ) : null}
      {!finished && !doorOpen ? (
        <Text style={[styles.note, { color: tokens.textSecondary }]}>{t('venue.bookings.doorLater')}</Text>
      ) : null}

      <View style={card}>
        <View style={styles.zoneHead}>
          <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>{t('venue.bookings.byZone')}</Text>
          {/* On the event page the bar above already has it. */}
          {embedded ? null : (
            <TouchableOpacity onPress={() => router.push(`/venue-setup/${event.id}`)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('venue.bookings.editSetup')}>
              <Text style={[styles.edit, { color: tokens.accentText }]}>{t('common.edit')}</Text>
            </TouchableOpacity>
          )}
        </View>
        {zones.map((zone) => (
          <View key={zone.id} style={styles.zone}>
            <View style={styles.zoneHead}>
              <Text style={[styles.zoneName, { color: tokens.textPrimary }]}>{zone.name}</Text>
              <Text style={[styles.zoneCount, { color: tokens.textSecondary }]}>
                {zone.booked} / {zone.capacity}
              </Text>
            </View>
            <Bar ratio={zone.booked / zone.capacity} />
          </View>
        ))}
      </View>

      {finished ? null : (
        <LinkCard
          icon="send"
          title={t('venue.bookings.send')}
          body={t('venue.bookings.sendBody')}
          onPress={() => router.push(`/venue-send/${event.id}`)}
        />
      )}
    </>
  );

  return embedded ? (
    <GuestScreen transparent contentStyle={styles.content}>
      {body}
    </GuestScreen>
  ) : (
    <Screen coverTheme={onPickNight === undefined ? event.coverTheme : null} bottomSafeArea={onPickNight === undefined} contentStyle={styles.content}>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: themeRadius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingTop: spacing.sm,
    paddingHorizontal: 20,
    gap: 14,
  },
  list: {
    gap: 0,
    paddingVertical: 8,
  },
  person: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: themeRadius.pill,
  },
  actionText: {
    fontSize: 13,
    fontWeight: '600',
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
  },
  edit: {
    fontSize: 14,
    fontWeight: '600',
  },
  nights: {
    gap: 8,
  },
  night: {
    height: 38,
    maxWidth: 240,
    paddingHorizontal: 14,
    borderRadius: themeRadius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  nightText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  zone: {
    gap: 6,
  },
  zoneHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  zoneName: {
    fontSize: 14,
    fontWeight: '600',
  },
  zoneCount: {
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  search: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  empty: {
    paddingVertical: 10,
    fontSize: 14,
    lineHeight: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowName: {
    fontSize: 14.5,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12.5,
  },
});
