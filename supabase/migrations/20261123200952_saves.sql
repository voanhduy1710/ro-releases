-- Stage 7 Task 4: one online save per player, written only through `upload_save`.
--
-- Access model:
--   * `saves`: one row per user. A signed-in user may READ their own row (RLS). Nobody may insert, update or
--     delete it directly: there is no write policy and no write privilege. Writes go through `upload_save`.
--   * `save_history`: the 10 newest rows a save had before each overwrite or delete, readable by their owner only.
--     A way back after a wrong "overwrite" (restored by hand, see docs/online-save.md).
--   * `get_save()`: the caller's row plus the server's clock (so a wrong device clock cannot invent or lose time).
--   * `upload_save(...)`: insert or update the caller's row when the caller has seen the stored revision;
--     otherwise raises `conflict`. Refuses a save in an older format than the stored one (`older_format`).
--
-- Revisions come from ONE sequence for all rows (`saves_revision_seq`), so a revision is never given twice: not
-- after a row is deleted and made again, and not across accounts. A device holding a stale revision can therefore
-- never match a save it has not seen.
--
-- The privileged code lives in the schema `private`, which the Data API does not expose; `public.upload_save` and
-- `public.get_save` are security-invoker wrappers with the same parameter names (advisor lint 0029).
--
-- Errors raised for the app (PostgREST returns them as HTTP 400 with `message` set to the text below):
--   conflict      - the online save is not the revision the caller says it descends from
--   older_format  - the caller's save version is below the stored one (an old app must not overwrite)
--   save_too_large, not_signed_in (42501), bad_argument

-- ---------------------------------------------------------------------------------------------------------------
-- Private schema and the revision sequence
-- ---------------------------------------------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create sequence public.saves_revision_seq as bigint;
revoke all on sequence public.saves_revision_seq from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------

create table public.saves (
  user_id uuid primary key references auth.users (id) on delete cascade,
  save text not null,
  save_version integer not null,
  game_clock_ms bigint not null,
  device text not null,
  app_version text not null,
  summary jsonb not null,
  revision bigint not null default nextval('public.saves_revision_seq'),
  updated_at timestamptz not null default now(),
  constraint saves_save_length check (length(save) <= 8000000),
  constraint saves_save_version_positive check (save_version >= 1),
  constraint saves_device_length check (char_length(device) between 1 and 64),
  constraint saves_app_version_length check (char_length(app_version) between 1 and 32),
  constraint saves_summary_object check (jsonb_typeof(summary) = 'object'),
  constraint saves_summary_size check (pg_column_size(summary) <= 4096),
  constraint saves_revision_positive check (revision >= 1)
);

alter sequence public.saves_revision_seq owned by public.saves.revision;

comment on table public.saves is 'One online game save per user. Written only through public.upload_save.';

create table public.save_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  save text not null,
  save_version integer not null,
  game_clock_ms bigint not null,
  device text not null,
  app_version text not null,
  summary jsonb not null,
  revision bigint not null,
  updated_at timestamptz not null,
  archived_at timestamptz not null default now(),
  -- Why the row was archived: the save was overwritten (`update`) or removed (`delete`).
  archived_by text not null default 'update' check (archived_by in ('update', 'delete'))
);

comment on table public.save_history is 'The 10 newest earlier versions of each user''s save, kept by a trigger on public.saves.';

-- RLS lookups and the "keep 10" prune both go by user, newest first.
create index save_history_user_id_id_idx on public.save_history (user_id, id desc);

-- ---------------------------------------------------------------------------------------------------------------
-- Privileges and row-level security
-- ---------------------------------------------------------------------------------------------------------------

alter table public.saves enable row level security;
alter table public.save_history enable row level security;

-- Supabase's default privileges grant everything on new tables to anon and authenticated; take it all back and
-- give `authenticated` reading only. Without an insert/update/delete privilege a direct write is refused even
-- before RLS is consulted.
revoke all on table public.saves from public, anon, authenticated;
revoke all on table public.save_history from public, anon, authenticated;
grant select on table public.saves to authenticated;
grant select on table public.save_history to authenticated;

create policy "saves: owner reads own row"
  on public.saves
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "save_history: owner reads own rows"
  on public.save_history
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- No insert, update or delete policy on either table: writes go through upload_save.

-- ---------------------------------------------------------------------------------------------------------------
-- History trigger: copy the old row before every update or delete, keep the newest 10 per user
-- ---------------------------------------------------------------------------------------------------------------

