import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState } from 'react-native';

import type { EventRole } from '@/components/DashboardCards';
import type { EventMenuAction } from '@/components/EventMenu';
import { PersonalHome } from '@/components/PersonalHome';
import { VenueHome } from '@/components/venue/VenueHome';
import { useEventDraft } from '@/hooks/useEventDraft';
import { useEvents } from '@/hooks/useEvents';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useSpace } from '@/hooks/useSpace';
import { useUnreadChats } from '@/hooks/useUnreadChats';
import { useUserProfile } from '@/hooks/useUserProfile';
import { confirmCloseEvent, confirmDelete } from '@/utils/confirm';
import { compareEventsByDate } from '@/utils/eventOrder';
import { daysUntilEvent, hasEndDate, isEventFinished } from '@/utils/format';
import i18n from '@/utils/i18n';
import { myInvitations } from '@/utils/invitations';
import { reportSupabaseError } from '@/utils/reportError';
import { spaceOfEvent } from '@/utils/spaces';
import { isNightOver } from '@/utils/venueStats';

function todayLabel(): string {
  const label = new Date().toLocaleDateString(i18n.language, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return label.charAt(0).toUpperCase() + label.slice(1);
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
  const { events, hydrated: eventsHydrated, isOwner, isPrimaryOwner, isRestaurant, deleteEvent, updateEvent } = useEvents();
  const { resetDraft, updateDraft } = useEventDraft();
  const { space, agency, hydrated: spaceHydrated } = useSpace();
  const hydrated = eventsHydrated && spaceHydrated;
  const { firstName } = useUserProfile();

  // The restaurant's events sit here too (labelled), never under invitations:
  // RLS shows it the whole guest list, so guests[0] wouldn't be "its" row.
  const managesEvent = (event: (typeof events)[number]) => isOwner(event) || isRestaurant(event);
  const ownedEvents = events
    .filter((event) => managesEvent(event) && spaceOfEvent(event, agency) === space)
    .sort(compareEventsByDate);
  // "Up next" is only what's still ahead; finished events get their own section.
  const isFinished = (event: (typeof events)[number]) =>
    space === 'venue'
      ? isNightOver(daysUntilEvent(event.endDate ?? event.date), event.closedAt !== null)
      : isEventFinished(event);
  const upcomingEvents = ownedEvents.filter((event) => !isFinished(event));
  const finishedEvents = ownedEvents.filter(isFinished);
  const invitations = myInvitations(events, managesEvent).sort((a, b) => compareEventsByDate(a.event, b.event));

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

  const greeting =
    firstName !== null && firstName.trim().length > 0 ? t('home.greeting', { name: firstName.trim() }) : t('home.greetingNoName');
  if (space === 'venue' && agency !== null) {
    return (
      <VenueHome
        agency={agency}
        today={todayLabel()}
        hydrated={hydrated}
        events={ownedEvents}
        upcoming={upcomingEvents}
        finished={finishedEvents}
        onCreate={startCreating}
        onOpen={openEvent}
        menuFor={menuFor}
      />
    );
  }

  return (
    <PersonalHome
      key={space}
      space={space === 'planner' ? 'planner' : 'personal'}
      overline={todayLabel()}
      title={space === 'planner' && agency !== null ? agency.companyName : greeting}
      hydrated={hydrated}
      upcoming={upcomingEvents}
      finished={finishedEvents}
      // Invitations are yours, not the company's: Personal only.
      invitations={space === 'personal' ? invitations : []}
      unreadFor={unreadFor}
      onCreate={startCreating}
      onOpen={openEvent}
      menuFor={menuFor}
      roleFor={roleFor}
    />
  );
}
