-- A booking the venue cancels stays cancelled for that customer.
--
-- event_guests.cancelled_by_venue_at: set by cancel_venue_booking(). While it's
-- set, the customer can't confirm that night again (book_venue_event, or a
-- direct update of their own row), and the app hides the night from their
-- invitations. Only the venue lifts it: re-adding them (add_venue_booking)
-- confirms the row as organizer, which clears it.

alter table public.event_guests add column if not exists cancelled_by_venue_at timestamptz;

create or replace function public.guard_venue_rejection()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Service role / cron: no rules.
  if auth.uid() is null then
    return new;
  end if;

  if public.is_event_organizer(new.event_id) then
    if new.rsvp_status = 'confirmed' and old.rsvp_status <> 'confirmed' then
      new.cancelled_by_venue_at := null;
    end if;
    return new;
  end if;

  -- The customer can't lift it themselves.
  new.cancelled_by_venue_at := old.cancelled_by_venue_at;
  if old.cancelled_by_venue_at is not null and new.rsvp_status is distinct from 'declined' then
    raise exception 'booking_rejected' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_venue_rejection on public.event_guests;
create trigger guard_venue_rejection
  before update on public.event_guests
  for each row execute function public.guard_venue_rejection();

create or replace function public.cancel_venue_booking(p_guest_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_guest public.event_guests;
  v_event public.events;
  v_host text;
begin
  select * into v_guest from public.event_guests where id = p_guest_id;
  select * into v_event from public.events where id = v_guest.event_id and type = 'venue';
  if v_event.id is null or not public.is_event_organizer(v_event.id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  update public.event_guests
  set rsvp_status = 'declined', responded_at = now(), checked_in_at = null, cancelled_by_venue_at = now()
  where id = p_guest_id and rsvp_status = 'confirmed';
  -- Already cancelled (a second tap, or the customer did it): don't notify again.
  if not found then
    return;
  end if;

  if v_guest.guest_user_id is not null then
    v_host := coalesce(nullif(trim(v_event.host_name), ''), v_event.name);
    perform public.send_notification(
      array[v_guest.guest_user_id],
      'event_cancelled',
      jsonb_build_object('url', '/'),
      jsonb_build_object('title', v_host, 'body', format('Rezervarea ta la %s a fost anulată de local.', v_event.name)),
      jsonb_build_object('title', v_host, 'body', format('The venue cancelled your booking for %s.', v_event.name))
    );
  end if;
end;
$$;

revoke all on function public.cancel_venue_booking(uuid) from public, anon;
grant execute on function public.cancel_venue_booking(uuid) to authenticated;
