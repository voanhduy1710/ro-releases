# Stage 7 — Exe and Online Save Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The same game as a Windows exe that updates itself, and one save shared between phone and exe through
Supabase, released as 1.0.0 for both.

**Architecture:** `apps/mobile` is exported for the web (react-native-web, Skia's CanvasKit build). `apps/desktop`
is a small Electron shell that serves that export from a private `app://` address in a portrait window and adds
what a browser page cannot do: a save file on disk, self-update, staying alive while minimised. Online save is one
row per user in a Supabase table protected by row-level security; the app logs in with email and password and
uploads through one database function that refuses to overwrite a save it has not seen.

**Tech Stack:** Expo web export (Metro), react-native-web, `@shopify/react-native-skia` web (CanvasKit WASM),
Electron + electron-builder (NSIS) + electron-updater (Orca pins electron 43, electron-builder 26,
electron-updater 6 — use the current stable of each), `@supabase/supabase-js`, Supabase CLI for migrations.

**Spec:** `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md` (sections 4, 5, 8, 9).
**Contract:** `docs/superpowers/plans/2026-11-20-roadmap-and-contract.md` Part A (A1, A6, A7).

## Needs the owner

1. **Say yes to "one UI for both"** — the design records that showing the phone's screens inside the exe through
   react-native-web was offered and not objected to, but never explicitly approved (design section 4).
2. **Create the Supabase account and project** (free plan): at supabase.com, new project, region Singapore, a
   database password of your choice. Then give the builder: the project reference (the 20 letters in the project
   URL) and the database password, or run `supabase login` once on this PC yourself.
3. **Choose the login** for the game: an email address and a password. You type them once on the phone and once in
   the exe.
4. **Put two secrets in place** (never in git): `secrets/supabase-service-role.txt` (Project Settings → API →
   service role key; used only by the access-rule test on this PC) and the update token from stage 3
   (`secrets/update-token.txt`; renew it if it has expired).
5. **First install of the exe:** Windows SmartScreen will say "Windows protected your PC" because the installer is
   not signed with a paid certificate. Click *More info → Run anyway*. Updates after that install silently.
6. Know this about the free plan: a project with no activity for about a week is paused and must be resumed by
   hand in the dashboard (check the current terms when creating it). The save on your devices is unaffected; only
   online save stops until you resume.

## Risks, and the cheapest early test for each

| Risk | Early test | Where |
|---|---|---|
| Skia on react-native-web inside Electron: CanvasKit must load its `.wasm` (it will not load from a `file://` page), sprite layers with rotation, scale and tint must look the same as on Android, and 12 + 12 sprites must stay smooth. | Stage 3 Task 3 already ran the sprite test screen in Chrome. Here: the same screen inside a bare Electron window served from `app://`, before anything else is built. | Task 1 last step, Task 2 first step |
| Native-only modules used since stage 3 (file system, intent launcher, notifications, document picker, clipboard) break the web bundle. | `expo export --platform web` must finish and the page must reach the Fight screen with no red error; every native module gets a `.web.ts` twin. | Task 1 |
| electron-updater against a **private** GitHub repository needs a token inside the exe, and its GitHub provider reads only the latest release — which must therefore always carry the exe files. | Update from a local folder first (no GitHub), then one real round trip with a throw-away version. | Task 3 |
| An old app version, or a device that was offline for days, overwrites a newer online save. | The upload function checks a revision number and the save format version in the database, not in the app. Tests against the real project. | Task 4, Task 5 |
| Access rules written wrongly expose or lock the save. | A test with two throw-away users and one anonymous client against the real project; reviewed on Opus (owner's model policy: access-rule audits). | Task 4 |
| Phone and exe produce different numbers from the same save (two JavaScript engines). | Advance one fixed save by one hour on both; compare a hash of the state. | Task 5 |
| Installer size (~250 MB with art) and unsigned-exe warnings. | Measured and written down in Task 3; accepted for a one-person game. | Task 3 |

## Order and parallel work

- **Track A (exe, sequential):** 1 → 2 → 3.
- **Track B (online, sequential):** 4 → 5. Independent of Track A until Task 5's last steps, which need Task 2's
  window to test the exe side. Two agents can run A and B at the same time.
- Task 6 last.

## Global Constraints

- Tunables are written in CAPITALS in this plan so they stand out; in code they are camelCase fields of stage 2's
  `tuning` object (`SEARCH_PATH_FACTOR` → `tuning.searchPathFactor`).
- The game still works with no network (design anti-goal). Online save and update checks fail quietly with one
  line of status; they never block play or loading.
- One codebase for screens: no screen is rewritten for the exe. Differences live in files named `*.web.ts(x)` or
  behind `Platform.OS === 'web'`, and in `apps/desktop`.
- Portrait window on the exe: the content area keeps a 9 : 16 shape.
- The repository stays private. No key, token or password in git: `secrets/` is git-ignored. The Supabase URL and
  its publishable (anon) key are not secrets and are committed in `apps/mobile/app.json` under `extra`.
- "The newest wins, and the app warns before overwriting a newer save" (design 8), exactly.
- Automatic upload "every 15 to 30 minutes" (design 8): fixed at 20.
- Every release from 1.0.0 on carries both the APK and the exe files under one tag `v<version>`.
- Database changes exist only as SQL files in `supabase/migrations/`, applied with the CLI — never typed into the
  dashboard. The implementer loads the `supabase` and `supabase-postgres-best-practices` skills before writing SQL.
- Commits carry no Claude / AI attribution. Subagents do not run git.

## Review Focus

1. **The same account is open on phone and exe at the same time:** neither silently overwrites the other; the
   second one to upload is told and automatic upload stops until the player chooses. → Task 5 test.
2. **Network drops in the middle of an upload or a download:** the local save and the online save are each either
   the old or the new one, never half; the next attempt works. → Task 5 test.
3. **Two exe windows:** starting the exe twice shows the first window instead of running a second game on the same
   save file. → Task 2 test.
4. **The online save was made by a newer app version:** this device says "update first", does not load it and
   cannot overwrite it. → Task 4 and Task 5 tests.
5. **Wrong password, signed-out session, paused project:** a clear message in More, the game keeps running, and
   the local save is untouched. → Task 5 test.

---

### Task 1: Web build of the app — difficulty 6/10

**Files:** `apps/mobile/{app.json,metro.config.js,package.json}`, `apps/mobile/web/index.html` (if a custom shell
is needed), `apps/mobile/src/render/skia-web.ts`, `.web.ts` twins:
`src/save/save-storage.web.ts`, `src/app-update/use-app-update.web.ts`, `src/notify/notify.web.ts`,
`src/save/export-import.web.ts`, `src/platform/host.ts`; `apps/mobile/scripts/check-web-export.mjs`.

**Interfaces — produces:**
- Root script `pnpm web:export` → `apps/mobile/dist/` (single-page output, `web.output: "single"`), with
  `canvaskit.wasm` in it and every game asset as a hashed file.
- `loadSkia(): Promise<void>` — on web calls Skia's `LoadSkiaWeb` with the wasm path relative to the page; the app
  root renders the fight scene only after it resolves. No-op on Android.
- `host`: the one place the app learns where it runs:
  `host.kind: 'android' | 'electron' | 'browser'`, and on Electron the bridge from Task 2
  (`window.roidle`, typed in `src/platform/host.ts`):
  `{ appVersion: string; save: { read(name): Promise<string | null>; write(name, text): Promise<void>;
  remove(name): Promise<void> }; update: { check(): Promise<DesktopUpdateState>; install(): Promise<void>;
  onState(listener): () => void }; notify(title: string, body: string): void; onBeforeQuit(flush: () =>
  Promise<void>): void }`.
- `save-storage.web.ts`: uses `host` on Electron, `localStorage` in a plain browser (development only).
- `export-import.web.ts`: export = download a `.txt` file and copy to the clipboard; import = paste box or file
  input.
- Game loop on web: `requestAnimationFrame` while the page is visible; while it is hidden a 1,000 ms timer calls
  `advance` with no watched party (everything by rates, stage 4). So a minimised exe keeps playing, like the idle
  games the owner named, and needs no catch-up until it is closed (builder's call).
- Mouse and keyboard: wheel scrolls lists, Escape closes the top dialog, text is not selectable outside inputs.

- [ ] `check-web-export.mjs`: fails if `dist/` lacks `index.html` or `canvaskit.wasm`, or if any file imports
  `expo-intent-launcher`, `expo-file-system` or `expo-notifications` into the web bundle (search the bundle for
  their module names).
- [ ] Component tests already run on react-native-web (stage 3); add: with `host.kind = 'electron'` and a fake
  bridge, `saveNow()` calls `bridge.save.write('current', …)`; with the page hidden and a fake timer, three
  seconds call `advance` three times with `watch = []`.
- [ ] Run `pnpm web:export` and `npx serve apps/mobile/dist`; in Chrome at 450 × 800: create a character, fight on
  `prt_fild08`, open every tab, export and import a save. No error in the console.
- [ ] **Risk 1:** Debug → Sprites and Debug → Crowd (12 + 12) in Chrome: Anubis with glow layers, a Swordman with
  head, damage numbers — compared side by side with the emulator screenshots of stages 3 and 4. Frame rate above
  50. Differences are fixed here, in `src/render`, not worked around per screen.
- [ ] Commit.

### Task 2: Electron shell and portrait window — difficulty 6/10

**Files:** `apps/desktop/{package.json,tsconfig.json,electron-builder.config.cjs}`,
`apps/desktop/src/{main.ts,preload.ts,app-protocol.ts,save-files.ts,window-state.ts,ipc.ts}`, tests beside;
root scripts `pnpm desktop:dev`, `pnpm desktop:build`.

**Interfaces — produces:**
- Package `@ro-idle/desktop`. `desktop:dev` = web export + Electron pointing at it.
- `app-protocol.ts`: registers the scheme `app` as standard, secure and fetch-capable, and serves
  `app://game/<path>` from the packaged `dist/` folder (path traversal refused, `.wasm` served as
  `application/wasm`, unknown paths fall back to `index.html`).
- Window (builder's call): content size 450 × 800, minimum 360 × 640, resizable with `setAspectRatio(9 / 16)`,
  no menu bar, title "RO Idle", position and size remembered in `window-state.json`; closing the window quits.
  `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, navigation away from `app://game` and new
  windows refused (external links open in the system browser).
- `app.requestSingleInstanceLock()`: a second start focuses the first window and exits.
- `save-files.ts`: `readSave(name)`, `writeSave(name, text)`, `removeSave(name)` under
  `app.getPath('userData')/save/`, written to a temp file then renamed; names limited to `[a-z0-9-]+`.
- `preload.ts` exposes exactly the `window.roidle` bridge typed in Task 1 through `contextBridge`; `ipc.ts` checks
  every argument's type and the sender's origin.
- Quit: `before-quit` asks the page to flush (save locally, upload online if signed in) and waits at most 3 s.
- Notifications: `notify` shows an Electron `Notification` only while the window is minimised or unfocused; the
  app calls it for `partyHeld` and `restockFailed` events (stage 4).

- [ ] **First (risk 1):** a 30-line Electron main that serves Task 1's `dist/` over `app://game` and nothing
  else. The Fight screen and Debug → Sprites must work. If CanvasKit fails to load, fix the protocol's content
  type and privileges before writing anything else.
- [ ] Tests (vitest, Node): the protocol resolver maps `app://game/` to `index.html`, serves
  `app://game/canvaskit.wasm` with `application/wasm`, and refuses `app://game/../secrets/x`; `writeSave` then
  `readSave` round-trips 2 MB of text; a failure after the temp file leaves the old file readable; `writeSave`
  with name `../x` throws; window state with a position outside every screen falls back to centred.
- [ ] Review Focus 3: start the built app twice — one window, focused.
- [ ] Run on this PC: the window opens in portrait, cannot be made landscape, remembers its place; play five
  minutes; minimise for two minutes and restore — the game clock advanced about 120 s with no away dialog; close
  and reopen — the save loaded and the away dialog shows the closed time.
- [ ] Commit.

### Task 3: Installer and self-update — difficulty 6/10

**Files:** `apps/desktop/electron-builder.config.cjs`, `apps/desktop/src/updater.ts`, `apps/desktop/build/icon.ico`,
`apps/mobile/src/app-update/use-app-update.web.ts`, `tools/release/{build-desktop.mjs,release.mjs}`, tests beside.

**Interfaces — produces:**
- electron-builder: `appId: "com.voanhduy.roidle"`, `productName: "RO Idle"`, target `nsis` for x64, one-click,
  per-user (no administrator prompt), `files` = the shell's compiled output, `extraResources` = the web `dist/`,
  `publish: { provider: "github", owner: "voanhduy1710", repo: "ro-mobile-game", private: true,
  releaseType: "release" }`. Output: `RO-Idle-Setup-<version>.exe`, its `.blockmap`, `latest.yml`.
- `updater.ts`: electron-updater with `autoDownload: false`; the token from `secrets/update-token.txt` is written
  into the packaged app at build time and passed to the updater's feed (`setFeedURL` with `private: true` and
  `token`). Checks on start, every 6 hours, and from More. States sent to the page:
  `DesktopUpdateState = { kind: 'idle' | 'checking' | 'current' | 'failed'; message?: string } |
  { kind: 'available'; version: string; notes: string } | { kind: 'downloading'; percent: number } |
  { kind: 'ready'; version: string }`. `install()` flushes the save, then `quitAndInstall`.
- The page shows the same `UpdatePopup` as the phone (stage 3), fed by `DesktopUpdateState` instead of the APK
  source.
- `tools/release/release.mjs <version>` replaces stage 3's Android-only script: refuses a dirty tree; sets the
  version in `apps/mobile/app.json` (+ `versionCode`) and `apps/desktop/package.json`; tests and typecheck;
  builds the APK (stage 3's `build-android.mjs`) and the exe (`build-desktop.mjs`); refuses to continue unless
  all four files exist (APK built in a temporary short-path worktree; see `docs/dev-setup.md`); `--dry-run`; publishes only with `--publish`; `gh release create v<version> <apk> <setup.exe> <setup.exe.blockmap> <latest.yml>`.
- Where this differs from Orca: Orca publishes from CI to a public repository with a signed installer. Here the
  build is local, the repository is private (so the exe carries the same read-only token as the APK), and the
  installer is unsigned.

- [ ] Tests: `updater.ts` with a fake `autoUpdater` — `update-available` → state `available` with the version;
  `download-progress` → `downloading`; an error → `failed` with a message and no thrown exception; `install()`
  calls the flush before `quitAndInstall`; with no token file the state is `failed: "no update token in this
  build"` and nothing else happens.
- [ ] **Update from a folder (risk 3, cheap half):** build 0.9.1 and 0.9.2 with `publish` switched to
  `{ provider: "generic", url: "http://127.0.0.1:8787" }`; install 0.9.1; serve 0.9.2's three files; the popup
  appears, downloads, restarts as 0.9.2 with the save intact.
- [ ] **Real round trip (risk 3, other half):** publish 0.9.3 and then 0.9.4 to the private repository with the
  release script; the installed 0.9.3 must find 0.9.4 through GitHub; the phone must be offered the APK of 0.9.4
  too. Delete both releases afterwards.
- [ ] Record in `docs/dev-setup.md`: installer size, installed size, what SmartScreen showed, where the save
  file lives (`%APPDATA%\RO Idle\save\`).
- [ ] Commit.

### Task 4: Supabase project, login, save table with access rules — difficulty 7/10 (Opus; access-rule audit)

**Files:** `supabase/config.toml`, `supabase/migrations/<timestamp>_saves.sql`, `tools/online-test/rls.test.ts`,
`apps/mobile/src/online/{supabase-client.ts,session-storage.native.ts,session-storage.web.ts,auth.ts}`,
`apps/mobile/app.json` (`extra.supabaseUrl`, `extra.supabaseAnonKey`), `docs/online-save.md`.

**Interfaces — produces:**
- Migration (one file; everything in `public`, row-level security on, policies for role `authenticated` only):
  - `saves`: `user_id uuid primary key references auth.users on delete cascade`, `save text not null`,
    `save_version integer not null`, `game_clock_ms bigint not null`, `device text not null`,
    `app_version text not null`, `summary jsonb not null`, `revision bigint not null default 1`,
    `updated_at timestamptz not null default now()`. One row per user. Check: `length(save) <= 8_000_000`.
  - `save_history`: the same columns plus `id bigint generated always as identity primary key`; a trigger on
    `saves` copies the old row here before every update and keeps the newest 10 per user (builder's call: a way
    back after a wrong "overwrite").
  - Policies: `saves` — select where `(select auth.uid()) = user_id`; **no** insert, update or delete policy
    (writes go through the function). `save_history` — select own rows only.
  - `get_save()` returns the caller's row plus `server_now timestamptz`.
  - `upload_save(p_save text, p_save_version integer, p_game_clock_ms bigint, p_device text,
    p_app_version text, p_summary jsonb, p_expected_revision bigint)` returns the new `revision`. `security
    definer` with a fixed `search_path`, acting only on `auth.uid()`: inserts when there is no row and
    `p_expected_revision` is null; updates when the stored `revision = p_expected_revision`, setting
    `revision + 1` and `updated_at = now()`; otherwise raises `conflict`. Raises `older_format` when
    `p_save_version` is below the stored `save_version` (Review Focus 4). `execute` granted to `authenticated`,
    revoked from `anon` and `public`.
- Login (builder's call): email and password. After the owner's account exists, sign-ups are switched off in the
  project's Auth settings and email confirmation is off. No password reset screen in the app (the dashboard can
  do it).
- `auth.ts`: `signIn(email, password): Promise<{ ok: true } | { ok: false; reason: 'wrongLogin' | 'offline' |
  'paused' | 'other'; message: string }>`, `signOut()`, `useSession(): { email: string } | null`. The session is
  kept in expo-secure-store on the phone and in the page's storage on the exe, and refreshed by the library.
- `docs/online-save.md`: the owner's steps with screenshots' worth of detail, the CLI commands that were run
  (`supabase link`, `supabase db push`), how to resume a paused project, how to restore from `save_history`.

- [ ] Owner's steps 2–4 done; `supabase link --project-ref …`; `supabase db push` applies the migration.
- [ ] `rls.test.ts` (runs only when `secrets/supabase-service-role.txt` exists; creates users A and B with the
  service key and deletes them at the end): A uploads with expected revision null → revision 1; A reads its row;
  B reads 0 rows and B's `get_save()` is empty; B's direct `update` and `delete` on `saves` change 0 rows; an
  anonymous client reads 0 rows and cannot execute `upload_save`; A uploads with expected 1 → 2 and
  `save_history` has 1 row; A uploads with expected 1 again → `conflict`; A uploads `save_version` lower than
  stored → `older_format`; 12 uploads leave 10 history rows; a 9 MB save is refused.
- [ ] Run the project's security advisor (dashboard or `supabase db lint`); no warning about these tables or
  functions remains.
- [ ] Review of the migration on Opus before it is called done. Commit.

### Task 5: Save online / load online, automatic upload, conflict warning — difficulty 7/10

**Files:** `apps/mobile/src/online/{sync-decision.ts,online-save.ts,auto-upload.ts,save-summary.ts}`,
`apps/mobile/src/screens/more/{OnlineSaveSection.tsx,ConflictDialog.tsx,LoginDialog.tsx}`, tests beside;
`packages/game-core/src/tuning.ts`.

**Interfaces — produces:**
- `SaveSummary = { gameClockMs: number; characters: number; totalBaseLevels: number; zeny: number }` and
  `saveSummary(state): SaveSummary` — shown in dialogs so the player can tell two saves apart.
- `OnlineMeta = { revision: number; updatedAt: string; device: string; appVersion: string;
  saveVersion: number; summary: SaveSummary }`.
- The local envelope (stage 3) grows `baseRevision: number | null` — the online revision this device's save
  descends from (null: never synced).
- `decideSync(input: { baseRevision: number | null; remote: OnlineMeta | null; appSaveVersion: number;
  trigger: 'start' | 'auto' | 'manualSave' | 'manualLoad' }): SyncDecision`,
  `SyncDecision = 'upload' | 'offerDownload' | 'download' | 'warnBeforeOverwrite' | 'blockedNewerFormat' |
  'pauseAuto' | 'nothing'`:

  | Situation | start | auto | manualSave | manualLoad |
  |---|---|---|---|---|
  | no online save | nothing | upload | upload | nothing |
  | online revision = `baseRevision` | nothing | upload | upload | download |
  | online revision ≠ `baseRevision` (someone else uploaded, or never synced here) | offerDownload | pauseAuto | warnBeforeOverwrite | download |
  | online `saveVersion` > app's | blockedNewerFormat | pauseAuto | blockedNewerFormat | blockedNewerFormat |

- `uploadNow(force?: { overwriteRevision: number }): Promise<UploadResult>` — calls `upload_save` with
  `baseRevision` (or the revision the player just agreed to overwrite); on success stores the new revision as
  `baseRevision`; `conflict` from the database → the decision table again with fresh data.
- `downloadNow(): Promise<…>` — `get_save()`, `parseSave`, write local backup `before-online-load`, replace the
  state, set `baseRevision`, then `catchUp` by `server_now − updated_at` (both from the server, so a wrong device
  clock cannot invent or lose time).
- Automatic upload: every `ONLINE_AUTOSAVE_INTERVAL_MS = 1_200_000` (20 minutes, builder's call inside the
  design's 15–30) while signed in, plus when the app goes to the background and when the exe quits (5 s limit).
  A failure is one status line ("last online save 14:02 — 14:22 failed: no network") and a retry at the next
  interval.
- Dialog texts. Offer on start: "A newer online save exists — exe, today 14:02, 14 characters, total level 812.
  This device: 12 characters, total level 790. [Load online save] [Keep this device's]". Keeping it does not
  upload by itself; the next manual "Save online" shows: "This will replace the online save from exe, today
  14:02. [Replace] [Cancel]".
- More → Online save: sign in / out, "Save online", "Load online", last upload time and device, the status line.

- [ ] Tests, decision table: every cell above, by name.
- [ ] Tests with a fake server: Review Focus 1 — device A (base 3) and device B (base 3) both dirty; A uploads →
  4; B's automatic upload gets `conflict` → B is `pauseAuto` with the banner text, B's local save unchanged;
  B chooses Replace → revision 5 and A, on its next automatic upload, is paused in turn. Review Focus 2 — an
  upload whose request fails leaves `baseRevision` unchanged and the next one succeeds; a download that fails
  after `get_save()` but before the local write leaves the old local state; a download whose text does not parse
  is rejected with the local state untouched. Review Focus 4 — remote `saveVersion` 9 with app version 8: no
  download, no upload, text "update this app first". Review Focus 5 — `wrongLogin`, an expired session and HTTP
  540 / 503 (paused project) each give their own message and leave play running.
- [ ] Test: `downloadNow` with `server_now − updated_at` = 3,600,000 calls `catchUp` with 3,600,000 whatever the
  device clock says.
- [ ] **Same numbers on both engines (risk 6):** Debug → "State hash": load the fixture save, `catchUp` one hour,
  show a hash of the serialised state. The phone and the exe must show the same hash. If they differ, find the
  floating-point call in game-core that causes it and replace it with integer maths.
- [ ] On real devices: sign in on the phone, Save online; sign in on the exe, accept the offer, play ten minutes,
  quit (uploads); open the phone → the offer appears with the exe's numbers → load → the ten minutes plus the
  time since are there. Then play on both without syncing and check the warning before overwrite.
- [ ] Commit.

### Task 6: Release 1.0.0 for both — difficulty 3/10

- [ ] Clean run: install, typecheck, all tests, `rls.test.ts` against the real project, web export check.
- [ ] Delete the throw-away releases and test users. `node tools/release/release.mjs 1.0.0`.
- [ ] Phone: 0.4.x updates to 1.0.0 through its popup, save intact. PC: install `RO-Idle-Setup-1.0.0.exe`.
- [ ] Publish 1.0.1 with one visible change: the phone and the exe each offer it and install it. Exit test of the
  stage.
- [ ] Sign-ups switched off in Supabase; the service role key file removed from this PC if the owner prefers.
- [ ] Update `Task list.md`, the roadmap table (stage 7 → built) and `docs/online-save.md`.

---

## Design sections covered

| Design section | Task |
|---|---|
| 2 Goals: a Windows exe of the same game; a save that is one text blob, later online through Supabase | 1–5 |
| 4 Screens built once, shown in Electron through react-native-web | 1, 2 |
| 5 `apps/desktop`: Electron shell that shows the same UI and adds the exe updater | 2, 3 |
| 8 Online: Supabase, "save online" button, automatic upload every 15–30 minutes, one save for phone and exe, newest wins, warning before overwriting a newer save | 4, 5 |
| 9 Exe updates with electron-updater; hosting while the repository is private (contract A7) | 3 |
| 2 Anti-goal: no server needed to play | Global Constraints, 5 |

## Needs from earlier stages

1. From stage 3: `SaveStorage`, `SaveEnvelope`, `saveNow`, `loadOnStart`, `importSave`, `UpdatePopup`,
   `build-android.mjs`, `secrets/update-token.txt`, the `.web.ts` twin for save storage, component tests running
   on react-native-web, and the result of the web smoke test of the sprite renderer.
2. From stage 4: `catchUp`, `advance` with `watch = []` advancing every party by rates, the `partyHeld` and
   `restockFailed` events, `notify.web.ts` as a no-op to replace.
3. From stage 2: `CURRENT_SAVE_VERSION` is exported from game-core, and `parseSave` returns `{ state }` or
   `{ error: 'newerVersion' | … }` (stage 2 Task 11) — where this plan says "`parseSave`" it means that form.
4. From stages 5 and 6: nothing new, but every native-only module they add needs a `.web.ts` twin; Task 1's
   export check will name any that is missing.
