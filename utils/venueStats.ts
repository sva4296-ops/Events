import type { AppEvent, Guest } from '@/types/event';
import type { VenueFollower } from '@/types/venue';
import type { ActivityItem } from '@/utils/homeActivity';

type Night = Pick<AppEvent, 'id' | 'name' | 'guests'>;

/** A booking is a confirmed guest row with a party size (the rest are invitations). */
export function bookingsOf(event: Pick<AppEvent, 'guests'>): Guest[] {
  return event.guests.filter((guest) => guest.status === 'confirmed' && guest.partySize !== null);
}

/** Came in without a booking: add_venue_booking() stamps both times with the same now(). */
export function isWalkIn(guest: Pick<Guest, 'respondedAt' | 'checkedInAt'>): boolean {
  return guest.checkedInAt !== null && guest.checkedInAt === guest.respondedAt;
}

/** `days` = daysUntilEvent. A night runs past midnight, so the door stays open the day after too. */
export function isDoorOpen(days: number | null, finished: boolean): boolean {
  return days !== null && days <= 0 && (days >= -1 || !finished);
}

/**
 * Whether a night moves to Past. `days` = daysUntilEvent of its last day. Unlike
 * isEventFinished, a night with no end date is over too, at 6 the next morning;
 * its page stays open until the organizer closes it.
 */
export function isNightOver(days: number | null, closed: boolean, hour = new Date().getHours()): boolean {
  return closed || (days !== null && (days < -1 || (days === -1 && hour >= 6)));
}

const WEEK = 7 * 86_400_000;

/** People in the given bookings. */
export function peopleIn(guests: readonly Pick<Guest, 'partySize'>[]): number {
  return guests.reduce((sum, guest) => sum + (guest.partySize ?? 0), 0);
}

/** Bookings made in the last 7 days, over all nights, and the change from the 7 before (null = nothing then). */
export function weekBookings(events: readonly Night[], now = Date.now()): { count: number; change: number | null } {
  const made = events
    .flatMap(bookingsOf)
    .filter((guest) => !isWalkIn(guest) && guest.respondedAt !== null)
    .map((guest) => now - Date.parse(guest.respondedAt as string));
  const count = made.filter((age) => age <= WEEK).length;
  const before = made.filter((age) => age > WEEK && age <= 2 * WEEK).length;
  return { count, change: before === 0 ? null : Math.round(((count - before) / before) * 100) };
}

export function newThisWeek(followers: readonly Pick<VenueFollower, 'createdAt'>[], now = Date.now()): number {
  return followers.filter((follower) => now - Date.parse(follower.createdAt) <= WEEK).length;
}

/**
 * Whether the night was sent to anyone: an invitation's row exists before its
 * answer. A customer who changes or cancels a direct booking looks the same,
 * so this can hide the "not sent" hint but never shows it wrongly.
 */
export function wasInvited(guests: readonly Pick<Guest, 'respondedAt' | 'invitedAt'>[]): boolean {
  return guests.some((guest) => guest.respondedAt !== guest.invitedAt);
}

/** Percent of booked people who came, over finished nights that used check-in; null = nothing to go by. */
export function showUpRate(finished: readonly Night[]): number | null {
  let booked = 0;
  let came = 0;
  for (const event of finished) {
    const bookings = bookingsOf(event).filter((guest) => !isWalkIn(guest));
    const arrived = bookings.filter((guest) => guest.checkedInAt !== null);
    if (arrived.length === 0) continue;
    booked += peopleIn(bookings);
    came += peopleIn(arrived);
  }
  return booked === 0 ? null : Math.round((came / booked) * 100);
}

/** Latest bookings, cancellations and new subscribers, newest first. */
export function venueActivity(events: readonly Night[], followers: readonly VenueFollower[], limit: number): ActivityItem[] {
  const items: ActivityItem[] = followers.map((follower) => ({
    key: `f-${follower.userId}`,
    kind: 'subscribed',
    name: follower.name,
    eventId: null,
    eventName: null,
    at: follower.createdAt,
  }));
  for (const event of events) {
    for (const guest of event.guests) {
      // Declined without a party size = said no to the invitation, never had a booking.
      if (guest.respondedAt === null || guest.partySize === null || isWalkIn(guest)) continue;
      if (guest.status !== 'confirmed' && guest.status !== 'declined') continue;
      items.push({
        key: `g-${guest.id}`,
        kind: guest.status === 'confirmed' ? 'booked' : 'cancelled',
        name: guest.name,
        eventId: event.id,
        eventName: event.name,
        at: guest.respondedAt,
      });
    }
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}
