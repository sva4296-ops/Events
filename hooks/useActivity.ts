import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import { useCallback } from 'react';

import { useAuth } from '@/hooks/useAuth';
import { useEvents } from '@/hooks/useEvents';
import { useSpace } from '@/hooks/useSpace';
import { useVenueFollowers } from '@/hooks/useVenue';
import { guestActivity, type ActivityItem } from '@/utils/homeActivity';
import { invitationRoute, myInvitations } from '@/utils/invitations';
import { spaceOfEvent } from '@/utils/spaces';
import { venueActivity } from '@/utils/venueStats';

const LIMIT = 50;

export type ActivityRow = ActivityItem & { href: Href };

/**
 * The bell's list for the space Home is showing, built from data the app already
 * has (no notifications table). `hasNews` = something newer than what this phone
 * last showed on /activity.
 */
export function useActivity() {
  const { user } = useAuth();
  const { events, isOwner, isRestaurant } = useEvents();
  const { space, agency } = useSpace();
  const { followers } = useVenueFollowers(space === 'venue' ? (agency?.id ?? null) : null);
  const queryClient = useQueryClient();
  const storageKey = `povesteanoastra:activity-seen:${space}:${user?.id ?? ''}`;
  const { data: seen } = useQuery({
    queryKey: ['activitySeen', storageKey],
    queryFn: () => AsyncStorage.getItem(storageKey),
    staleTime: Infinity,
    networkMode: 'always',
  });

  const mine = events.filter((event) => isOwner(event) && spaceOfEvent(event, agency) === space);
  const invitations = space === 'personal' ? myInvitations(events, (event) => isOwner(event) || isRestaurant(event)) : [];
  const hrefOf = (item: ActivityItem): Href => {
    if (item.eventId === null) return '/venue-subscribers';
    if (space === 'venue') return `/venue-bookings/${item.eventId}`;
    const invitation = item.kind === 'invited' ? invitations.find(({ event }) => event.id === item.eventId) : undefined;
    return invitation === undefined ? `/event/${item.eventId}` : invitationRoute(invitation);
  };
  const items: ActivityRow[] = (
    space === 'venue' ? venueActivity(mine, followers, LIMIT) : guestActivity(mine, invitations, LIMIT)
  ).map((item) => ({ ...item, href: hrefOf(item) }));

  const latest = items[0]?.at;
  const markSeen = useCallback(() => {
    if (latest === undefined) return;
    queryClient.setQueryData(['activitySeen', storageKey], latest);
    void AsyncStorage.setItem(storageKey, latest).catch(() => undefined);
  }, [latest, queryClient, storageKey]);

  return {
    items,
    // Undefined until the saved value is read, so the dot doesn't flash.
    hasNews: latest !== undefined && seen !== undefined && (seen === null || Date.parse(latest) > Date.parse(seen)),
    markSeen,
  };
}
