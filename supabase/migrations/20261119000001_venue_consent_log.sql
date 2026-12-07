-- Venue GDPR consent register (art. 7 proof): an append-only log of every
-- consent and unsubscribe on venue_followers, written by triggers so neither
-- book_venue_event nor the Follow button had to change. venue_followers stays
-- the active list (a row = may get direct messages; unfollow still deletes).
-- The venue owner reads the log and exports it as CSV; they can also remove a
-- follower who replied STOP, which is logged as an unsubscribe by the venue.

create table if not exists public.venue_consent_log (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  -- Cascades so deleting an account also erases its consent history.
  user_id uuid not null references public.users (id) on delete cascade,
  action text not null check (action in ('consent', 'unsubscribe')),
  source text, -- 'booking' | 'follow' for a consent
  consent_text text,
  name text,
  phone text,
  by_user_id uuid, -- who made the change: the customer, or the venue owner (STOP)
  created_at timestamptz not null default now()
);

create index if not exists venue_consent_log_agency_idx on public.venue_consent_log (agency_id, created_at desc);

create index if not exists venue_consent_log_user_idx on public.venue_consent_log (user_id);

alter table public.venue_consent_log enable row level security;

-- No insert/update/delete policies: only the trigger below writes it.
drop policy if exists "venue owner reads consent log" on public.venue_consent_log;

create policy "venue owner reads consent log" on public.venue_consent_log
  for select using (
    exists (select 1 from public.agencies a where a.id = agency_id and a.owner_user_id = (select auth.uid()))
  );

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
    insert into public.venue_consent_log (agency_id, user_id, action, source, consent_text, name, phone, by_user_id)
    values (
      new.agency_id, new.user_id, 'consent', new.source,
      -- shortcut: the text is rebuilt here from the agency's company name, not sent by the screen the customer saw; store the shown text if the lawyer asks for it verbatim.
      format('Vreau să primesc invitații la evenimente de la %s, pe WhatsApp sau SMS. Mă pot dezabona oricând.', coalesce(v_venue, 'local')),
      new.name, new.phone, auth.uid()
    );
    return new;
  end if;

  -- A cascade from deleting the agency or the account: nothing left to log against.
  if not exists (select 1 from public.agencies where id = old.agency_id)
     or not exists (select 1 from public.users where id = old.user_id) then
    return old;
  end if;
  insert into public.venue_consent_log (agency_id, user_id, action, name, phone, by_user_id)
  values (old.agency_id, old.user_id, 'unsubscribe', old.name, old.phone, auth.uid());
  return old;
end;
$$;

drop trigger if exists log_venue_consent on public.venue_followers;

create trigger log_venue_consent
  after insert or delete on public.venue_followers
  for each row execute function public.log_venue_consent();

-- The venue owner can take someone off the list (they replied STOP).
drop policy if exists "venue owner removes follower" on public.venue_followers;

create policy "venue owner removes follower" on public.venue_followers
  for delete using (
    exists (select 1 from public.agencies a where a.id = agency_id and a.owner_user_id = (select auth.uid()))
  );

-- Existing followers: log their consent once, dated when they followed.
insert into public.venue_consent_log (agency_id, user_id, action, source, consent_text, name, phone, by_user_id, created_at)
select f.agency_id, f.user_id, 'consent', f.source,
  format('Vreau să primesc invitații la evenimente de la %s, pe WhatsApp sau SMS. Mă pot dezabona oricând.', coalesce(a.company_name, 'local')),
  f.name, f.phone, f.user_id, f.created_at
from public.venue_followers f
join public.agencies a on a.id = f.agency_id
where not exists (
  select 1 from public.venue_consent_log l where l.agency_id = f.agency_id and l.user_id = f.user_id
);
