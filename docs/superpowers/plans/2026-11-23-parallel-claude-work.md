# Parallel work beside the stage 3 fixes — 2026-11-23

Branch `voanhduy1710/parallel-claude`, made from `stage-3-first-playable` at `5560c36`. Codex fixes the stage 3
review findings on `stage-3-first-playable` in `C:\rAthena` at the same time. This file lists what is built here,
why each task is safe to build now, and which files it touches.

Files left alone because Codex is changing them: `character/create.ts`, `engine/command-party.ts`,
`tools/release/*`, the Character Status / Equipment / Skills screens, `apps/mobile/src/app-update/*`.
Seen modified in Codex's checkout as well: `tuning.ts`, `engine/command-rules.ts`, `engine/command-shop.ts`,
`vitest.config.ts`, `package.json`, `apps/mobile/package.json`, `pnpm-lock.yaml`. Here those are only appended to
(`tuning.ts`) or not touched.

## Tasks picked, in plan order

All paths are under `packages/game-core/src/` unless they start with another folder.

| # | Plan task | What is built here | Why it does not wait for stage 3 or Codex | Files touched |
|---|---|---|---|---|
| 1 | Stage 4 Task 1 — roster | `buySlot`, `deleteCharacter`, `createParty`, `renameParty`, `disbandParty`, `assignToParty` | Account rules only; uses the state and commands stage 3 already has | new `account/roster.ts`, `account/party-admin.ts`; append to `engine/commands.ts`, `engine/command-types.ts`, `tuning.ts` |
| 2 | Stage 4 Task 5 — build plans | `spendByPlan`, `setBuildPlan`, `copyBuildPlan`, `pointsSpent` event, run after each level up | Uses stage 2's point costs and stage 3's skill registry | new `character/build-plan.ts`; append to commands, events, `engine/grant-exp.ts` |
| 3 | Stage 4 Task 10 — Kafra | importer for Kafra teleports, priced edges in the map graph, `useKafra`, `setPartyOptions` | Importer and route code; no fight code | new `tools/data-import/src/kafra.ts`; `packages/game-data/src/types/world.ts`, `world/map-graph.ts`, `party/travel.ts`, commands |
| 4 | Stage 4 Task 8 — storage (rules half) | `queryStorage`, `AutoSellRule { itemId, keep }`, `setAutoSellRules`, auto-sell when loot arrives | Pure functions over storage; the screen is not built here | new `storage/query.ts`, `storage/auto-sell.ts`; commands; the loot write in `engine/advance.ts` |
| 5 | Stage 5 Task 5 — skip list | `skippedSkills` (54) and `stage6Skills` (7) as data, with a test against `skills.json` | Data only | new `skills/skip-list.ts`, `skills/stage6-list.ts` |
| 6 | Stage 5 Task 14 — job change (rules half) | job change table (39 rows), `startJobChange`, the game-time wait, `rebirth` | Table and timer are account rules; needs no 2nd-job skills to exist | new `jobs/job-change-table.ts`, `jobs/job-change.ts`; commands, `engine/advance.ts` (timer), save migration |
| 7 | Stage 5 Task 15 — arrows and supply shop | `arrow-crafting.json`, `unlockArrow`, `tuning.supplyShop` as one more shop source | Importer plus shop lookups | new `tools/data-import/src/arrows.ts`, `arrows.ts`, `shop/supply-shop.ts`; `shop/shop.ts` |
| 8 | Stage 6 Task 1 — refine (rules half) | `refineInfo`, `refine`, `combineOre`, events | Works on `EquipmentPiece` and `refine.json`, both from stages 1–2 | new `gear/refine.ts`; commands, events |
| 9 | Stage 6 Task 2 — cards (rules half) | `compatibleCards`, `slotCard` | Same | new `gear/cards.ts`; commands, events |
| 10 | Stage 6 Task 3 — boss timers | `BossTimer` fields, `initBossTimers`, `bossIsUp`, respawn roll, MVP reward choice | Timers are arithmetic on game time; the reward choice is a pure function over `damageBy` / `tankedBy` | new `bosses/timers.ts`, `bosses/mvp-reward.ts`; `state/types.ts`, `engine/new-game.ts`, save migration |
| 11 | Stage 6 Task 7 — boxes | `item-groups.json`, `openGroup` effect, `openBoxes` | Importer plus a pure roll function | new `tools/data-import/src/item-groups.ts`, `packages/game-data/src/types/item-group.ts`, `items/boxes.ts` |
| 12 | Stage 6 Tasks 4b, 5, 6 — companions (upkeep half) | pets (hunger, feeding, intimacy, loyal bonuses through `petIntimacy`), mercenary contracts (hire rules, loyalty, renewal), homunculus (creation, growth rolls, hunger, evolution) — all as arithmetic over elapsed time | None of it needs the companion to fight | new `companions/{types,upkeep,pets,mercenary,homunculus}.ts`; `equipment/amounts.ts` (`petIntimacy`), commands, save migration |
| 13 | Stage 7 Task 2 — desktop shell (Node half) | `apps/desktop`: `app://` path resolver, save files with temp-file-then-rename, window state, IPC argument checks, with tests | Plain Node modules; no web export and no Electron run needed for the tests | new `apps/desktop/**`; `pnpm-workspace.yaml` if needed |
| 14 | Stage 7 Task 5 — sync decision | `decideSync` (the whole table), `saveSummary` | Pure functions; no Supabase | new `apps/mobile/src/online/{sync-decision,save-summary}.ts` |

