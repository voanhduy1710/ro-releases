# Faster release preparation — measured 2026-12-02 UTC

Local release preparation completed in **19m55s cold** and **18m21s warm**, including typecheck and
the full reference suite on both runs. Neither run used `--publish` or `--skip-tests-if-green`. Nothing was merged, pushed,
tagged or published. The branch is `cntt-atino/speed-up-release-publish`; benchmark code is `00336bc`.

## Measurements

Both commands were `RO_REFERENCE_DIR=C:/rAthena/reference node tools/release/release.mjs 0.2.1`, using the
default `C:/rob`. `gh release view v0.2.2 -R voanhduy1710/ro-releases` succeeded immediately before each run;
v0.2.2 was published at 11:16:59 UTC. The already committed 0.2.1 version avoids creating a release/version commit
or replacing the published 0.2.2 artifacts. No installer or APK was installed on the owner's device.

**Cold means a newly created project worktree**, with the machine's existing pnpm store, global Gradle/toolchain
and global Metro caches retained. Warm reuses that same worktree at the same code SHA and version. A future version,
public config change or source edit can invalidate Metro; changed native inputs cause a clean prebuild. These are
local preparation measurements, **excluding publication/upload**. They are not an end-to-end 90-to-20-minute claim.

The previous logs (`release022.log`, `release-run.log`, `release-run2.log` in the parent workspace) lack complete
per-step timestamps. The owner's roughly 90-minute total included checks/upload. Unavailable split timings are
left unmeasured. Durations below are seconds; nested phases are labelled and must not be added twice.

| Phase | Previous run (s) | Cold (s) | Warm (s) |
|---|---:|---:|---:|
| Clean-tree check | Unmeasured | 0.170 | 0.068 |
| Prepare version | Unmeasured | 0.001 | 0.002 |
| Source art preparation | Unmeasured | 23.062 | 20.382 |
| Typecheck | Part of roughly 19 min setup | 62.709 | 70.771 |
| Full reference tests | 321.190 | 254.190 | 324.077 |
| Worktree/input mirror | Part of roughly 19 min setup | 19.061 | 37.138 |
| Frozen pnpm install | 26.800 (within setup) | 20.125 | 5.448 |
| Android art preparation (within APK) | Unmeasured | 24.577 | 37.266 |
| Android prebuild (within APK) | Unmeasured | 5.527 | 6.144 |
| Gradle incl. Android Metro (within APK) | 1743 | 560.941 | 339.501 |
| Android Metro (within Gradle) | 868.020 | 146.546 | 19.493 |
| APK total | Unmeasured | 593.126 | 386.295 |
| Remove signing inputs | Unmeasured | 0.006 | 0.003 |
| Web export (within exe) | Unmeasured | 78.251 | 97.702 |
| Web Metro (within export) | 716.787 | 15.129 | 25.147 |
| Web export checks (within exe) | Unmeasured | 0.462 | 0.307 |
| Electron JS build (within exe) | Unmeasured | 2.141 | 3.061 |
| NSIS packaging (within exe) | Unmeasured | 139.484 | 152.847 |
| Exe total | Unmeasured | 220.424 | 254.057 |
| Final artifact checks | Unmeasured | 1.916 | 2.022 |
| Release preparation total | Not separated from ~90 min incl. upload | 1195.493 | 1100.650 |

Post-build audit durations are separate from `release-total`:

| Additional check | Cold (s) | Warm (s) |
|---|---:|---:|
| APK/desktop/Gradle secret scan | 1.798 | 1.992 |
| Generated art byte comparison | 15.499 | 16.189 |
| Extracted installer payload comparison | 30.954 | 29.982 |
| Extracted payload secret scan | 1.685 | 2.198 |
| Audit total | 49.936 | 50.361 |

Production browser/visual checks were manual and overlapped these audits. Cold build start through completion
of those checks and starting warm was **21m16s**, meeting the roughly 20–25-minute local preparation target with
those checks included. Upload remains unmeasured. Full-suite and filesystem phases varied with machine load;
their timing differences are not attributed to test-code changes.

