-- One account, two spaces: Personal and Business. The business (still one per
-- account) is either a venue ("Am un local") or a planner ("Organizez pentru
-- clienți"), so agencies get a kind.
-- Existing rows become 'venue' (all of them have venue nights). No event row is
-- touched: the app sorts events into spaces (utils/spaces.ts).

alter table public.agencies
  add column if not exists kind text not null default 'venue'
  constraint agencies_kind_check check (kind in ('venue', 'planner'));

-- Latest: 20261023000002_venue_events.sql. A venue night needs a *venue*, and
-- agency_id must be the organizer's own: until now any account could attach an
-- event to someone else's venue and reach its subscribers.
create or replace function public.guard_venue_event_owner()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.type = 'venue'
     and (tg_op = 'INSERT' or old.type is distinct from new.type)
     and not exists (select 1 from public.agencies a where a.owner_user_id = new.organizer_id and a.kind = 'venue') then
    raise exception 'venue_requires_business' using errcode = '42501';
  end if;
  if new.agency_id is not null
     and (tg_op = 'INSERT' or old.agency_id is distinct from new.agency_id)
     and not exists (select 1 from public.agencies a where a.id = new.agency_id and a.owner_user_id = new.organizer_id) then
    raise exception 'agency_not_owned' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists guard_venue_event_owner on public.events;
create trigger guard_venue_event_owner
  before insert or update of type, agency_id on public.events
  for each row execute function public.guard_venue_event_owner();
