# Handover — RO Idle (2026-11-27)

Read this first, then `Task list.md`, before you change anything.

## What the project is

RO Idle is a single-player **Ragnarok Online idle game**. It runs on Android phones (Expo / React Native) and as a Windows exe (Electron).
It is **not** a game server. rAthena is used only as the reference for data and formulas: Pre-Renewal, jobs up to transcendent.
Real RO sprites come from the owner's own RO client. They are extracted locally and never committed.

## Where things stand

- **Branch to work from: `main`.** On 2026-11-30 (owner: "merge all to main") `main` was fast-forwarded to `s5-fixes-merge`, which holds stages 1–7 combined and every fix round; the two are the same commit.
- **Stages built** (as written in the design doc): 1 foundations, 2 rules core, 3 first playable APK, 4 roster and parties, 5 all jobs, 6 systems, 7 exe and online save.
  - Online save is live since 2026-12-01 (`docs/online-save.md`), in the owner's Supabase project that another site shares: work on it with the fake server and `online/http-stand-in.ts`, never against the live one. Every request counts against the shared free plan: the app asks for the revision alone where that is enough.
- **Last checks:**
  - typecheck clean;
  - about 3,030 tests pass;
  - smoke test of the exe and the APK on an emulator passed;
  - the final whole-branch review's fix round 1 is done (`docs/superpowers/plans/2026-11-25-final-review.md`).
