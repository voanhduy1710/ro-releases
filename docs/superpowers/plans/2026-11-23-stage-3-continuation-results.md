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

## Review fixes and final verification (2026-11-23)

Review source: `2026-11-23-stage-3-review.md`, commit `2210f5e`. Fixes are local on
`stage-3-first-playable`, one issue per commit, with no attribution in commit messages.

| Finding | Result | Commit |
|---|---|---|
| H1 | New characters get Red Potion below 30% HP, sit below 90% HP or 20% SP; defaults in tuning and marked for owner review | `5306bcb` |
| H2 | Share end-of-fight write-back with map changes; preserve current HP, SP and statuses before travel | `a248459` |
| M1 | Clean prebuild, arm64-only Gradle argument, stored SHA-256 certificate fingerprint, apksigner verification and APK size | `a5d8d00` |
| M2 | Ignore `.superpowers-*.log`; preserve the two owner files unmodified and untracked | `27b1b19` |
| M3 | Render 11 component/screen tests under happy-dom with react-native-web, including actual store changes | `3ca3193` |
| M4 | Use `expo/fetch` native redirect control; test the Android adapter's fallback and removal of auth on the signed URL | `5560c36` |
| M5 | Status, Equipment and Skills use the lists surface, alongside Rules | `f157088` |
| L1 | Carried-item and debug-zeny command limits use shared tuning | `4842ae8` |
| L2 | Healing-item eligibility requires a deficient pool the item can actually restore | `84eabeb` |
| L3 | Validate travel destination and held-reason enums and string route entries | `4fa02cd` |
| L4 | Send migrated parties farming any corrected town map home | `66411fe` |
| L5 | Cast completion checks the original target, without selecting a replacement | `b40b908` |
| L8 | Keep recursive amount/condition evaluation in one module to remove the import cycle | `c809459` |
| H1 investigation | Test rest completion before subsequent encounters and survival after ordinary stat allocation | `3417085` |

The rendered tests cover the 25% gauge, enabled/disabled button, missing item and sprite placeholders,
50,000-piece list with fewer than 40 mounted rows, disabled stat increase, rule add/move/delete,
single sell/restock/unequip commands, positive rate controls, and Look B across Character tabs.
M4 does not depend on React Native's global `fetch` respecting manual redirects: the installed Expo native
implementation disables OkHttp redirect following in `NativeRequest.kt:44–45` for non-FOLLOW requests.
The adapter test exercises the initial HTTP 400, redirect lookup, signed-URL retry without bearer headers,
and size verification. Actual download/installation on a phone is still unverified.

### H1 warning: untouched starting stats remain unsuitable for unattended farming

The coordinator requested a root-cause investigation before any balance changes. No automatic stat build,
free consumables, extra gear, monster filtering or formula changes were introduced. Acceptance follows the
review's explicit requirement: default rules cause sitting and the untouched Novice gains a level in an hour;
this does **not** mean the untouched character survives that hour without deaths.

Measured with the real generated data, seed 7, normal rates, the reference starter kit, and `prt_fild08`:

| Configuration | Kills | Player deaths | Rests | Final base/job level |
|---|---:|---:|---:|---|
| Untouched default character, all six stats 1 | 5 | 13 | 2 | 2 / 2 |
| Same initial character, empty rules (diagnostic comparison) | 9 | 12 | 0 | 2 / 2 |
| Spend the existing 48 starting points through normal commands: STR/AGI/DEX 9, other stats 1 | 159 | 0 | 115 | 8 / 6 |

The untouched character ends the hour dead on its return trip to town. Different rule lists consume RNG at
different times, so the empty-rule comparison is not a matched sequence of fights or evidence that resting
causes deaths. The allocated control ends alive with 76 HP; 160 encounters began and one remains ongoing.
The control is a test setup, not an imposed default build. The owner still decides whether creation should
guide spending points or provide a default build.

Checks against the local rAthena reference:

- **Map and selection:** `reference/npc/pre-re/mobs/fields/prontera.txt:105–108` matches the imported
  40 Lunatics (1063), 20 Pupae (1008), 70 Porings (1002), 10 Drops (1113). No aggressive or high-level outsider
  was selected. `engine/spawn.ts` selects exactly one monster per encounter. All 18 untouched encounters
  had one monster: Poring 11 (3 kills, 8 losses), Pupa 2 (2 kills), Lunatic 3 (3 losses), Drops 2 (2 losses).