Cold started **2026-12-02T16:51:40.576Z**, warm **2026-12-02T17:12:56.236Z**. Full step UTC starts and durations are in
`.release-cache/release-confirmed-cold.log`, `release-confirmed-warm.log` and `timings.json` in this workspace.
These ignored evidence files remain available locally; the tables here are committed for the reviewer.

## What changed

- An exclusively locked, explicitly owned detached worktree at `C:/rob` checks out the exact source HEAD and
  retains dependencies, native outputs and caches. It refuses unmanaged, foreign or dirty folders. Generated
  inputs are mirrored by bytes, pruning removed files and preserving equal-file timestamps. Both apps use it.
- Asset generation preserves unchanged files. On identical inputs, the original and new copier produced exactly
  **8,352 files with equal paths/bytes**; the new second copy preserved all mtimes. Component timing was
  **56.242 → 23.857 s**. Input mirroring excludes screenshots/profiles and custom palettes already excluded by the
  app copier: **62,185 → 833 palette inputs**, with all shipped art retained.
- Metro 0.87.1 repeatedly rebuilt directory maps for **5,808 sibling item icons**, roughly 33.7 million sibling
  parses per pass. The pinned patch shares concurrent directory reads and keeps a bounded directory/platform map,
  checking fresh directory names and cloning returned arrays. File contents and hashes are never cached here.
  For **200 actual PNGs**, the component benchmark improved **19.642 → 0.334 s** with every metadata field/hash
  equal. Selection, add/remove/rename, edited-content hashing and array isolation have regression coverage.
- `CI=1` lets this pinned Expo preserve Metro transforms despite React Native passing `--reset-cache`.
  Native input hashes cover config, lockfile, plugins and root icon files, normalizing text EOLs while retaining
  exact binary hashes. Matching inputs explicitly pass **`expo prebuild --no-clean`**: Expo 58 cleans by default
  even when `--clean` is omitted. Version-only changes can update native scaffolding in place.
- Metro cache versions include canonical resolved public Expo config/public environment. A real QA run exposed
  an old inlined `APP_MANIFEST` version from another cached build. The cache key now invalidates that case, and
  desktop export rejects a version different from the installer package. APK verification also rejects stale
  package/version/versionCode or missing launcher icons, in addition to verifying the signing fingerprint.
- Gradle runs parallel work/build cache with four workers. `--no-daemon` stays and configuration cache is explicitly
  disabled to avoid serializing signing configuration. Global `gradlew --stop` is removed: an earlier failed build
  reported “Gradle build daemon has been stopped: stop command received”.
- Only the keystore, signing env and fingerprint are copied into cache `secrets/`, immediately before Android,
  and removed immediately afterwards, including failures. The exe starts after removal. Keystore settings resolve
  by filename inside the current checkout's `secrets/`, recovering stale workspace paths without using old files.
