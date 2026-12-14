-- An event can have several group votes. The app saves a vote by its id, so
-- nothing relies on the one-per-event unique constraint any more.
alter table public.event_polls drop constraint if exists event_polls_event_id_key;
create index if not exists event_polls_event_idx on public.event_polls (event_id, created_at);