- **Monster numbers:** `reference/db/pre-re/mob_db.yml` entries 1002/1008/1063/1113 match the imported
  values. Poring: level 1, HP 50, ATK 7–10, hard DEF 0, HIT/FLEE 7/2. Pupa: level 2, HP 427, ATK 1–2,
  hard DEF 0, HIT/FLEE 3/3, cannot attack. Lunatic: level 3, HP 60, ATK 9–12, hard DEF 0, HIT/FLEE 11/6.
  Drops: level 3, HP 55, ATK 10–13, hard DEF 0, HIT/FLEE 15/6. No multi-attacker penalties apply.
- **Novice and equipment:** all six stats are 1 with **48 unspent stat points**, HP/SP 40/11, HIT/FLEE 2/2,
  base ATK 1, Knife weapon ATK 17, hard/soft DEF 1/1. Knife 1201 and Cotton Shirt 2301 are both equipped;
  their values match `reference/db/pre-re/item_db_equip.yml:2262` and `:16779`. Novice base HP 40 matches
  `reference/db/pre-re/job_basepoints.yml`. Attack delay/motion are 1294/647 ms.
- **Formulas:** pre-renewal `status.cpp:2424–2501,2704–2719` gives base ATK
  `STR + floor(STR/10)^2 + floor(DEX/5) + floor(LUK/5)`, HIT `level + DEX`, FLEE `level + AGI`, soft DEF VIT.
  `battle.cpp:2515–2595` rolls Knife weapon damage from DEX (1) up to but excluding ATK (17), then size
  correction and base ATK apply. `battle.cpp:3258–3312` gives `80 + HIT - FLEE`, clamped to 5–100%.
  Thus the untouched Novice has 76% hit chance against a Lunatic; the Lunatic has 89% against it.
  The trace's first full-HP fight loses to a Lunatic after 9.192 seconds, with 27 monster HP left.
  Reviewed damage/defense and attack timing code follows these reference paths; no discrepancy was found.
- **Rest and revival:** both observed sits start at HP 6, wait/regenerate for 32 seconds, and stand at HP 40
  before another encounter starts. Town service restores full HP/SP after the 120-second return walk and
  ten-second service, followed by the 120-second outbound walk. The first revival departs with HP 40; level 2
  revivals use HP 45. No stale dead HP or skipped rest was found. Temporarily testing full-HP resting still
  produced 13 deaths; a temporary First Aid rule still produced 10. Both experiments were reverted.

The main difference from the allocated control is leaving all starting stat points unused. The reference
formulas make that character weak even against the actual starter-field monsters. This remains an owner
decision about the creation flow/default build; the rest rules alone do not solve unattended survival.

### Deferred low findings

- **L6:** retain current synchronous web storage until the stage 7 storage work. A quota failure remains a
  failed save; changing the backup/storage scheme requires preserving unload-time writes and recovery,
  beyond a cheap review patch. Browser capacity with large saves is still limited.
- **L7:** keep `.tasks/ro-idle-stage-3-codex.md` because the explicit shared Workboard instructions require it
  in the main checkout. Removing or relocating that execution record is the coordinator/owner's decision.
- **L9:** quest-room filtering remains open alongside the plan's NPC-warp policy. The imported connections
  do not encode quest/payment requirements; a guessed name-based exclusion would not settle that policy.
- **L10:** retain the documented alphabetical tie for nearest service town, which picks Izlude for
  `prt_fild08`. Prefer-current-town would change the specified tie rule and awaits an owner decision.

### Final gates

- `pnpm typecheck`: exit 0, all six workspace projects passed. An initial concurrent attempt raced the
  export's generated-asset replacement and failed on missing `asset-index.generated.ts`; the complete rerun
  after assets finished passed, as did the final rerun.
- `pnpm test`: exit 0, **1,178 tests in 118 files**, 45.75 seconds; includes 11 rendered tests.
- `pnpm mobile:export:web`: **exit 0**, `Web Bundled 156642ms` (9,489 modules), 7,059 assets,
  exported `apps/mobile/dist/index.html`, metadata, assets, chunks and CanvasKit. The common chunk is about
  18 MB and index about 1.3 MB. This proves static export completion; it does not establish phone performance.
- Logs: `.superpowers-stage3-review-tests-final.log`, `.superpowers-stage3-review-typecheck-final.log`,
  `.superpowers-stage3-review-export.log`, `.superpowers-stage3-diagnose.log` (ignored, local only).
- No Android build, real signing key, publish, push or merge was attempted. Android/Hermes/phone checks
  and owner review of starting-character guidance remain open.
- Workboard executor reporting was attempted again and rejected: "The plan file is not in the Tasks folder
  or in a workspace plan folder that Agent Ops reads." The installed skill still defines no `task-sync.mjs`;
  the required repository plan was updated, but no successful Workboard refresh is claimed.
