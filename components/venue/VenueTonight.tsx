import Feather from '@expo/vector-icons/Feather';
import { router, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { EventTypeIcon } from '@/components/EventTypeIcon';
import { EventHero } from '@/components/guest/EventHero';
import { GuestScreen } from '@/components/guest/GuestScreen';
import { Skeleton } from '@/components/Skeleton';
import { Eyebrow } from '@/components/spontaneous/parts';
import { useTheme } from '@/hooks/useTheme';
import { useVenue } from '@/hooks/useVenue';
import type { AppEvent } from '@/types/event';
import type { VenueBooking } from '@/types/venue';
import { parseIsoDate } from '@/utils/dateInput';
import { daysUntilEvent } from '@/utils/format';
import { confirmUnsubscribe } from '@/utils/confirm';
import { haptics } from '@/utils/haptics';
import { AVATAR_COLORS, AVATAR_INK, formatSpontaneousWhen } from '@/utils/spontaneous';
import { themeRadius } from '@/utils/themeTokens';
import { entryText } from '@/utils/venueEntry';

const MAX_AVATARS = 6;

/**
 * Acasă ("Tonight") for a venue night: countdown, spots left,
 * who already booked, the programme and the venue's next nights.
 * The venue itself also gets its bookings card on top.
 */
export function VenueTonight({ event, owner }: { event: AppEvent; owner: boolean }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { venue } = useVenue(event.id);
  const days = daysUntilEvent(event.date);

  return (
    <View style={styles.flex}>
      <GuestScreen transparent>
        <EventHero
          event={event}
          canEdit={owner && (days === null || days >= 0)}
          meta={[formatSpontaneousWhen(event.date, event.startTime), event.location.trim()].filter((part) => part.length > 0).join(' · ')}
        />
        <ShowCountdown date={event.date} startTime={event.startTime} />
        {venue === null ? (
          <Skeleton height={220} radius={24} />
        ) : (
          <>
            <NightCard event={event} venue={venue} />
            {/* Who booked is the venue's business; customers only see the spots left. */}
            {owner ? (
            <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
              <Eyebrow right={t('venue.book.people', { count: venue.bookedPeople })}>{t('venue.tonight.alreadyBooked')}</Eyebrow>
              {venue.bookerInitials.length === 0 ? (
                <Text style={[styles.muted, { color: tokens.textSecondary }]}>{t('venue.tonight.noBookingsYet')}</Text>
              ) : (
                <View style={styles.avatars}>
                  {venue.bookerInitials.slice(0, MAX_AVATARS).map((initials, index) => (
                    <View
                      key={`${initials}-${index}`}
                      style={[
                        styles.avatar,
                        index > 0 && styles.overlap,
                        { backgroundColor: AVATAR_COLORS[index % AVATAR_COLORS.length], borderColor: tokens.surface },
                      ]}
                    >
                      <Text style={styles.avatarText}>{initials}</Text>
                    </View>
                  ))}
                  {venue.bookedPeople > venue.bookerInitials.length ? (
                    <View style={[styles.avatar, styles.overlap, { backgroundColor: tokens.accentTint, borderColor: tokens.surface }]}>
                      <Text style={[styles.moreText, { color: tokens.accentText }]}>+{venue.bookedPeople - venue.bookerInitials.length}</Text>
                    </View>
                  ) : null}
                </View>
              )}
            </View>
            ) : null}

            <VenueLineup venue={venue} />
            <VenueUpcoming venue={venue} owner={owner} />
          </>
        )}
      </GuestScreen>
    </View>
  );
}

/** Days / hours / minutes to the show's start (the day's start when there's no time); "Tonight" once it's on. */
function ShowCountdown({ date, startTime }: { date: string; startTime: string | null }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  if (date.trim().length === 0) return null;
  const start = parseIsoDate(date);
  const [hours, minutes] = (startTime ?? '00:00').split(':').map(Number);
  start.setHours(hours ?? 0, minutes ?? 0, 0, 0);
  const left = Math.floor((start.getTime() - now) / 60_000);
  // Past nights: nothing to count down to, and "started" would be stale.
  if (left < -12 * 60) return null;
  if (left <= 0) {
    return (
      <View style={[styles.live, { backgroundColor: tokens.accentTint }]}>
        <View style={[styles.liveDot, { backgroundColor: tokens.accentText }]} />
        <Text style={[styles.liveText, { color: tokens.accentText }]}>{t('venue.tonight.onNow')}</Text>
      </View>
    );
  }
  const units = [
    { value: Math.floor(left / 1440), label: t('venue.tonight.unitDays') },
    { value: Math.floor((left % 1440) / 60), label: t('venue.tonight.unitHours') },
    { value: left % 60, label: t('venue.tonight.unitMinutes') },
  ];
  return (
    <View style={styles.countdown} accessibilityLabel={units.map((unit) => `${unit.value} ${unit.label}`).join(', ')}>
      <Eyebrow>{t('venue.tonight.untilShow')}</Eyebrow>
      <View style={styles.units}>
        {units.map((unit) => (
          <View key={unit.label} style={[styles.unit, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
            <Text style={[styles.unitValue, { color: tokens.textPrimary, fontFamily: tokens.displayFont }]}>
              {String(unit.value).padStart(2, '0')}
            </Text>
            <Text style={[styles.unitLabel, { color: tokens.textSecondary }]}>{unit.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** "About the night": description, start, entry, place, then spots left out of the capacity. */
function NightCard({ event, venue }: { event: AppEvent; venue: VenueBooking }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const description = event.welcomeMessage.trim();
  const total = venue.zones.reduce((sum, zone) => sum + zone.capacity, 0);
  const free = venue.zones.reduce((sum, zone) => sum + Math.max(0, zone.capacity - zone.booked), 0);
  const details: { icon: 'clock' | 'tag' | 'map-pin'; text: string }[] = [
    ...(event.startTime !== null ? [{ icon: 'clock' as const, text: t('venue.tonight.startsAt', { time: event.startTime }) }] : []),
    { icon: 'tag', text: entryText(venue.entryType, venue.priceInfo) },
    ...(event.location.trim().length > 0 ? [{ icon: 'map-pin' as const, text: event.location.trim() }] : []),
  ];
  return (
    <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
      <Eyebrow>{t('venue.tonight.about')}</Eyebrow>
      {description.length > 0 ? <Text style={[styles.desc, { color: tokens.textPrimary }]}>{description}</Text> : null}
      <View style={styles.details}>
        {details.map((detail) => (
          <View key={detail.icon} style={styles.detail}>
            <Feather name={detail.icon} size={16} color={tokens.textSecondary} />
            <Text style={[styles.detailText, { color: tokens.textSecondary }]} numberOfLines={2}>
              {detail.text}
            </Text>
          </View>
        ))}
      </View>
      {total > 0 ? (
        <>
          <View style={[styles.divider, { backgroundColor: tokens.border }]} />
          <View style={styles.seatsRow}>
            <Text style={[styles.seats, { color: free === 0 ? tokens.destructive : tokens.textPrimary }]}>
              {free === 0 ? t('venue.tonight.full') : t('venue.tonight.seatsLeftCount', { count: free })}
            </Text>
            <Text style={[styles.seatsOf, { color: tokens.textSecondary }]}>{t('venue.tonight.seatsOf', { total })}</Text>
          </View>
          <View style={[styles.track, { backgroundColor: tokens.surface2 }]}>
            <View style={[styles.fill, { width: `${((total - free) / total) * 100}%`, backgroundColor: tokens.accentFill }]} />
          </View>
        </>
      ) : null}
    </View>
  );
}

/** "Tonight's programme": one row per schedule item. */
export function VenueLineup({ venue }: { venue: VenueBooking }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  if (venue.lineup.length === 0) return null;
  return (
    <>
      <Eyebrow>{t('venue.book.lineup')}</Eyebrow>
      {venue.lineup.map((item) => (
        <View key={`${item.time}-${item.title}`} style={[styles.lineRow, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
          <Text style={[styles.lineTime, { color: tokens.accentText }]}>{item.time}</Text>
          <Text style={[styles.lineTitle, { color: tokens.textPrimary }]}>{item.title}</Text>
        </View>
      ))}
    </>
  );
}

/** The venue: name, area, Subscribe / Subscribed (unsubscribing asks first). */
export function VenuePlaceCard({ venue, owner }: { venue: VenueBooking; owner: boolean }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { setFollow } = useVenue(venue.eventId);
  const name = venue.hostName ?? venue.location;
  if (name.trim().length === 0) return null;
  return (
    <View style={[styles.place, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
      <View style={[styles.placeIcon, { backgroundColor: tokens.accentTint }]}>
        <EventTypeIcon type="venue" size={22} color={tokens.accentText} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.placeName, { color: tokens.textPrimary }]}>{name}</Text>
        {venue.hostName !== null && venue.location.trim().length > 0 ? (
          <Text style={[styles.placeArea, { color: tokens.textSecondary }]} numberOfLines={1}>
            {venue.location}
          </Text>
        ) : null}
      </View>
      {!owner && venue.agencyId !== null ? (
        <TouchableOpacity
          onPress={() => {
            haptics.tap();
            const agencyId = venue.agencyId;
            if (agencyId === null) return;
            if (venue.following) {
              confirmUnsubscribe(name, () => setFollow({ agencyId, follow: false }));
            } else {
              setFollow({ agencyId, follow: true });
            }
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: venue.following }}
          style={[
            styles.follow,
            venue.following
              ? { backgroundColor: tokens.accentFill, borderColor: tokens.accentFill }
              : { borderColor: tokens.accentPrimary },
          ]}
        >
          <Text style={[styles.followText, { color: venue.following ? tokens.onAccent : tokens.accentText }]}>
            {venue.following ? t('venue.subscribe.subscribed') : t('venue.subscribe.subscribe')}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

/** "Coming up at <venue>": its next nights, each opening its own booking page (the venue opens its own night). */
function VenueUpcoming({ venue, owner }: { venue: VenueBooking; owner: boolean }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const navigation = useNavigation();
  // expo-router treats /guest/A -> /guest/B as the same route (the root route is named "guest/[id]",
  // which its dynamic-name check doesn't match) and only re-targets the current tabs, so nothing opens.
  // Push the other night on the root stack directly instead.
  const openNight = (eventId: string) =>
    navigation.getParent()?.dispatch({ type: 'PUSH', payload: { name: 'guest/[id]', params: { id: eventId } } });
  if (venue.upcoming.length === 0) return null;
  return (
    <>
      <Eyebrow>{t('venue.tonight.comingUp', { venue: venue.hostName ?? t('venue.book.thisVenue') })}</Eyebrow>
      {venue.upcoming.map((night) => (
        <View key={night.eventId} style={[styles.place, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
          <View style={[styles.placeIcon, { backgroundColor: tokens.accentTint }]}>
            <EventTypeIcon type="venue" size={20} color={tokens.accentText} />
          </View>
          <View style={styles.flex}>
            <Text style={[styles.placeName, { color: tokens.textPrimary }]} numberOfLines={1}>
              {night.name}
            </Text>
            <Text style={[styles.placeArea, { color: tokens.textSecondary }]}>{formatSpontaneousWhen(night.date, night.startTime)}</Text>
          </View>
          <TouchableOpacity
            onPress={() => (owner || night.booked ? openNight(night.eventId) : router.push(`/book/${night.eventId}?t=${night.publicToken}`))}
            accessibilityRole="button"
            style={[
              styles.follow,
              night.booked ? { backgroundColor: tokens.accentFill, borderColor: tokens.accentFill } : { borderColor: tokens.accentPrimary },
            ]}
          >
            <Text style={[styles.followText, { color: night.booked ? tokens.onAccent : tokens.accentText }]}>
              {owner ? t('venue.tonight.openShort') : night.booked ? t('venue.tonight.bookedShort') : t('venue.tonight.bookShort')}
            </Text>
          </TouchableOpacity>
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  muted: {
    fontSize: 14,
  },
  desc: {
    fontSize: 15,
    lineHeight: 22,
  },
  seats: {
    fontSize: 17,
    fontWeight: '700',
  },
  seatsOf: {
    fontSize: 14,
  },
  countdown: {
    gap: 10,
  },
  units: {
    flexDirection: 'row',
    gap: 10,
  },
  unit: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 14,
    borderRadius: 20,
    borderWidth: 1,
    gap: 2,
  },
  unitValue: {
    fontSize: 34,
    lineHeight: 40,
    fontVariant: ['tabular-nums'],
  },
  unitLabel: {
    fontSize: 13,
  },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: themeRadius.pill,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  liveText: {
    fontSize: 14,
    fontWeight: '700',
  },
  seatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  details: {
    gap: 8,
  },
  detail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  detailText: {
    flex: 1,
    fontSize: 14,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  track: {
    height: 8,
    borderRadius: themeRadius.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: themeRadius.pill,
  },
  avatars: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlap: {
    marginLeft: -8,
  },
  avatarText: {
    fontSize: 12,
    fontWeight: '700',
    color: AVATAR_INK,
  },
  moreText: {
    fontSize: 11,
    fontWeight: '700',
  },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1,
  },
  lineTime: {
    width: 56,
    fontSize: 15,
    fontWeight: '700',
  },
  lineTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
  },
  place: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  placeIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flex: {
    flex: 1,
  },
  placeName: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  placeArea: {
    fontSize: 13,
  },
  follow: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: themeRadius.pill,
    borderWidth: 1.5,
    justifyContent: 'center',
  },
  followText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
});