- Default builds retain the worktree, eliminating repeated deletion. Legacy temporary cleanup retries Node extended
  paths, then uses empty-directory `robocopy /MIR /XJ` and prunes stale Git worktree registrations. Robocopy gets
  a normal absolute path: this Windows build rejects its `\\?\` form with ERROR 53. Real diagnostic-worktree
  removal passed after that fix. Cleanup errors in the legacy path are logged and do not replace a build result.
- Every phase prints UTC start, elapsed duration and outcome. Tests remain on by default. Opt-in
  `test-green.mjs`/`--skip-tests-if-green` requires a recorded complete reference pass on this exact SHA, that SHA
  on local main, and no pending version changes; otherwise the full suite runs. Typecheck always runs. Tests cover
  missing/stale/malformed/failed/selective proofs, main ancestry and pre-version-bump invalidation.

## Decisions and owner approval

APK/exe remain sequential. This PC has 8 logical processors and 16 GB RAM; measured available RAM during native
compilation was about 2.5 GB (earlier readings 1–3 GB). Running two Metro/packaging processes alongside Gradle
would add pressure. Both now benefit from the same persistent folder and unchanged generated assets.

**No new ABI was dropped.** The old build script already requested only **arm64-v8a**, confirmed in the built APK.
x86, x86_64 and armeabi-v7a were already absent, so no extra ABI size/time saving or approval is claimed.
Adding support for those devices is a separate owner decision; no ABI approval blocks this change.

## Verification and handoff

- Initial `pnpm install` succeeded in 27.2 s (805 reused packages, one download).
- **70 focused tests passed** after the final cache/cleanup fixes. Both full builds passed all seven typecheck
  projects and **3,333 reference tests, 40 skipped**, with `--maxWorkers=4`; no timing budgets, gameplay, save code,
  test pins or ABI settings were changed.
- Final native decisions: cold **regenerating**, warm **reusing**. Warm bundle task: **executed, Metro 19.493 s; Gradle 25 tasks executed / 586 up to date**;
  no Android scaffold deletion. Persisted native hashes matched after packaging.
- Cold and warm audits each scanned **8,871 APK/desktop/Gradle-state entries**, including exact signing-password
  and keystore bytes plus private-token/key patterns; no matches, and cache `secrets/` was absent. Extracted NSIS
  payloads were scanned too. All **8,352 generated art files** and **7,766 installer payload files** matched by
  path and bytes/SHA-256. Signature/fingerprint, APK metadata/icon, feed version/setup hash checks passed.
- Production web QA displayed **0.2.1**, hid Debug commands/screens and redirected `/debug/loop` to More.
  Actual EXE/setup PE icons and generated Android launcher icons visually retained the pink Poring/slime.
  Only temporary local browser pages/servers were used; the owner's installed app and saves were untouched.
- Earlier diagnostic timings are not the final pair: one found stale public manifest cache, and another still
  cleaned native outputs because of Expo's default. The final pair above includes both correctness fixes.
- Release outputs/extracted installers, owned diagnostic worktrees and this workspace’s three signing copies were removed. The validated C:/rob dependencies/native caches remain; its secrets and release lock are absent. Main-checkout signing inputs are untouched.
- Main advanced while this work ran. The branch base is `806b5de633132f21c3211fba8cb16cd89d3929e2`;
  this branch does not modify version files or gameplay/UI relative to that base. Review the branch's own changes
  against its merge base, then integrate with current main through the planned Claude review. No merge/rebase was run.
- Shared execution plan: `C:/rAthena/.tasks/ro-idle-release-speed.md`. The installed task-plan skill supplies no
  `task-sync.mjs`, and no such command/configured reporter or Workboard tool was found. No Workboard sync is claimed;
  the shared plan and passive Orca execution notes contain the observed milestones.

Remaining: Claude branch review/integration, then the owner's next real release. No upload timing or fresh-device
installation is claimed. The validated `C:/rob` cache is retained for that release; source/native changes may make
its next run partially cold.

## Review fixes (2026-12-03, Claude)

- **Music missing from the cache.** Main added ~66 MB of music under `assets-out/music` after this branch started.
  The C:/rob input mirror only listed the older art folders, and the asset copier skips missing tracks silently, so
  a cached release would have shipped with no music. `music` is now mirrored, with a test.
- **Stale Android JS bundle.** Gradle's `createBundleReleaseJsAndAssets` only tracks `.js/.ts/.jsx/.tsx` files
  inside `apps/mobile`; game-core/game-data, art, music, JSON tables and `app.json` are not its inputs. In a
  retained folder it could be judged up to date and reuse an old bundle (e.g. re-running a failed release after a
  game-core fix). It ran in the measured warm build, but not by design. The build now passes
  `:app:createBundleReleaseJsAndAssets --rerun`; Metro's own cache keeps it fast (warm Metro ~19 s), so the
  expected warm preparation time stays about 18–19 minutes.
