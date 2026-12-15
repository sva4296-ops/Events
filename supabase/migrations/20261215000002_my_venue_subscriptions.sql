-- The venues the caller is subscribed to, with their names (agencies is owner-only
-- under RLS, so a customer can't read the name directly). Only the caller's own rows.
create or replace function public.my_venue_subscriptions()
returns table (agency_id uuid, company_name text, subscribed_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select f.agency_id, a.company_name, f.created_at
  from public.venue_followers f
  join public.agencies a on a.id = f.agency_id
  where f.user_id = (select auth.uid())
  order by a.company_name;
$$;

revoke all on function public.my_venue_subscriptions() from public, anon;
grant execute on function public.my_venue_subscriptions() to authenticated;
