# Online save (stage 7)

One save shared by the phone and the exe, kept in the owner's Supabase project (free plan, shared with the CV site; see below). The game never needs it to play:
without network, without a project, or signed out, everything runs on the device's own save as before.

## What the player sees (More → Online save)

- **Signed out**: "Sign in" and "Create an account" (email + password, the password twice, at least 6
  characters). A new account gets this device's game uploaded at once.
- **Signing in… / Making the account… / Saving online… / Loading the online save…** while a call runs.
- **Synced at 14:02**: this device and the online save are the same game (after an upload, a load, or a check that
  found the revision this device descends from).
- **Conflict**: the online save was changed on another device and this one has changed too. Nothing is
  overwritten; automatic upload pauses. The player picks **Keep online** (load it; the device's game is kept in
  the local backup file `before-online-load`) or **Keep this device's** (replace the online save, after a
  "Replace the online save?" confirm; the old one goes into `ragnarok_save_history`).
- **"A newer online save exists"**: a window with the choice **Load online save** or **Keep this device's**. It comes at
  the start, after signing in, when the app or the window comes back to the front and another device has uploaded
  meanwhile, and when an automatic upload is refused for that reason. It waits until no other window is open, and comes
  once for each upload of the other device (again after a restart, as long as nothing was chosen). Until the player
  chooses, nothing is loaded, sent or replaced.
- **Automatic online save is paused**: besides a conflict, when sending the same game again cannot work. The banner
  says which: the game on this device has a problem and would not load again (it is not sent, the online save
  stays), the game is too large, or the server has no room for another player. *Save online* can still be pressed;
  an upload or a load that works ends the pause.
- **"Online saving has stopped"**: a window that says once why the game is no longer saved online by itself: the server
  signed this device out, the online save is from a newer version of the game, the game is too large, or the server has
  no room for another player. (For another device's upload the window with the choice is the message; after a player's own
  *Save online* the answer stands on the page.) A red "!" on the More tab stays until online saving works again, also
  after a restart; for a device that is signed out also until **Stay signed out** is pressed. No network and a server
  that is down are no stop: the next upload tries again by itself.
- **Signing out** ends the session of this device only. ⚠️ A device that still has version 0.3.0 or older signs out all
  devices of the account when it signs out; the others notice within an hour, say so, and need a new sign-in.
- **"The online save was made only a moment ago. Try again in a minute."**: *Save online* within a minute of the last
  upload. Not an error. The app tries once more by itself after the wait; if it is closed before that, the newer
  game is safe on the device and goes up at the next start. Replacing another device's fresh save is never tried again
  by itself: the player presses again.
  Changing device within that minute: what was played after the last upload is still only on the first device, so
  playing on from the online save on the second one gives a conflict when the first is used again.
- Each account sees only its own save (row-level security on `auth.uid()`).

More → Rates shows the exp and drop rate **read-only**: the owner sets them for every player in the database
(`public.ragnarok_game_settings`, below). The app reads them at the start and each time it comes back to the front (no
sign-in needed), keeps the last value it got in the save (`settings.ratesFrom`), and uses 100 % / 100 % if it never
got one. Time away is always made up with the rates in the save first; new rates apply after.

## The live project (2026-12-01)

Online save is **live** in the owner's existing Supabase project **curriculum-vitae** (ref `sudfxyhjksqjmarwcevp`,
region ap-southeast-1, account voanhduy1710). That project also runs the owner's CV site (`topcv`, `gift_photos`,
`gift_content`, `contact_messages`, `cv_preferences`, the `gift-photos` bucket, its own users). RO Idle shares the
database and the sign-in service with it, so:

- **Everything RO Idle creates starts with `ragnarok_`**: tables `ragnarok_saves`, `ragnarok_save_history`,
  `ragnarok_game_settings`; sequence `ragnarok_saves_revision_seq`; functions `public.ragnarok_get_save`,
  `public.ragnarok_upload_save`, `private.ragnarok_upload_save_impl`, `private.ragnarok_saves_keep_history`,
  `private.ragnarok_game_settings_touch`; table
  `private.ragnarok_save_limits`; their policies, triggers, indexes and constraints. The schema `private`
  is created only `if not exists` and is never dropped. Never change or drop anything of the CV site.
