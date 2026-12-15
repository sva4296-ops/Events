import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

import { showDialog } from '@/components/ActionSheet';
import { ActivityList } from '@/components/ActivityList';
import { DashboardHeroSkeleton } from '@/components/DashboardCards';
import { EmptyState } from '@/components/EmptyState';
import { openEventMenu, type EventMenuAction } from '@/components/EventMenu';
import { LineIcon } from '@/components/EventTypeIcon';
import { TAB_ICONS } from '@/components/guest/TabBarIcon';
import { Header } from '@/components/Header';
import { HomeEmptyState } from '@/components/HomeEmptyState';
import {
  BellButton,
  GradientAddButton,
  homeContent,
  HomeSection,
  HomeShell,
  PastSwitch,
  QuickAction,
  QuickRow,
  TabHeader,
} from '@/components/HomeShell';
import { ListGroup, ListRow } from '@/components/ListGroup';
import { Profile } from '@/components/Profile';
import { Screen } from '@/components/Screen';
import { SpaceHeader } from '@/components/SpaceHeader';
import { VenueBookings } from '@/components/venue/VenueBookings';
import { VenueSubscribers } from '@/components/venue/VenueSubscribers';
import { fetchCapacities } from '@/data/venueRepository';
import { useActivity } from '@/hooks/useActivity';
import { useTheme } from '@/hooks/useTheme';
import { useVenueFollowers } from '@/hooks/useVenue';
import type { Agency, AppEvent } from '@/types/event';
import { bannerGradient } from '@/utils/color';
import { parseIsoDate } from '@/utils/dateInput';
import { daysUntilEvent } from '@/utils/format';
import { spacing } from '@/utils/theme';
import { themeRadius, typeface } from '@/utils/themeTokens';
import { bookingsOf, newThisWeek, peopleIn, showUpRate, wasInvited, weekBookings } from '@/utils/venueStats';
import { entryText } from '@/utils/venueEntry';

type VenueTab = 'home' | 'nights' | 'bookings' | 'clients' | 'more';

/** The night on now: today's, or until 6 in the morning the one that started yesterday. */
function findTonight(events: readonly AppEvent[]): AppEvent | undefined {
  const on = (days: number) => events.find((event) => daysUntilEvent(event.date) === days);
  return (new Date().getHours() < 6 ? on(-1) : undefined) ?? on(0);
}

/**
 * Home in the venue space: the venue's own bottom bar (Home, Nights, Bookings,
 * Customers, More) over app/index.tsx's events. The tabs are local state, not
 * routes; /venue-bookings and /venue-subscribers stay as screens for links.
 */
const REFRESH_COOLDOWN_MS = 10_000;

