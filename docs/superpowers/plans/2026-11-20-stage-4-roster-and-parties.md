# Stage 4 — Roster and Parties Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Up to 30 characters in parties of up to 12, several parties farming different maps at once, and progress
while the app is closed, released as 0.2.0.

**Architecture:** Almost all of this stage is `packages/game-core`. The watched party is still simulated blow by
blow. Every other party is advanced by *rates*: the engine runs a short hidden sample of the party's real fights,
turns it into per-hour numbers, and applies those over time in chunks that end whenever something would change the
numbers. Offline catch-up is the same code over a longer time. The app gains the roster, party and storage screens
and local notifications.

**Tech Stack:** as stage 3, plus `expo-notifications` (local, scheduled) and `@shopify/flash-list` if `RoList`
(stage 3) does not hold 50,000 rows smoothly.

**Spec:** `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md` (sections 6.1, 6.2, 6.4, 6.6, 6.7, 7).
**Contract:** `docs/superpowers/plans/2026-11-20-roadmap-and-contract.md` Part A.
**Reference rules used:** `reference/src/map/mob.cpp` (`mob_ai_sub_hard` target change at lines 1937–1990,
`mob_can_changetarget`, `mob_ai_sub_hard_activesearch` at 1314, `mob_linksearch` at 1013, exp shares in `mob_dead`
at 3084–3230), `unit.cpp:3298` (assist call), `party.cpp:1238` (`party_exp_share`), `conf/battle/party.conf`,
`exp.conf`, `monster.conf`, `npc/kafras/functions_kafras.txt`.

## Needs the owner

1. **Approve the mockups** of the new screens (Task 9, first step): party list, party detail, 12-member fight view,
   roster, build plan editor, full storage, the "while you were away" summary.
2. **Allow notifications** when the phone asks (Android 13 and later ask once).
3. **Run the speed check on the phone** (Task 6, first step): one tap in More → Debug, read out the number.
4. Install 0.2.0 through the update popup and report anything that looks wrong in the first hour of play.

## Risks, and the cheapest early test for each

| Risk | Early test | Where |
|---|---|---|
| Offline calculation is too slow on the phone: the target is 8 hours × 5 parties in under 5 seconds, and the phone's JavaScript engine is several times slower than this PC. | Run stage 2's benchmark inside the app on the owner's phone and on the PC; the ratio sets the PC budget every later test uses. | Task 6, first step |
| Rates drift from the truth: a party advanced by rates ends somewhere a blow-by-blow run would not. | A test that advances the same party both ways for 2 hours and compares exp and kills. Limit: 10%. | Task 6 |
| A save with 30 characters and tens of thousands of storage entries is slow to write every 60 seconds. | Time `serializeSave` on such a state on the phone. Limit: 300 ms; over it, save from a debounced idle callback and warn in the roadmap. | Task 8 |
| The app is killed before it finishes predicting notifications when it goes to the background. | Predictions are refreshed while the app is open; going to the background only schedules what is already known. | Task 11 |
| Extra monsters make dense maps (Orc Dungeon, Payon Cave) deadlier than RO, or pointless if set too low. | `pnpm sim` on three maps with printed join counts; the factors are tunables the owner can ask to change. | Task 3 |
| Twelve sprites and twelve monsters on a phone screen are unreadable or slow. | The mockup first; then a debug scene with 12 + 12 before the real screen. | Task 9 |

## Order and parallel work

- **Track A (fight rules, sequential):** 2 → 3 → 4. Each changes the fight engine.
- **Track B (account rules):** 1, 5, 10 — independent of each other and of Track A; three agents can take them.
- **Track C (background):** 6 → 7 → 11. Needs 2, 3, 4 and 5 finished, because rates measure exactly those rules.
- **Track D (screens):** mockups at once; 8 after Task 1; 9 after Tasks 1–5.
- Task 12 last.

## Global Constraints

- Contract Part A applies. game-core stays pure and deterministic; every tunable below is in
  `packages/game-core/src/tuning.ts` with "owner's rule", "reference" or "builder's call" in its comment.
- Tunables are written in CAPITALS in this plan so they stand out; in code they are camelCase fields of stage 2's
  `tuning` object (`SEARCH_PATH_FACTOR` → `tuning.searchPathFactor`).
- Design numbers, verbatim: 12 slots at the start, 1,000,000 zeny per further slot, up to 30. A party has 1 to 12
  members; a character is in at most one party. Exp is shared only between members within 15 levels. 1% exp loss
  on death. 3 wipes in a row hold the party. No cap on time away. No auto-sell rule is on by default.
- The watched party and the background parties must obey the same rules: rates are *measured from* the real
  fight code, never written as a second set of formulas.
- A background or offline calculation never reads a clock and gives the same result for the same state and time.
- Screens contain no rules. Commits carry no Claude / AI attribution. Subagents do not run git.
- "Emulator" checks are as in stage 3; screenshots go to `docs/mockups/stage-4/built/`.

## Review Focus

1. **Away for a very long time** (30 days, 5 parties): the calculation still ends inside the time budget, the
   summary is readable, and no number overflows or goes negative. → Task 7 test.
