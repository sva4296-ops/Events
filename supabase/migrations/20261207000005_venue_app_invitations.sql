-- Venue night invitations inside the app (not only by WhatsApp).
--
-- send_venue_invitations(event_id, user_id default null), venue organizer
-- only: every subscriber of the venue (venue_followers), or just p_user_id
-- (the WhatsApp button on one subscriber, like a wedding invite by phone), gets a pending event_guests row, so the night
-- shows under Home's invitations (pending venue invite -> /invite -> /book),
-- plus a push ('venue_invitation', can be switched off) that opens /book/<id>.
-- Subscribers who already have a row for this night are skipped, so pressing
-- again only reaches new subscribers. Booking later turns the same row into
-- the booking (book_venue_event updates the caller's existing row).
-- Returns how many were invited now.

insert into public.notification_types (key, category, default_enabled, locked, sort_order)
values ('venue_invitation', 'updates', true, false, 75)
on conflict (key) do nothing;

create or replace function public.send_venue_invitations(p_event_id uuid, p_user_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events;
  v_ids uuid[];
  v_host text;
begin
  select * into v_event from public.events where id = p_event_id and type = 'venue';
  if v_event.id is null or not public.is_event_organizer(p_event_id) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_event.agency_id is null then
    return 0;
  end if;

  with invited as (
    insert into public.event_guests (event_id, guest_user_id, guest_name, rsvp_status)
    select p_event_id, f.user_id, f.name, 'pending'
    from public.venue_followers f
    where f.agency_id = v_event.agency_id
      and f.user_id <> v_event.organizer_id
      and (p_user_id is null or f.user_id = p_user_id)
      and not exists (
        select 1 from public.event_guests g where g.event_id = p_event_id and g.guest_user_id = f.user_id
      )
    returning guest_user_id
  )
  select array_agg(guest_user_id) into v_ids from invited;

  v_host := coalesce(nullif(trim(v_event.host_name), ''), v_event.name);
  perform public.send_notification(
    v_ids,
    'venue_invitation',
    jsonb_build_object('url', '/book/' || p_event_id),
    jsonb_build_object('title', v_host, 'body', format('Te invită la %s. Rezervă-ți locul din aplicație.', v_event.name)),
    jsonb_build_object('title', v_host, 'body', format('Invites you to %s. Book your spot in the app.', v_event.name))
  );

  return coalesce(cardinality(v_ids), 0);
end;
$$;

revoke all on function public.send_venue_invitations(uuid, uuid) from public, anon;
grant execute on function public.send_venue_invitations(uuid, uuid) to authenticated;