export function VenueHome({
  agency,
  today,
  hydrated,
  events,
  upcoming,
  finished,
  onCreate,
  onOpen,
  menuFor,
}: {
  agency: Agency;
  /** Today's date, in the banner when no night is coming. */
  today: string;
  hydrated: boolean;
  /** Every night, soonest first; `upcoming` and `finished` split it. */
  events: readonly AppEvent[];
  upcoming: readonly AppEvent[];
  finished: readonly AppEvent[];
  onCreate: () => void;
  onOpen: (event: AppEvent) => void;
  /** Edit / Close / Delete, on a long press. */
  menuFor: (event: AppEvent) => EventMenuAction[];
}) {
  const { t, i18n } = useTranslation();
  const { followers, loading: followersLoading } = useVenueFollowers(agency.id);
  const [tab, setTab] = useState<VenueTab>('home');
  const [pickedNight, setPickedNight] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  const { tokens } = useTheme();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const lastRefresh = useRef(0);
  // Pull down on Home: nights (with their bookings), seat counts and customers again,
  // at most once every REFRESH_COOLDOWN_MS so repeated pulls don't hammer the server.
  const refresh = () => {
    if (Date.now() - lastRefresh.current < REFRESH_COOLDOWN_MS) return;
    lastRefresh.current = Date.now();
    setRefreshing(true);
    Promise.all(
      [['events'], ['venueCapacities'], ['venueFollowers']].map((queryKey) => queryClient.refetchQueries({ queryKey })),
    ).finally(() => setRefreshing(false));
  };

  const ids = events.map((event) => event.id).sort();
  const { data: capacities } = useQuery({
    queryKey: ['venueCapacities', ids],
    queryFn: () => fetchCapacities(ids),
    enabled: ids.length > 0,
    staleTime: 60_000,
  });

  const tonight = findTonight(events);
  const waiting = tonight === undefined ? 0 : bookingsOf(tonight).filter((guest) => guest.checkedInAt === null).length;
  const next = upcoming[0];
  const night = events.find((event) => event.id === pickedNight) ?? tonight ?? next;
  const week = weekBookings(events);
  const newFollowers = newThisWeek(followers);
  const showUp = showUpRate(finished);
  const { items: activity, hasNews } = useActivity();
  const nextDate = next === undefined ? null : parseIsoDate(next.date);

  const openBookings = (id: string) => {
    setPickedNight(id);
    setTab('bookings');
  };
  // Invitation and Booking need a night: without one, offer to create it.
  const forNextNight = (open: (id: string) => void) => {
    if (next !== undefined) return open(next.id);
    if (!hydrated) return;
    showDialog({
      title: t('spaces.noNextTitle'),
      message: t('spaces.noNextMessage'),
      buttons: [
        { label: t('common.cancel'), style: 'cancel' },
        { label: t('spaces.quickNew'), onPress: onCreate },
      ],
    });
  };
  const nightCard = (event: AppEvent, past = false) => (
    <NightCard
      key={event.id}
      event={event}
      past={past}
      capacity={capacities?.[event.id] ?? 0}
      notInvited={!past && followers.length > 0 && !wasInvited(event.guests)}
      onPress={() => onOpen(event)}
      onLongPress={() => openEventMenu(event.name, menuFor(event))}
    />
  );
  const firstNight = (
    <HomeEmptyState
      icon="calendar"
      headline={t('spaces.venueEmptyHeadline')}
      message={t('spaces.venueEmptyMessage')}
      ctaLabel={t('spaces.quickNew')}
      onPressCta={onCreate}
    />
  );

  const homeTab = (
    <View style={styles.flex}>
      <SpaceHeader
        overline={
          nextDate === null
            ? today
            : t('spaces.nextNight', {
                day: nextDate.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' }),
              })
        }
        title={agency.companyName}
        right={<BellButton hasNews={hasNews} />}
      />
      <Screen
        topSafeArea={false}
        bottomSafeArea={false}
        contentStyle={homeContent.home}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={tokens.textSecondary} />}
      >
        {tonight !== undefined ? <TonightCard event={tonight} onPress={() => openBookings(tonight.id)} /> : null}

        <QuickRow>
          <QuickAction icon="plus" label={t('spaces.quickNew')} onPress={onCreate} />
          <QuickAction icon="send" label={t('spaces.quickInvite')} onPress={() => forNextNight((id) => router.push(`/venue-send/${id}`))} />
          <QuickAction icon="phone" label={t('spaces.quickBooking')} onPress={() => forNextNight((id) => router.push(`/venue-add/${id}`))} />
          <QuickAction icon="qr" label={t('spaces.quickQr')} onPress={() => router.push('/venue-qr')} />
        </QuickRow>

        {!hydrated ? <DashboardHeroSkeleton /> : null}
        {hydrated && events.length === 0 ? firstNight : null}

        {events.length > 0 ? (
          <View style={styles.row}>
            <Kpi
              label={t('spaces.weekBookings')}
              value={`${week.count}`}
              note={week.change === null ? undefined : `${week.change > 0 ? '+' : ''}${week.change}%`}
              good={week.change !== null && week.change >= 0}
              onPress={() => setTab('bookings')}
            />
            <Kpi
              label={t('spaces.subscribers')}
              value={followersLoading ? '—' : `${followers.length}`}
              note={newFollowers > 0 ? t('spaces.newInWeek', { count: newFollowers }) : undefined}
              good
              onPress={() => setTab('clients')}
            />
          </View>
        ) : null}
        {events.length > 0 && (next !== undefined || showUp !== null) ? (
          <View style={styles.row}>
            {next !== undefined ? (
              <Kpi
                label={t('spaces.bookedNext')}
                value={
                  (capacities?.[next.id] ?? 0) > 0
                    ? `${peopleIn(bookingsOf(next))}/${capacities?.[next.id]}`
                    : `${peopleIn(bookingsOf(next))}`
                }
                onPress={() => openBookings(next.id)}
              />
            ) : null}
            {showUp !== null ? <Kpi label={t('spaces.showUp')} value={`${showUp}%`} /> : null}
          </View>
        ) : null}

        {upcoming.some((event) => event.id !== tonight?.id) ? (
          <HomeSection
            title={t('spaces.nextNights')}
            onSeeAll={() => {
              setShowPast(false);
              setTab('nights');
            }}
          >
            {upcoming.filter((event) => event.id !== tonight?.id).slice(0, 3).map((event) => nightCard(event))}
          </HomeSection>
        ) : null}

        {activity.length > 0 ? (
          <HomeSection title={t('home.activity.title')} onSeeAll={() => router.push('/activity')}>
            <ActivityList items={activity.slice(0, 6)} />
          </HomeSection>
        ) : null}
      </Screen>
    </View>
  );

  const nights = showPast ? [...finished].reverse() : upcoming;
  const nightsTab = (
    <Screen bottomSafeArea={false} contentStyle={homeContent.tab}>
      <TabHeader
        overline={hydrated ? t('spaces.nightsPlanned', { total: upcoming.length }) : undefined}
        title={t('spaces.tabs.nights')}
        right={<GradientAddButton label={t('spaces.quickNew')} onPress={onCreate} />}
      />
      <PastSwitch past={showPast} onChange={setShowPast} />
      {nights.length > 0 ? nights.map((event) => nightCard(event, showPast)) : null}
      {hydrated && nights.length === 0 ? showPast ? <EmptyState message={t('spaces.nightsPastEmpty')} /> : firstNight : null}
    </Screen>
  );

  const moreTab = (
    <Profile
      tab
      venueGroup={
        <ListGroup title={agency.companyName}>
          {next !== undefined ? (
            <ListRow icon="send" label={t('venue.send.title')} onPress={() => router.push(`/venue-send/${next.id}`)} />
          ) : null}
          <ListRow icon="grid" label={t('spaces.quickQr')} onPress={() => router.push('/venue-qr')} />
          <ListRow icon="briefcase" label={t('spaces.companyDetails')} onPress={() => router.push('/agency-signup')} />
        </ListGroup>
      }
    />
  );

  const bookingsTab =
    night === undefined ? (
      <Screen bottomSafeArea={false} contentStyle={homeContent.tab}>
        <Header title={t('venue.bookings.title')} />
        {hydrated ? firstNight : <DashboardHeroSkeleton />}
      </Screen>
    ) : (
      <VenueBookings key={night.id} id={night.id} onPickNight={setPickedNight} />
    );

  return (
    <HomeShell
      tabs={[
        { key: 'home', icon: 'home', label: t('spaces.tabs.home') },
        { key: 'nights', icon: 'nights', label: t('spaces.tabs.nights') },
        {
          key: 'bookings',
          icon: 'book',
          label: t('spaces.tabs.bookings'),
          badge: waiting,
          badgeLabel: t('spaces.waitingA11y', { count: waiting }),
        },
        { key: 'clients', icon: 'guests', label: t('spaces.tabs.clients') },
        { key: 'more', icon: 'more', label: t('spaces.tabs.more') },
      ]}
      tab={tab}
      onTab={(key) => {
        // Back to tonight's list (or the next night's) from the bar.
        if (key === 'bookings' && tab !== 'bookings') setPickedNight(null);
        setTab(key);
      }}
    >
      {tab === 'home' ? homeTab : null}
      {tab === 'nights' ? nightsTab : null}
      {tab === 'bookings' ? bookingsTab : null}
      {tab === 'clients' ? <VenueSubscribers tab /> : null}
      {tab === 'more' ? moreTab : null}
    </HomeShell>
  );
}

