# RO Idle development and release

Use Node 22+ and pnpm (`pnpm install`). Generated game data and client art stay outside git. Run
`pnpm typecheck` and `pnpm test` from the repository root. `pnpm mobile:web --max-workers 2` starts the browser
app. Windows Metro uses two workers and limits concurrent cache I/O to 32 operations per store: reading over
9,000 cached modules concurrently exhausted file handles in the browser check. The disk cache stays enabled.
`pnpm mobile:export:web --max-workers 2` builds the web app.

`pnpm mobile:web` first checks that the game data exists (`packages/game-data/data/element-table.json`). On a fresh
clone it prints one line and runs `pnpm data:import` before copying assets and starting Metro, so no separate step is needed.

Android builds, keystore generation, publishing and phone checks were **not run** in this stage 3 worker session.
The machine has no Android SDK. The following commands are for the owner when those prerequisites are ready.

## Android prerequisites and signing

Install JDK 17 and the Android SDK, set `ANDROID_HOME` (or `ANDROID_SDK_ROOT`), and configure the phone/emulator.
Create the signing key once with `node tools/release/make-keystore.mjs`. It refuses to replace existing files;
if key creation fails, keep the saved credentials and inspect/recover the interrupted setup manually.
Back up `secrets/ro-idle-release.keystore` and `secrets/android-signing.env` securely. Losing the key prevents
updating an installed app. Never add keys, passwords, tokens, generated native projects or client art to git.

APK and exe updates use the public repository `voanhduy1710/ro-releases` (`tools/release/shared.mjs`
`releaseFeed`); the old `voanhduy1710/ro-idle-releases` feed is retired. No update token is required.
No build reads a token: the APK and exe are public, so anything built into them is public too. A
`secrets/update-token.txt` left from the private feed is ignored; delete it and revoke that token on GitHub.
Mobile feed overrides remain `ROIDLE_UPDATE_OWNER` / `ROIDLE_UPDATE_REPO` (a public repository only).

`node tools/release/build-android.mjs` checks signing credentials and SDK configuration, copies art, runs Expo
prebuild, then Gradle `assembleRelease`. Release signing is mandatory; the public debug key cannot silently
replace the real key. All three release tools support `--dry-run`, which neither reads credentials nor invokes
native build tools.

## One-command release (APK + exe)

`node tools/release/release.mjs 0.2.0` does the whole release for both apps: refuses a dirty tree (untracked files
included) and a version older than the current one; sets the version in `apps/mobile/app.json` (+ `versionCode` +1),
`apps/mobile/package.json` and `apps/desktop/package.json` (all three are kept equal; a test checks it); generates the
art index before running `pnpm typecheck` and `pnpm test --maxWorkers=4`; builds both apps in a persistent detached
worktree at a short path (default `C:\rob`, `--build-dir` to change). On first use it creates an ownership record;
later runs require the same Git repository and a clean cache, then check out the exact release HEAD.
The cache retains pnpm dependencies, Metro transforms and Gradle outputs between releases. Generated data and
the art input directories are mirrored by byte comparison; unrelated screenshots/profiles in `assets-out/` are
excluded. The asset-copy script also preserves unchanged files and removes obsolete ones. All shipped art is retained.
`pnpm install --frozen-lockfile` still runs every time. Only the signing env, keystore and certificate fingerprint
are copied into the cache's `secrets/`, immediately before Android; they are removed immediately afterwards,
including on failure. No other secrets are copied. The exe then builds in that same worktree with
`build-desktop.mjs`; the script collects `RO-Idle-<v>.apk`, `RO-Idle-Setup-<v>.exe`, `.blockmap` and `latest.yml` in
`release-out/<v>/` (git-ignored); refuses unless all four exist, the APK signer matches the stored fingerprint and
`latest.yml` has this version and the setup exe's sha512. Only then it makes the local commit "Release 0.2.0" (the
three version files); a failed run restores them instead. It prints the `git tag` / `git push` commands and the exact
`gh release create` command and never pushes. `--dry-run` lists every step, path and command and only reads git
status and the three version files. After you tag the commit, `--publish --notes-file <reviewed-notes>` reuses
`release-out/<v>/`, verifies it again, checks the tag is HEAD and runs `gh release create`.
No update token is needed for a release: both apps update from the public feed.
The legacy `--no-update-token` flag remains accepted but is unnecessary. Online save (Supabase values in
`app.json`) is not needed by any step. Publishing still requires the owner's `gh auth` credentials.
`release-android.mjs` stays as the older Android-only script; it no longer bumps versions and refuses unless all three files already hold the version.

