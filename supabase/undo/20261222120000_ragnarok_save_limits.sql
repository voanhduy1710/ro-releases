-- Undo of supabase/migrations/20261222120000_ragnarok_save_limits.sql. NOT a migration: run by hand in the dashboard's
-- SQL editor, and only when the limits must go (docs/online-save.md, Limits). No save is touched.
--
-- Puts back the upload function and the size check of 20261123200952_ragnarok_saves.sql, word for word, and removes the
-- number of online saves and the pause between uploads (both live in private.ragnarok_save_limits). `create or replace` keeps the function's owner and rights.

begin;

-- As in the migration: a timeout changes nothing, and this can be run again.
set local lock_timeout = '5s';

lock table public.ragnarok_saves in access exclusive mode;
lock table public.ragnarok_save_history in access exclusive mode;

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
  from public.ragnarok_saves s
  where s.user_id = v_uid
  for update;

  if not found then
    if p_expected_revision is not null then
      -- The caller thinks there is an online save; there is none (deleted by hand): let it decide again.
      raise exception 'conflict';
    end if;
    insert into public.ragnarok_saves
      (user_id, save, save_version, game_clock_ms, device, app_version, summary, revision, updated_at)
    values
      (v_uid, p_save, p_save_version, p_game_clock_ms, p_device, p_app_version, p_summary,
       nextval('public.ragnarok_saves_revision_seq'), now())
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

  update public.ragnarok_saves s
  set save = p_save,
      save_version = p_save_version,
      game_clock_ms = p_game_clock_ms,
      device = p_device,
      app_version = p_app_version,
      summary = p_summary,
      revision = nextval('public.ragnarok_saves_revision_seq'),
      updated_at = now()
  where s.user_id = v_uid
  returning s.revision into v_new_revision;

  return v_new_revision;
end;
$$;

alter table public.ragnarok_saves
  drop constraint ragnarok_saves_save_bytes,
  add constraint ragnarok_saves_save_length check (length(save) <= 8000000);

alter table public.ragnarok_save_history
  drop constraint ragnarok_save_history_save_bytes;

drop table private.ragnarok_save_limits;

commit;
