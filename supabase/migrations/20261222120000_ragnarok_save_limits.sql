-- 2026-12-22: limits on the room that stored online saves take in the database shared with the CV site.
--
-- They bound the saves at rest, and how fast one account can write: every upload leaves the replaced text behind on
-- disk until the database cleans it up. They do NOT stop somebody with several accounts, or writes to other tables.
--
--   * Size: a save is at most 2,000,000 BYTES (`octet_length`; the first version counted 8,000,000 characters). The
--     same limit stands in `ragnarok_upload_save` (error `save_too_large`) and in a check on both tables.
--   * Number: at most `private.ragnarok_save_limits.max_saves` online saves (10). Checked only when an account uploads
--     for the first time (error `too_many_saves`); an account that has an online save is never refused by it.
--   * Pause: an online save is not overwritten within `private.ragnarok_save_limits.min_seconds_between_uploads` (60) of
--     the account's last accepted upload (error `upload_too_soon`; its detail is the whole seconds left to wait). A
--     first upload never waits; a refused try writes nothing and does not start the wait again; `conflict` and
--     `older_format` are said first, so that the app learns the real state.
--     THE ONE PLACE TO CHANGE BOTH NUMBERS is that one row (docs/online-save.md, Limits).
--
-- 10 saves x (1 + 10 old copies) x 2,000,000 bytes = 220,000,000 bytes of save text. Measured on a local Postgres 17,
-- 10 completely full accounts took 237 MB on disk after a cleanup and 445 MB right after filling them; the free plan
-- has 500 MB. Old copies left by a save that was deleted by hand come on top. The 10 old copies are kept as before.
--
-- Everything is in one transaction. If a stored save or old copy is over the limit it stops with a message and
-- changes nothing. To undo it: supabase/undo/20261222120000_ragnarok_save_limits.sql. Rights, row locks and `search_path` settings of the existing objects stay as they were.

begin;

-- Players' requests queue up behind the locks below while those wait for a slow reader. After 5 s it gives up instead:
-- a timeout changes nothing, and the migration can simply be run again.
set local lock_timeout = '5s';

-- ---------------------------------------------------------------------------------------------------------------
-- Stop before any change when something stored is over the limit
-- ---------------------------------------------------------------------------------------------------------------

do $$
declare
  c_max_bytes constant integer := 2000000;
  v_saves bigint;
  v_copies bigint;
  v_largest bigint;
begin
  -- No upload may slip in between this look and the new checks. The full lock at once, because raising a lighter one
  -- later could deadlock with an upload under way; the save first and then its history, as an upload takes them.
  lock table public.ragnarok_saves in access exclusive mode;
  lock table public.ragnarok_save_history in access exclusive mode;

  select count(*) filter (where octet_length(s.save) > c_max_bytes), max(octet_length(s.save))
    into v_saves, v_largest
  from public.ragnarok_saves s;
  select count(*) filter (where octet_length(h.save) > c_max_bytes), greatest(v_largest, max(octet_length(h.save)))
    into v_copies, v_largest
  from public.ragnarok_save_history h;

  if v_saves > 0 or v_copies > 0 then
    raise exception 'ragnarok_save_limits stopped, nothing was changed: % online save(s) and % old copies are over % bytes (the largest is % bytes)',
      v_saves, v_copies, c_max_bytes, v_largest
      using hint = 'Raise the limit in this migration (every place that says 2000000) or deal with those saves first, then run it again.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- Size, in bytes
-- ---------------------------------------------------------------------------------------------------------------

alter table public.ragnarok_saves
  drop constraint ragnarok_saves_save_length,
  add constraint ragnarok_saves_save_bytes check (octet_length(save) <= 2000000);

-- An old copy comes from a row that passed the check above, so this never refuses an upload; it keeps the sum in
-- the heading true for copies written by hand too.
alter table public.ragnarok_save_history
  add constraint ragnarok_save_history_save_bytes check (octet_length(save) <= 2000000);

-- ---------------------------------------------------------------------------------------------------------------
-- The number of online saves
-- ---------------------------------------------------------------------------------------------------------------

