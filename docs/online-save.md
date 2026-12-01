# Online save (stage 7)

One save shared by the phone and the exe, kept in a Supabase project (free plan). The game never needs it to play:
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
- Each account sees only its own save (row-level security on `auth.uid()`).

More → Rates shows the exp and drop rate **read-only**: the owner sets them for every player in the database
(`public.ragnarok_game_settings`, below). The app reads them at the start and each time it comes back to the front (no
sign-in needed), keeps the last value it got in the save (`settings.ratesFrom`), and uses 100 % / 100 % if it never
got one. Time away is always made up with the rates in the save first; new rates apply after.

## Needs the owner's project

Everything is built and tested against an in-memory fake server, and both migrations were applied to a local
Postgres (PGlite) with stand-ins for Supabase's roles, where the access rules held. Nothing has talked to a real
project yet. Until the owner does the steps below, every build says "Online save is not set up in this build" in
More, makes no network call, and plays at 100 % / 100 % (or the last rates it got).

| What | Where |
|---|---|
| Create the Supabase project | supabase.com dashboard (step 1) |
| Project URL and publishable (anon) key | `apps/mobile/app.json` → `expo.extra.supabaseUrl`, `expo.extra.supabaseAnonKey` (step 2; empty now) |
| Apply both migrations | `supabase link` + `supabase db push` (step 4) |
| Sign-ups on, email confirmation off | Dashboard → Authentication (step 5) |
| The rates | Dashboard → Table Editor → `ragnarok_game_settings` (step 6) |
| Service role key on this PC (for the access-rule test only) | `secrets/supabase-service-role.txt` (git-ignored, step 3) |
| Security advisor, real-device round trip (phone ↔ exe) | Steps 7 and 8 |

## Owner's steps

1. **Create the project.** supabase.com → sign in → *New project*. Name `ro-idle`, region **Southeast Asia
   (Singapore)**, a database password of your choice (keep it in your password manager; the app never needs it).
   Free plan.
2. **Copy the two public values into the app.** *Project Settings → API keys* (and *Data API* for the URL):
   - *Project URL* (`https://<20 letters>.supabase.co`) → `apps/mobile/app.json` → `expo.extra.supabaseUrl`.
   - *Publishable key* (`sb_publishable_…`, or the legacy *anon public* key) → `expo.extra.supabaseAnonKey`.

   These two are not secrets (the database's access rules protect the data) and are committed. Never put the
   *service role* / *secret* key or the database password in app.json or in any committed file.
3. **Service role key for the access-rule test (this PC only, optional).** Same page, *service_role* (or a
   *secret* key `sb_secret_…`) → save it as the only line of `secrets/supabase-service-role.txt` in the repository
   root. `secrets/` is git-ignored. Delete the file whenever you like; the test then skips itself.
4. **Apply the database migrations** from the repository root:

   ```
   supabase login                      # once on this PC (opens the browser)
   supabase link --project-ref <the 20 letters of the project URL>
   supabase db push                    # applies supabase/migrations/*.sql: ragnarok_saves, then ragnarok_game_settings
   ```

   `db push` asks for the database password from step 1. Never type schema changes into the dashboard: every
   change is a file in `supabase/migrations/`. (Editing the *rates row* in step 6 is data, not schema: that is fine.)
5. **Accounts.** *Authentication → Sign In / Providers*: **Allow new users to sign up: on** (players make their
   account in the app); under *Email*: **Confirm email: off** (otherwise each new player must click a link in an
   email before signing in; the app handles that too, but the free plan sends only a few emails an hour). *Leaked
   password protection* may stay on. No password-reset screen exists in the app: reset a password in
   *Authentication → Users*.
6. **Set the rates.** *Table Editor → `ragnarok_game_settings`*: one row (`id` 1) with `exp_rate` and `drop_rate` in
   percent (100 = the real game, 200 = ×2; 1 to 100,000). Edit the numbers and save; `updated_at` sets itself.
   Or in the *SQL editor*:

   ```sql
   update public.ragnarok_game_settings set exp_rate = 200, drop_rate = 150 where id = 1;
   ```

   Players get the new rates the next time the app starts or comes back to the front. Nobody can change them
   from the app (no write privilege or policy for `anon` / `authenticated`).
7. **Check.** Run `ONLINE_TEST=1 npx vitest run tools/online-test` (Git Bash; in PowerShell
   `$env:ONLINE_TEST='1'; npx vitest run tools/online-test`) with the key file in place: it creates three
   throw-away users, checks the access rules of `ragnarok_saves`, `ragnarok_save_history` and `ragnarok_game_settings`, two uploads at once,
   and that deleting a user with a save works, then deletes them (it also re-saves the rates row with the same
   numbers, which moves `updated_at`). Without `ONLINE_TEST=1` the test is always skipped, so an ordinary
   `pnpm test` never touches the project. Then *Advisors → Security Advisor*: no warning about `ragnarok_saves`,
   `ragnarok_save_history`, `ragnarok_game_settings`, `ragnarok_get_save` or `ragnarok_upload_save` should remain.
8. Build the app (APK and exe) with the filled app.json, make an account on one device, sign in on the other.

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
  `older_format` when the device's save version is older than the stored one. `ragnarok_get_save()` (security invoker,
  RLS) returns the row and the server's clock. `execute` is granted to `authenticated` only.
