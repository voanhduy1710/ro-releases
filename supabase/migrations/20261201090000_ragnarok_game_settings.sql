-- 2026-12-01: the game's exp and drop rates, set by the owner for every player.
--
-- Access model:
--   * `ragnarok_game_settings`: exactly one row (id = 1). Everyone may READ it, signed in or not (anon + authenticated
--     SELECT, RLS policy `using (true)`): the app reads it at the start, before anyone signs in.
--   * Nobody may write it from the app: no insert/update/delete privilege and no write policy for any API role.
--     The owner changes it in the Supabase dashboard (Table Editor or SQL editor, which run as `postgres`) or with
--     the service role key, which bypasses RLS. See docs/online-save.md.
--   * `updated_at` is set by a trigger on every change, so the app can tell a new value from one it already has.
--
-- Rates are in percent of the real game's rate (100 = 1x); the game engine accepts 0 to 100,000, the table 1 to
-- 100,000 (0 would make a game that earns nothing).

create table public.ragnarok_game_settings (
  id smallint primary key default 1,
  exp_rate integer not null default 100,
  drop_rate integer not null default 100,
  updated_at timestamptz not null default now(),
  constraint ragnarok_game_settings_single_row check (id = 1),
  constraint ragnarok_game_settings_exp_rate_range check (exp_rate between 1 and 100000),
  constraint ragnarok_game_settings_drop_rate_range check (drop_rate between 1 and 100000)
);

comment on table public.ragnarok_game_settings is
  'The one row of game-wide settings (exp and drop rate in percent). Read by every player; written only by the owner (dashboard / service role).';

insert into public.ragnarok_game_settings (id, exp_rate, drop_rate) values (1, 100, 100);

-- ---------------------------------------------------------------------------------------------------------------
-- Privileges and row-level security
-- ---------------------------------------------------------------------------------------------------------------

alter table public.ragnarok_game_settings enable row level security;

-- Supabase's default privileges grant everything on new tables to anon and authenticated; take it all back and
-- give reading only. Without a write privilege a write from the app is refused before RLS is consulted.
revoke all on table public.ragnarok_game_settings from public, anon, authenticated;
grant select on table public.ragnarok_game_settings to anon, authenticated;

create policy "ragnarok_game_settings: everyone reads"
  on public.ragnarok_game_settings
  for select
  to anon, authenticated
  using (true);

-- No insert, update or delete policy: the owner edits the row as postgres or with the service role.

-- ---------------------------------------------------------------------------------------------------------------
-- updated_at follows every change (a dashboard edit need not remember to set it)
-- ---------------------------------------------------------------------------------------------------------------

create function private.ragnarok_game_settings_touch()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function private.ragnarok_game_settings_touch() from public, anon, authenticated;

create trigger ragnarok_game_settings_touch
  before update on public.ragnarok_game_settings
  for each row
  execute function private.ragnarok_game_settings_touch();
