create table if not exists public.match_push_android_deliveries (
  event_id bigint primary key references public.match_push_events(id) on delete cascade,
  sent_at timestamptz not null default now()
);
alter table public.match_push_android_deliveries enable row level security;
revoke all on public.match_push_android_deliveries from anon, authenticated;
grant all on public.match_push_android_deliveries to service_role;
