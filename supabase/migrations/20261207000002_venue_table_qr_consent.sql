-- Venue table QR + the exact consent sentence as proof.
--
-- A venue prints one permanent QR for its tables. It opens
-- https://<site>/i/<agencies.follow_token>; app/i/[token].tsx resolves it with
-- resolve_venue_follow_token() (anon) and the signed-in customer joins the
-- list on app/venue-join/[token].tsx by ticking an unticked box themselves.
-- The phone is already SMS-verified at sign-in, which stands in for a "DA" reply.
--
-- Proof lives in venue_consent_log (20261119000001). venue_followers gains
-- consent_text: the sentence the customer actually ticked, which the log now
-- stores verbatim instead of the rebuilt default (kept for booking/Subscribe).

alter table public.agencies
  add column if not exists follow_token text not null default replace(gen_random_uuid()::text, '-', '');

create unique index if not exists agencies_follow_token_key on public.agencies (follow_token);

alter table public.venue_followers add column if not exists consent_text text;

alter table public.venue_followers drop constraint if exists venue_followers_source_check;
alter table public.venue_followers
  add constraint venue_followers_source_check check (source in ('booking', 'follow', 'table'));

create or replace function public.resolve_venue_follow_token(p_token text)
returns table (agency_id uuid, company_name text)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.company_name from public.agencies a where a.follow_token = p_token;
$$;

revoke all on function public.resolve_venue_follow_token(text) from public;
grant execute on function public.resolve_venue_follow_token(text) to anon, authenticated;

-- Same as 20261119000001, except a consent_text sent with the row wins.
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
      coalesce(
        new.consent_text,
        format('Vreau să primesc invitații la evenimente de la %s, pe WhatsApp sau SMS. Mă pot dezabona oricând.', coalesce(v_venue, 'local'))
      ),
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
