# Online save (stage 7)

One save shared by the phone and the exe, kept in a Supabase project (free plan). The game never needs it to play:
without network, without a project, or signed out, everything runs on the device's own save as before.

## Needs the owner's keys / project

Everything below is built and tested against an in-memory fake server; none of it has talked to a real project
yet. These parts wait for the owner:

| What | Where | Until it is done |
|---|---|---|
| Create the Supabase project (region Singapore) | supabase.com dashboard | Nothing online exists. |
| Project URL and publishable (anon) key | `apps/mobile/app.json` → `expo.extra.supabaseUrl`, `expo.extra.supabaseAnonKey` (both empty now) | Every build says "Online save is not set up in this build" in More and makes no network call. |
| Apply the migration | `supabase link` + `supabase db push` (below) | Sign-in would work but every save call fails ("the server refused"). |
| The owner's login (email + password) | Dashboard → Authentication → Users → Add user | Nobody can sign in. |
| Sign-ups off, email confirmation off | Dashboard → Authentication (below) | Anyone with the app could make an account (they still see only their own save). |
| Service role key on this PC | `secrets/supabase-service-role.txt` (git-ignored) | `tools/online-test/rls.test.ts` is skipped (it also needs `ONLINE_TEST=1`). |
| Security advisor run, Opus review of the migration on the real project | Dashboard → Advisors, or `supabase db advisors` (CLI 2.81.3+) | Plan Task 4's last two checks stay open. |
| Real-device round trip (phone ↔ exe) and the state-hash check | Plan Task 5, last steps | — |

## Owner's steps

1. **Create the project.** supabase.com → sign in → *New project*. Name `ro-idle`, region **Southeast Asia
   (Singapore)**, a database password of your choice (keep it in your password manager; it is not needed by the
   app). Free plan.
2. **Copy the two public values into the app.** *Project Settings → API* (or *Data API*):
   - *Project URL* (`https://<20 letters>.supabase.co`) → `apps/mobile/app.json` → `expo.extra.supabaseUrl`.
   - *Publishable key* (or the legacy *anon public* key) → `expo.extra.supabaseAnonKey`.

   These two are not secrets (the database's access rules protect the data) and are committed. Never put the
   *service role* / *secret* key in app.json.
3. **Service role key for the access-rule test (this PC only).** Same page, *service_role* (or a *secret* key) →
   save it as the only line of `secrets/supabase-service-role.txt` in the repository root. `secrets/` is
   git-ignored. Delete the file whenever you like; the test then skips itself.
4. **Apply the database migration** from the repository root:

   ```
   supabase login                      # once on this PC (opens the browser)
   supabase link --project-ref <the 20 letters of the project URL>
   supabase db push                    # applies supabase/migrations/*_saves.sql
   ```

   `db push` asks for the database password from step 1. Never type schema changes into the dashboard: every
   change is a file in `supabase/migrations/`.
5. **Make the owner's login.** *Authentication → Users → Add user → Create new user*: your email and a password,
   tick *Auto Confirm User*. You type these once on the phone and once in the exe (More → Online save → Sign in).
6. **Switch sign-ups off.** *Authentication → Sign In / Providers*: turn off *Allow new users to sign up*; under
   *Email*, turn off *Confirm email*. No password-reset screen exists in the app: reset it here if needed.
7. **Check.** Run `ONLINE_TEST=1 npx vitest run tools/online-test` (Git Bash; in PowerShell
   `$env:ONLINE_TEST='1'; npx vitest run tools/online-test`) with the key file in place: it creates three
   throw-away users, checks the access rules, two uploads at once, and that deleting a user with a save works,
   then deletes them. Without `ONLINE_TEST=1` the test is always skipped, so an ordinary `pnpm test` never touches
   the project. Then *Advisors → Security Advisor*: no warning about `saves`,
   `save_history`, `get_save` or `upload_save` should remain.
8. Build the app (APK and exe) with the filled app.json.

## A paused project

On the free plan a project with no activity for about a week is **paused**. The game keeps running and the save
on each device is untouched; More → Online save says "the online save server is paused". To resume: supabase.com
→ the project → *Restore project* (takes a few minutes). Nothing else needs doing; the next automatic upload works.

## Restoring an older online save

Every upload that replaces the online save, and every delete of it, first copies the old one into
`save_history` (the newest 10 are kept; `archived_by` says which).
To bring one back, in the dashboard's *SQL editor* (as the owner):

```sql
-- 1. Find it: newest first.
select id, revision, device, app_version, updated_at, summary
from public.save_history
order by id desc;

-- 2. Put it back as the online save (a new revision, so every device sees it changed).
update public.saves s
set save = h.save, save_version = h.save_version, game_clock_ms = h.game_clock_ms, device = h.device,
    app_version = h.app_version, summary = h.summary, revision = nextval('public.saves_revision_seq'),
    updated_at = now()
from public.save_history h
where h.id = <the id from step 1> and s.user_id = h.user_id;
```

Then on the device: More → Online save → *Load online*. (The update itself is copied into the history too.)

Each device also keeps the game a *Load online* replaced, in its local file `before-online-load`.

## How it works (for the builder)

- **Database** (`supabase/migrations/20261123200952_saves.sql`): `saves` (one row per user), `save_history`
  (a trigger archives the old row before every update and delete and keeps 10; summaries are limited to 4 KB).
  Row-level security on both; signed-in users may only read their own rows; there is no write privilege or
  policy at all. Revisions come from one sequence for all rows (`saves_revision_seq`), so a revision is never
  given twice, not even after a save is deleted and made again. Writes go through `public.upload_save(...)`, a
  security-invoker wrapper around `private.upload_save_impl(...)` (security definer, empty `search_path`, acts
  only on `auth.uid()`; the `private` schema is not exposed by the Data API, which keeps advisor lint 0029
  quiet). It refuses with `conflict` when the stored revision is not the one the device expected and with
  `older_format` when the device's save version is older than the stored one. `get_save()` (security invoker,
  RLS) returns the row and the server's clock. `execute` is granted to `authenticated` only.
- **App** (`apps/mobile/src/online/`):
  - `backend.ts`: the `OnlineBackend` interface and its error kinds (`conflict`, `older_format`, `wrongLogin`,
    `offline`, `paused`, `expired`, `other`).
  - `supabase-backend.ts`: the real one, plain `fetch` to GoTrue (`/auth/v1/token`) and PostgREST
    (`/rest/v1/rpc/get_save`, `/rest/v1/rpc/upload_save`). HTTP 540/503 → `paused`; no answer → `offline`;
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
  - `fake-backend.ts`: the in-memory server the tests use.
- **Tests**: `apps/mobile/src/online/*.test.ts` (fake server, mocked fetch),
  `apps/mobile/src/screens/more/online-save.render.test.tsx`, and `tools/online-test/rls.test.ts` (real project,
  skipped without the key file and project URL).
