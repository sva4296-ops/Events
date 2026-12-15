-- Which venue night a customer subscribed from. venue_followers.event_id is
-- set by the Subscribe button on a night's page and by book_venue_event's tick
-- box; the table QR has no night (null). The log trigger copies it, so the
-- subscribers list (app/venue-subscribers.tsx) can show each customer's FIRST
-- subscription from venue_consent_log, even after unsubscribing and back.
-- Existing rows: booking-sourced ones get the booking at that venue nearest
-- to when they subscribed; Follow-button ones stay null (no trace of the night).

alter table public.venue_followers
  add column if not exists event_id uuid references public.events (id) on delete set null;
alter table public.venue_consent_log
  add column if not exists event_id uuid references public.events (id) on delete set null;

create index if not exists venue_followers_event_id_idx on public.venue_followers (event_id);
create index if not exists venue_consent_log_event_id_idx on public.venue_consent_log (event_id);

-- As in 20261207000002, plus event_id copied on both actions.
create or replace function public.log_venue_consent()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_venue text;
begin
  if tg_op = 'INSERT' then
    select company_name into v_venue from public.agencies where id = new.agency_id;
    insert into public.venue_consent_log (agency_id, user_id, action, source, consent_text, name, phone, by_user_id, event_id)
    values (
      new.agency_id, new.user_id, 'consent', new.source,
      coalesce(
        new.consent_text,
        format('Vreau să primesc invitații la evenimente de la %s, pe WhatsApp sau SMS. Mă pot dezabona oricând.', coalesce(v_venue, 'local'))
      ),
      new.name, new.phone, auth.uid(), new.event_id
    );
    return new;
  end if;

  -- A cascade from deleting the agency or the account: nothing left to log against.
  if not exists (select 1 from public.agencies where id = old.agency_id)
     or not exists (select 1 from public.users where id = old.user_id) then
    return old;
  end if;
  insert into public.venue_consent_log (agency_id, user_id, action, name, phone, by_user_id, event_id)
  values (old.agency_id, old.user_id, 'unsubscribe', old.name, old.phone, auth.uid(), old.event_id);
  return old;
end;
$$;

-- Live definition of book_venue_event, with event_id on the follow insert.
CREATE OR REPLACE FUNCTION public.book_venue_event(p_event_id uuid, p_token text, p_party_size integer, p_zone_id uuid, p_time text, p_follow boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_event public.events;
  v_zone public.venue_zones;
  v_booked integer;
  v_existing public.event_guests;
  v_name text;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  select * into v_event from public.events where id = p_event_id and type = 'venue';
  if v_event.id is null
     or not (public.can_view_event(p_event_id) or (p_token is not null and v_event.public_token = p_token)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if public.is_event_organizer(p_event_id) then
    raise exception 'organizer_cannot_book' using errcode = '42501';
  end if;
  if p_party_size is null or p_party_size < 1 or p_party_size > v_event.max_party_size then
    raise exception 'invalid_booking' using errcode = 'P0001';
  end if;
  if cardinality(v_event.booking_times) > 0 and not (p_time = any (v_event.booking_times)) then
    raise exception 'invalid_booking' using errcode = 'P0001';
  end if;

  -- Lock the zone so two bookings can't both take its last spots.
  select * into v_zone from public.venue_zones where id = p_zone_id and event_id = p_event_id for update;
  if v_zone.id is null then
    raise exception 'invalid_booking' using errcode = 'P0001';
  end if;

  select * into v_existing from public.event_guests
  where event_id = p_event_id and guest_user_id = auth.uid() limit 1;

  select coalesce(sum(party_size), 0) into v_booked
  from public.event_guests
  where zone_id = v_zone.id and rsvp_status = 'confirmed' and id is distinct from v_existing.id;

  if v_booked + p_party_size > v_zone.capacity then
    raise exception 'zone_full' using errcode = 'P0001';
  end if;

  select coalesce(nullif(trim(display_name), ''), phone, 'Client') into v_name
  from public.users where id = auth.uid();

  v_code := coalesce(
    v_existing.booking_code,
    upper(substr(md5(random()::text), 1, 3)) || '-' || lpad((floor(random() * 10000))::int::text, 4, '0')
  );

  if v_existing.id is null then
    insert into public.event_guests (
      event_id, guest_user_id, guest_name, rsvp_status, responded_at,
      party_size, zone_id, booking_time, booking_code
    ) values (
      p_event_id, auth.uid(), v_name, 'confirmed', now(),
      p_party_size, v_zone.id, p_time, v_code
    );
  else
    update public.event_guests
    set rsvp_status = 'confirmed', responded_at = now(), party_size = p_party_size,
        zone_id = v_zone.id, booking_time = p_time, booking_code = v_code,
        guest_name = coalesce(guest_name, v_name)
    where id = v_existing.id;
  end if;

  if p_follow and v_event.agency_id is not null then
    insert into public.venue_followers (agency_id, source, event_id)
    values (v_event.agency_id, 'booking', v_event.id)
    on conflict (agency_id, user_id) do nothing;
  end if;

  return v_code;
end;
$function$;

update public.venue_followers f
set event_id = (
  select g.event_id from public.event_guests g
  join public.events e on e.id = g.event_id
  where g.guest_user_id = f.user_id and e.agency_id = f.agency_id and e.type = 'venue'
  order by abs(extract(epoch from (coalesce(g.responded_at, g.invited_at) - f.created_at)))
  limit 1
)
where f.source = 'booking' and f.event_id is null;

update public.venue_consent_log l
set event_id = (
  select g.event_id from public.event_guests g
  join public.events e on e.id = g.event_id
  where g.guest_user_id = l.user_id and e.agency_id = l.agency_id and e.type = 'venue'
  order by abs(extract(epoch from (coalesce(g.responded_at, g.invited_at) - l.created_at)))
  limit 1
)
where l.action = 'consent' and l.source = 'booking' and l.event_id is null;