- **Migration history is shared** (`supabase_migrations.schema_migrations`). The CV site's 5 versions have
  comment-only placeholder files here (`supabase/migrations/*_cv_project_placeholder.sql`) so that `supabase db push`
  sees the history in step and applies only RO Idle's files. Never put SQL in them and never run
  `supabase migration repair` on those versions.
- **Sign-ups are on for the whole project** (`disable_signup = false`, `mailer_autoconfirm = true`, minimum password
  6), because players make their accounts in the app. Audit before switching them on: no CV table or storage
  policy gives an ordinary signed-in user anything of the CV site (admin policies need `app_metadata.role = 'admin'`,
  which users cannot set themselves). The only thing a new account can do on the CV side is keep its own single row
  in `cv_preferences` (its own colour choice). For the owner to decide: `anon` and `authenticated` hold TRUNCATE,
  TRIGGER and REFERENCES on `topcv`, `gift_photos` and `gift_content` (not reachable through the Data API, but
  `revoke truncate, trigger, references on public.topcv, public.gift_photos, public.gift_content from anon,
  authenticated;` would close it).
- **Rates row:** `exp_rate = 500`, `drop_rate = 500` (×5 / ×5, owner 2026-12-01). The migration seeds 100/100; the
  owner's value was set afterwards.
- **app.json** carries the project URL and the **publishable** key (`sb_publishable_…`; the app speaks plain
  `fetch`, which works with it). Never commit the secret keys, the service role key, the database password or the
  access token.

## Owner's tasks on the live project

- **Change the rates:** *Table Editor → `ragnarok_game_settings`*, one row (`id` 1), `exp_rate` / `drop_rate` in
  percent (100 = the real game, 500 = ×5; 1 to 100,000); `updated_at` sets itself. Or in the *SQL editor*:

  ```sql
  update public.ragnarok_game_settings set exp_rate = 500, drop_rate = 500 where id = 1;
  ```

  Players get them the next time the app starts or comes back to the front; nobody can change them from the app.
- **See how full the online save is**, and change how many players may have one: *Limits* below.
- **Never run `supabase config push`.** It would send `supabase/config.toml` (a local site address, `127.0.0.1`, and
  its own sign-in settings) to the project, and the CV site shares those sign-in settings: its login and its emails
  could stop working. Only `supabase db push` is used here. Change sign-in settings in the dashboard.
- **Claude Code / MCP:** `.mcp.json` in the repository root starts the Supabase MCP server for this project and
  reads the token from the environment variable `RO_SUPABASE_ACCESS_TOKEN`. Set it once for your Windows user
  (PowerShell; paste your voanhduy1710 personal access token from supabase.com → Account → Access Tokens), then
  open a new terminal:

  ```
  setx RO_SUPABASE_ACCESS_TOKEN "<your sbp_ token>"
  ```