- **App** (`apps/mobile/src/online/`):
  - `backend.ts`: the `OnlineBackend` interface and its error kinds (`conflict`, `older_format`, `wrongLogin`,
    `offline`, `paused`, `expired`, `other`).
  - `supabase-backend.ts`: the real one, plain `fetch` to GoTrue (`/auth/v1/token`, `/auth/v1/signup`) and PostgREST
    (`/rest/v1/rpc/ragnarok_get_save`, `/rest/v1/rpc/ragnarok_upload_save`). HTTP 540/503 → `paused`; no answer → `offline`;
    400 `invalid_grant`/`invalid_credentials` → `wrongLogin`; 401 / expired JWT that a refresh cannot cure →
    `expired`.
  - `session-storage.ts` (phone: a private file) / `session-storage.web.ts` (browser and exe: `localStorage`).
    Follow-up: expo-secure-store on the phone when a native rebuild is due.
  - `online-save.ts`: Save online / Load online / automatic upload / the offer at the start, using
    `decideSync` (`sync-decision.ts`). The local save file's envelope carries an `online` link: the account
    (user id), `baseRevision` (the online revision the game descends from) and `unanswered` (a fingerprint of an
    upload whose answer never came, so it is recognised as this device's own even after a restart). A link to
    another account counts as none. An import or "undo import" writes no link, so the next upload asks before
    replacing the online save. A never-synced save file is byte for byte what earlier builds wrote.
    After "Load online" the local file is stamped with the time still to make up (a restart makes it up again),
    and uploads wait until the game loop has made it up.
  - `auto-upload.ts`: every `tuning.onlineAutosaveIntervalMs` (20 minutes) while the app is in front, when it
    leaves the front, and when the exe quits (through `addQuitFlush`; the shell waits at most 3 s for the whole
    flush, the upload itself at most 5 s).
  - `fake-backend.ts`: the in-memory server the tests use. In a development browser build (`pnpm mobile:web`),
    adding `?online=fake` to the address puts it behind More → Online save (owner rates 200 / 150, account
    `owner@example.com` / `secret1`, or make one), so the screens can be checked without a project. Exported
    builds ignore it (`__DEV__` is false).
  - `rates-sync.ts`: reads `ragnarok_game_settings` (no sign-in) and applies it with `setRates { from }` when the game is
    free; `ratesCommand` is the pure rule (server rates; else keep the last ones; else 100/100).
- **Tests**: `apps/mobile/src/online/*.test.ts` (fake server, mocked fetch),
  `apps/mobile/src/screens/more/online-save.render.test.tsx`, and `tools/online-test/rls.test.ts` (real project,
  skipped without the key file and project URL).
