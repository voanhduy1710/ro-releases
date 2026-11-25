# RO Idle development and release

Use Node 22+ and pnpm (`pnpm install`). Generated game data and client art stay outside git. Run
`pnpm typecheck` and `pnpm test` from the repository root. `pnpm mobile:web --max-workers 2` starts the browser
app. Windows Metro uses two workers and limits concurrent cache I/O to 32 operations per store: reading over
9,000 cached modules concurrently exhausted file handles in the browser check. The disk cache stays enabled.
`pnpm mobile:export:web --max-workers 2` builds the web app. Both web scripts omit the private updater token.

Android builds, keystore generation, publishing and phone checks were **not run** in this stage 3 worker session.
The machine has no Android SDK. The following commands are for the owner when those prerequisites are ready.

## Android prerequisites and signing

Install JDK 17 and the Android SDK, set `ANDROID_HOME` (or `ANDROID_SDK_ROOT`), and configure the phone/emulator.
Create the signing key once with `node tools/release/make-keystore.mjs`. It refuses to replace existing files;
if key creation fails, keep the saved credentials and inspect/recover the interrupted setup manually.
Back up `secrets/ro-idle-release.keystore` and `secrets/android-signing.env` securely. Losing the key prevents
updating an installed app. Never add keys, passwords, tokens, generated native projects or client art to git.

Put a fine-grained read-only GitHub token into `secrets/update-token.txt`, scoped to the **releases-only**
repository `voanhduy1710/ro-idle-releases` (no code in it), never to this source repository: the native build
bundles the token in Expo extras and anyone can read it out of the APK or the exe. Releases are published there
(`tools/release/shared.mjs` `releaseFeed`). Override with `ROIDLE_UPDATE_OWNER` / `ROIDLE_UPDATE_REPO` for another
repository. `ROIDLE_REQUIRE_RELEASE=true` refuses a build without a token unless `ROIDLE_ALLOW_NO_UPDATE_TOKEN=true` (the Android release script sets it for `--no-update-token`). Web export scripts set
`ROIDLE_WEB_BUILD=true` and strip it; use those wrappers for web builds.

`node tools/release/build-android.mjs` checks signing credentials and SDK configuration, copies art, runs Expo
prebuild, then Gradle `assembleRelease`. Release signing is mandatory; the public debug key cannot silently
replace the real key. All three release tools support `--dry-run`, which neither reads credentials nor invokes
native build tools.

## One-command release (APK + exe)

`node tools/release/release.mjs 0.2.0` does the whole release for both apps: refuses a dirty tree (untracked files
included) and a version older than the current one; sets the version in `apps/mobile/app.json` (+ `versionCode` +1),
`apps/mobile/package.json` and `apps/desktop/package.json` (all three are kept equal; a test checks it); runs `pnpm typecheck` and `pnpm test`; builds the APK in a temporary detached
worktree at a short path (default `C:\ro`, `--build-dir` to change; refused if it exists; it gets `secrets/`,
`assets-out/`, `packages/game-data/data` and the bumped version files copied in, then
`pnpm install --frozen-lockfile`; it is always removed afterwards, secrets included); builds the exe here with
`build-desktop.mjs`; collects `RO-Idle-<v>.apk`, `RO-Idle-Setup-<v>.exe`, `.blockmap` and `latest.yml` in
`release-out/<v>/` (git-ignored); refuses unless all four exist, the APK signer matches the stored fingerprint and
`latest.yml` has this version and the setup exe's sha512. Only then it makes the local commit "Release 0.2.0" (the
two version files); a failed run restores them instead. It prints the `git tag` / `git push` commands and the exact
`gh release create` command and never pushes. `--dry-run` lists every step, path and command and only reads git
status and the two version files. After you tag the commit, `--publish --notes-file <reviewed-notes>` reuses
`release-out/<v>/`, verifies it again, checks the tag is HEAD and runs `gh release create`.
A real run refuses at once, before any bump, test or build, when `secrets/update-token.txt` is missing or empty, unless
`--no-update-token` is given (the APK and exe are then built without self-update). Online save (Supabase values in
`app.json`) is not needed by any step.
`release-android.mjs` stays as the older Android-only script; it no longer bumps versions and refuses unless all three files already hold the version.

## Release preparation and publication

`node tools/release/release-android.mjs 0.2.0` requires a clean tree, updates `app.json` and increments Android's
versionCode for a new version, runs typecheck and tests, builds an APK, and stops before publication.
Review and commit the prepared version yourself. When explicitly authorized, tag and push the commit yourself;
these scripts never push. Then `node tools/release/release-android.mjs 0.2.0 --publish --notes-file <reviewed-notes>`
requires that version already committed, an existing local tag pointing to HEAD, a clean tree, and the tag on
GitHub (`gh release create --verify-tag`). It rebuilds and publishes with `gh`; publishing credentials belong to
`gh auth`, never the app's read-only token. Owner files and logs are not release inputs and must stay out of commits.

## Update and device proof still required

The app checks at startup and foreground after six hours; More checks immediately. Failed checks show status
in More and open no popup. Dismissal is persisted. APK downloads verify the byte count and delete failed files.
The HTTP 400 fallback resolves a signed redirect and retries without an Authorization header; actual GitHub
download and React Native redirect behavior still need a token and a device check. The game is saved before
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