-- Security definer (owner: the migration role) so that it can write the history whoever's statement fires it,
-- including the delete that cascades from removing an account. Trigger functions cannot be called directly, and
-- execute is revoked from every API role anyway.
create function private.saves_keep_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A delete cascading from a deleted account: the user is gone, so there is nobody to keep history for (and a
  -- history row pointing at the deleted user would make the account deletion fail).
  if tg_op = 'DELETE' and not exists (select 1 from auth.users u where u.id = old.user_id) then
    return old;
  end if;

  insert into public.save_history
    (user_id, save, save_version, game_clock_ms, device, app_version, summary, revision, updated_at, archived_by)
  values
    (old.user_id, old.save, old.save_version, old.game_clock_ms, old.device, old.app_version, old.summary,
     old.revision, old.updated_at, lower(tg_op));

  delete from public.save_history h
  where h.user_id = old.user_id
    and h.id not in (
      select k.id
      from public.save_history k
      where k.user_id = old.user_id
      order by k.id desc
      limit 10
    );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke execute on function private.saves_keep_history() from public, anon, authenticated;

create trigger saves_keep_history
  before update or delete on public.saves
  for each row
  execute function private.saves_keep_history();

-- ---------------------------------------------------------------------------------------------------------------
-- get_save(): the caller's row and the server's clock; no row when the caller has no online save.
-- Security invoker: row-level security alone limits it to the caller's row.
-- ---------------------------------------------------------------------------------------------------------------

create function public.get_save()
returns table (
  save text,
  save_version integer,
  game_clock_ms bigint,
  device text,
  app_version text,
  summary jsonb,
  revision bigint,
  updated_at timestamptz,
  server_now timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.save, s.save_version, s.game_clock_ms, s.device, s.app_version, s.summary, s.revision, s.updated_at,
         now() as server_now
  from public.saves s
  where s.user_id = (select auth.uid());
$$;

revoke execute on function public.get_save() from public, anon;
grant execute on function public.get_save() to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- upload_save(...): the only way to write a save. Returns the new revision.
-- The body is a security definer in `private` (not reachable through the Data API); the public function is a
-- security invoker wrapper.
-- ---------------------------------------------------------------------------------------------------------------

create function private.upload_save_impl(
  p_save text,
  p_save_version integer,
  p_game_clock_ms bigint,
  p_device text,
  p_app_version text,
  p_summary jsonb,
  p_expected_revision bigint
)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_stored_version integer;
  v_stored_revision bigint;
  v_new_revision bigint;
begin
  if v_uid is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  if p_save is null or p_save_version is null or p_game_clock_ms is null or p_device is null
     or p_app_version is null or p_summary is null then
    raise exception 'bad_argument';
  end if;
  if jsonb_typeof(p_summary) <> 'object' or pg_column_size(p_summary) > 4096 then
    raise exception 'bad_argument';
  end if;
  if length(p_save) > 8000000 then
    raise exception 'save_too_large';
  end if;

  -- Lock the caller's row (if any) so two uploads of the same user are judged one after the other.
  select s.save_version, s.revision
    into v_stored_version, v_stored_revision
  from public.saves s
  where s.user_id = v_uid
  for update;

  if not found then
    if p_expected_revision is not null then
      -- The caller thinks there is an online save; there is none (deleted by hand): let it decide again.
      raise exception 'conflict';
    end if;
    insert into public.saves
      (user_id, save, save_version, game_clock_ms, device, app_version, summary, revision, updated_at)
    values
      (v_uid, p_save, p_save_version, p_game_clock_ms, p_device, p_app_version, p_summary,
       nextval('public.saves_revision_seq'), now())
    on conflict (user_id) do nothing
    returning revision into v_new_revision;
    if v_new_revision is null then
      -- Another upload of the same user inserted the first row a moment earlier.
      raise exception 'conflict';
    end if;
    return v_new_revision;
  end if;

  -- An older app must never overwrite a save in a newer format (Review Focus 4), whatever the revision.
  if p_save_version < v_stored_version then
    raise exception 'older_format';
  end if;
  if p_expected_revision is distinct from v_stored_revision then
    raise exception 'conflict';
  end if;

  update public.saves s
  set save = p_save,
      save_version = p_save_version,
      game_clock_ms = p_game_clock_ms,
      device = p_device,
      app_version = p_app_version,
      summary = p_summary,
      revision = nextval('public.saves_revision_seq'),
      updated_at = now()
  where s.user_id = v_uid
  returning s.revision into v_new_revision;

  return v_new_revision;
end;
$$;

revoke execute on function private.upload_save_impl(text, integer, bigint, text, text, jsonb, bigint) from public, anon;
grant execute on function private.upload_save_impl(text, integer, bigint, text, text, jsonb, bigint) to authenticated;

create function public.upload_save(
  p_save text,
  p_save_version integer,
  p_game_clock_ms bigint,
  p_device text,
  p_app_version text,
  p_summary jsonb,
  p_expected_revision bigint
)
returns bigint
language sql
volatile
security invoker
set search_path = ''
as $$
  select private.upload_save_impl(p_save, p_save_version, p_game_clock_ms, p_device, p_app_version, p_summary,
                                  p_expected_revision);
$$;

revoke execute on function public.upload_save(text, integer, bigint, text, text, jsonb, bigint) from public, anon;
grant execute on function public.upload_save(text, integer, bigint, text, text, jsonb, bigint) to authenticated;
