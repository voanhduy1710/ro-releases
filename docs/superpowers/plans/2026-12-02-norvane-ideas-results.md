# Norvane ideas results

Agent: Codex. Executor: Codex. Base: 9ab28f4. Local branch only; no merge or push.

Built in the requested order and ready for Claude review, with the timing exception below. No merge, push,
release or owner's exe-save access. Validation completed 2026-12-03.

## Commits by feature

| Feature | Local commits |
| --- | --- |
| Power hints | `ad58398`, `b88d339` |
| Boss queue and saved lists | `f8de8c9`; automatic-transition loss fix `45e9f79` |
| Character loadouts and saved parties | `d656063` |
| Area picker and roam | `73eae3c`; automatic-transition loss fix `45e9f79` |
| Welcome-back summary and gated bank | `ff19896` (also integrates exact queue/roam fights into offline summaries) |

## Implemented behavior

- Power appears on Party detail, roster cells, Character Status, map cards and boss rows. It never gates entry and no fight calculation reads it.
- Boss queue supports adding/removing/reordering entries, 1–100 repeat attempts per entry, loops, named save/load/delete and a party choice. A kill advances after that encounter ends. Cooldown, rival hunt and route/entry refusals skip to the next entry. The end returns to the original farming map through normal travel. An entirely blocked loop stops and returns rather than spinning. Manual map/town/hunt commands replace the queue; automatic transitions preserve wipe streaks. Existing rewards, fees, cooldowns and holds remain.
- Loadouts capture exact piece ids, item ids, refine/cards, ammunition and optionally skill rules. Apply uses normal unequip/equip/ammo/rule commands. Missing, changed, worn-by-other or ineligible pieces are reported; available pieces are equipped. No replacement of refined/carded copies, no transfers from another wearer, no skill-point respec. Saved parties capture member ids and chosen loadout names; Apply moves those members into the selected party through existing assign rules. Existing destination members remain and the 12-member limit remains. MoveConfirm is required before members leave risky fights; Cancel changes nothing.
- Map cards are grouped by the existing nearest tool-dealer town (`townOf`), with region, Field/Dungeon and text filters; text also searches drops. Field/Dungeon is a browsing label from the reference map code, with no access effects. Cards show monsters, elements, power and drops. Roam accepts a selected ordered list or the filtered area. Kills/minutes rotate in order at safe encounter boundaries, using normal routes/fees. Minute intervals count elapsed game time, including travel; an overdue switch waits for arrival/current encounter completion. Explicit map/town commands stop roam. No new RNG draws are introduced.
- Queue/roam-configured parties use exact events while unwatched, including after stopping, to retain slicing reproducibility. Their progress still passes through the background summary wrapper, including kills/exp/deaths from a partially completed fight, drops and zeny. This is more expensive than rate simulation for very long absences with automation configured; parties without these fields keep the original fast path.
- Welcome-back retains the existing 30-second away threshold and 8-second calculation-work budget. It now includes all parties (even idle), bank balance, exp, kills, deaths/wipes, zeny, level-ups and expandable full item details. Reopen proof used a generated test save; no real exe save was touched.
- Bank is implemented but `tuning.offlineBank.enabled` is **false**. When enabled after approval: foreground whole-ms play credits the proposed share, unprocessed offline overflow credits its actual remainder, credits cap at the proposed balance limit, and explicit redemption runs existing catch-up. Fractional earning carries across calls. Existing pending rewards settle before switching rates; bank rewards settle before settings/rates are restored. Exp uses the normal exp-rate pipeline scaled by the proposed payout (integer truncation); auto-sale and combat-generated zeny use the payout percentage. Drops, costs and death penalties keep existing rules. It adds no normal-play bank fields while disabled. No Android/exe browser redemption was claimed with the flag off; enabled-path behavior is unit-tested.

## Power formula

For an existing computed combatant, integer operations in this order:

```
attack = max(0, baseAtk + atkMax, matkMax)
power = max(1,
  trunc(attack * 4 * 1000 / max(1, attackDelayMs))
  + max(0, def + mdef) * 8
  + max(0, def2 + mdef2)
  + max(0, hit + flee) * 2
  + trunc(max(0, maxHp) / 10))
```

Characters use `playerFighter`, monsters use `monsterCombatant`, party power is the member sum. Map recommendation is the spawn-count-weighted mean of ordinary monster power, falling back to boss spawns when no ordinary monster exists. Spawn level overrides are honored. Green: party >= recommendation; yellow: party >= 75% recommendation; red: below 75%. These are presentation estimates, not win predictions.

## New tuning

- `powerHint`: attack 4, hardDefense 8, softDefense 1, accuracy 2, HP divisor 10, greenPercent 100, yellowPercent 75 — **proposed UI hints for review**.
- `roamDefaultKills: 25`, `roamDefaultMinutes: 5` — **proposed editor defaults**, editable by the player before opting in.
- `offlineBank`: `enabled: false`, cap 21,600,000 ms (6 h), active-play credit 200% (2 h/hour), reward 70% — **PROPOSED, NOT OWNER-APPROVED**.
- `offlineBankSpendChoicesMs`: 900,000 / 3,600,000 (15 min / 1 h); UI shortcuts, plus explicit Spend all, no automatic redemption.
- Saved-name limit 80 characters, 100 named presets/lists and queue entries, repeat attempts 1–100, roam list at most 1000 distinct farmable maps and editable interval 1–1,000,000. These are input bounds, not reward/progression rates.

## Verification

