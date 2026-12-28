-- Run in the Supabase SQL Editor.
create table if not exists public.match_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.match_push_events (
  id bigint generated always as identity primary key,
  sport text not null,
  match_id text not null,
  player_name text not null,
  created_at timestamptz not null default now(),
  unique(sport, match_id)
);
create table if not exists public.match_push_deliveries (
  event_id bigint references public.match_push_events(id) on delete cascade,
  subscription_id uuid references public.match_push_subscriptions(id) on delete cascade,
  primary key(event_id, subscription_id)
);
alter table public.match_push_subscriptions enable row level security;
alter table public.match_push_events enable row level security;
alter table public.match_push_deliveries enable row level security;
revoke all on public.match_push_subscriptions, public.match_push_events, public.match_push_deliveries from anon, authenticated;
grant all on public.match_push_subscriptions, public.match_push_events, public.match_push_deliveries to service_role;
grant usage, select on sequence public.match_push_events_id_seq to service_role;

create or replace function public.match_counter_queue_push()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  sport_key text;
  m jsonb;
  old_matches jsonb;
  new_matches jsonb;
  player_index integer;
begin
  foreach sport_key in array array['bowling','kicker','siege'] loop
    old_matches := coalesce(old.data->'matchesBySport'->sport_key, '[]'::jsonb);
    new_matches := coalesce(new.data->'matchesBySport'->sport_key, '[]'::jsonb);
    if jsonb_typeof(old_matches) <> 'array' or jsonb_typeof(new_matches) <> 'array' then continue; end if;
    for m in select value from jsonb_array_elements(new_matches) loop
      if coalesce(m->>'id','') = '' then continue; end if;
      if exists(select 1 from jsonb_array_elements(old_matches) o where o->>'id'=m->>'id') then continue; end if;
      if coalesce(m->>'winner','') !~ '^[0-5]$' then continue; end if;
      player_index := (m->>'winner')::integer;
      insert into public.match_push_events(sport,match_id,player_name)
      values(sport_key,left(m->>'id',100),left(coalesce(new.data->'players'->player_index->>'name','Spieler'),24))
      on conflict (sport,match_id) do nothing;
    end loop;
  end loop;
  return new;
end $$;
revoke all on function public.match_counter_queue_push() from public;
drop trigger if exists match_counter_push_on_win on public.match_counter_state;
create trigger match_counter_push_on_win after update of data on public.match_counter_state
for each row when (new.id=1 and old.data is distinct from new.data)
execute function public.match_counter_queue_push();