## Left out, and why

| Plan task | Reason |
|---|---|
| Stage 4 Tasks 2, 3, 4 (party fight rules, joiners, wipes) | Rewrite the fight loop, `skills/pipeline.ts` (review L5) and the encounter drop in `command-party.ts` (review H2) that Codex is fixing now. |
| Stage 4 Tasks 6, 7, 11 (rates, catch-up, notifications) | Need Tasks 2–4; Task 6 also needs a number from the owner's phone. |
| Stage 4 Tasks 9, 12; stage 5 Tasks 13, 16; stage 6 Tasks 8, 9, 10; every screen | Mockup approval, the phone, the RO client files or a release. |
| Stage 5 Tasks 0–4, 6–12 (status engine, pipeline, job lines, monster skills) | Built on stage 4's party fight rules (`isFrontLine`, `focusTarget`, joiners). |
| Stage 6 Task 4 fighting half, Task 3 hunts | Need stage 4's party rules and stage 5's skill pipeline. |
| Stage 7 Tasks 1, 3, 4, 6 | Web export (stopped twice in stage 3), installer, the owner's Supabase project and tokens. |

## Owner decisions still open — plan defaults used

- ⚠️ Stage 5 skip list (54 skills): built as written in the plan.
- ⚠️ Stage 5 job change table: the plan's draft, unedited.
- ✅ Stage 6 refine failure: destroys the piece and its cards (`tuning.refineFailure = 'destroy'`); approved by the owner 2026-11-24.
- ⚠️ Stage 6 pets do not fight (`tuning.petsFight = false`).

## Results

All 14 tasks are built, reviewed and committed on `voanhduy1710/parallel-claude` (local commits only). At the end:
`pnpm typecheck` clean, `pnpm test` 151 files / 1,536 tests pass (the branch started at 115 files / 1,158 tests).

Models: the owner's Agent hook refuses `fable` for subagents, so hard tasks and their reviews ran on Opus and the
rest on Sonnet, as the hook's own policy says.

| # | Task | State | Review findings (all fixed unless noted) |
|---|---|---|---|
| 1 | Stage 4 Task 1 roster | built | 3 low |
| 2 | Stage 4 Task 5 build plans | built | 1 medium (a test that proved nothing), 3 low |
| 3 | Stage 4 Task 10 Kafra | built, one line open | low only; hidden route cost replaced by an explicit `planRoute` result |
| 4 | Stage 4 Task 8 storage rules | rules built; no screen | 1 high: a hand-edited save with a negative `keep` could mint zeny |
| 5 | Stage 5 Task 5 skip list | built | none |
| 6 | Stage 5 Task 14 job change | rules built; stand-in kept | 1 high: a fractional `readyAtMs` in a save froze `advance`; 3 medium; 6 low |
| 7 | Stage 5 Task 15 arrows, supply shop | built | low only (missing refusal tests) |
| 8 | Stage 6 Task 1 refine | rules built; no screen | low only |
| 9 | Stage 6 Task 2 cards | rules built; importer part and screen not done | 1 low (error renamed `noFreeCardSlot`) |
| 10 | Stage 6 Task 3 boss timers | timers, respawn, MVP reward rule; no hunts | 1 medium: one long `advance` with all events crashed when a respawn fell due (same in the job-change step) |
| 11 | Stage 6 Task 7 boxes | built | 2 low |
| 12 | Stage 6 Tasks 4b, 5, 6 companions | upkeep half built; no fighting | 1 high: the fighter cache ignored pets (bonuses never applied, results differed after a save round-trip); 3 medium (30 days away took 6–20 s; now under 1 s) |
| 13 | Stage 7 Task 2 desktop shell | tested Node modules; `main` / `preload` never run | 1 high: the quit flush was skipped on most quit paths; several medium |
| 14 | Stage 7 Task 5 sync decision | pure decision table and summary | none |