- `pnpm install --frozen-lockfile`: exit 0, already up to date (pnpm 11.19.0).
- Final stable-tree `pnpm typecheck`: exit 0, all seven projects green.
- Focused feature checks passed: power/roster/save proof; queue and existing hunt rules; loadout safety/round-trip; saved-party MoveConfirm cancellation; kill/minute roam replay; disabled/enabled bank behavior, payout, overflow and welcome summary. Save remains v4. Self-test/save-proof pins have not been edited.
- Final `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4`: exit 0; **313 files passed / 4 skipped; 3,331 tests passed / 40 skipped**, 281.38 s (2026-12-03 00:24 local start). Logs: `ideas-typecheck.txt`, `ideas-full-tests-final.txt` in the local artifact folder.
- Pins unchanged: self-test length 960 / checksum 2444163362; save proof length 36,864 / checksum 1260513644. Both test suites passed. Purity checks passed.
- `pnpm bench`: **160 passed / 1 failed / 4 skipped**, 205.23 s. The only failure is the existing 8 h `advanceByRates` wall-clock gate: median **1,249 ms** (1,397 / 1,249 / 1,091), budget **1,200 ms unchanged**. This command is **not green**. No functional benchmark assertion failed.
- Other full-run measurements: `catchUp` 8 h median **990 ms** (1,161 / 950 / 990); 30 days **1,943 ms** (2,034 / 1,943 / 1,916); `predictAlerts` one day **1,383 ms**; 8 h / 3 parties store skip **552 ms**, summary catch-up **583 ms**; 55,000-entry storage query **58.0 ms**; status/plain fight cost ratio **1.96**. All those checks passed.
- Alternating isolated runs of the failing case under load (same test/config, existing main checkout):

  | Local start | Tree | Three runs, ms | Median, ms | 1,200 ms gate |
  | --- | --- | --- | --- | --- |
  | 04:30:51 | main `69d77d7` | 1,254 / 1,190 / 1,161 | 1,190 | pass |
  | 04:31:19 | this branch | 1,786 / 1,333 / 1,478 | 1,478 | fail |
  | 04:31:50 | main `69d77d7` | 1,606 / 1,426 / 1,318 | 1,426 | fail |
  | 04:32:36 | this branch | 1,426 / 1,539 / 1,123 | 1,426 | fail |

  The final pair starts within one minute and has effectively identical medians (main 1,426.47 ms, branch
  1,425.65 ms). Main advanced during the session for a music UI merge; `git diff 9ab28f4 69d77d7 -- packages/game-core tools/sim`
  is empty. The machine reported 100% CPU during the full benchmark. These results support load variance rather
  than a measured regression; they do not establish a green wall-clock gate. Logs: `ideas-bench.txt`,
  `ideas-bench-main-compare{,-2}.txt`, `ideas-bench-branch-compare{,-2}.txt` under the local artifact folder.

## Web screenshots

All artifacts are local, git-ignored under `C:/rAthena/assets-out/`, checked at 360 × 800:

- `ideas-1-power-party.png`, `ideas-1-power-character.png`, `ideas-1-power-roster.png`, `ideas-1-power-maps.png`, `ideas-1-power-bosses.png`.
- `ideas-2-boss-queue.png`, `ideas-2-boss-queue-running.png`.
- `ideas-3-loadouts.png`, `ideas-3-saved-parties.png`.
- `ideas-4-areas.png`, `ideas-4-roam.png`.
- `ideas-5-bank-disabled.png`, `ideas-5-welcome-back.png`, `ideas-5-welcome-items.png`.

All listed screenshots were inspected. Browser document width/scroll width was 360 px. No browser console errors;
Metro reports require-cycle warnings in the engine's existing module graph (the new queue/hunt/roam hooks add some
cycles; their function declarations are called only after initialization). No Android APK or native exe run was
performed. The one shared phone/exe UI was checked through web. Server on port 8123 was stopped and the port is no
longer listening. Reference art was viewed from `ro-idle-web/`; none was committed.

## Needs the owner's OK

- Power weights and green/yellow/red thresholds are presentation hints for review.
- Offline bank proposed defaults (disabled pending approval): 6 h cap, 2 h credit per hour played, 70% exp/zeny payout.
- Roam editor starting values of 25 kills / 5 minutes. Existing combat/travel/loss/loot rates were not changed.
- If the owner wants a blocked loop to stay scheduled for future respawns, or saved-party Apply to evict other destination members, those are follow-up behavior choices; current UI explicitly describes stop-on-all-blocked and retaining existing members.

## Workboard

The installed task-plan skill defines no task-sync.mjs command. Its report command is not configured; plan retained under C:/rAthena/.tasks as explicitly requested. No successful Workboard refresh claimed.

## Claude review (2026-12-03)

Verdict: ready to merge, with the fixes below.

- `1977c5d` A party whose boss queue or roam had ended (stopped, finished, or fully blocked) still ran on exact events
  forever because only the field's presence was checked: 8 h catch-up 664 ms instead of 53 ms per party. Exact mode now
  needs an active queue or roam; slicing stays reproducible (7 / 32 / 61 / 480 slices equal one 8 h call).
- `df96163` Trip fees paid inside an exact fight step were counted twice in the away summary (in `travelZeny` and in the
  fight's own zeny change).
- `e48bf5b` Automatic boss-queue trips now emit `travelStarted` with their Kafra fee, as roam trips do.
- `5d1849e` Boss queue: Stop works when the name field is empty; saved lists say "Run" because they start at once.

Checks: all 267 game-core modules import as standalone entry points (no require-cycle startup failure); full suite
322 files / 3,386 passed / 40 skipped; 8 h `advanceByRates` same-minute pair main 1,100 ms, branch 1,049 / 1,015 ms.
Roaming 8 h catch-up on this PC: one party 0.8-1.0 s, six roaming parties 2.6 s (the app works in 1-minute slices
within its 8 s budget, so it does not freeze; a slow phone may drop the remainder, which the notice reports).
Web check at 360 px: `C:/rAthena/assets-out/review-ideas-*.png`.