2. **A character is moved, deleted or re-geared while its party is mid-fight or mid-trip:** no orphaned member id,
   no fight against a party of zero, rates thrown away. → Task 1 and Task 2 tests.
3. **Every member is dead or sitting when a monster joins:** the fight ends as a wipe or waits; it never loops
   without time passing. → Task 4 test.
4. **Auto-sell meets a valuable thing:** a card, or equipment with a refine or a card in it, is never sold by a
   rule, whatever the rule says. → Task 8 test.
5. **Two parties need the same zeny or the same stored potions at the same moment:** the result is deterministic
   (party id order), nobody goes below zero, and the loser is reported as `restockFailed`. → Task 7 test.

---

### Task 1: Roster — up to 30 characters, buying slots — difficulty 4/10

**Files (game-core):** `src/account/{roster.ts,party-admin.ts}`, `src/tuning.ts`, tests beside.

**Produces:**
- Commands: `buySlot {}`, `deleteCharacter { characterId }`, `createParty { name }`, `renameParty { partyId, name }`,
  `disbandParty { partyId }`, `assignToParty { characterId, partyId: PartyId | null }`. Which party is watched is
  not part of `GameState`; the app's store keeps it.
- Errors: `noFreeSlot`, `slotLimit`, `notEnoughZeny`, `partyFull`, `unknownCharacter`, `unknownParty`.
- Tunables: `START_SLOTS = 12`, `MAX_SLOTS = 30`, `SLOT_PRICE_ZENY = 1_000_000` (owner's rules),
  `MAX_PARTY_MEMBERS = 12` (reference: `MAX_PARTY`).
- Decisions (builder's call): any number of parties; an empty party is `idle`. `assignToParty` works at any time —
  the character simply appears with the new party (no travel for one member). It ends the current encounter of
  both parties with no reward and clears their rates. `deleteCharacter` first unequips everything into shared
  storage and moves carried items there. Party ids and character ids are never reused.

- [ ] Tests: a 13th character is refused with `noFreeSlot` at 12 slots; `buySlot` with 999,999 zeny is refused and
  with 1,000,000 leaves 0 zeny and 13 slots; the 19th purchase (slot 31) is `slotLimit`; a 13th member is
  `partyFull`; assigning a character that is in `p1` to `p2` removes it from `p1.members`.
- [ ] Review Focus 2: assign away the last member of a party that is `fighting` → the party is `idle` with
  `encounter: null`; delete a character wearing a Knife `[3]` with a card → the piece is in storage with its card;
  after either, every `partyId` in `characters` names an existing party that lists the character.
- [ ] Implement. Commit.

### Task 2: Party rules — targeting, monster targets, support, exp sharing, loot — difficulty 8/10

**Files (game-core):** `src/fight/{focus.ts,monster-target.ts,line.ts}`, `src/party/{exp-share.ts,loot.ts}`,
`src/rules/skill-rules.ts` (extend), `src/skills/acolyte.ts` (ally targets), tests beside.

**Interfaces — produces:**
- `focusTarget(encounter: Encounter): string | null` — the monster the whole party attacks: the one that started
  the fight until it dies, then the living monster with the lowest HP (builder's call). Splash skills
  (`damageFlags` contains `Splash`, or the handler says so) hit every monster in the fight (design 6.2).
- `isFrontLine(member: Combatant): boolean` — attack range of 3 cells or less. `approachMs` (stage 3) is measured
  to the member the monster is going for, so back-line members keep their free time.
- `initialTarget(monster, encounter, rng): CharacterId` — a monster that joined by itself (aggressive): a random
  living front-line member, or any living member when there is none (the abstract form of "closest"); a monster
  that was attacked first: its first attacker.
- `onMonsterHit(monster, attackerId, how: 'normalMelee' | 'other')` — the reference's change of target
  (`mob_can_changetarget`): before the monster's first attack lands it turns to whoever hits it; while walking to
  a target it turns only with `changeTargetChase`; while attacking it turns only with `changeTargetMelee` and only
  to a normal melee hit; `randomTarget` picks a new random living member for every attack; `castSensorIdle` /
  `castSensorChase` turn it to a member who starts a cast on it in those states. A turn restarts `approachMs`.
- `forceTarget(monster, characterId)` — used by Provoke; it overrides the rules above until the monster dies.
- The Flee and defence penalties from the third attacker on (`agi_penalty_*`, `vit_penalty_*`, formula notes) are
  fed with the number of monsters currently targeting that member.
- New rule conditions: `{ kind: 'allyHpBelow'; percent }` (targets the living ally with the lowest HP share),
  `{ kind: 'allyLacksStatus'; status }`, `{ kind: 'allyDead' }`. New action target: `RuleAction` of kind `skill`
  or `item` gains `on: 'self' | 'ally' | 'enemy'` (default by skill type). Heal, Blessing, Increase AGI and
  Angelus work on allies; buffs are also recast between fights. `allyDead` + item 610 (Yggdrasil Leaf) revives at
  10% HP; Resurrection arrives with the Priest in stage 5.
- `shareExp(kill: { mob: Mob; damageBy: Record<CharacterId, number> }, party, state, data):
  Record<CharacterId, { base: number; job: number }>` — the reference's rule:
  1. Each attacker's part is `damage ÷ total damage`, raised by 25% for every further attacker
     (`exp_bonus_attacker: 25`, at most 12 attackers), times the monster's exp, cut to an integer per attacker.
  2. If the highest and lowest base level among the party's members differ by 15 or less
     (`party_share_level: 15`), all parts are pooled and divided equally (integer division) among members who are
     alive; `party_even_share_bonus` is 0.
  3. Otherwise each attacker keeps only its own part.
  The rate setting is applied by stage 2's reward code before this.
- `loot.ts`: drops are rolled once per kill, not per member, and go to `account.storage`; auto-sell (Task 8) hooks
  in here.
- Rest for a party (design 6.3): when any member's `sit` rule fires between fights the party's activity is
  `resting`; no new fight starts until every sitting member is full. A dead member stands up at 1 HP when the
  party next rests (design 6.4) and rests with it.

- [ ] Tests, exp (Zombie: 534 HP, base exp 50, job exp 33): three members of levels 20 / 25 / 30 who dealt
  178 each → 25 base and 16 job each; members of levels 50 and 60 who dealt 400 and 134 → parts 46 / 15 base and
  30 / 10 job, pooled → 30 base and 20 job each; levels 50 and 66 → 46 / 30 for the first and 15 / 10 for the
  second; with a third member who is dead at the kill, the pool is still divided by 2; a member who dealt nothing
  but is alive gets an equal share when sharing is on. Read `mob.cpp` 3105–3230 again before pinning the rounding.
- [ ] Tests, targets: a Poring (passive) attacked first by the archer goes for the archer and needs
  `approachMs` (1,600 ms at range 5); a Zombie that joined goes for a front-line member; a monster with
  `changeTargetMelee` (Thief Bug) that is attacking the knight turns to the thief who hits it with a normal
  attack, and one without the flag does not; a Bash does not turn it; Provoke turns anything.
- [ ] Tests, support: an Acolyte with rule `allyHpBelow 50 → Heal` heals the member at 30% rather than the one at
  45%; with no SP it attacks; Blessing is recast on a member whose buff ran out between fights.
- [ ] Review Focus 2: re-equipping a member through `equip` during a fight changes its next attack and clears the
  party's rates.
- [ ] Implement; `pnpm sim` gains `--party <file>` and prints per-member exp per hour. Commit.

### Task 3: Extra monsters joining a fight — difficulty 6/10

**Files (game-core):** `src/fight/joiners.ts`, `src/tuning.ts`, tests beside.

**Interfaces — consumes** `crowding`, `effectiveCount` (stage 3 Task 7). **Produces:**
- `joinChance(data, map, spawn: Spawn, kind: 'aggressive' | 'assist'): number` — expected number of that spawn's
  monsters near enough to notice:
  `λ = effectiveCount ÷ walkableCells × (2 × r + 1)² × factor`, with `r = mob.skillRange` (the monster's view
  range, `range2` in `mob_ai_sub_hard_activesearch`) and `factor = AGGRO_JOIN_PERCENT ÷ 100` for aggressive kinds,
  `r = ASSIST_RANGE_CELLS` and `factor = ASSIST_JOIN_PERCENT ÷ 100` for assist kinds.
- `rollJoiners(encounter, party, state, data, rng, moment: 'start' | 'assistCall' | 'recheck'): JoinEvent[]`
  — `JOIN_TRIALS = 8` independent rolls per spawn, each with chance `λ ÷ 8` (as `rng.chance` out of 10,000,
  capped at 10,000). A joiner arrives after `rng.int(2, r) × mob.walkSpeed` ms. The fight never holds more than
  `MAX_MONSTERS_IN_FIGHT`.
- **The extra-monster formula (builder's call), in words:**
  - *Aggressive* kinds on the map are rolled when a fight starts, and again every `JOIN_RECHECK_MS` of the same
    fight at `JOIN_RECHECK_PERCENT` of the chance (monsters wander in during long fights).
  - *Assist* kinds are rolled when a monster of their own kind in the fight takes its target — once per monster
    (the reference calls for help at that moment, `unit.cpp:3298`).
  - *Passive* kinds never join. Monsters with `canMove: false` never join. Boss spawns never join.
  - `targetWeak` kinds are aggressive only when the party's lowest base level is under the monster's level − 5.
- Tunables: `AGGRO_JOIN_PERCENT = 50`, `ASSIST_JOIN_PERCENT = 100`, `ASSIST_RANGE_CELLS = 11` (reference:
  `assist_range`), `JOIN_TRIALS = 8`, `JOIN_RECHECK_MS = 10_000`, `JOIN_RECHECK_PERCENT = 25`,
  `MAX_MONSTERS_IN_FIGHT = 12`.
- Event `monsterJoined { combatantId, mobId, arrivesAtMs, why: 'aggressive' | 'assist' }`.

- [ ] Tests, real data (λ to three decimals): `pay_dun00` Zombie 0.532 and Familiar 0.399; `prt_sewb1` Thief Bug
  (assist) 0.262 and Familiar 0.036; `in_sphinx4` Minorous 0.258, Anubis 0.077; `prt_fild08` has no joining kind
  at all.
- [ ] Tests, behaviour (10,000 seeded fight starts each): `prt_fild08` — 0 joiners always; `pay_dun00` — mean
  joiners at the start 0.93 ± 0.05; `prt_sewb1` when the fight is against a Thief Bug — assist joiners mean
  0.26 ± 0.03, and 0 when it is against a Tarou; a level 10 party meets `targetWeak` aggression, a level 90 party
  does not; a 13th monster is never added; a joiner cannot attack before `arrivesAtMs`.
- [ ] Implement. Run `pnpm sim` for one level-appropriate character on `pay_dun00`, `orcsdun01` and `prt_fild08`
  and put kills per hour, deaths per hour and mean monsters per fight into the commit message, so the owner can
  judge the factors.
- [ ] Commit.

### Task 4: Party wipe, return, the 3-wipes hold — difficulty 5/10

**Files (game-core):** `src/party/wipe.ts`, `src/fight/death.ts` (extend), tests beside.

**Produces:**
- A wipe is: every member dead at the same moment. Then (design 6.4): each member has already lost its 1%
  (stage 3), the party is in its town at once, `TOWN_SERVICE_MS`, full HP and SP, restock, travel back.
- `party.wipeStreak += 1` on a wipe. At `WIPES_BEFORE_HOLD = 3` (owner's rule) the party does not travel back:
  activity `{ kind: 'held', reason: 'wipes' }`, event `partyHeld { partyId, reason }`.
- The streak returns to 0 after `WIPE_STREAK_RESET_MS = 600_000` of fighting time with no wipe (builder's call),
  and on `resumeParty { partyId }`, `setPartyMap`, or any change to a member's gear, skills, rules or the
  membership (the player did something about it).
- Command `resumeParty { partyId }` — releases a hold of either reason and sends the party to its map.
- A member who dies while others live stays down (no exp to it, no targets on it) until revived or the next rest.

- [ ] Tests: a level 1 Novice party sent to `in_sphinx4` wipes; after the 1st and 2nd wipe it travels back from
  its town (`townOf('in_sphinx4')`, not Prontera — take the expected travel time from `shortestRoute`), after the
  3rd it is `held: wipes` and exactly one `partyHeld` event exists; `resumeParty` gives streak
  0 and `travelling`; two wipes, then 600,000 ms of fighting, then a wipe → streak 1.
- [ ] Review Focus 3: all members dead when a joiner arrives → wipe handled once, the joiner is discarded; all
  living members sitting when a joiner arrives → they stand and fight; in both cases `advance` with `dtMs: 1000`
  moves `clockMs` by exactly 1,000 and returns.
- [ ] Implement. Commit.

### Task 5: Build plans — difficulty 5/10

**Files (game-core):** `src/character/build-plan.ts`, tests beside.

**Produces:**
- `BuildPlan = { stats: { stat: Stat; until: number }[]; skills: { skillId: number; until: number }[] }` — two
  ordered lists of steps. "STR until 60, then DEX until 40, then STR until 99."
- `spendByPlan(character, data): Character` — while points remain: take the first step whose target is not yet
  reached and whose next point is affordable (stat cost from stage 2; skill learnable by the tree and with a
  handler) and spend one point. A step that can never proceed (skill needs a job the character does not have yet)
  is skipped, not removed. Points with no usable step stay unspent.
- Runs after every level up, in the watched fight and in background and offline progress alike (design 6.1).
- Commands: `setBuildPlan { characterId, plan }`, `copyBuildPlan { fromCharacterId, toCharacterId }` (copies both
  lists; steps for skills the other job lacks stay in the list and are skipped). Gear is never touched.
- Event `pointsSpent { characterId, stats: Partial<Record<Stat, number>>, skills: Record<number, number> }`.

- [ ] Tests: a fresh Novice (48 stat points, all stats 1) with plan `STR until 9` ends with STR 9 and the points
  left that RO's cost table gives (2 per point up to 10: 48 − 16 = 32); plan `[STR until 99]` at level 2 spends
  whole points only and keeps the remainder; plan `[Bash until 10, Provoke until 5]` on a Swordman with 12 skill
  points → Bash 10, Provoke 2; a plan step for Bash on a Mage is skipped and the next step used; a skill with no
  handler is skipped; copy from a Swordman to another Swordman gives an equal plan and does not change stats.
- [ ] Implement. Commit.

### Task 6: Background parties by measured rates — difficulty 9/10

**Files (game-core):** `src/background/{measure.ts,rates.ts,apply.ts,chunk.ts}`, `src/advance.ts` (the `watch`
argument), `tools/sim/src/bench-catchup.ts`, tests beside; `apps/mobile/app/debug/bench.tsx`.

**Interfaces — produces:**
- `PartyRates = { measuredAtMs: number; sampleMs: number; killsPerHour: Record<number, number>;
  expPerHour: Record<CharacterId, { base: number; job: number }>;
  usedPerHour: Record<CharacterId, Record<number, number>>; zenyPerHour: number; wipeAfterMs: number | null }`
  — exp is net of death losses; `wipeAfterMs` is set when the sample ended in a wipe.
- `Party` grows `background: { rates: PartyRates | null; carry: { exp: Record<CharacterId, { base: number;
  job: number }>; kills: Record<number, number>; used: Record<CharacterId, Record<number, number>> } }` (fractions
  not yet paid out; plain numbers, so the save stays JSON).
- `measureRates(state, data, partyId): PartyRates` — copies the party and its members into a scratch state at
  their map with full HP and SP, seeds a scratch `Rng` from `(state.rngState, partyId, state.clockMs)`, and runs
  the real fight code until `MEASURE_MIN_KILLS = 60` kills, or `MEASURE_MAX_SIM_MS = 1_800_000` of game time, or a
  wipe. Consumables are counted, not limited, in the sample. Rest time, joiners, deaths and revives are simply
  part of the sample.
- `advanceByRates(state, data, partyId, dtMs): { state: GameState; events: GameEvent[] }` — **chunking (builder's
  call):**
  1. Travelling, restocking and held are plain arithmetic on the activity's end time.
  2. While fighting: if there are no rates, or they are stale (below), measure.
  3. The chunk ends at the earliest of: the time left; the next base or job level of any member (exp still needed
     ÷ exp rate); the moment a carried item with a restock rule reaches 0 (carried ÷ use rate);
     `rates.wipeAfterMs`; `RATE_CHUNK_MAX_MS = 3_600_000`.
  4. Pay the chunk: exp (through the same level-up code, then `spendByPlan`), kills, consumables, zeny. Drops are
     rolled from the kills: for a monster killed `n` times and a drop of rate `r` out of 10,000, the expected
     count is `n × r × dropRate ÷ 1,000,000`; give the whole part and one more with the fraction as chance. Rare
     drops therefore stay rare and random; common ones are exact.
  5. Act on what ended the chunk: level up → rates become stale; out of an item → the town trip of stage 3; wipe
     → Task 4, then the same rates apply again (so three wipes in a row hold the party).
- **Stale rates** are re-measured only when they are older than
  `max(RATE_MIN_REUSE_MS, total time being advanced ÷ MEASURES_PER_PARTY)` with `RATE_MIN_REUSE_MS = 600_000`
  and `MEASURES_PER_PARTY = 8`. This bounds the work for any time away: at most about 8 samples per party plus
  one per player change. Any command that touches the party, its members' gear, stats, skills, rules or restock
  sets `rates` to `null` at once.
- `advance(state, data, dtMs, watch)`: parties in `watch` run blow by blow; the others go through
  `advanceByRates` and report only summary events (`levelUp`, `partyHeld`, `restocked`, `restockFailed`, rare
  `drop`s). A party that stops being watched drops its encounter with no reward; one that becomes watched starts
  by searching for a monster.

- [ ] **First (risk 1):** add More → Debug → "Speed check": runs stage 2's benchmark function in the app and
  shows milliseconds. Run it on the owner's phone and the same function on this PC. `ratio = phone ÷ PC`. Write
  it into `tuning.ts` as a comment and set `CATCHUP_PC_BUDGET_MS = floor(5000 ÷ ratio)`; until measured, assume
  ratio 5 → 1,000 ms.
- [ ] Tests, measurement: the same state gives the same rates twice; a level 1 Novice with no potions on
  `prt_fild08` has `killsPerHour[1002]` (Poring) > 0 and no `wipeAfterMs`; the same Novice on `in_sphinx4` has
  `wipeAfterMs` set; measuring does not change `state` (same reference, same `rngState`).
- [ ] Test, drift (risk 2): one level 30 Swordman with potions on `pay_dun00`, 2 hours — blow by blow against
  `advanceByRates`, 20 seeds each: mean base exp and mean kills differ by under 10%; town trips differ by at most 1.
- [ ] Tests, chunks: a chunk never crosses a level up (exp just short of the level, rates of 1,000 per hour, 2
  hours → one level-up event at the right time, then `pointsSpent`); with 10 potions and a use rate of 20 per
  hour the trip starts after 30 minutes; a drop of rate 1 (0.01%) over 5,000 kills at drop rate 100 gives 0 or 1,
  and over 1,000 seeds its mean is 0.5 ± 0.1; a `equip` command sets `rates` to `null`.
- [ ] Implement. `pnpm sim bench-catchup` builds 5 parties of 12 on five maps and times 8 hours through
  `advanceByRates`; it must print a time under `CATCHUP_PC_BUDGET_MS`.
  *Changed 2026-11-30 (owner 2026-11-30, after the middle reuse setting): the 8 h bench budget is 1,200 ms
  (`CATCHUP_8H_BUDGET_MS`, tools/sim/src/bench-catchup.ts), up from 1,000; it measured 1026-1060 ms on a loaded PC
  and 876-911 ms alone. `tuning.catchupPcBudgetMs` stays 1,000 for the 30-day and predictAlerts bounds.*
- [ ] Commit.

### Task 7: Offline catch-up and its summary — difficulty 6/10

**Files:** game-core `src/background/catch-up.ts`, tests beside; app `src/store/game-loop.ts` (replace stage 3's
`runCatchUp`), `src/screens/away/{AwaySummary.tsx,summary-text.ts}`.

**Interfaces — produces:**
- `catchUp(state, data, elapsedMs): { state: GameState; summary: CatchUpSummary }` (contract A4) — every party,
  watched or not, through `advanceByRates`, in party id order; `clockMs` moves by exactly `elapsedMs`.
- `catchUpParty(state, data, partyId, elapsedMs): { state; summary: PartySummary }` — the same for one party, so
  the app can show "party 3 of 5" and stay responsive; `catchUp` is the loop over it.
- `CatchUpSummary = { elapsedMs: number; parties: Record<PartyId, PartySummary> }`,
  `PartySummary = { kills: number; exp: Record<CharacterId, { base: number; job: number }>;
  levelUps: { characterId: CharacterId; kind: 'base' | 'job'; from: number; to: number }[];
  drops: Record<number, number>; pieces: ItemInstanceId[]; zenyEarned: number; zenySpent: number;
  townTrips: number; deaths: number; wipes: number;
  alerts: { kind: 'held' | 'restockFailed'; atMs: number }[] }`.
- Decision (builder's call): parties are caught up one after another, each over the whole time, so a party with a
  lower id spends shared zeny and stored potions first. Simple and deterministic; the alternative (interleaving
  all parties by time) costs speed for a difference the player cannot see.
- App: the away dialog lists, per party, exp, levels gained, the ten most valuable drops (by `Item.sell`, cards
  first), trips, deaths, and any hold in red. No cap on `elapsedMs` (design 6.7).

- [ ] Tests: `catchUp(state, data, 0)` returns an equal state and an empty summary; 8 hours for the bench state
  moves `clockMs` by 28,800,000, and the summary's exp equals the difference in the characters' exp (counting
  levels); the same call twice gives equal results; `catchUp` equals folding `catchUpParty` over the party ids.
- [ ] Review Focus 1: 30 days (2,592,000,000 ms) for the bench state finishes under 2 × `CATCHUP_PC_BUDGET_MS`,
  every exp and zeny is a non-negative safe integer, level 99 characters stop gaining base exp, and the measure
  count per party is at most 10 (expose a counter for the test).
  *Changed 2026-11-30 (owner's call, design 6.7): the reuse windows of stale rates double instead of tripling
  (`rateReuseGrowth` 1), so the cap is now 15 (`MAX_MEASURES_30_DAYS`, tools/sim/src/bench-catchup.ts; worst bench
  party 12).*
- [ ] Review Focus 5: two parties each needing 100 Red Potions with 5,000 zeny and none stored → `p1` restocks,
  `p2` gets `restockFailed`, zeny is 0, and swapping nothing but the seed gives the same outcome.
- [ ] Emulator, **Away summary**: set the device clock 8 hours ahead with 3 parties running, reopen: the dialog
  shows progress per party and the totals, and closes into a running game. The debug line shows the real
  milliseconds the calculation took. On the owner's phone this number must be under 5,000 for 5 parties.
- [ ] Commit.

### Task 8: Shared storage screen — difficulty 6/10

**Files:** game-core `src/storage/{query.ts,auto-sell.ts}`, tests beside; app `src/screens/storage/{StorageScreen.tsx,
FilterBar.tsx,AutoSellRules.tsx,PieceDetail.tsx}`.

**Interfaces — produces:**
- `StorageQuery = { text: string; types: ItemType[] | null; slot: EquipSlot | null; onlyUnique: boolean;
  sort: 'name' | 'amount' | 'type' | 'value' | 'id'; descending: boolean }`.
- `queryStorage(storage: Storage, data: GameData, query: StorageQuery): StorageRow[]`,
  `StorageRow = { kind: 'stack'; itemId: number; amount: number } | { kind: 'piece'; piece: EquipmentPiece;
  wornBy: CharacterId | null }`. Text matches the item name, and for pieces also the names of its cards.
- `AutoSellRule = { itemId: number; keep: number }` — sell everything above `keep`. Commands
  `setAutoSellRules { rules }`, and from the screen "add a rule for everything this filter shows" (it makes one
  rule per plain item listed). Applied the moment loot enters storage, at `Item.sell` with the account's best
  Overcharge; event `autoSold { itemId, amount, zeny }`.
- Never sold by a rule (Review Focus 4): cards, and any `EquipmentPiece`. Rules can only name items that stack.
- No rule exists in a new game (design 6.6).

- [ ] Tests: 5,000 stacks and 50,000 pieces — `queryStorage` with text `"knife"` and sort by name returns in under
  150 ms on this PC, and the result is the same for upper or lower case; filter `types: ['Card']` returns only
  cards; a piece with a Poring Card is found by `"poring"`; `wornBy` is set for equipped pieces.
- [ ] Review Focus 4: `setAutoSellRules` with a card's item id is refused (`notSellableByRule`); with rule
  `{ 909 (Jellopy), keep 100 }` and 150 stored, a drop of 1 leaves 100 and pays 51 × 3 zeny; a dropped Knife
  becomes a piece and is never sold.
- [ ] **Save size (risk 3):** time `serializeSave` for 30 characters + the storage above on the phone (Debug);
  record it. Over 300 ms: move the autosave to an idle moment and note it in the roadmap.
- [ ] Component tests: typing in the search box waits 200 ms before querying; the list mounts fewer than 40 rows
  for 55,000 results.
- [ ] Emulator, **Storage**: search, each sort, each filter, a piece's detail (refine, cards, who wears it), add
  and remove an auto-sell rule and see zeny rise on the next drop.
- [ ] Commit.

### Task 9: Party and roster screens — difficulty 7/10

**Files:** `docs/mockups/stage-4/*.html`; app `app/(tabs)/party.tsx`, `src/screens/party/{PartyList.tsx,
PartyDetail.tsx,MemberPicker.tsx,party-rows.ts}`, `src/screens/roster/{Roster.tsx,BuildPlanEditor.tsx}`,
`src/screens/fight/{PartySwitcher.tsx,CompactStatusGrid.tsx,fight-layout.ts}`.

**Interfaces — produces:**
- `partyRows(state, data): { partyId; name; members: number; map: string | null; activity: string;
  held: 'wipes' | 'restockFailed' | null; expPerHour: number | null }[]` (per-hour figure from `background.rates`).
- `fightLayout(members: number, monsters: number, width: number, height: number): { players: Slot[];
  monsters: Slot[] }`, `Slot = { x: number; y: number; scale: number }` — up to 6 per row, two rows each side;
  scale 1 for up to 4, 0.8 for up to 8, 0.65 above (builder's call, checked in the mockup).
- Fight screen: a switcher across the top (party name, a red mark on held parties); with more than 4 members the
  status rows become a grid of 3 columns (name, HP bar, SP bar); a tap opens the full row with the current action.
- Party detail: members (add / remove through the roster picker), map (stage 3's picker), per-member restock
  amounts, "use Kafra" switch (Task 10), Resume when held, per-hour numbers, wipe streak.
- Roster (top of the Character tab): 30 cells — characters with sprite, job and level; empty slots; locked slots
  with the price and a Buy button; create and delete (delete asks for the name to be typed).
- Build plan editor (a fifth tab of Character): the two lists, reorder, "copy to…" with a character picker.

- [ ] Mockups first; **gate:** owner's approval recorded in `Task list.md`.
- [ ] Tests: `fightLayout(12, 12, 360, 420)` returns 24 slots, none overlapping by more than 20% of a sprite's
  cell and all inside the area; `partyRows` marks a held party; switching the watched party sends no command and
  changes `watchPartyId`; the roster shows 12 open and 18 locked cells in a new game and "1,000,000 z" on the
  first locked one; the grid appears at 5 members and not at 4.
- [ ] Emulator, **Debug → Crowd**: 12 players and 12 monsters animating; frame rate shown; under 40 frames per
  second on the owner's phone → lower the scale table or draw idle sprites as still frames.
- [ ] Emulator, **Party**, **Party detail**, **Roster**, **Build plan**, **Fight** with a party of 12: each
  visible and usable with one thumb; create a second party, move two characters, send it to another map, switch
  the watched party and see the other one keep earning.
- [ ] Commit.

### Task 10: Kafra connections in the map graph — difficulty 5/10

**Files:** `tools/data-import/src/kafra.ts`, `packages/game-data/src/types/world.ts` (`Warp.via` gains `'kafra'`,
`Warp.price?: number`), game-core `src/world/map-graph.ts`, tests beside.

**Produces:**
- Importer: reads the town tables in `npc/kafras/functions_kafras.txt` (the `setarray @wrpD$` / `@wrpP` pairs per
  `.@map$`, Pre-Renewal branch only) and the name → map list in the same file ("Orc Dungeon" → `gef_fild10`,
  "Mjolnir Dead Pit" → `mjolnir_02`, "Comodo Pharos Beacon" → `cmd_fild07`, "Juno" → `yuno`). A town whose Kafra
  is not loaded in the Pre-Renewal script chain gets no edges. Anything unparsed goes to the import report.
- `shortestRoute(data, from, to, options?: { kafra: boolean; zeny: number; members: number })` — every edge costs
  one map (2 minutes, contract A7). Among routes of equal length the cheapest wins. A Kafra edge costs its price
  × the number of members and is used only when `kafra` is on and the account can pay the whole route.
  `routeCost(route): number`.
- `Party` grows `useKafra: boolean` (default true); command `setPartyOptions { partyId, useKafra }`. Zeny is
  taken when the trip starts; event `travelStarted` carries `zeny`.

- [ ] Tests, real values: from `prontera` the edges are Izlude 600, Geffen 1,200, Payon 1,200, Morocc 1,200,
  Orc Dungeon (`gef_fild10`) 1,700, Alberta 1,800; `prontera → geffen` is 4 maps on foot and 1 with Kafra;
  with 5 members and 5,000 zeny the Kafra route (6,000) is not taken; with `useKafra: false` it is 4 maps;
  `prontera → orcsdun01` on foot is 7 maps and with Kafra is shorter.
- [ ] Implement; `pnpm data:import` prints the number of Kafra edges; stage 3's route tests still pass.
- [ ] Commit.

### Task 11: Notifications — difficulty 5/10

**Files:** game-core `src/background/predict.ts`; app `src/notify/{schedule.ts,notify.native.ts,notify.web.ts}`,
tests beside.

**Produces:**
- `predictAlerts(state, data, horizonMs): { partyId: PartyId; kind: 'held' | 'restockFailed'; atMs: number }[]`
  — `catchUp` on a copy for `horizonMs`, reading the summaries' `alerts`. `NOTIFY_HORIZON_MS = 86_400_000`
  (builder's call: one day; later alerts are found the next time the app is opened).
- **Scheduling (builder's call):** while the app is open the prediction is refreshed every
  `NOTIFY_REFRESH_MS = 300_000` and after any command that clears a party's rates, in an idle moment. When the app
  goes to the background it schedules one local notification per predicted alert at
  `now + (atMs − clockMs)` and nothing else. When it returns, all scheduled notifications are cancelled.
  Text: "Party 2 is held in Payon after 3 wipes." / "Party 1 could not restock: not enough zeny."
- The design names "party wiped"; a single wipe is not announced — only the hold after three, which is the moment
  the player is needed (builder's call).
- Web / exe: `notify.web.ts` is a no-op until stage 7.

- [ ] Tests: a party that will hold after 3 wipes inside the horizon yields one alert with `atMs` equal to the
  hold time `catchUp` reports; a healthy party yields none; `planNotifications(alerts, clockMs, nowWallMs)` turns
  `atMs` into wall times and drops alerts in the past; going to the background twice does not schedule duplicates.
- [ ] Emulator: send a level 1 party to `in_sphinx4`, press Home; a notification arrives at about the predicted
  time (set the horizon check by reading the scheduled list in Debug); opening the app clears it.
- [ ] Commit.

### Task 12: Release 0.2.0 — difficulty 3/10

- [ ] A 0.1.x save from the owner's phone (exported text) loads in 0.2.0: add the migration to stage 2's
  `migrations` table
  (new fields `background`, `useKafra`, `buildPlan` defaults, `autoSellRules: []`) and a test that pins it with a
  real 0.1.x export stored as a fixture.
- [ ] Clean run: install, typecheck, tests, import, extract, `pnpm sim bench-catchup` under budget.
- [ ] `node tools/release/release-android.mjs 0.2.0`; the phone updates through the popup; the old save loads.
- [ ] On the phone: two parties on two maps for a day; the next morning's summary and its calculation time are
  sent to the owner's notes. Update `Task list.md` and the roadmap (stage 4 → built).

---

## Design sections covered

| Design section | Task |
|---|---|
| 6.1 Slots 12 → 30 at 1,000,000 zeny; parties of 1–12; one party per character; any number of parties | 1 |
| 6.1 Build plans, automatic spending also while away, copy a plan | 5, 6 |
| 6.2 Whole party on one monster; area skills hit all; monsters choose targets by their real AI; Provoke matters | 2 |
| 6.2 Extra monsters by crowding and behaviour flags, tunable | 3 |
| 6.2 Rule list conditions on allies ("Heal when an ally's HP is under 50%") | 2 |
| 6.3 The party waits for its sitting members | 2 |
| 6.4 Party wipe, return, 3-wipes hold and alert; a dead member stands at the next rest; Yggdrasil Leaf | 2, 4, 11 |
| 6.5 / contract A7 Kafra connections | 10 |
| 6.6 Loot into shared storage; unlimited storage with search, sort, filters, auto-sell rules; tens of thousands of entries | 2, 8 |
| 6.7 Only the watched party is animated; rates; chunks; re-measure on change; no cap; 8 h × 5 parties under 5 s; notifications from predictions | 6, 7, 11 |
| 7 Party screen; compact 12-member grid; party switcher; Storage | 8, 9 |

Left for later stages: Resurrection and the other party skills (stage 5), MVP timers (stage 6), online save (7).

## Needs from earlier stages

1. From stage 3: `SkillRule`, `RuleCondition`, `RuleAction`, `chooseAction`, `approachMs`, `searchMs`,
   `crowding`, `effectiveCount`, `pickMonster`, `townOf`, `shortestRoute`, `PartyActivity`, `RestockRule`,
   `TOWN_SERVICE_MS`, the death penalty, the stage 3 `held: restockFailed` rule — as written in the stage 3 plan.
2. From stage 2, not named in contract Part A:
   - an encounter keeps, per monster, the damage each character dealt to it (`damageBy: Record<CharacterId,
     number>`), which `shareExp` needs;
   - a reward function that can be given the per-character shares, e.g.
     `grantExp(state, data, characterId, base, job): { state; events }`, running level ups;
   - `BuildPlan` exists as a type on `Character`; Task 5 fixes its fields (a 0.1.x save holds whatever stage 2
     used as the empty plan, and Task 12 migrates it);
   - `Combatant.attackersCount` (stage 2) is the input of the Flee and defence penalties; Task 2 keeps it right
     for parties;
   - a benchmark function callable from the app (not only from the `tools/sim` command line):
     `runBenchmark(data: GameData): { fights: number; ms: number }` given a clock function by the caller;
   - a way to build a scratch `Rng` from a number without touching the state's:
     `createRng(seed: number)` exists (stage 1); a 32-bit mix function `mixSeed(a: number, b: number): number`
     is assumed or is added in Task 6.
3. `GameEvent` may be extended by any stage; the app ignores kinds it does not know.