Every release/build step prints `[timing] <step> start=<UTC>` and a duration/status line, including failed steps.
Android uses `CI=1` so Expo preserves Metro's transform cache even though React Native passes `--reset-cache`.
Prebuild cleans only when native configuration, plugins, icon inputs or the lockfile change; version-only updates
are applied in place. Cache hits explicitly pass `--no-clean`: this Expo version cleans by default when that flag
is omitted. Gradle uses parallel work and its build cache, retaining the existing arm64-v8a-only output.
Text inputs in the native cache key normalize Windows line endings, so a checkout/pnpm EOL rewrite cannot cause
an unnecessary clean. Metro's cache version includes the resolved public Expo config and public build environment:
Expo's inlined web manifest must refresh when the app version, build date or other public values change.
The desktop export check also rejects an embedded Expo version that disagrees with the installer version.
It still uses `--no-daemon` and explicitly disables configuration caching so signing credentials are not retained
in a persistent daemon or serialized configuration. Cleanup never issues global `gradlew --stop`.

The pinned `patches/metro@0.87.1.patch` avoids rebuilding the same asset-directory map for each sibling image.
Concurrent requests share only an in-flight directory listing; later requests read a fresh listing and rebuild
the map when names change. The map cache is bounded, keyed by directory/platform, and stores no file contents
or hashes. File edits are still rehashed and callers receive separate arrays. The same 5,808 item icons ship.
Keep the patch when installing; when upgrading Expo/Metro, rerun the asset selection/hash tests before removing it.

The pinned `patches/@expo__cli@58.1.21.patch` makes the web export write at most 32 files at a time. Unpatched, Expo
starts every write at once; Node on Windows holds about 8,189 open files, so a larger game fails with `EMFILE` and
leaves empty files behind. `pnpm install` stops with `ERR_PNPM_UNUSED_PATCH` when Expo moves to another CLI version:
check whether `build/src/export/saveAssets.js` still writes everything at once, then make the patch again for the new
version or remove it. `tools/release/src/expo-export-writes.test.ts` fails without it.

`pnpm mobile:check:web` (also run by the exe build) refuses an export with an empty, cut-short or missing file.

`pnpm assets:copy` ships minimaps at 256 px with at most 256 colours (`scripts/minimap-images.mjs`), and only for maps
in `packages/game-data/data/maps.json`; the originals in `assets-out/` are not changed. The first run takes about a
minute. Later runs redo only changed ones, remembered in the git-ignored `assets/game/minimaps.json`.