- **Schema changes** are files in `supabase/migrations/` with the `ragnarok_` prefix, applied with
  `supabase link --project-ref sudfxyhjksqjmarwcevp` and `supabase db push` (run `supabase db push --dry-run` first:
  it must list only RO Idle's new files). The CLI on the builder's PC is signed in to another account: give it the
  token for that one shell only (`$env:SUPABASE_ACCESS_TOKEN = ...`), never `supabase login`.
- **Access-rule test against the live project:** put a secret key (`sb_secret_…`, *Settings → API Keys*) as the only
  line of `secrets/supabase-service-role.txt` (git-ignored), run `$env:ONLINE_TEST='1'; npx vitest run
  tools/online-test` (it creates three throw-away users, checks `ragnarok_saves`, `ragnarok_save_history`,
  `ragnarok_game_settings`, then deletes them; it also re-saves the rates row with the same numbers, which moves
  `updated_at`; it needs 2 free places for online saves, so with 9 or more real saves it fails with `too_many_saves`), then delete the key file. Without `ONLINE_TEST=1` it is always skipped.
- **Security Advisor** (*Advisors*): no warning about the `ragnarok_` objects should appear.
- **Password reset** has no screen in the app: *Authentication → Users*.
- Still to do by hand: the phone ↔ exe round trip on real devices with a release build.

## Limits

Set by `supabase/migrations/20261222120000_ragnarok_save_limits.sql`, to bound the room that stored saves take in the
database the CV site shares (free plan: 500 MB, after that it only allows reading):

- **One save is at most 2,000,000 bytes.** A made-up save with 50,000 pieces of gear is about 613,000 bytes.
- **At most 10 online saves.** Checked only when an account uploads for the first time. A player who already has an
  online save is never refused by it, not even when the number is lowered below the saves there are.
- **One upload a minute per account.** An online save is not overwritten within 60 seconds of the account's last
  accepted upload. A first upload never waits, and a refused try does not start the minute again.
- **10 old copies** of each save are kept, as before.

Together that is 10 × 11 × 2,000,000 = 220,000,000 bytes of saves. Measured on a local Postgres 17, 10 completely full
accounts took 237 MB on disk after a cleanup, and 445 MB right after filling them, before it. Real saves are far
smaller. Deleting only a save (not the account) frees its place but leaves up to 10 old copies, which the number of
online saves does not count, so they come on top.

**What the pause does.** Every upload leaves the text it replaced behind on disk until the database cleans it up, so an
account uploading without a break could fill the database in under a minute (without the pause, 176 uploads in 32 s
made it 661 MB). Measured on a local Postgres 17 with the pause and saves of 2,000,000 bytes: one account trying as fast as
it could for 65 s got 2 uploads in and the database grew by 6 MB; 10 accounts at once, 63 MB. With one upload per
pause for 60 uploads, and the cleanup sped up in step, the database of one account stayed at 40 to 44 MB.

**Calculated, not measured:** at most 1,440 uploads a day per account, each writing about 4 MB (the save and the old
copy): about 5.8 GB written a day by one account, 58 GB by 10. The cleanup makes that room usable again, so the
database should stay near the size above (roughly 350 MB for 10 such accounts). Measured for 9 minutes only, with 10
completely full accounts that kept uploading: 447 MB right after filling, then 263 MB, then 306 to 367 MB, highest at the
end. With the CV site's own data on top, that deliberate case leaves little room under 500 MB. If the cleanup did not run or was
held up (a query left open for hours), one account could still pass 500 MB in about 2 hours, 10 accounts in about 12 minutes.

**What the limits do not stop:** somebody using several accounts at once (at most as many as there are online saves),
or taking all free places with throw-away accounts; very large requests that are refused only after they arrive; and
writing to other tables a signed-in user may write to (the CV site's `cv_preferences`, the sign-in service's own
user data).

**Look first** (*SQL editor*; it only reads, and gives two numbers and no player data): the largest save in bytes,
old copies included, and the number of online saves.

```sql
select
  (select max(octet_length(t.save))
   from (select save from public.ragnarok_saves union all select save from public.ragnarok_save_history) t
  ) as largest_save_bytes,
  (select count(*) from public.ragnarok_saves) as number_of_saves;
```

Run it before the migration is applied: over 2,000,000, the migration stops with a message and changes nothing. If
there are already 10 saves or more, new players are refused at once until the number is raised.

**Change the number of online saves, or the pause** (*SQL editor*; the number counts from the next first upload on, the
pause from the next upload):

```sql
update private.ragnarok_save_limits set max_saves = 15 where id = 1;
update private.ragnarok_save_limits set min_seconds_between_uploads = 120 where id = 1;
```

That row is the only place. `max_saves = 0` closes online save to new players; `min_seconds_between_uploads = 0` switches
the pause off (at most 86400, a day). Keep the pause well under 20 minutes, the time between two automatic uploads. Removing an account (*Authentication → Users*)
removes its save and old copies and frees its place.

**Release order: the app first, the database second.** The new app works with the old database. An app from before
the limits does not know the new refusals: it shows "the server refused (HTTP 400: too_many_saves)", does not
pause, and sends the whole save again every 20 minutes and each time it is hidden. After an upload less than a
minute ago (hiding the app twice, *Save online* twice) it shows "failed: the server refused (HTTP 400:
upload_too_soon)" and does not try again after the minute, only at its next ordinary upload. No game is lost by it.

**If the migration stops with "lock timeout"**, something was reading the saves for more than 5 seconds. Nothing was
changed; run it again.

**Undo** (*SQL editor*): run the whole of `supabase/undo/20261222120000_ragnarok_save_limits.sql`. It puts back the first
version of the upload function and its limit of 8,000,000 characters, and removes the number of online saves and the pause; no save
is touched. The migration stays in the shared migration history, so `supabase db push` will not apply it a second
time: to have the limits back, copy it to a new migration file with a later date.

