import { GuestScreen } from '@/components/guest/GuestScreen';
import { Skeleton } from '@/components/Skeleton';
import { VenueBookingPanel } from '@/components/venue/VenueBookingPanel';
import { useVenue } from '@/hooks/useVenue';
import type { AppEvent } from '@/types/event';

/**
 * Fond on a venue night = "Ticket": the ticket with change / cancel, or the booking
 * form until there is one. The tab is hidden for the venue itself.
 */
export function VenueTicketTab({ event, owner }: { event: AppEvent; owner: boolean }) {
  const { venue } = useVenue(event.id);
  return (
    <GuestScreen transparent>
      {venue === null ? <Skeleton height={360} radius={26} /> : <VenueBookingPanel venue={venue} token={null} owner={owner} />}
    </GuestScreen>
  );
}
