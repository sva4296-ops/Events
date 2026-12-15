-- Events that aren't a single day (cause, corporate, other, spontaneous, venue)
-- get an end date, or none: then they stay open until the organizer closes them.
-- Weddings, baptisms, birthdays and memorials still end with their own day.
-- Mirrored client-side in utils/format.ts (hasEndDate / isEventFinished).

alter table public.events
  add column end_date date,
  add column closed_at timestamptz,
  add constraint events_end_date_check check (end_date is null or event_date is null or end_date >= event_date);

-- Existing events of those types keep ending the day after event_date, as before.
update public.events
set end_date = event_date
where type in ('cause', 'corporate', 'other', 'spontaneous', 'venue');

-- The event's last day (Bucharest), or null while it's still open-ended.
create or replace function public.event_last_day(p_type public.event_type, p_event_date date, p_end_date date, p_closed_at timestamptz)
returns date
language sql
stable
set search_path = public
as $$
  select case
    when p_closed_at is not null then (p_closed_at at time zone 'Europe/Bucharest')::date
    when p_type in ('wedding', 'baptism', 'birthday', 'memorial') then p_event_date
    else p_end_date
  end;
$$;

create or replace function public.purge_finished_event_chats()
 returns void
 language sql
 security definer
 set search_path to 'public'
as $function$
  delete from public.messages m
  using public.events e
  where m.event_id = e.id
    and public.event_last_day(e.type, e.event_date, e.end_date, e.closed_at) < (now() at time zone 'Europe/Bucharest')::date
    and m.photo_width is null;

  delete from public.chat_reads cr
  using public.events e
  where cr.event_id = e.id
    and (
      public.event_last_day(e.type, e.event_date, e.end_date, e.closed_at) < (now() at time zone 'Europe/Bucharest')::date
      or not (
        e.organizer_id = cr.user_id
        or exists (
          select 1 from public.event_members m
          where m.event_id = cr.event_id and m.user_id = cr.user_id and m.role = 'co_organizer'
        )
        or exists (
          select 1 from public.event_guests g
          where g.event_id = cr.event_id and g.guest_user_id = cr.user_id and g.rsvp_status = 'confirmed'
        )
      )
    );
$function$;

create or replace function public.enforce_photo_upload_window()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_last_day date;
begin
  if auth.uid() is null then
    return new;
  end if;

  select public.event_last_day(type, event_date, end_date, closed_at) into v_last_day
  from public.events where id = new.event_id;

  if v_last_day is not null
     and (now() at time zone 'Europe/Bucharest')::date > v_last_day + 3 then
    raise exception 'The album is closed: photos can be added up to 3 days after the event.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$function$;

create or replace function public.advance_album_status()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  update public.events
  set album_status = 'generating'
  where album_status = 'not_started'
    and public.event_last_day(type, event_date, end_date, closed_at) + interval '72 hours' < now();

  -- Immediate in v1 — kept as its own statement so v2 can insert a real
  -- waiting period between the two states later.
  update public.events
  set album_status = 'ready'
  where album_status = 'generating';
end;
$function$;
