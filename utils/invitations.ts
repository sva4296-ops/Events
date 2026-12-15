import type { AppEvent, Guest } from '@/types/event';
import { canOpenEventPage } from '@/utils/spontaneous';

export interface Invitation {
  event: AppEvent;
  guest: Guest;
}

/**
 * Events this account is a guest of. Owning an event and being a guest of it are
 * mutually exclusive, so owned events are always excluded — nothing may appear
 * under both "Your events" and "My invitations".
 */
export function myInvitations(
  events: readonly AppEvent[],
  isOwner: (event: AppEvent) => boolean,
): Invitation[] {
  const invitations: Invitation[] = [];

  for (const event of events) {
    if (isOwner(event)) continue;

    // RLS already limits a non-organizer's event.guests to just their own
    // row, so [0] is "my" row.
    const guest = event.guests[0];
    // A booking the venue cancelled is gone for the customer.
    if (guest !== undefined && guest.cancelledByVenueAt === null) {
      invitations.push({ event, guest });
    }
  }

  return invitations;
}

/**
 * Only a confirmed guest enters the event (or "maybe", on a spontaneous one).
 * Pending and declined both land on the RSVP screen, which for a declined guest
 * shows no event-access button, only "Change my answer".
 */
export function invitationRoute({ event, guest }: Invitation): `/guest/${string}` | `/invite/${string}` {
  return canOpenEventPage(event.type, guest.status) ? `/guest/${event.id}` : `/invite/${event.id}`;
}