-- In `private`, which the Data API does not expose, and with no right for any API role: only the owner (dashboard)
-- and the upload function (security definer) read it.
create table private.ragnarok_save_limits (
  id smallint primary key default 1,
  max_saves integer not null,
  min_seconds_between_uploads integer not null,
  constraint ragnarok_save_limits_single_row check (id = 1),
  constraint ragnarok_save_limits_max_saves_range check (max_saves >= 0),
  constraint ragnarok_save_limits_min_seconds_range check (min_seconds_between_uploads between 0 and 86400)
);

comment on table private.ragnarok_save_limits is
  'One row: how many online saves there may be (checked on an account''s first upload) and the seconds between two uploads of one account (0: no wait). Changed only by the owner.';

alter table private.ragnarok_save_limits enable row level security;
revoke all on table private.ragnarok_save_limits from public, anon, authenticated;

insert into private.ragnarok_save_limits (id, max_saves, min_seconds_between_uploads) values (1, 10, 60);

-- ---------------------------------------------------------------------------------------------------------------
-- The upload function: the first version (20261123200952) with the size in bytes, the check on a first upload, the pause
-- between uploads, and `updated_at` taken from `clock_timestamp()`: `now()` is the start of the request, which is too
-- early for one that waited for a lock.
-- `create or replace` keeps its owner and its rights.
-- ---------------------------------------------------------------------------------------------------------------

create or replace function private.ragnarok_upload_save_impl(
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
  v_stored_at timestamptz;
  v_age_seconds double precision;
  v_pause_seconds integer;
  v_new_revision bigint;
  v_max_saves integer;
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
  if octet_length(p_save) > 2000000 then
    raise exception 'save_too_large';
  end if;

  -- Lock the caller's row (if any) so two uploads of the same user are judged one after the other.
  select s.save_version, s.revision, s.updated_at
    into v_stored_version, v_stored_revision, v_stored_at
  from public.ragnarok_saves s
  where s.user_id = v_uid
  for update;

  if not found then
    if p_expected_revision is not null then
      -- The caller thinks there is an online save; there is none (deleted by hand): let it decide again.
      raise exception 'conflict';
    end if;

    -- A first upload. The lock on the one limits row makes first uploads, of any accounts, go one after the other
    -- until each has committed, so the count below sees every save made before this one.
    select l.max_saves
      into v_max_saves
    from private.ragnarok_save_limits l
    where l.id = 1
    for update;
    if exists (select 1 from public.ragnarok_saves s where s.user_id = v_uid) then
      -- Another upload of the same user inserted the first row while this one waited.
      raise exception 'conflict';
    end if;
    -- A missing limits row counts as no room, never as no limit.
    if (select count(*) from public.ragnarok_saves) >= coalesce(v_max_saves, 0) then
      raise exception 'too_many_saves';
    end if;

    insert into public.ragnarok_saves
      (user_id, save, save_version, game_clock_ms, device, app_version, summary, revision, updated_at)
    values
      (v_uid, p_save, p_save_version, p_game_clock_ms, p_device, p_app_version, p_summary,
       nextval('public.ragnarok_saves_revision_seq'), clock_timestamp())
    on conflict (user_id) do nothing
    returning revision into v_new_revision;
    if v_new_revision is null then
      -- A row of the same user that got in some other way (made by hand) a moment earlier.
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

  -- The pause. `updated_at` is set by this function only (or by the owner by hand), never by the caller. The clock is
  -- read here, with the row locked. A missing limits row counts as 60 seconds, never as no pause. A stored time in the
  -- future (typed by hand, or the server's clock was set back) must not lock the player out: it counts as long ago.
  v_age_seconds := extract(epoch from clock_timestamp() - v_stored_at);
  v_pause_seconds := coalesce((select l.min_seconds_between_uploads from private.ragnarok_save_limits l where l.id = 1), 60);
  if v_age_seconds >= 0 and v_age_seconds < v_pause_seconds then
    raise exception 'upload_too_soon' using detail = ceil(v_pause_seconds - v_age_seconds)::bigint::text;
  end if;

  update public.ragnarok_saves s
  set save = p_save,
      save_version = p_save_version,
      game_clock_ms = p_game_clock_ms,
      device = p_device,
      app_version = p_app_version,
      summary = p_summary,
      revision = nextval('public.ragnarok_saves_revision_seq'),
      updated_at = clock_timestamp()
  where s.user_id = v_uid
  returning s.revision into v_new_revision;

  return v_new_revision;
end;
$$;

commit;
