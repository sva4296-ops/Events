import { router, useNavigation } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { EventTypeIcon } from '@/components/EventTypeIcon';
import { EventCountdown, EventHero } from '@/components/guest/EventHero';
import { GuestScreen } from '@/components/guest/GuestScreen';
import { PostMomentBar } from '@/components/guest/PostMomentBar';
import { Skeleton } from '@/components/Skeleton';
import { Eyebrow } from '@/components/spontaneous/parts';
import { useTheme } from '@/hooks/useTheme';
import { useVenue } from '@/hooks/useVenue';
import type { AppEvent } from '@/types/event';
import type { VenueBooking } from '@/types/venue';
import { daysUntilEvent } from '@/utils/format';
import { floatingTabBar, gSpace, tabBarBottomInset } from '@/utils/guestTheme';
import { confirmUnsubscribe } from '@/utils/confirm';
import { haptics } from '@/utils/haptics';
import { AVATAR_COLORS, AVATAR_INK, formatSpontaneousWhen } from '@/utils/spontaneous';
import { themeRadius } from '@/utils/themeTokens';

const MAX_AVATARS = 6;

/**
 * Acasă ("Tonight") for a venue night: countdown with the booking button,
 * who already booked, the programme, the venue (Follow) and its next nights.
 * The venue itself also gets its bookings card on top.
 */
export function VenueTonight({ event, owner }: { event: AppEvent; owner: boolean }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const { venue } = useVenue(event.id);
  const days = daysUntilEvent(event.date);
  const booked = venue?.myBooking?.status === 'confirmed';
  const insets = useSafeAreaInsets();
  // Room for the owner's programme button above the tab bar, as on Acasă's "Post a moment".
  const barClearance = {
    paddingBottom: tabBarBottomInset(insets.bottom) + floatingTabBar.gap + floatingTabBar.height + gSpace.xxl + 56,
  };

  return (
    <View style={styles.flex}>
      <GuestScreen transparent contentStyle={owner ? barClearance : undefined}>
        <EventHero
          event={event}
          canEdit={owner && (days === null || days >= 0)}
          meta={[formatSpontaneousWhen(event.date, event.startTime), event.location.trim()].filter((part) => part.length > 0).join(' · ')}
        />
        <EventCountdown
          date={event.date}
          story={event}
          scheduleTimes={event.startTime !== null ? [event.startTime] : []}
          timeline={false}
        />
        {!owner ? (
          <Button
            label={booked ? t('venue.home.seeTicket') : t('venue.book.cta')}
            onPress={() => {
              haptics.press();
              router.push(booked ? `/guest/${event.id}/fond` : `/guest/${event.id}/detalii`);
            }}
          />
        ) : null}

        {venue === null ? (
          <Skeleton height={90} radius={24} />
        ) : (
          <>
            <View style={[styles.card, { backgroundColor: tokens.surface, borderColor: tokens.border }]}>
              <Eyebrow right={t('venue.book.people', { count: venue.bookedPeople })}>{t('venue.tonight.alreadyBooked')}</Eyebrow>
              {venue.bookerInitials.length === 0 ? (
                <Text style={[styles.muted, { color: tokens.textSecondary }]}>{owner ? t('venue.tonight.noBookingsYet') : t('venue.tonight.beFirst')}</Text>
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

            <VenueLineup venue={venue} />
            {/* The venue's own card is for customers to follow it; nothing to do on it for the venue. */}
            {owner ? null : <VenuePlaceCard venue={venue} owner={false} />}
            <VenueUpcoming venue={venue} owner={owner} />
          </>
        )}
      </GuestScreen>
      {owner ? (
        <PostMomentBar
          icon="clock"
          label={t('venue.tabs.editProgramme')}
          onPress={() => router.push(`/detalii-schedule/${event.id}`)}
        />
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
