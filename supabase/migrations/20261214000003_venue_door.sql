-- Venue door: bookings the venue adds or cancels itself.
--
-- add_venue_booking(): organizer only. A phone booking, or a walk-in
--   (p_walk_in: already inside, so checked_in_at is set to the same now() as
--   responded_at; utils/venueStats.ts tells walk-ins apart by that). Takes
--   spots from the zone like book_venue_event does, under the same row lock.
--   Raises 'zone_full' / 'already_booked' / 'invalid_booking'.
-- cancel_venue_booking(): organizer only. Frees the spots and tells the
--   customer, if they have an account (type 'event_cancelled', always sent).
-- notify_organizer_on_rsvp(): no longer notifies whoever made the change, so
--   the venue isn't told about the bookings it adds or cancels; walk-ins are
--   never announced.

-- A walk-in may leave no contact at all: a booking row is enough.
alter table public.event_guests drop constraint if exists event_guests_contact_check;
alter table public.event_guests
  add constraint event_guests_contact_check check (
    guest_email is not null or guest_phone is not null or guest_user_id is not null or party_size is not null
  );

create or replace function public.add_venue_booking(
  p_event_id uuid,
  p_name text,
  p_phone text,
  p_party_size integer,
  p_zone_id uuid,
  p_time text,
  p_walk_in boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_zone public.venue_zones;
  v_existing public.event_guests;
  v_booked integer;
  v_phone text := nullif(trim(p_phone), '');
  v_name text := nullif(trim(p_name), '');
  v_code text := upper(substr(md5(random()::text), 1, 3)) || '-' || lpad((floor(random() * 10000))::int::text, 4, '0');
  v_time text := case when p_walk_in then to_char(now() at time zone 'Europe/Bucharest', 'HH24:MI') else coalesce(p_time, '') end;
  v_in timestamptz := case when p_walk_in then now() end;
  v_id uuid;
begin
  if not public.is_event_organizer(p_event_id)
     or not exists (select 1 from public.events e where e.id = p_event_id and e.type = 'venue') then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_name is null or p_party_size is null or p_party_size not between 1 and 50 then
    raise exception 'invalid_booking' using errcode = 'P0001';
  end if;

  -- Same lock as book_venue_event: the last spots can't go twice.
  select * into v_zone from public.venue_zones where id = p_zone_id and event_id = p_event_id for update;
  if v_zone.id is null then
    raise exception 'invalid_booking' using errcode = 'P0001';
  end if;

  -- The same customer may already be here: invited in the app, or cancelled earlier.
  if v_phone is not null then
    select g.* into v_existing
    from public.event_guests g
    left join public.users u on u.id = g.guest_user_id
    where g.event_id = p_event_id and (g.guest_phone = v_phone or u.phone = v_phone)
    order by (g.guest_phone = v_phone) desc nulls last
    limit 1;
    if v_existing.rsvp_status = 'confirmed' and v_existing.party_size is not null then
      raise exception 'already_booked' using errcode = 'P0001';
    end if;
  end if;

  select coalesce(sum(party_size), 0) into v_booked
  from public.event_guests
  where zone_id = v_zone.id and rsvp_status = 'confirmed';
  if v_booked + p_party_size > v_zone.capacity then
    raise exception 'zone_full' using errcode = 'P0001';
  end if;

  if v_existing.id is null then
    insert into public.event_guests (
      event_id, guest_name, guest_phone, rsvp_status, responded_at,
      party_size, zone_id, booking_time, booking_code, checked_in_at
    ) values (
      p_event_id, v_name, v_phone, 'confirmed', now(),
      p_party_size, v_zone.id, v_time, v_code, v_in
    )
    returning id into v_id;
  else
    update public.event_guests
    set rsvp_status = 'confirmed', responded_at = now(), guest_name = v_name, party_size = p_party_size,
        zone_id = v_zone.id, booking_time = v_time, booking_code = coalesce(booking_code, v_code), checked_in_at = v_in
    where id = v_existing.id
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

revoke all on function public.add_venue_booking(uuid, text, text, integer, uuid, text, boolean) from public, anon;
grant execute on function public.add_venue_booking(uuid, text, text, integer, uuid, text, boolean) to authenticated;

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
  set rsvp_status = 'declined', responded_at = now(), checked_in_at = null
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
      jsonb_build_object('url', '/book/' || v_event.id),
      jsonb_build_object('title', v_host, 'body', format('Rezervarea ta la %s a fost anulată de local.', v_event.name)),
      jsonb_build_object('title', v_host, 'body', format('The venue cancelled your booking for %s.', v_event.name))
    );
  end if;
end;
$$;

revoke all on function public.cancel_venue_booking(uuid) from public, anon;
grant execute on function public.cancel_venue_booking(uuid) to authenticated;

create or replace function public.notify_organizer_on_rsvp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ev record;
  answered_name text;
  ro_label text;
  en_label text;
begin
  if new.rsvp_status not in ('confirmed', 'declined') then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.rsvp_status is not distinct from new.rsvp_status then
    return new;
  end if;
  -- A walk-in (add_venue_booking) is already at the door: nothing to announce.
  if new.rsvp_status = 'confirmed' and new.checked_in_at is not null then
    return new;
  end if;

  select id, name into ev from public.events where id = new.event_id;
  if ev.id is null then
    return new;
  end if;

  select coalesce(nullif(trim(new.guest_name), ''), nullif(trim(u.display_name), ''))
    into answered_name
  from (select 1) one
  left join public.users u on u.id = new.guest_user_id;

  ro_label := coalesce(answered_name, 'Un invitat');
  en_label := coalesce(answered_name, 'A guest');

  perform public.send_notification(
    array_remove(array_remove(public.event_organizer_ids(ev.id), new.guest_user_id), auth.uid()),
    'rsvp_response',
    jsonb_build_object('url', '/event/' || ev.id),
    jsonb_build_object(
      'title', case when new.rsvp_status = 'confirmed'
        then ro_label || ' a confirmat' else ro_label || ' nu poate ajunge' end,
      'body', ev.name
    ),
    jsonb_build_object(
      'title', case when new.rsvp_status = 'confirmed'
        then en_label || ' is coming' else en_label || ' can''t make it' end,
      'body', ev.name
    )
  );
  return new;
end;
$$;
