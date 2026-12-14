import { Image } from 'expo-image';
import Feather from '@expo/vector-icons/Feather';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { type EventMenuAction } from '@/components/EventMenu';
import { DashboardHero, DashboardHeroSkeleton, DashboardRow, type EventRole } from '@/components/DashboardCards';
import { GeneratedAvatar } from '@/components/GeneratedAvatar';
import { HomeEmptyState } from '@/components/HomeEmptyState';
import { MonthGroups } from '@/components/MonthGroups';
import {
  InvitationGroup,
  InvitationListItem,
  InvitationListItemSkeleton,
} from '@/components/InvitationListItem';
import { Screen } from '@/components/Screen';
import { SpaceHeader } from '@/components/SpaceHeader';
import { PlannerSummary, VenueSummary } from '@/components/SpaceSummary';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useAuth } from '@/hooks/useAuth';
import { useEventDraft } from '@/hooks/useEventDraft';
import { useEvents } from '@/hooks/useEvents';
import { useSpace } from '@/hooks/useSpace';
import { useUnreadChats } from '@/hooks/useUnreadChats';
import { useTheme } from '@/hooks/useTheme';
import { useUserProfile } from '@/hooks/useUserProfile';
import i18n from '@/utils/i18n';
import { compareEventsByDate } from '@/utils/eventOrder';
import { parseIsoDate } from '@/utils/dateInput';
import { confirmCloseEvent, confirmDelete } from '@/utils/confirm';
import { hasEndDate, isEventFinished } from '@/utils/format';
import { reportSupabaseError } from '@/utils/reportError';
import { myInvitations } from '@/utils/invitations';
import { staggerIn } from '@/utils/motion';
import { spaceOfEvent } from '@/utils/spaces';
import { canOpenEventPage } from '@/utils/spontaneous';
import { spacing } from '@/utils/theme';
import { themeRadius, typeface, typography } from '@/utils/themeTokens';

type HomeTab = 'mine' | 'invited' | 'all';

