import type { AppEvent, Guest } from '@/types/event';

export interface ActivityItem {
  key: string;
  kind: 'booked' | 'cancelled' | 'subscribed' | 'confirmed' | 'maybe' | 'declined' | 'invited';
  name: string | null;
  /** Null for a venue subscription. */
  eventId: string | null;
  eventName: string | null;
  at: string;
}

/** Answers from guests at `events` (the ones you organize) and invitations you received, newest first. */
export function guestActivity(
  events: readonly Pick<AppEvent, 'id' | 'name' | 'guests' | 'owner_id' | 'coOrganizers'>[],
  invitations: readonly { event: Pick<AppEvent, 'id' | 'name'>; guest: Pick<Guest, 'id' | 'invitedAt'> }[],
  limit: number,
): ActivityItem[] {
  const items: ActivityItem[] = invitations.map(({ event, guest }) => ({
    key: `i-${guest.id}`,
    kind: 'invited',
    name: null,
    eventId: event.id,
    eventName: event.name,
    at: guest.invitedAt,
  }));
  for (const event of events) {
    // Organizers are on the guest list too, confirmed automatically.
    const organizers = new Set([event.owner_id, ...event.coOrganizers.map((member) => member.userId)]);
    for (const guest of event.guests) {
      if (guest.respondedAt === null || guest.status === 'pending') continue;
      if (guest.userId !== null && organizers.has(guest.userId)) continue;
      items.push({ key: `g-${guest.id}`, kind: guest.status, name: guest.name, eventId: event.id, eventName: event.name, at: guest.respondedAt });
    }
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}
