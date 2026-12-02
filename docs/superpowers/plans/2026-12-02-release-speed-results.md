# Faster release preparation — 2026-12-02

Branch: `cntt-atino/speed-up-release-publish`. No merge, push, tag or publication is authorized here.

## Baseline

Source: read-only `release022.log`, `release-run.log`, `release-run2.log` under
`C:/Users/Administrator/orca/workspaces/rAthena/`. The owner's reported complete v0.2.2 run was about 90 minutes.
The logs lack per-step timestamps, so the unmeasured phases cannot be reconstructed precisely.

| Phase | Previous run | New cold | New warm |
|---|---:|---:|---:|
| Typecheck + temporary worktree/input setup | About 19 min, owner observation including install | Pending publication gate | Pending |
| Worktree pnpm install | 26.8 s (within the combined setup above) | Pending | Pending |
| Full tests | 321.19 s | Pending | Pending |
| Gradle assembleRelease (includes Android Metro) | 29 min 3 s | Pending | Pending |
| Android Metro alone (within Gradle) | 868.020 s, 10,652 modules | Pending | Pending |
| Web Metro alone | 716.787 s, 10,341 modules | Pending | Pending |
| Electron/NSIS, artifact checks, upload | No separate duration recorded | Pending; no upload | Pending; no upload |
| Worktree deletion | Failed every recorded attempt | Persistent cache; signing-only cleanup | Same |

## Changes and direct measurements

- Persistent, explicitly owned detached `C:/rob` worktree for both APK and exe. Reuse the exact checked-out SHA,
  dependencies, Metro and Gradle outputs; reject an unmanaged or dirty folder and lock concurrent users out.
  Source version edits are restored in the cache after a build. No running build or `C:/ro` is touched.
- Mirror generated inputs by bytes, remove vanished entries, retain timestamps on equal files. Mirror only the
  art input directories, excluding screenshots, profiles and benchmark workspaces in `assets-out/`.
- Keep all existing game art. Old/new asset generation produced the same **8,352 files**, byte for byte and with
  unchanged timestamps on the second run. Measured old copy **56.242 s**, new copy **23.857 s** on this PC.
- Root cause in Metro 0.87.1: `getAbsoluteAssetRecord` reads a directory and `buildAssetMap` reparses every sibling
  for each asset. 5,808 item icons cause about 33.7 million sibling parses per pass. The pinned patch coalesces
  concurrent directory reads and reuses a bounded directory/platform map while checking fresh names each time.
  It caches no file contents or hashes and clones arrays before returning metadata.
- Microbenchmark on **200 actual item PNGs**: original Metro **19.642 s**, patched **0.334 s**. Every metadata field,
  content hash, file path, scale, dimension and order compared equal. This is a component benchmark, not a claim
  of an equivalent speedup for the complete release. The regression fails before patching (200 directory reads
  versus 1); selection, add/remove/rename, byte-edit rehashing and array-isolation checks accompany it.
- `CI=1` makes this installed Expo ignore React Native's unconditional Android `--reset-cache`. Native prebuild
  cleans only when config/plugins/icon inputs/dependencies change; version-only bumps update in place.
- Gradle parallel/build cache enabled, four workers; keep `--no-daemon` and disable configuration caching to
  avoid retaining signing configuration. Remove global `gradlew --stop` cleanup: the earlier Gradle failure
  explicitly reported **"Gradle build daemon has been stopped: stop command received"**.
- Copy only the keystore, signing env and fingerprint into cache `secrets/` immediately before Android and delete
  them immediately afterwards, including failures. Desktop starts after that cleanup. A hard process kill cannot
  run JavaScript cleanup: inspect/delete cache `secrets/` before removing a stale exclusive lock.
- Resolve stale Android keystore paths by filename inside this checkout's `secrets/`. Windows cleanup retries
  extended paths and falls back to empty-folder `robocopy /MIR /XJ`; legacy temporary cleanup only logs failures.
- Per-step UTC start time, duration and success/failure lines, including total release, Gradle, web export and NSIS.
- Opt-in exact-SHA test reuse through `test-green.mjs` and `--skip-tests-if-green`. Default still runs the complete
  suite; no skip unless the recorded full reference pass is on this exact SHA and that SHA belongs to local main.
  Typecheck always runs. No selective suite can be recorded through the proof command.

## Parallelism and ABIs

This PC has 8 logical processors and 16 GB RAM; available physical memory during investigation was about 1–3 GB.
APK/exe remain sequential to avoid overlapping Gradle, two Metro processes and NSIS under this memory pressure.
Both build in the same persistent cache and asset generation no longer rewrites identical files.

The previous build script already requested **only arm64-v8a**. No additional ABI has been dropped: x86, x86_64
and armeabi-v7a were already absent from the baseline. There is no further ABI size/time saving to claim and no
new ABI approval requested. Adding support for those devices would be a separate owner decision.

## Cache correctness findings during end-to-end QA

An early fresh-worktree run at ad4c7c1 completed in 1014.601 s (16m55s), but is **not** an accepted final timing.
Production browser QA found that Expo's cached `APP_MANIFEST` still said 0.2.2 while the benchmark configuration
and APK were 0.2.1. A warm attempt also ran prebuild with `--clean`: Git/pnpm changed lockfile LF/CRLF bytes despite
identical dependency contents. These findings were fixed in 573e673 before repeating the final pair.

Metro cache keys now include canonical resolved public Expo config and public environment, excluding private
signing environment and checkout-specific `_internal` data. Desktop packaging rejects an embedded web version
different from its package version. Native input text hashes normalize EOLs while image inputs remain binary.
69 focused tests pass; a real isolated production-web preflight reproduced the old mismatch, then passed with
the configured 0.2.1 version after the fix. The preflight used a separate public cache namespace to avoid priming
the final benchmark's normal transform namespace.

## Verification and remaining work

- `pnpm install`: 27.2 s, succeeded (805 reused packages, one download).
- Typecheck: all seven projects passed.
- Initial complete reference suite: 308 passed files / 4 skipped, 3,321 passed / 40 skipped, 333.34 s. The proof
  command correctly refused to record a green marker because new work was added during that run; final proof
  must be rerun after the Metro patch and commits are finished.
- v0.2.2 was published at 11:16:59 UTC; its release view has succeeded before every real build. Accepted final
  cold/warm builds on the corrected source remain in progress. No publish, tag, push or owner-app install was run.
- Diagnostic audits passed: 8,871 APK/desktop/Gradle-state entries have no exact signing passwords/keystore or
  private token/key patterns; all 8,352 generated art files equal the baseline; all 7,766 installer payload files
  equal win-unpacked by path and SHA-256; APK signature/version/launcher icon verified. Final audits and cleanup pending.
- Shared plan is `C:/rAthena/.tasks/ro-idle-release-speed.md`. The supplied task-plan skill defines no
  `task-sync.mjs` protocol; no such command/report script or configured Agent Ops reporter was found. No Workboard
  refresh is claimed. Passive Orca task notes record the actual execution milestones.
