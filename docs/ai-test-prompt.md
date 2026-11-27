# Prompt for an outside AI agent (test run)

You are joining an existing project as a senior developer: RO Idle.

## About the project

It is a single-player Ragnarok Online idle game for Android (Expo / React Native) and Windows (Electron).
Data and formulas come from the rAthena reference: Pre-Renewal.

- **Repository:** github.com/voanhduy1710/ro-mobile-game. It is private.
- **Branch:** `s5-fixes-merge`. Do not use `main`.

## Before you write any code, read these, in order

1. `HANDOVER.md`: what the project is, its layout, commands and hard rules.
2. `CLAUDE.md`: the rules for keeping `Task list.md`.
3. `Task list.md`: the record of all work and of the owner's decisions, newest at the top.
4. `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md`: the design.
5. `docs/superpowers/plans/2026-11-20-roadmap-and-contract.md`: Part A is the shared contract you must obey.
6. The stage 5 plan (`2026-11-20-stage-5-all-jobs.md`). It shows how the existing jobs were built.

Then write your task points under today's date at the top of `Task list.md`. Tick them as you go.

## What to implement

Create a branch from `s5-fixes-merge` named `ai-test/<your-name>`. Do the tasks in order. Give each task its own commits.

### Task 1 (warm-up, owner already decided)

**L3 — leaving a party mid-fight counts as a loss.** Today, when a character leaves or rejoins a party mid-fight, a losing fight ends with no death (`party-admin.ts`, final-review L3).

- Make leaving count as a loss, exactly as losing the fight would.
- Do this in both the watched path and the background / offline catch-up path.
- Add tests.

**L15 — hide the Debug cheat commands in release builds.** The Debug commands (give items, set levels) are in `screens/more/DebugSection.tsx`.

- Hide them in release builds and keep them in dev builds.
- **Self-test and the state hash stay visible.**
- Add tests.

### Task 2 (big): add the expanded jobs

Add the Pre-Renewal expanded jobs:

- Taekwon Kid → Taekwon Master (Star Gladiator) and Soul Linker;
- Ninja;
- Gunslinger;
- Super Novice.

Use the existing job and skill system the stage 5 plan built. Cover all of:

- job data and job change requirements;
- stats, HP/SP tables, ASPD and equipment rules;
- every skill's real effect;
- guns and bullets, ninja tools;
- Soul Linker spirits, Star Gladiator feel/hatred (map and monster choice adapted to an idle game);
- Super Novice's rules;
- the app screens (job change, skills, equipment) and the sprites. The asset extractor already reads the client, so check that the job sprites exist and do not add a job without art.

Requirements:

- **Numbers and formulas from `C:\rAthena\reference`**, Pre-Renewal only, with file:line citations in the comments.
- Skill AI choices follow the patterns of the existing jobs.
- Where the rules do not fit an idle game (feel/hatred, the Super Novice death penalty, Taekwon ranking), take the simplest faithful default. List it under "Needs the owner's OK" in your report and in `Task list.md`.
- `game-core` stays pure and deterministic (Part A2).
- The save stays v4: old saves load unchanged, with migration tests.

### Task 3 (big, investigation then fix)

**Offline catch-up under-pays on long sessions.** At level 30 on pay_dun00, 8 hours of catch-up pays −8.7% exp versus watched fights. That was measured over 500 seeds (SE 4.5). See the drift entries in `Task list.md` and `packages/game-core/src/background/drift.test.ts`.

1. Find the root cause with evidence. Measure; do not guess.
2. Fix it without changing watched-fight results. Pinned state hashes must stay unchanged unless you give a written reason.
3. Show the drift before and after on held-out seeds, within the existing limits.
4. Also make the away summary card show homunculus exp.

## Rules (hard)

- **Verify before you say done:**
  - `pnpm typecheck` is green;
  - `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4` is green;
  - `pnpm bench` is green for performance-sensitive changes;
  - UI changes are seen working in `pnpm mobile:web`, with screenshots saved to `assets-out/`.
  - Never claim a test passed that you did not run.
- **Never commit** `secrets/`, `assets-out/`, RO client files or sprites, `.env` or logs.
- **Never touch** the owner's save files.
- **Git:**
  - plain commit messages, no AI attribution or co-author trailers;
  - local commits plus a push of your own branch only;
  - never push to `main` or `s5-fixes-merge`, never force push, never publish a release.
- **Keep changes small and reviewable.** Find the root cause before fixing anything.

## Report at the end

For each task:

- the commits;
- what was built;
- the test and bench numbers;
- screenshots;
- what is not done and why;
- the list of "Needs the owner's OK" defaults.