### Left open inside the built tasks

- **Kafra:** `setPartyMap`'s direct start in `engine/command-party.ts` still calls `shortestRoute` without options,
  so a party that is not in a town walks. It should call `routeForParty` and `chargeRoute`.
- **Job change:** the instant `changeJob` stand-in still exists (the Character Status screen uses it). It is refused
  while a paid change waits. Removing it, and the screen, are left for the merge.
- **Cards:** the importer half of stage 6 Task 2 (more item-script statements) is not done.
- **Bosses:** hunts built (rules half: `huntBoss`, `cancelBossHunt`, `Party.bossOrder`, the `bossUp` alert; `bosses/hunt.ts`). Left: the boss's slaves (its own skills, stage 5 monster skills), the 29-file boss audit, the Bosses screen.
  `onBossDefeated` is tested but nothing calls it yet, because no boss can enter a fight on this branch. When hunts
  arrive, a boss killed inside one step needs its respawn fed back to the respawn step (comment in
  `bosses/timers.ts`).
- **Companions:** built 2026-11-24 (companions/combatant.ts): homunculus and mercenary fight beside their owner
  (normal attacks at the focus target, in the owner's row, out while the owner is down), taming at fight start
  (`tryTame`), mercenary death (`onMercenaryDied`, replaced at the next fight start with autoRenew), homunculus
  base exp from its own damage entry (`levelUpHomunculus`), homunculus revival at the next town service, rates
  measured with companions. Not built: companion skills and `learnHomunculusSkill` (need the stage 5 skill
  pipeline), food added to the restock list by itself, mercenary kill count / loyalty from kills, taming in the
  background (rates), mercenary death in the background.
- **Desktop:** the preload must be bundled to CommonJS and `dist/main.js` built before the first run
  (`apps/desktop/README.md`); root scripts `desktop:dev` / `desktop:build` wait for the web export.
- **Arrows:** no character can learn Arrow Crafting yet (quest skill with no handler until the Archer line).
- **Boxes:** Ore Discovery is not built. One importer difference from the reference: rewriting an existing group
  entry without a rate deletes it here; the reference keeps it at rate 0. No real group does this.

### Decisions for the owner (⚠️)

Approved 2026-11-24: refine failure destroys the item; the build plan waits until it can afford the next cost;
every new character picks a build-plan preset at creation (the rules take `createCharacter.buildPlan`, a preset id
or a plan; it stays optional in the command so old callers keep working, and the creation screen's picker, built
after the merge, makes the choice required).

| Topic | What was built | Where to change it |
|---|---|---|
| Skip list (54 skills) | the plan's list, unapproved | `skills/skip-list.ts` |
| Job change table | the plan's draft, checked against the scripts | `jobs/job-change-table.ts` |
| Refine failure | destroys the piece and its cards — **approved 2026-11-24** | `tuning.refineFailure` |
| Pets do not fight | as the reference's default | `tuning.petsFight` |
| Build plan and cost | a stat step blocked only by its cost waits and keeps the points (the plan's wording would spend them on a later step) — **approved 2026-11-24** | `tuning.buildPlanWaitsForCost` |
| Supply shop | 24 items; 11 prices chosen here (Embryo 50,000) | `tuning.supplyShop` |
| Pet bonus without accessory | given, as the reference does (`status.cpp:4205`); the plan asked for the accessory | `tuning.petBonusNeedsAccessory` |
| Owner dead | upkeep goes on (feeding, renewals); the plan said it stops | `companions/upkeep.ts` |
| MVP items and the drop rate setting | not scaled by `settings.dropRate`; own tunable | `tuning.mvpItemRatePercent` |
| Card removal | none | `tuning.cardRemoval` |

### Where the reference overruled the plan

- **Mercenary:** loyalty 50 / 100 / 300 is asked for grades 7 / 8 / 9, not 8 / 9 / 10; grade 10 asks 500 loyalty,
  costs 400 of it and no zeny (`npc/other/mercenary_rent.txt:51`, `:156`, `:207`).
- **Mage job change:** solution 1 needs a quest-only item, so solution 2 is used (`mage.txt:564`).
- **Sage job change:** the script never takes the 25 Iron Ore (`sage.txt:544`); removed from the row.
- **Boss timers:** 45, not 46: `abbey03:1873` is Beelzebub's fly form, not an MVP. Timers are stored lazily (no
  entry means alive), so `createNewGame` still needs no data and old saves need nothing filled in. This departs
  from contract A9, which said a migration fills them; A9 is updated in the same commit.
- **Weapon Refine:** limited by the piece's refine level against the skill level, not by weapon level
  (`skill.cpp:10614`).
- **Poring pet:** a feeding adds 20 hunger, so feedings come every 6 to 7 ticks, not every 7.

### Likely conflicts when merged with Codex's `stage-3-first-playable`

| File | Why |
|---|---|
| `packages/game-core/src/tuning.ts` | Both add lines; here only at the end of the object. |
| `engine/self-test.ts` (`SELF_TEST_EXPECTED`), `apps/mobile/src/save/save-proof.ts` (`SAVE_PROOF_EXPECTED`) | Pinned checksums. Codex's default rules (H1) change them too. Take both changes, then put in the values the tests print. |
| `packages/game-core/src/save/*`, `CURRENT_SAVE_VERSION` | The save is version 3 here (one step, `migrate-v2.ts`). If Codex also bumped the version, the steps must be put in order. |
| `engine/commands.ts`, `engine/command-types.ts`, `fight/events.ts`, `state/types.ts`, `index.ts` | Lines added for new commands, errors, events and fields. `CommandResult` gained an optional `events`. |
| `engine/advance.ts` | Three exact-time steps (job changes, boss respawns, upkeep) wrap the plain step; auto-sell hooks into `giveRewards`; the pet's owner-death loss in `takeDeathPenalty`. Codex's H2 fix may touch nearby lines. |
| `engine/command-debug.ts`, `character/job-change.ts`, `engine/fighter.ts` | Small edits (transcendent points, the waiting guard, the fighter cache). |
| `engine/command-shop.test.ts` | Counts items on sale (now 294). |
| `apps/mobile/src/screens/fight/*.test.ts` | Fixtures gained `useKafra` and `zeny`. |
| `pnpm-lock.yaml` | `apps/desktop` adds Electron. Re-run `pnpm install` after the merge. |
| `Task list.md` | New section at the top. |

Not touched: `character/create.ts`, `engine/command-party.ts`, `engine/command-rules.ts`,
`engine/command-shop.ts`, `tools/release/*`, the Character screens, `apps/mobile/src/app-update/*`.

### Conflict list, updated 2026-11-24 (after catch-up, boss hunts, companions as fighters)

Files changed on both sides since the common base `5560c36`:

| Other branch | Files changed there and here |
|---|---|
| `stage-3-first-playable` (`c9c0a12`) | `engine/fresh-novice.test.ts`, `equipment/amounts.ts`, `rules/skill-rules.ts`, `save/migrate-v1.test.ts`, `save/validate.ts`, `skills/pipeline.ts`, `tuning.ts`, `pnpm-lock.yaml` |
| `codex-parallel` (`b66de77`) | the eight above plus `apps/mobile/src/save/save-proof.ts`, `data/game-data.ts`, `engine/{advance,fight-world,stage3.test,trips,write-back}.ts`, `equipment/collect.ts`, `fight/{damage,encounter,events,schedule,status-changes,step,targeting,world}.ts`, `skills/{acolyte,swordman,skills.test}.ts`, `state/types.ts` |

Hardest to merge: `engine/advance.ts` (job change, boss respawn and upkeep steps wrap the plain step; the call is
now cut at a boss respawn or a new upkeep time inside it), `fight/{world,step,damage}.ts` (companions join and leave
fights, damage logged under the owner) and `fight/events.ts` (`levelUp.partyId`, `backgroundProgress.travelZeny` /
`townTrips`, `bossDefeated` / `mvp`, travel reason `bossDone`, `homunculusExp`). The skills files listed were changed
here only by the party fight rules commits of 2026-11-23 (`bbba2ed`, `45725cc`); nothing in skills/ or
`tools/data-import/src/skills.ts` was touched on 2026-11-24. Pinned checksums (`SELF_TEST_EXPECTED`,
`SAVE_PROOF_EXPECTED`) were not changed by the 2026-11-24 work.
