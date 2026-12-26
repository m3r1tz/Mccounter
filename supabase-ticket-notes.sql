-- Run once in the Supabase SQL Editor before using ticket notes.
alter table public.match_counter_win_requests
  add column if not exists note text not null default ''
  check (char_length(note) <= 70);