## A paused project

On the free plan a project with no activity for about a week is **paused**. The game keeps running and the save
on each device is untouched; More → Online save says "the online save server is paused". To resume: supabase.com
→ the project → *Restore project* (takes a few minutes). Nothing else needs doing; the next automatic upload works.

## Restoring an older online save

Every upload that replaces the online save, and every delete of it, first copies the old one into
`ragnarok_save_history` (the newest 10 are kept; `archived_by` says which).
To bring one back, in the dashboard's *SQL editor* (as the owner):

```sql
-- 1. Find it: newest first.
select id, revision, device, app_version, updated_at, summary
from public.ragnarok_save_history
order by id desc;

-- 2. Put it back as the online save (a new revision, so every device sees it changed).
update public.ragnarok_saves s
set save = h.save, save_version = h.save_version, game_clock_ms = h.game_clock_ms, device = h.device,
    app_version = h.app_version, summary = h.summary, revision = nextval('public.ragnarok_saves_revision_seq'),
    updated_at = now()
from public.ragnarok_save_history h
where h.id = <the id from step 1> and s.user_id = h.user_id;
```

Then on the device: More → Online save → *Load online*. (The update itself is copied into the history too.)

Each device also keeps the game a *Load online* replaced, in its local file `before-online-load`.

## How it works (for the builder)

- **Rates** (`supabase/migrations/20261201090000_ragnarok_game_settings.sql`): `ragnarok_game_settings`, one row (check `id = 1`),
  rates 1 to 100,000; RLS on, `select` granted to `anon` and `authenticated` with a `using (true)` policy, no write
  privilege or policy for either; a trigger (`private.ragnarok_game_settings_touch`) sets `updated_at` on every update. The
  app (`online/rates-sync.ts`) reads it with a GET on `/rest/v1/ragnarok_game_settings` and the publishable key, and applies
  it with game-core's `setRates { from: updated_at }` once the game is not loading or making up time away.
- **Database** (`supabase/migrations/20261123200952_ragnarok_saves.sql`): `ragnarok_saves` (one row per user), `ragnarok_save_history`
  (a trigger archives the old row before every update and delete and keeps 10; summaries are limited to 4 KB).
  Row-level security on both; signed-in users may only read their own rows; there is no write privilege or
  policy at all. Revisions come from one sequence for all rows (`ragnarok_saves_revision_seq`), so a revision is never
  given twice, not even after a save is deleted and made again. Writes go through `public.ragnarok_upload_save(...)`, a
  security-invoker wrapper around `private.ragnarok_upload_save_impl(...)` (security definer, empty `search_path`, acts
  only on `auth.uid()`; the `private` schema is not exposed by the Data API, which keeps advisor lint 0029
  quiet). It refuses with `conflict` when the stored revision is not the one the device expected and with
  `older_format` when the device's save version is older than the stored one, with `save_too_large` over 2,000,000 bytes,
  and with `too_many_saves` when an account without a save finds no place left. First uploads lock the one row of
  `private.ragnarok_save_limits` (no rights for any API role), so two at once cannot both take the last place. An overwrite sooner than `min_seconds_between_uploads` (same row) after
  the stored `updated_at` is refused with `upload_too_soon`, its `details` the seconds left; `conflict` and `older_format`
  are said first. The time is `clock_timestamp()`, read with the row locked, for the check and for `updated_at`. `ragnarok_get_save()` (security invoker,
  RLS) returns the row and the server's clock. `execute` is granted to `authenticated` only.