- **Release:** `tools/release/release.mjs <version>` (try `--dry-run` first). Public APK/exe feed and publish target: `voanhduy1710/ro-releases` (owner 2026-11-30; old `ro-idle-releases` retired). No read token needed; phone update test and owner publication remain. Never publish. Right after publishing (the owner's step), run `node tools/release/freeze-save-check.mjs v<version>` and commit the result; until then newer saves are compared with the release before, and nothing fails before the next version bump. The last release is 0.3.0. **0.3.1 was prepared and never published** (owner, 2026-12-26): its repair comes with the next version and stands in the changelog under "Next version". `app.json` and both `package.json` already say 0.3.1 (Android code 6); leave them, `release.mjs` sets the number of the next release, which can be 0.3.1 or higher.

## Read, in this order

1. `CLAUDE.md`: the rules for agents. Keep `Task list.md` current: ✅ when done, ⚠️ or ❌ with a reason.
2. `Task list.md`: the running record of all work and of the owner's decisions. Newest is at the top.
3. `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md`: the design, game rules and non-goals.
4. `docs/superpowers/plans/2026-11-20-roadmap-and-contract.md`: **Part A is the shared contract.** Obey it, and change it in the same commit if you must.
5. The stage plans in `docs/superpowers/plans/` and the latest review docs (`2026-11-25-*.md`).
6. `docs/dev-setup.md`, `docs/online-save.md`, `docs/owner-setup-checklist.md`.

## Layout

| Path | What |
|---|---|
| `packages/game-core` | Rules engine. **Pure and deterministic**: no file access, clock, timers or `Math.random()`. Integer maths in the same order as rAthena so the numbers match real RO. |
| `packages/game-data` | Generated game data (from `tools/data-import`). The generated `data/` folder is git-ignored. |
| `tools/data-import` | Reads the rAthena reference (`RO_REFERENCE_DIR`, by default `C:/rAthena/reference`, not in git; if missing, clone github.com/rathena/rathena there). |
| `tools/asset-extract` | Extracts sprites from the RO client `.grf` files (`RO_CLIENT_DIR=F:/ro-client`). The output goes to `assets-out/` (git-ignored). |
| `tools/sim` | Simulator. |
| `apps/mobile` | Expo SDK 58 / React Native 0.88 app (also runs on the web for checks). |
| `apps/desktop` | Electron exe (electron-builder 26). |
| `tools/release` | Android and desktop builds, `release.mjs`. |
| `supabase/` | Online-save migrations and how to undo the last one. `docs/online-save.md` says what is live and how a migration is applied. |

## Commands

```
pnpm install
pnpm typecheck
RO_REFERENCE_DIR=C:/rAthena/reference pnpm test --maxWorkers=4
pnpm bench                 # serial wall-clock benches; budgets are sensitive to machine load
pnpm data:import           # regenerate game data
pnpm mobile:web            # web check of the app
pnpm desktop:build         # Windows exe
```

The data-import tests need the reference folder.

The limit goes straight after `test`: with a `--` before it vitest drops it and uses every core. A vitest "Timeout calling
onTaskUpdate" means that one test held its worker for over a minute; put `await yieldToWorker()` (`engine/test-kit.ts`)
into its loop.

Android builds fail in long paths because of the Windows 260-character limit. `release.mjs` now uses an owned
persistent short-path cache at `C:\rob` for both apps, retaining dependencies/Metro/Gradle outputs and removing
only copied Android signing inputs immediately after the APK. Never use another session's build folder.
See `docs/dev-setup.md` for cache ownership, timing, optional exact-SHA green test proof and interrupted-run recovery.
Measured preparation on code `00336bc`: cold 19m55s, warm 18m21s with full reference tests; artifact audits add
about 50s each. See `docs/superpowers/plans/2026-12-02-release-speed-results.md` for the measured steps and limits.

## Hard rules

- **Save format v5** (0.3.0 and later; 0.2.x wrote v4). Old saves must always load. Normalizers are idempotent. Any new saved field is optional and has a safe default. Add migration tests.
- **The save is checked before it is written.** The app reads every save back before it writes it and refuses one that `parseSave` refuses. So a state the save check does not accept stops all saving. A new number in the background bookkeeping (`carry`, rates) must stay inside what `background/shape.ts` accepts after every command, not only after a chunk.
- **Pinned checksums.** The self-test and save-proof checksums are pinned. Change a pin only with a written reason.
- **An effect of gear or a card that no rule reads is marked `unread`** in `equipment/bonus-homes.ts`, and nowhere else. The reader functions refuse a marked kind, so a rule that wants one does not compile until the mark is gone; the note in the app (`gearEffects`, `storage/effect-note.ts`) follows from the mark. A kind with a key (race, status, skill …) works only if the rules ask under the very name the gear uses: gear says `Stone`, the status is `StoneWait`; `effect-use.test.ts` checks the names and lets a monster cause every status that gear resists. The plan for building them: `docs/superpowers/plans/2026-12-26-card-effects.md`.
- **Numbers come from the reference.** Numbers, names and formulas come from `C:\rAthena\reference`; cite file:line in comments. Never invent them.
- **Game rules belong to the owner.** Rules, balance and rates are the owner's decisions. Where you must choose, take the plan's default and list it in your report as needing the owner's OK.
- **Never commit:**
  - `secrets/` (keystore, signing env, update token);
  - `assets-out/`;
  - RO client files or sprites;
  - `.env`;
  - logs.
- **Git:** local commits on a feature branch from `s5-fixes-merge`. Plain commit messages with **no AI attribution or co-author trailers**. Never push to `main`, never force push, never publish a release.
- **Done means verified:** typecheck plus tests pass, and the change is seen working (simulator, web check or exe). Say plainly what was not tested.

## Known open items (from the reviews)

- **Offline catch-up, 8 h at level 30 on pay_dun00:** root cause found (2026-11-30): stale rates from a lower level kept too long after level-ups (−6.7% exp over 2000 seeds). Owner's call (2026-11-30): the middle setting, `rateReuseGrowth` 1 (windows double), measures cap 15 in 30 days (worst bench party 12). The gap is −3.6% (SE 2.3) over seeds 1-2000, the same gain as option B (growth 0, −3.4%) but within the wall-clock budgets. The rest of the gap is not explained. Numbers in `docs/superpowers/plans/2026-11-30-catchup-8h-rootcause.md`.
- **Last owner rules before v0.2.0 (2026-11-30):** O2 — sending a party to another map or home, or starting or calling off a boss hunt that moves it, during a fight loses that fight like a member leaving (`loseFightOnChange`; app asks first). O3 — a command that drops the rates first no longer makes a leave free: `PartyBackground.lastFight` keeps the share and the measured members. O4 — the 8 h bench budget is 1,200 ms (`CATCHUP_8H_BUDGET_MS`). L6 — README rewritten for the public `voanhduy1710/ro-releases`. Still open for the owner: O1 (RO client art in the public APK/exe).
- **Review lows L7, L9, L12, L13 and L-11:** fixed in the 2026-11-30 Codex worker commits; `Task list.md` has evidence. The save was v4 then (v5 since 0.3.0) and the checksum pins did not change. Old saves cannot reconstruct an unrecorded past homunculus unlock, so absent markers derive current eligibility or known skills.
- **Phone USB test and the v0.2.0 release:** these are owner steps.
