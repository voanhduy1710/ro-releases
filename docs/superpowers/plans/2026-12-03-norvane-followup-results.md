# Norvane follow-up results — 2026-12-03

Agent: Codex. Executor: Codex. Base: `c6bc6c9`. Branch: `cntt-atino/norvane-followup-fight-zoom`.
Local commits only; no merge, push, release, or access to the owner's exe save. `tools/release/*` is unchanged.

## Commits by owner point

| Point | Commits | Result |
| --- | --- | --- |
| 1. Remove power | `6cf3138` | Removed derived power API, weights, colour bands, component, five screen usages and formula tests/docs. No power field was ever saved. |
| 2. Remove time bank | `44b9cef`, `724c46d` | Removed earning, overflow credit, redemption, payout hooks, commands, tuning, UI and bank tests. Welcome-back and all-items details remain; stale rendering assertion now checks absence. |
| 3. Five-minute roam | `bebd4f6` | Editor starts in minutes with interval 5; kills remains selectable. Tuning comment updated in `44b9cef`; `roamDefaultMinutes` stays 5. |
| 4. Boss queue waits | `822992e`, `724c46d` | Cooldown candidates retain their cursor/repeat count; earliest respawn wins, ties use queue scan order; Stop clears the wait. Countdown and waiting-save migration coverage included. |
| 5. Area names / map list | `6f6a4b5` | Readable area labels, compact party heading while editing, scrollable editor capped at 180 px, map list minimum 180 px. Measured list 273 px high at 360 × 800. |
| 6. Fight zoom | `b2ef042` | Fixed sprite default 2× → 1× (50% width/height), matching annotation/box offsets, 48 px monster HP bars. Canvas keeps nearest-neighbor sampling; no slider or game-rule change. |

## Offline and online rewards

The ordinary offline path is `makeUpGap` → minute slices → `catchUpSkip` → `stepCatchUp` → `advance` with nobody watched.
Online background play uses `stepUnwatched` → the same `advance` path. The summary wrapper records the rewards;
it does not reduce them. Experience and drops use the same configured rates, kill/share/loot rules and integer
rounding; zeny and auto-sale use normal amounts. No offline-only reward reduction or cap was found in this path.

The retired, disabled bank had a **70% exp and zeny** redemption payout, including auto-sale and combat-generated
zeny. That entire path and its payout hooks are removed. Ordinary offline rewards already used **100% of the
configured rates**, and keep doing so; this change does not raise or lower normal exp/drop rates.

The existing **8-second real calculation-work budget**, **60-second calculation slices**, and **30-second away
notice threshold** remain. Unprocessed elapsed time can still be dropped when work runs out, as the notice says;
it is no longer credited to a bank. Existing background-rate estimation differs from watched blow-by-blow combat
by sampling/approximation, as documented in the prior catch-up investigation; that is not an offline payout
multiplier and was not retuned here. The existing store parity test covers 8 hours across three parties.

Save remains **v4**. Loading drops legacy `account.timeBank` and `settings.bankZenyPercent`, even malformed legacy
values, before validation. Migration tests check clean-state equality, serialization without retired fields and
idempotent loading. Old power hints had no persisted field to migrate.

## Boss wait behavior

When no remaining entry can be started but one or more have future respawns, the party **stays in place and waits**,
rather than farming or returning home. An existing encounter finishes first. No extra trip, fee or RNG draw is
introduced by waiting; the next hunt uses the existing route, entry, cooldown, rival-hunt and fee rules.

The queue persists optional `waitUntilMs`, computed from the earliest existing `respawnAtMs`. At that game-time
point it retries the queue; a single blocked boss works with Loop both on and off. UI shows a readable countdown.
Permanent route/entry refusals retain the existing skip/finish behavior when no timed candidate exists. A completed
non-looping queue returns to its farming map, as before. Stop immediately deactivates the queue and removes the wait.

Coverage includes one-boss cooldown, entirely blocked loop, earliest of multiple cooldowns, tie order, repeat count,
waiting-save round-trip, invalid wait cursor, Stop, and **one 8-hour catch-up = 480 minute catch-ups**, including RNG
state equality. Existing roam replay, hunt rules and automatic-transition wipe streak checks also run.

## Area-name sources

Area labels use town names from the existing readable map table when `townOf` identifies a town. Prefix fallbacks
are display-only aliases; they do not change routes, entry requirements or encounters. Source comments are in
`apps/mobile/src/screens/map/map-areas.ts`, using the local rAthena reference:

- `npc/guild/agit_main.txt:324`: Al De Baran.
- `npc/pre-re/mobs/dungeons/gld_dunSE.txt:15,24`: Arunafeltz and Schwarzwald Guild Dungeons.
- `npc/pre-re/mobs/dungeons/gld_dun.txt:2`: Guild Dungeons.
- `npc/cities/izlude.txt:45`: Byalan Island.
- `npc/pre-re/mobs/dungeons/juperos.txt:2`, `tur_dun.txt:2`: Juperos and Turtle Island.
- `npc/re/mobs/academy.txt:99`: Novice Training Grounds.
- `npc/warps/other/arena.txt:66`: arena control on `sec_in02`.
- Quest/PvP labels use existing `map-name-table.ts` names. A coverage test verifies every area with monster spawns
  has a readable label and never needs the generic fallback.

## Verification

- `pnpm install`: exit 0, pnpm 11.19.0. Ignored junctions reuse `C:/rAthena/assets-out` and generated game data.
- Focused retirement tests: 12 passed. Queue/roam: 13 passed before expanded wait coverage. Area/Fight layout: 9 passed.
- Final focused queue/away rendering checks: **14 passed**.
- Final `pnpm typecheck`: **exit 0**, all seven projects green (`followup-typecheck-final.txt`).
- Final `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4`: **exit 0**, **322 files passed / 4 skipped;
  3,386 tests passed / 40 skipped**, 298.36 s (`followup-full-tests-final.txt`).
- `pnpm bench`: **exit 0**, **11 files / 161 tests passed, 4 skipped**, 160.45 s (`followup-bench.txt`).
  8-hour `advanceByRates` median **1,057 ms** (1,088 / 1,033 / 1,057), unchanged budget **1,200 ms**;
  `catchUp` 8 hours **987 ms**; 30 days **1,748 ms** against **2,000 ms**; one-day alert prediction **1,255 ms**;
  55,000-entry storage query **72.4 ms**; status/plain fight ratio **2.31**. Every gate passed.
- Same-minute isolated comparison of the unchanged no-automation benchmark (same command/config, serial):

  | Local command start | Tree | Three runs (ms) | Median (ms) | 1,200 ms gate |
  | --- | --- | --- | --- | --- |
  | 08:54:38 | main `c6bc6c9` | 1,312 / 1,956 / 1,656 | 1,656 | fail |
  | 08:54:52 | branch `724c46d` | 1,139 / 1,122 / 1,002 | 1,122 | pass |

  Logs: `followup-bench-main-compare.txt`, `followup-bench-branch-compare.txt`. The main-only timing failure
  demonstrates load sensitivity; these sequential samples do not establish a speedup. Full branch benchmark and
  its isolated follow-up both passed. No budget or checksum pin changed.
- Pins are unchanged in source: self-test **960 / 2444163362**, save proof **36864 / 1260513644**.
- Initial full run: 321 passed files, one failed file; 3385 passed tests and one stale bank-line assertion failed.
  The assertion now checks the retired line is absent; both the final focused run and full suite passed it.

## Screenshots and web proof

All images are under **`C:/rAthena/assets-out/`**, inspected after capture. Phone checks use **360 × 800**;
desktop-width captures use **1100 × 800** with the app's existing centred layout:

- `followup-fight-before-360.png`, `followup-fight-after-360.png`: same paused four-member fight against Pupa,
  before/after scale; no simulation changes between captures.
- `followup-fight-before-desktop.png`, `followup-fight-after-desktop.png`: same fight at desktop window width.
- `followup-party.png`, `followup-roster.png`, `followup-character.png`: power removed.
- `followup-roam-maps.png`: minutes selected, interval 5, readable map list while editor is open.
- `followup-area-names.png`: readable Al De Baran / Arunafeltz labels.
- `followup-more-no-bank.png`: normal settings and no bank panel.
- `followup-boss-waiting.png`, `followup-boss-resumed.png`, `followup-boss-stopped.png`: one-boss wait, scheduled
  hunt restart after advancing exactly 60,000 game ms, Stop clearing the wait.
- `followup-welcome-back.png`, `followup-welcome-items.png`: actual 1-hour fixture catch-up, 364 kills, 9,292 base /
  3,904 job exp across four members, items, deaths and zeny; no bank line or spend buttons.

Measured document scroll width is 360 px. The map list is 273 px high while the editor's scroll area is 180 px.
The browser used generated fixture state through its development store; no real save files were read or edited.
Testing music was disabled in the test browser preferences after the owner's reminder, and both test tabs were
closed. Player music defaults are unchanged. Existing Metro require-cycle warnings remain; no startup failure.
The web server terminal was closed with `ptyKilled: true`, and port **8141 has no listener**.

No native APK or packaged exe was launched; the shared UI was checked at phone and desktop widths in web.

## Workboard

Plan and observed evidence are maintained at `C:/rAthena/.tasks/norvane-followup.md` per the supplied repository
instructions. The installed task-plan skill defines no `task-sync.mjs` command, and no report command is configured.
No successful Workboard refresh is claimed.