function todayLabel(): string {
  const label = new Date().toLocaleDateString(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function initials(firstName: string | null, lastName: string | null): string {
  const letters = `${firstName?.trim().charAt(0) ?? ''}${lastName?.trim().charAt(0) ?? ''}`;
  return letters.toUpperCase();
}

const UNREAD_REFRESH_MS = 2 * 60_000;

export default function DashboardScreen() {
  usePushNotifications();
  const { unreadFor, refetch: refetchUnread } = useUnreadChats();
  // The "new messages" pills aren't live: refreshed on the way back to Home, when
  // the app returns to the foreground, every so often while Home is showing, and
  // when a push arrives (usePushNotifications). Only an open chat uses Realtime.
  useFocusEffect(
    useCallback(() => {
      refetchUnread();
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') refetchUnread();
      }, UNREAD_REFRESH_MS);
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refetchUnread();
      });
      return () => {
        clearInterval(timer);
        subscription.remove();
      };
    }, [refetchUnread]),
  );
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { events, hydrated: eventsHydrated, isOwner, isPrimaryOwner, isRestaurant, deleteEvent, updateEvent } = useEvents();
  const { resetDraft, updateDraft } = useEventDraft();
  const { space, agency, hydrated: spaceHydrated } = useSpace();
  const hydrated = eventsHydrated && spaceHydrated;
  const { tokens } = useTheme();
  const { firstName, lastName, avatarUrl, avatarCacheKey } = useUserProfile();
  const { user } = useAuth();

  // The restaurant's events sit here too (labelled), never under invitations:
  // RLS shows it the whole guest list, so guests[0] wouldn't be "its" row.
  const managesEvent = (event: (typeof events)[number]) => isOwner(event) || isRestaurant(event);
  const ownedEvents = events
    .filter((event) => managesEvent(event) && spaceOfEvent(event, agency) === space)
    .sort(compareEventsByDate);
  // "Up next" is only what's still ahead; finished events get their own section.
  const isFinished = (event: (typeof events)[number]) => isEventFinished(event);
  const upcomingEvents = ownedEvents.filter((event) => !isFinished(event));
  const finishedEvents = ownedEvents.filter(isFinished);
  const nextEvent = upcomingEvents[0];
  const nextDate = nextEvent === undefined || nextEvent.date.trim().length === 0 ? null : parseIsoDate(nextEvent.date);
  const nextDay = nextDate?.toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' }) ?? null;
  const invitations = myInvitations(events, managesEvent).sort((a, b) => compareEventsByDate(a.event, b.event));
  const avatarInitials = initials(firstName, lastName);

  // Null = not picked yet: open on "mine", or on "invited" when you only
  // have invitations. Agency accounts get the same tabs: they can be invited too.
  const [pickedTab, setPickedTab] = useState<HomeTab | null>(null);
  // Invitations are yours, not the company's: Personal only.
  const tab: HomeTab = space !== 'personal' ? 'mine' : pickedTab ?? (ownedEvents.length === 0 && invitations.length > 0 ? 'invited' : 'mine');
  const showMine = tab !== 'invited';
  const showInvited = tab !== 'mine';
  const tabs: { key: HomeTab; label: string; count: number | null }[] = [
    { key: 'mine', label: t('home.yourEvents'), count: hydrated ? ownedEvents.length : null },
    { key: 'invited', label: t('home.tabInvited'), count: hydrated ? invitations.length : null },
    { key: 'all', label: t('home.tabAll'), count: null },
  ];

  // Edit (until it's over) and, for its creator, Delete after a confirmation:
  // a bottom sheet on a long press of the card.
  const menuFor = (event: (typeof events)[number]): EventMenuAction[] => {
    if (isRestaurant(event)) return [];
    const actions: EventMenuAction[] = [];
    if (isOwner(event) && !isEventFinished(event)) {
      actions.push({
        id: 'edit',
        title: t('common.edit'),
        onPress: () => router.push(`/edit-event/${event.id}`),
      });
    }
    if (isOwner(event) && hasEndDate(event.type) && !isEventFinished(event)) {
      actions.push({
        id: 'close',
        title: t('endDate.closeButton'),
        onPress: () =>
          confirmCloseEvent(event.name, () => {
            updateEvent(event.id, { closedAt: new Date().toISOString() }).catch(reportSupabaseError);
          }),
      });
    }
    if (isPrimaryOwner(event)) {
      actions.push({
        id: 'delete',
        title: t('common.delete'),
        destructive: true,
        onPress: () =>
          confirmDelete(
            t('editEventForm.deleteTitle'),
            t('editEventForm.deleteBody', { name: event.name }),
            () => deleteEvent(event.id).catch(reportSupabaseError),
          ),
      });
    }
    return actions;
  };

  // Organizator only on your own events (events.organizer_id); same badges as the website.
  const roleFor = (event: (typeof events)[number]): EventRole | null =>
    isPrimaryOwner(event)
      ? { kind: 'owner', label: t('event.dashboardSubtitle') }
      : isRestaurant(event)
        ? { kind: 'member', label: t('coOrganizers.relation.restaurant') }
        : isOwner(event)
          ? { kind: 'member', label: t('home.coOrganizer') }
          : null;

  // The restaurant only has the Detalii tab; everyone else lands on Acasă.
  const openEvent = (event: (typeof events)[number]) =>
    router.push(isRestaurant(event) ? `/guest/${event.id}/detalii` : `/guest/${event.id}`);

  const startCreating = () => {
    resetDraft();
    if (space === 'venue') {
      updateDraft({ type: 'venue' });
      router.push('/create/invite');
      return;
    }
    router.push('/create/type');
  };

  return (
    <View style={styles.root}>
      <SpaceHeader
        overline={
          space === 'venue' && nextDay !== null
            ? t('spaces.nextNight', { day: nextDay })
            : todayLabel()
        }
        title={
          space !== 'personal' && agency !== null
            ? agency.companyName
            : firstName !== null && firstName.trim().length > 0
              ? t('home.greeting', { name: firstName.trim() })
              : t('home.greetingNoName')
        }
        avatar={
          <TouchableOpacity
            onPress={() => router.push('/profile')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={t('home.profile')}
          >
            {avatarUrl !== null ? (
              <Image source={{ uri: avatarUrl, cacheKey: avatarCacheKey ?? undefined }} cachePolicy="disk" style={styles.avatar} />
            ) : (
              <GeneratedAvatar seed={user?.id ?? avatarInitials} size={44} />
            )}
          </TouchableOpacity>
        }
      />
      {/* Cards scroll all the way down, behind the floating "create" button
          and the home indicator; the padding keeps the last one reachable. */}
      <Screen
        topSafeArea={false}
        bottomSafeArea={false}
        contentStyle={{ ...styles.content, paddingBottom: styles.content.paddingBottom + insets.bottom }}
      >
        {space !== 'personal' ? null : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabs}
          accessibilityRole="tablist"
        >
          {tabs.map((item) => {
            const active = tab === item.key;
            return (
              <TouchableOpacity
                key={item.key}
                onPress={() => setPickedTab(item.key)}
                activeOpacity={0.8}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.tab,
                  active
                    ? { backgroundColor: tokens.textPrimary }
                    : { backgroundColor: tokens.surface, borderWidth: 1.5, borderColor: tokens.border },
                ]}
              >
                <Text style={[styles.tabText, { color: active ? tokens.surface : tokens.textPrimary }]}>
                  {item.label}
                </Text>
                {item.count !== null ? (
                  <Text style={[styles.tabCount, { color: active ? tokens.surface : tokens.textPrimary }]}>
                    {item.count}
                  </Text>
                ) : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        )}

        {space === 'venue' && agency !== null ? <VenueSummary agencyId={agency.id} nextEvent={nextEvent} /> : null}
        {space === 'planner' ? <PlannerSummary events={upcomingEvents} /> : null}

        {showMine ? (
        <View style={styles.section}>
          {tab === 'all' ? (
            <Text style={[styles.sectionTitle, { color: tokens.textPrimary }]}>{t('home.yourEvents')}</Text>
          ) : null}

          {!hydrated ? (
            <DashboardHeroSkeleton />
          ) : ownedEvents.length === 0 ? (
            <HomeEmptyState
              icon="calendar"
              headline={t(space === 'personal' ? 'home.emptyEventsHeadline' : `spaces.${space}EmptyHeadline`)}
              message={t(space === 'personal' ? 'home.emptyEventsMessage' : `spaces.${space}EmptyMessage`)}
              ctaLabel={t('home.createEvent')}
              onPressCta={startCreating}
            />
          ) : (
            <>
              {/* The soonest event gets the big card; the rest are compact rows. */}
              {nextEvent !== undefined ? (
                <Animated.View entering={staggerIn(0)}>
                  <DashboardHero
                    event={nextEvent}
                    onPress={() => openEvent(nextEvent)}
                    menuActions={menuFor(nextEvent)}
                    onPressInvite={() => router.push(`/event/${nextEvent.id}`)}
                    role={roleFor(nextEvent)}
                  />
                </Animated.View>
              ) : null}
              {upcomingEvents.length > 1 ? (
                <View style={styles.monthSection}>
                  <Text style={[styles.overline, styles.overlinePlain, { color: tokens.textSecondary }]}>
                    {t('home.dashboard.upNext')}
                  </Text>
                  <Animated.View entering={staggerIn(1)}>
                    <MonthGroups
                      key={space}
                      openFirst
                      events={upcomingEvents.slice(1)}
                      renderRow={(event, index) => (
                        <DashboardRow
                          key={event.id}
                          event={event}
                          showDivider={index > 0}
                          onPress={() => openEvent(event)}
                          menuActions={menuFor(event)}
                          role={roleFor(event)}
                          showProgress={space === 'planner'}
                        />
                      )}
                    />
                  </Animated.View>
                </View>
              ) : null}
              {finishedEvents.length > 0 ? (
                <View style={styles.monthSection}>
                  <Text style={[styles.overline, styles.overlinePlain, { color: tokens.textSecondary }]}>
                    {t('home.dashboard.finished')}
                  </Text>
                  <MonthGroups
                    events={finishedEvents}
                    renderRow={(event, index) => (
                      <DashboardRow
                        key={event.id}
                        event={event}
                        showDivider={index > 0}
                        onPress={() => openEvent(event)}
                        menuActions={menuFor(event)}
                        role={roleFor(event)}
                      />
                    )}
                  />
                </View>
              ) : null}
            </>
          )}
        </View>
        ) : null}

        {!showInvited ? null : (
          <View style={styles.section}>
            {tab === 'all' ? (
              <Text style={[styles.sectionTitle, { color: tokens.textPrimary }]}>
                {t('home.myInvitations')}
              </Text>
            ) : null}

            {!hydrated ? (
              <InvitationGroup>
                <InvitationListItemSkeleton />
                <InvitationListItemSkeleton showDivider />
              </InvitationGroup>
            ) : invitations.length === 0 ? (
              <HomeEmptyState
                icon="mail"
                headline={t('home.emptyInvitationsHeadline')}
                message={t('home.emptyInvitationsMessage')}
              />
            ) : (
              <InvitationGroup>
                {invitations.map((invitation, index) => (
                  <Animated.View key={invitation.event.id} entering={staggerIn(index)}>
                    <InvitationListItem
                      invitation={invitation}
                      showDivider={index > 0}
                      unreadMessages={invitation.guest.status === 'confirmed' ? unreadFor(invitation.event.id) : 0}
                      onPress={() =>
                        // Only a confirmed guest enters the event (or "maybe", on a
                        // spontaneous one). Pending and declined both land on
                        // the RSVP screen, which for a declined guest shows no
                        // event-access button, only "Change my answer".
                        router.push(
                          canOpenEventPage(invitation.event.type, invitation.guest.status)
                            ? `/guest/${invitation.event.id}`
                            : `/invite/${invitation.event.id}`,
                        )
                      }
                    />
                  </Animated.View>
                ))}
              </InvitationGroup>
            )}
          </View>
        )}
      </Screen>

      <TouchableOpacity
        onPress={startCreating}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={t('home.createEvent')}
        style={[styles.fab, { backgroundColor: tokens.accentFill, bottom: Math.max(insets.bottom, spacing.md) + 8 }]}
      >
        <Feather name="plus" size={26} color={tokens.onAccent} />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    gap: spacing.xl,
    paddingTop: spacing.lg,
    paddingHorizontal: 20,
    // Clears the floating "create" button.
    paddingBottom: 110,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: themeRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontFamily: typeface.bodyBold,
    fontSize: 15,
  },
  section: {
    gap: spacing.md,
  },
  tabs: {
    gap: 8,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: themeRadius.pill,
    paddingVertical: 4,
  },
  tabText: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 14,
    flexShrink: 1,
  },
  tabCount: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 14,
    opacity: 0.7,
    flexShrink: 1,
  },
  sectionTitle: {
    ...typography.subtitle,
    fontSize: 18,
  },
  // Above the month dropdowns: they're cards, so no rule under the title.
  monthSection: {
    gap: spacing.sm,
  },
  overlinePlain: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  overline: {
    fontFamily: typeface.bodySemiBold,
    fontSize: 12,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  fab: {
    position: 'absolute',
    right: 20,
    width: 58,
    height: 58,
    borderRadius: themeRadius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
});