/** Who arrived tonight; opens the door list. */
function TonightCard({ event, onPress }: { event: AppEvent; onPress: () => void }) {
  const { t } = useTranslation();
  const { tokens } = useTheme();
  const bookings = bookingsOf(event);
  const arrived = peopleIn(bookings.filter((guest) => guest.checkedInAt !== null));
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.9} accessibilityRole="button">
      <LinearGradient colors={bannerGradient(tokens, 'business')} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.tonight}>
        <View style={styles.tonightHead}>
          <View style={styles.tonightIcon}>
            <LineIcon shapes={TAB_ICONS.tonight} size={22} color="#FFFFFF" />
          </View>
          <View style={styles.flex}>
            <Text style={styles.tonightSmall}>{[t('spaces.tonight'), event.startTime].filter(Boolean).join(' · ')}</Text>
            <Text style={[styles.tonightName, { fontFamily: tokens.displayFont }]} numberOfLines={2}>
              {event.name}
            </Text>
          </View>
        </View>
        <View style={styles.tonightFoot}>
          <Text style={styles.tonightSmall}>
            <Text style={[styles.tonightCount, { fontFamily: tokens.displayFont }]}>
              {arrived}/{peopleIn(bookings)}
            </Text>{' '}
            {t('spaces.arrived')}
          </Text>
          <View style={styles.tonightPill}>
            <Text style={[styles.tonightPillText, { color: bannerGradient(tokens, 'business')[1] }]}>{t('spaces.checkIn')}</Text>
            <Feather name="chevron-right" size={15} color={bannerGradient(tokens, 'business')[1]} />
          </View>
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
}

