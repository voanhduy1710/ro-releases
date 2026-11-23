# Stage 3 continuation results — 2026-11-23

Software work is complete through Task 11, with device-dependent acceptance still open. Task 12's Android
build/release/phone steps were explicitly skipped. This is not a verified APK release.

Work stayed on `stage-3-first-playable` in `C:\rAthena`, beginning at `81fcc5d`. The coordinator explicitly
handed over the existing uncommitted changes. No helper workers were used; Claude review remains with the coordinator.

## Tasks and local commits

| Task | Delivered | Commit | Gate at task completion |
|---|---|---|---|
| 8b | Character Status, Equipment, Skills, Rules, carried items and restock | `68f6842` | typecheck; 1,113 tests |
| 8c | Storage/Shop, map picker/details/routes, More rates/debug; readable map names plus codes | `9c28121` | typecheck; 1,113 tests |
| 9 | Existing creation verified; six-job popup; reference starter gear and job gear cleanup | `a54ce5e` | typecheck; 1,113 tests |
| 10 | Startup load gate, local save, autosave, backups/recovery, text export/import/undo, migration and large-save proof | `2d21a5d` | typecheck; 1,114 tests |
| 11 | Private release source/checker, dismissal, timeout, download verification/fallback, save-before-installer, signing/build/release tools | `eed1d95` | typecheck; 1,149 tests |
| Integration | Creation opens Fight; character draft isolation; prices refresh; map labels wrap; undo preserves live progress; scrollable release notes; bounded Windows cache I/O | `a130082` | typecheck; 1,152 tests / 111 files |

Every listed commit is local, with a plain message and no AI attribution. No push, merge, force push, release
publication, signing-key generation or Android build was performed. Owner files `Z_prompt_typer.md` and
`example save file.txt`, logs, generated game data, `assets-out/`, extracted sprites and client files were excluded.

## Verification and practical limits

- Final `pnpm typecheck`: all six workspace projects passed.
- Final `pnpm test`: 111 files, 1,152 tests passed; run at 10:32:46 local time, 55.48 seconds.
- Focused regressions were observed failing and then passing: undo during catch-up; undo losing unsaved
  progress on its return trip; startup update checks incorrectly throttled by the previous run; creation
  opening Party instead of Fight; cache I/O concurrency and queue recovery.
- All updater/config/release tests passed, including HTTP 401, network failure, eight-second timeout, version
  selection, dismissal, bad-size deletion, authenticated and redirect downloads, and saving before installation.
- Release-tool tests invoke dry runs only. They verify no version mutation/publication during a dry run and
  rejection of malformed versions. Android/native tool execution and real credentials were not used.
- Node save proof: length 36,544, checksum 1465684265, Unicode names, 5,000 spare pieces and a live fight;
  round trip and damaged-text rejection pass. The 50,000-piece save-size test passes below 2 MB.
- The initial Orca browser run rendered creation and the map picker, including names/codes and real Poring
  level/element/travel data. Further development navigation reproduced Metro EMFILE while reading the full
  sprite-manifest cache. Windows now limits cache I/O to 32 operations per store; the cache stays enabled.
- A minified web export was stopped after about seven minutes without a completed bundle; an unminified
  export was also stopped after about five minutes. Both remained CPU-active while processing the manifest,
  with no completed bundle. Final export/browser smoke remains unverified; no success is claimed for it.

## Defaults and skipped acceptance

- Owner selections applied: Look A for Fight, Look B for list screens/rules/More, green HP, names plus map codes,
  hair dye deferred to stage 6.
- Builder default retained for review: each new character wears Knife 1201 and Cotton Shirt 2301, matching
  `reference/conf/char_athena.conf:start_items_pre`; no free zeny. Existing saves are not granted extra gear.
- Hand-written readable map names are a fallback until the client table is extracted. Existing search/filter/sort
  controls were retained. Positive rate steppers replace free-text entry. Actual data: 324 farmable maps;
  the existing 59 unreachable routes remain documented in the Task 7 results.
- Release publication is a separate `--publish --notes-file` step, requires a verified existing tag, and never
  pushes. Web wrappers omit the private updater token. See `docs/dev-setup.md` for the owner-run commands.
- Still unverified: Android installer/unknown-source permission, actual private-repository download and native
  redirect handling, Hermes determinism/performance, all phone visual checks, and the 0.1.0 → 0.1.1 upgrade
  retaining the save. SDK/token/phone gates remain with the owner; no figures were invented for them.
- Supplementary web export performance/validation remains open for review. The cache limiter's concurrency
  and recovery tests pass, but those tests do not establish a completed application bundle or final UI smoke.
- Shared plan/evidence is in `.tasks/ro-idle-stage-3-codex.md`. The installed Agent Ops report command rejected
  the required repository plan path, and its installed skill defines no `task-sync.mjs`; Workboard refresh
  could not be confirmed and is not claimed.
