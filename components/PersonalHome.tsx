import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { DashboardHero, DashboardHeroSkeleton, DashboardRow, type EventRole } from '@/components/DashboardCards';
import { EmptyState } from '@/components/EmptyState';
import type { EventMenuAction } from '@/components/EventMenu';
import { Header } from '@/components/Header';
import { HomeEmptyState } from '@/components/HomeEmptyState';
import {
  BellButton,
  homeContent,
  HomeSection,
  HomeShell,
  PastSwitch,
  type HomeTabItem,
} from '@/components/HomeShell';
import { InvitationGroup, InvitationListItem, InvitationListItemSkeleton } from '@/components/InvitationListItem';
import { MonthGroups } from '@/components/MonthGroups';
import { Profile } from '@/components/Profile';
import { Screen } from '@/components/Screen';
import { SpaceHeader } from '@/components/SpaceHeader';
import { PlannerSummary } from '@/components/SpaceSummary';
import { useActivity } from '@/hooks/useActivity';
import type { AppEvent } from '@/types/event';
import { invitationRoute, type Invitation } from '@/utils/invitations';
import { staggerIn } from '@/utils/motion';
import { spacing } from '@/utils/theme';

type PersonalTab = 'home' | 'events' | 'invitations' | 'more';

/**
 * Home in the Personal space and, without invitations (those are yours, not the
 * company's), in a planner's. Same shape as components/venue/VenueHome.tsx.
 */
export function PersonalHome({
  space,
  overline,
  title,
  hydrated,
  upcoming,
  finished,
  invitations,
  unreadFor,
  onCreate,
  onOpen,
  menuFor,
  roleFor,
}: {
  space: 'personal' | 'planner';
  overline: string;
  title: string;
  hydrated: boolean;
  /** Events you manage, soonest first. */
  upcoming: readonly AppEvent[];
  finished: readonly AppEvent[];
  invitations: readonly Invitation[];
  unreadFor: (eventId: string) => number;
  onCreate: () => void;
  onOpen: (event: AppEvent) => void;
  menuFor: (event: AppEvent) => EventMenuAction[];
  roleFor: (event: AppEvent) => EventRole | null;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<PersonalTab>('home');
  const [showPast, setShowPast] = useState(false);
  const { hasNews } = useActivity();

  const next = upcoming[0];
  const pending = invitations.filter(({ guest }) => guest.status === 'pending');
  const noEvents = upcoming.length + finished.length === 0;
  const unreadOf = ({ event, guest }: Invitation) => (guest.status === 'confirmed' ? unreadFor(event.id) : 0);
  // Home shows what needs you; everything when invitations are all you have.
  const homeInvitations = noEvents
    ? invitations
    : invitations.filter((invitation) => invitation.guest.status === 'pending' || unreadOf(invitation) > 0);

  const tabs: HomeTabItem<PersonalTab>[] = [
    { key: 'home', icon: 'home', label: t('spaces.tabs.home') },
    { key: 'events', icon: 'nights', label: t('home.tabs.events') },
    ...(space === 'personal'
      ? [
          {
            key: 'invitations',
            icon: 'mail',
            label: t('home.tabs.invitations'),
            badge: pending.length,
            badgeLabel: `${pending.length} ${t('home.pendingCount')}`,
          } as const,
        ]
      : []),
    { key: 'more', icon: 'more', label: t('spaces.tabs.more') },
  ];

  const row = (event: AppEvent, index: number) => (
    <DashboardRow
      key={event.id}
      event={event}
      showDivider={index > 0}
      onPress={() => onOpen(event)}
      menuActions={menuFor(event)}
      role={roleFor(event)}
      showProgress={space === 'planner' && !showPast}
    />
  );
  const invitationList = (list: readonly Invitation[]) => (
    <InvitationGroup>
      {list.map((invitation, index) => (
        <Animated.View key={invitation.event.id} entering={staggerIn(index)}>
          <InvitationListItem
            invitation={invitation}
            showDivider={index > 0}
            unreadMessages={unreadOf(invitation)}
            onPress={() => router.push(invitationRoute(invitation))}
          />
        </Animated.View>
      ))}
    </InvitationGroup>
  );
  const firstEvent = (
    <HomeEmptyState
      icon="calendar"
      headline={t(space === 'personal' ? 'home.emptyEventsHeadline' : 'spaces.plannerEmptyHeadline')}
      message={t(space === 'personal' ? 'home.emptyEventsMessage' : 'spaces.plannerEmptyMessage')}
      ctaLabel={t('home.createEvent')}
      onPressCta={onCreate}
    />
  );
  const shown = showPast ? [...finished].reverse() : upcoming;

  return (
    <HomeShell tabs={tabs} tab={tab} onTab={setTab} create={{ label: t('home.createEvent'), onPress: onCreate }}>
      {tab === 'home' ? (
        <>
          <SpaceHeader overline={overline} title={title} right={<BellButton hasNews={hasNews} />} />
          <Screen topSafeArea={false} bottomSafeArea={false} contentStyle={homeContent.home}>
            {space === 'planner' && !noEvents ? <PlannerSummary events={upcoming} /> : null}
            {!hydrated ? <DashboardHeroSkeleton /> : null}
            {hydrated && noEvents && invitations.length === 0 ? firstEvent : null}

            {next !== undefined ? (
              <Animated.View entering={staggerIn(0)}>
                <DashboardHero
                  event={next}
                  onPress={() => onOpen(next)}
                  menuActions={menuFor(next)}
                  onPressInvite={() => router.push(`/event/${next.id}`)}
                  role={roleFor(next)}
                />
              </Animated.View>
            ) : null}

            {homeInvitations.length > 0 ? (
              <HomeSection title={t('home.myInvitations')} onSeeAll={() => setTab('invitations')}>
                {invitationList(homeInvitations)}
              </HomeSection>
            ) : null}

            {upcoming.length > 1 ? (
              <HomeSection
                title={t('home.nextEvents')}
                onSeeAll={() => {
                  setShowPast(false);
                  setTab('events');
                }}
              >
                <InvitationGroup>
                  <View style={styles.rows}>{upcoming.slice(1, 4).map(row)}</View>
                </InvitationGroup>
              </HomeSection>
            ) : null}
          </Screen>
        </>
      ) : null}

      {tab === 'events' ? (
        <Screen bottomSafeArea={false} contentStyle={homeContent.tab}>
          <Header title={t('home.tabs.events')} />
          <PastSwitch past={showPast} onChange={setShowPast} />
          {shown.length > 0 ? <MonthGroups key={String(showPast)} openFirst events={shown} renderRow={row} /> : null}
          {!hydrated ? <DashboardHeroSkeleton /> : null}
          {hydrated && shown.length === 0 ? showPast ? <EmptyState message={t('home.noFinished')} /> : firstEvent : null}
        </Screen>
      ) : null}

      {tab === 'invitations' ? (
        <Screen bottomSafeArea={false} contentStyle={homeContent.tab}>
          <Header title={t('home.myInvitations')} />
          {!hydrated ? (
            <InvitationGroup>
              <InvitationListItemSkeleton />
              <InvitationListItemSkeleton showDivider />
            </InvitationGroup>
          ) : invitations.length === 0 ? (
            <HomeEmptyState icon="mail" headline={t('home.emptyInvitationsHeadline')} message={t('home.emptyInvitationsMessage')} />
          ) : (
            invitationList(invitations)
          )}
        </Screen>
      ) : null}

      {tab === 'more' ? <Profile tab /> : null}
    </HomeShell>
  );
}

const styles = StyleSheet.create({
  rows: {
    paddingHorizontal: spacing.lg,
  },
});