function Kpi({
  label,
  value,
  note,
  good = false,
  onPress,
}: {
  label: string;
  value: string;
  note?: string;
  /** Draws `note` in green. */
  good?: boolean;
  onPress?: () => void;
}) {
  const { tokens } = useTheme();
  return (
    <TouchableOpacity
      disabled={onPress === undefined}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole={onPress === undefined ? undefined : 'button'}
      accessibilityLabel={[label, value, note].filter(Boolean).join(', ')}
      style={[styles.kpi, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
    >
      <Text style={[styles.kpiLabel, { color: tokens.textSecondary }]}>{label}</Text>
      <View>
        <Text style={[styles.kpiValue, { color: tokens.textPrimary, fontFamily: tokens.displayFont }]}>{value}</Text>
        {note !== undefined ? (
          <Text style={[styles.kpiNote, { color: good ? tokens.statusConfirmed : tokens.textSecondary }]}>{note}</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

/** One night: date tile, time and price, how full it is (or who came, once over). */
function NightCard({
  event,
  past,
  capacity,
  notInvited,
  onPress,
  onLongPress,
}: {
  event: AppEvent;
  past: boolean;
  /** 0 = unknown yet, or no zones. */
  capacity: number;
  notInvited: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { tokens } = useTheme();
  const date = parseIsoDate(event.date);
  const bookings = bookingsOf(event);
  const booked = peopleIn(bookings);
  const came = peopleIn(bookings.filter((guest) => guest.checkedInAt !== null));
  return (
    <TouchableOpacity
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      activeOpacity={0.85}
      accessibilityRole="button"
      style={[styles.night, { backgroundColor: tokens.surface, borderColor: tokens.border }]}
    >
      <View style={[styles.date, { backgroundColor: past ? tokens.surface2 : tokens.accentTint }]}>
        {date === null ? (
          <Feather name="calendar" size={20} color={tokens.accentText} />
        ) : (
          <>
            <Text
              style={[styles.dateDay, { color: past ? tokens.textSecondary : tokens.accentText, fontFamily: tokens.displayFont }]}
            >
              {date.getDate()}
            </Text>
            <Text style={[styles.dateMonth, { color: past ? tokens.textSecondary : tokens.accentText }]}>
              {date.toLocaleDateString(i18n.language, { month: 'short' }).replace('.', '').toUpperCase()}
            </Text>
          </>
        )}
      </View>
      <View style={styles.nightBody}>
        <Text style={[styles.nightName, { color: tokens.textPrimary }]} numberOfLines={1}>
          {event.name}
        </Text>
        <Text style={[styles.small, { color: tokens.textSecondary }]} numberOfLines={1}>
          {[
            date?.toLocaleDateString(i18n.language, { weekday: 'long' }) ?? t('home.dashboard.noDate'),
            event.startTime,
            entryText(event.entryType, event.priceInfo),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {past || capacity === 0 ? null : (
          <View style={[styles.track, { backgroundColor: tokens.surface2 }]}>
            <LinearGradient
              colors={bannerGradient(tokens, 'business')}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[styles.fill, { width: `${Math.min(100, Math.round((booked / capacity) * 100))}%` }]}
            />
          </View>
        )}
        <Text style={[styles.small, { color: tokens.textSecondary }]}>
          {past && came > 0
            ? t('spaces.cameOf', { came, booked })
            : past || capacity === 0
              ? t('spaces.bookedPeople', { count: booked })
              : t('spaces.spotsOf', { booked, capacity })}
          {notInvited ? (
            <Text style={[styles.notInvited, { color: tokens.accentText }]}> · {t('spaces.notInvited')}</Text>
          ) : null}
        </Text>
      </View>
      <Feather name="chevron-right" size={18} color={tokens.textSecondary} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  small: {
    fontFamily: typeface.body,
    fontSize: 13,
    lineHeight: 18,
  },
  tonight: {
    borderRadius: 24,
    padding: 18,
    gap: 14,
  },
  tonightHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tonightIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  tonightSmall: {
    color: 'rgba(255,255,255,0.9)',
    fontFamily: typeface.body,
    fontSize: 13,
  },
  tonightName: {
    color: '#FFFFFF',
    fontSize: 21,
    lineHeight: 28,
  },
  tonightFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  tonightCount: {
    color: '#FFFFFF',
    fontSize: 30,
  },
  tonightPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 36,
    paddingLeft: 14,
    paddingRight: 10,
    borderRadius: themeRadius.pill,
    backgroundColor: '#FFFFFF',
  },
  tonightPillText: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 14,
  },
  kpi: {
    flex: 1,
    minHeight: 104,
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
    gap: 8,
    justifyContent: 'space-between',
  },
  kpiLabel: {
    fontFamily: typeface.body,
    fontSize: 13,
    lineHeight: 17,
  },
  kpiValue: {
    fontSize: 26,
    lineHeight: 33,
  },
  kpiNote: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 12.5,
  },
  night: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 20,
    padding: 12,
  },
  date: {
    width: 50,
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateDay: {
    fontSize: 20,
    lineHeight: 25,
  },
  dateMonth: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 11,
  },
  nightBody: {
    flex: 1,
    gap: 3,
  },
  nightName: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 16,
  },
  track: {
    height: 6,
    marginVertical: 3,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: 3,
  },
  notInvited: {
    fontFamily: typeface.bodySemiBold,
  },
});