Before a release, give the first heading in `apps/mobile/src/screens/more/release-notes.ts` ("Next version, not released
yet") the version and the date, and commit it. `release.mjs` and `release-android.mjs` refuse a release while that heading
is not the released version with a date; `--dry-run` says so and goes on.

After every published release, run `node tools/release/freeze-save-check.mjs v<version>` and commit the result. It keeps a
copy of what that release accepts as a save; `released-save.test.ts` fails when a newer save would be refused by it while
`CURRENT_SAVE_VERSION` stayed the same. Do it right away: the tests pass while `app.json` still holds the released version,
and they fail at the next version if it was forgotten.

Tests run by default. For a main commit already verified locally, `node tools/release/test-green.mjs` runs the
complete reference suite with `RO_REFERENCE_DIR=C:/rAthena/reference` and four workers, then records a pass under
the git-ignored `.release-cache/`. `release.mjs <version> --skip-tests-if-green` skips only when that record names
the exact current SHA, the full suite and a passing result, and the SHA belongs to local `main`. Missing, malformed,
stale, failed or selective-test proof, or a pending version bump, falls back to running all tests; typecheck always runs. Updating main's
record requires running `test-green.mjs` in the main checkout. A new version commit needs new proof.

The cache has an exclusive sibling `<build-dir>.release-lock` directory. If a process is forcibly killed, inspect
it before removing a stale lock; normal errors/signals release it. Hard termination cannot run cleanup: inspect
and delete `<build-dir>/secrets/` before unlocking. Never reuse an arbitrary existing folder or a developer worktree.
For an isolated disposable build, use `--temporary-build --build-dir C:\rob-once`; its cleanup removes the folder
with Node (which supports long paths), then prunes its Git registration. To measure cold versus warm, use a new
cache path and repeat the same command. Local build outputs are not published without `--publish`.
Windows removal uses extended paths and retries, with an empty-folder `robocopy /MIR /XJ` fallback for stubborn
dependency trees. Temporary-worktree cleanup errors are logged without replacing a build result; signing-input
cleanup in the persistent cache must succeed before desktop packaging continues. A stale keystore path in the
local env file is resolved by filename inside this checkout's `secrets/` at runtime.

## Release preparation and publication

`node tools/release/release-android.mjs 0.2.0` is the older Android-only path: it requires a clean tree and all
three version files already set to the target, runs typecheck/tests, builds an APK, and stops before publication.
Review and commit the prepared version yourself. When explicitly authorized, tag and push the commit yourself;
these scripts never push. Then `node tools/release/release-android.mjs 0.2.0 --publish --notes-file <reviewed-notes>`
requires that version already committed, an existing local tag pointing to HEAD, a clean tree, and the tag on
GitHub (`gh release create --verify-tag`). It rebuilds and publishes with `gh`; publishing credentials belong to
`gh auth` and never go into the apps. Owner files and logs are not release inputs and must stay out of commits.

## Update and device proof still required

The app checks at startup and foreground after six hours; More checks immediately. Failed checks show status
in More and open no popup. Dismissal is persisted. APK downloads verify the byte count and delete failed files.
The HTTP 400 fallback resolves a signed redirect and retries without an Authorization header; actual GitHub
download and React Native redirect behavior still need a device check. Unauthenticated GitHub API checks are
limited to 60 requests/hour; HTTP 403 with no remaining quota and HTTP 429 show a rate-limit message. The game is saved before
opening Android's installer; if the local save is blocked, its existing bytes are preserved instead.

Run Debug → Self-test on a release build and record Hermes figures before accepting the stage:

| Proof | Node baseline | Hermes |
|---|---|---|
| Engine one-hour text | length 952, checksum 4069389294 (default rest rules added in review fix H1) | Not run |
| Save proof (30 characters, 5,000 spare pieces, Unicode name, live fight) | length 36,672, checksum 783319142 | Not run |
| Save round trip, damaged-text refusal, 5,000-piece save under 500 ms | Automated Node checks; timings vary | Not run |
| Fight benchmark | Debug → Self-test / Node test | Not run |

Also check unknown-source install permission, the popup/download/installer sequence, save persistence across
an app upgrade, and the 0.1.0 → 0.1.1 exit test on the owner's phone. These are open checks, not a completed APK release.

The continuation's supplementary web exports did not complete in bounded attempts (about seven minutes minified,
five minutes unminified) and were stopped while still processing the manifest. Final export/browser smoke needs
another check; passing cache-limiter unit tests alone is not evidence of a completed app bundle.

References for the native adapter: [Expo IntentLauncher](https://docs.expo.dev/versions/latest/sdk/intent-launcher/)
and [GitHub release assets (200/302 downloads)](https://docs.github.com/en/rest/releases/assets).