- **App** (`apps/mobile/src/online/`):
  - `backend.ts`: the `OnlineBackend` interface and its error kinds (`conflict`, `older_format`, `save_too_large`,
    `too_many_saves`, `upload_too_soon`, `unloadable`, `wrongLogin`, `offline`, `paused`, `expired`, `other`).
  - `supabase-backend.ts`: the real one, plain `fetch` to GoTrue (`/auth/v1/token`, `/auth/v1/signup`) and PostgREST
    (`/rest/v1/rpc/ragnarok_get_save`, `/rest/v1/rpc/ragnarok_upload_save`). HTTP 540/503 → `paused`; no answer → `offline`;
    400 `invalid_grant`/`invalid_credentials` → `wrongLogin`; 401 / expired JWT that a refresh cannot cure →
    `expired`.
  - `session-storage.ts` (phone: a private file) / `session-storage.web.ts` (browser and exe: `localStorage`): the
    session and, beside it, `state`: the account this device stays signed in to, and why online saving stopped
    (`stop-store.ts`, no secret). No session at the start although an account is kept: the server ended it.
    Follow-up: expo-secure-store on the phone when a native rebuild is due.
  - `online-save.ts`: Save online / Load online / automatic upload / the offer, using
    `decideSync` (`sync-decision.ts`). The local save file's envelope carries an `online` link: the account
    (user id), `baseRevision` (the online revision the game descends from) and `unanswered` (a fingerprint of an
    upload whose answer never came, so it is recognised as this device's own even after a restart). A link to
    another account counts as none. An import or "undo import" writes no link, so the next upload asks before
    replacing the online save. Before every upload the save text is read back with `parseSave`, as the local save does;
    a game that would not load again is not sent. That, `save_too_large` and `too_many_saves` pause automatic upload
    (`UPLOAD_STOPS` in `online-messages.ts`). `upload_too_soon` is no failure: one more try waits for the time the
    server named (`retryAfter`), and automatic uploads send nothing meanwhile. `unanswered` stays until an upload is
    accepted, so a start that finds it, with the online save still at `baseRevision`, uploads the newer game. A never-synced save file is byte for byte what earlier builds wrote.
    After "Load online" the local file is stamped with the time still to make up (a restart makes it up again),
    and uploads wait until the game loop has made it up.
  - **Looking again**: `lookAgain` asks for the revision alone (`GET /rest/v1/ragnarok_saves?select=revision`, the own row
    by row-level security) and, only when it is a new one, for the columns that describe the save. The save itself is
    asked for only by a load, by an upload refused as `conflict`, and by a look while an upload of this device is
    unanswered (its text tells whether the online save is that upload). `front-look.ts` says when: the app comes to the
    front (phone: app state; exe and browser: shown again, the keyboard back after a minute or more, the PC awake after a
    sleep), at the earliest a minute after the last answer (the server takes one upload a minute, so nothing can be new
    before); after a look without an answer again after 1, 2, 5, 10 and then every 20 minutes, or when the device says
    the network is back. Never while the app is not in front. The window itself waits for a free moment (`ui/free-moment.ts`).
  - `auto-upload.ts`: every `tuning.onlineAutosaveIntervalMs` (20 minutes) while the app is in front, when it
    leaves the front, and when the exe quits (through `addQuitFlush`; the shell waits at most 3 s for the whole
    flush, the upload itself at most 2 s). Known to be another device's save (`conflict`), nothing is sent.
  - **Stops**: `OnlineStatus.stop` in `online-save.ts` holds the cause and whether the player has read it. An upload or a
    load that works ends each of them; a look at the online save also ends those a look can judge (another device, newer
    version). `OnlineStopDialog.tsx` says it, `screens/saving-alert.ts` marks the More tab.
  - **Signing out** posts `/auth/v1/logout?scope=local`; without the scope the sign-in service ends every session of the
    account. An access token already handed out goes on working until it runs out (an hour).
  - `http-stand-in.ts`, for tests: the fake server spoken to over HTTP paths, with the sign-in service's rules for sessions
    (access tokens of an hour, refresh tokens used once, the scopes of signing out), so that `supabase-backend.ts` itself
    is tested with two devices (`sign-out.test.ts`).
  - `fake-backend.ts`: the in-memory server the tests use. In a development browser build (`pnpm mobile:web`),
    adding `?online=fake` to the address puts it behind More → Online save (owner rates 200 / 150, account
    `owner@example.com` / `secret1`, or make one), so the screens can be checked without a project. Exported
    builds ignore it (`__DEV__` is false).
  - `rates-sync.ts`: reads `ragnarok_game_settings` (no sign-in) and applies it with `setRates { from }` when the game is
    free; `ratesCommand` is the pure rule (server rates; else keep the last ones; else 100/100).
- **Tests**: `apps/mobile/src/online/*.test.ts` (fake server, mocked fetch),
  `apps/mobile/src/screens/more/online-save.render.test.tsx`, and `tools/online-test/rls.test.ts` (real project,
  skipped without the key file and project URL).
