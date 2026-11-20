# Stage 2 — Rules Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Pre-Renewal rules as a pure TypeScript library — characters, gear, derived stats, physical and magic
damage, monsters, exp and drops, and a fight engine — proven against numbers worked out from the reference, plus a
command-line simulator that prints kills, exp and drops per hour.

**Architecture:** Everything lives in `packages/game-core`, obeying Part A of the contract (pure, deterministic,
integer milliseconds, integer maths in the reference's order). Fights are a discrete-event simulation over
`Combatant`s. `tools/sim` is a thin Node runner around the library.

**Tech Stack:** TypeScript, vitest. One new runtime dependency: `fflate` (gzip for the save). Nothing else.

**Spec:** `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md` (sections 5, 6.2, 6.4, 8).
**Contract:** `docs/superpowers/plans/2026-11-20-roadmap-and-contract.md` (Part A).
**Formulas:** `docs/formulas/pre-renewal-core.md` — sections marked "read" may be built from; sections marked "to
check" must be read in the reference source first, and the notes file updated in the same commit.

## Global Constraints

- Pre-Renewal only: in the reference source, the code outside `#ifdef RENEWAL` / inside `#ifndef RENEWAL`.
- rAthena default settings (`reference/conf/battle/*.conf`), listed in the formulas file.
- Integer division truncates, and operations happen in the reference's order. A formula test that passes with
  floating-point maths but fails with the reference's order is a failing test.
- game-core has no `fs`, no `Date`, no `Math.random`, no timers. A lint-style test (Task 10) fails the build if
  those appear in `packages/game-core/src` outside test files.
- `GameState` is plain JSON data. Derived values are never stored in it; they are recomputed.
- Every tunable that is not a reference value goes in `packages/game-core/src/tuning.ts` with its author.
- Scope of this stage: normal attacks only. No player skills, no monster skills, no statuses, no parties, no travel,
  no consumables (stage 3 and later). The shapes must leave room for them.
- No Claude / AI attribution in commits.

## Order and parallel work

```
Task 1 ──┬── Task 2 ──┐
         ├── Task 3 ──┼── Task 4 ──┬── Task 5 ──┐
         ├── Task 7 ──┘            └── Task 6 ──┼── Task 9 ── Task 10 ──┬── Task 11
         └── Task 8 ────────────────────────────┘                       └── Task 12
```

Tasks 2, 3, 7, 8 can be done by different agents at the same time once Task 1 is in; so can 5 and 6; so can 11 and 12.

## Review Focus

1. An item whose effects are not fully translated (`fullyTranslated: false`) is worn: the translated part applies,
   nothing throws, and `computeDerived` reports the item id in `Derived.untranslated`. → Task 3.
2. Numbers at the edges: stat 1 and stat 99, base level 1 and 99, defence 0 and 99+, an attack that would do 0 or
   negative damage (minimum is 1, except where the element table gives 0 or a heal). → Tasks 4, 5.
3. A character with no weapon (bare hands) and one with a two-handed weapon and a shield left in the save: derived
   stats still compute; the illegal combination is refused by the command, not by a crash. → Tasks 3, 4.
4. A monster the character cannot hit or cannot kill (flee far above hit; damage 1 against huge HP): the fight
   engine still advances time and ends by death or by its time limit, never loops forever. → Task 9.
5. A save text that is truncated, not base64, or from a newer version: `parseSave` returns an error value naming the
   reason; it never returns a half-built state. → Task 11.

---

### Task 1: Status database import and `GameData`

**Files:**
- Create: `tools/data-import/src/statuses.ts`, `statuses.test.ts`; `packages/game-data/src/types/status.ts`
- Modify: `tools/data-import/src/run.ts`, `packages/game-data/src/{files.ts,load.ts,index.ts}`
- Create: `packages/game-core/src/data/{game-data.ts,game-data.test.ts,test-data.ts}`

**Produces:**
- `statuses.json`: one entry per status in `reference/db/pre-re/status.yml` (through the shared file's imports):
  name as spelled there, icon name, duration lookup skill, `flags`, `states`, which stats it recalculates
  (`calcFlags`), `fail` (statuses that block it), `endOnStart`, `endReturn` and what else ends it — every field
  the reference file gives, because stage 5's status engine reads them.
- `createGameData(files: GameDataFiles): GameData` with `data.mob(id)`, `data.item(id)`, `data.itemByName(aegis)`,
  `data.skill(id)`, `data.skillByName(aegis)`, `data.job(name)`, `data.skillTree(job)`, `data.expTable(job, kind)`,
  `data.statPoints`, `data.spawnsOn(map)`, `data.map(name)`, `data.warpsFrom(map)`, `data.shopsOn(map)`,
  `data.elementModifier(attackElement, defenderElement, defenderLevel)`, `data.sizeModifier(weaponType, size)`,
  `data.combosFor(itemId)`, `data.mobSkills(mobId)`, `data.status(name)`, `data.refine`. Lookups of unknown ids
  return `undefined`; nothing throws.
- `loadTestData(): GameData` in `test-data.ts` — for tests only, reads the generated JSON through
  `@ro-idle/game-data` (the one place game-core's tests touch Node).

- [ ] Test: statuses count equals the number of `Status:` entries the reference file defines for Pre-Renewal;
  `Blessing` and `Poison` exist with their flags.
- [ ] Test: `data.mob(1098)?.name === 'Anubis'`; `data.itemByName('Anubis_Card')?.id === 4138`;
  `data.spawnsOn('in_sphinx4')` includes mob 1098 with count 15; `data.mob(999999) === undefined`.
- [ ] Test: `data.elementModifier('Water', 'Fire', 1)` and `('Neutral', 'Ghost', 1)` equal the values in
  `reference/db/pre-re/attr_fix.yml` (read them from the file when writing the test; expected 150 and 25).
- [ ] Implement; `pnpm data:import` still passes; commit.

### Task 2: Characters, levels, points

**Files:** `packages/game-core/src/character/{character.ts,create.ts,stat-points.ts,exp.ts,skill-points.ts}` with
tests beside; `packages/game-core/src/state/{types.ts,ids.ts}`.

**Produces:**
- The state types of contract A3 in `state/types.ts`, exported from the package index.
- `createCharacter(input: { id; name; gender; hair }): Character` — a level 1 / job 1 Novice, all stats 1, 48 stat
  points (the table's value for level 1), no skills.
- `statRaiseCost(current: number): number` — Pre-Renewal: `1 + (current + 9) / 10` (integer division);
  `pc.cpp:8803`.
- `raiseStat(character, stat, data): Character | RuleError`, `learnSkill(character, skillId, data): Character | RuleError`
  (checks the job's skill tree: prerequisites, job level, max level; first-job rule that all Basic Skill levels and
  job points are spent as the reference requires — read `pc.cpp` `pc_skillup` / `pc_calc_skilltree` first).
- `gainExp(character, base: number, job: number, data): { character; levelsGained: { base: number; job: number } }`
  — applies level ups, stat points from the table, one skill point per job level, caps at the job's max levels, and
  full HP / SP on base level up as the reference does.
- `RuleError = { kind: string; message: string }` in `state/types.ts`.

- [ ] Tests: `statRaiseCost(1) === 2`, `(10) === 2`, `(11) === 3`, `(98) === 11`; raising a stat with too few points
  is refused; a stat cannot pass 99.
- [ ] Tests: a level 1 Novice given exactly the exp of `exp[0]` reaches base level 2 with the points the stat point
  table says; a huge exp gain stops at 99 with exp clamped as the reference does (read `pc_gainexp` /
  `pc_checkbaselevelup`); job level stops at the job's `maxJobLevel`.
- [ ] Tests: a Swordman cannot learn Bash level 11; cannot learn Magnum Break before its prerequisite; a Novice
  learns only Novice skills.
- [ ] Implement; commit.

### Task 3: Equipment and effects

**Files:** `packages/game-core/src/equipment/{wear.ts,bonus-set.ts,collect.ts,conditions.ts,amounts.ts}` with tests.

**Produces:**
- `canWear(character, item: Item, slot: EquipSlot, data): RuleError | null` — job, tier (transcendent-only gear),
  level range, gender, two-handed weapon against shield, dual wield only for Assassin lines.
- `evalAmount(amount: Amount, ctx: EffectContext, rng): number` and `evalCondition(cond: Condition, ctx): boolean`
  for every `Formula` and `Condition` kind in `packages/game-data/src/types/effect.ts`.
- `collectBonuses(character, state, data): BonusSet` — walks worn pieces, their cards, refine level, active combos
  and learned passive skills that are pure bonuses, and adds every `BonusEffect` into a `BonusSet`.
- `BonusSet`: a typed accumulator with one field (or one keyed table) per entry of `BONUS_SHAPES` in `effect.ts`
  — flat stats, rates, damage modifiers by race / element / size / class, resistances by the same, ignore-defence
  rules, on-attack and when-hit triggers (stored, not yet fired in this stage), granted skills — plus
  `untranslated: number[]` (item ids). The implementer derives the fields mechanically from `BONUS_SHAPES`; a test
  asserts that every `BonusKind` has a home in `BonusSet` so a new kind cannot be silently dropped.
- Refine bonuses for weapons and armour from `data.refine` (flat attack per level by weapon level, the random
  over-refine bonus as a range, armour defence per level).

- [ ] Tests: wearing a shield with Anubis Card gives `BonusSet` 30% less damage from race Angel; a +7 weapon of
  weapon level 3 adds the attack the refine table says; a two-item combo from `item-combos.json` applies only when
  both are worn; an effect with `when: baseLevel >= 70` applies at 70 and not at 69.
- [ ] Tests: `canWear` refuses a Knight-only sword on a Mage, a transcendent-only item on a normal job, a shield
  with a two-handed sword.
- [ ] Review Focus 1 and 3 tests.
- [ ] Implement; commit.

### Task 4: Derived stats

**Files:** `packages/game-core/src/derive/{derived.ts,attack-speed.ts,hp-sp.ts,weight.ts}` with tests.

**Produces:** `computeDerived(character, state, data): Derived`, where

```ts
type Derived = {
  stats: Stats                    // base + job bonuses + gear
  maxHp: number; maxSp: number
  baseAtk: number                 // status attack
  weaponAtk: number; weaponLevel: number; weaponType: WeaponType; weaponElement: Element
  leftWeapon: { atk: number; level: number; type: WeaponType; element: Element } | null
  matkMin: number; matkMax: number
  hit: number; flee: number
  critical: number                // ×10, as the reference stores it
  perfectDodge: number            // ×10
  def: number; def2: number; mdef: number; mdef2: number
  attackDelayMs: number           // time between two normal attacks
  attackMotionMs: number
  aspd: number                    // the number the status window shows
  weightLimit: number; weightCarried: number
  defenseElement: Element; defenseElementLevel: number; race: Race; size: Size
  bonuses: BonusSet
  untranslated: number[]
}
```

- [ ] Before coding: read `status.cpp:4608–4640` and `status_calc_aspd_rate` / `status_calc_bl_` for attack speed,
  and how armour defence, `max_def` 99 and percentage bonuses combine; write what you find into the "Attack speed"
  and a new "Defence values" section of the formulas file (move them from "to check" to "read").
- [ ] Tests (hand-worked from the formulas file; job stat bonuses set aside by using explicit totals):
  STR 99 / DEX 50 / LUK 1 melee → `baseAtk === 190`; INT 99 → `matkMin === 295`, `matkMax === 460`;
  base level 99, DEX 50 → `hit === 149`; base level 99, AGI 80 → `flee === 179`; LUK 30 → `critical === 110`,
  `perfectDodge === 40`; VIT 50 → `def2 === 50`; INT 60 / VIT 40 → `mdef2 === 80`.
- [ ] Tests: max HP of a level 99 Knight with VIT 1 equals `floor(baseHp[98] × 1.01)`; the same as a Lord Knight is
  that × 1.25 (integer result as the reference computes it); max SP likewise with INT.
- [ ] Tests: attack speed — a Swordman with a one-handed sword, AGI 1 / DEX 1, attacks every
  `2 × delay × (1000 − 5) / 1000` ms from `baseAttackDelay`; the cap: no build attacks faster than every 200 ms
  (ASPD 190); `aspd` shown equals `200 − attackDelayMs / 20`.
- [ ] Tests: weight limit = job `baseWeight` + STR × 300; Review Focus 2 and 3 cases.
- [ ] Implement; commit.

### Task 5: Physical damage

**Files:** `packages/game-core/src/combat/{combatant.ts,hit.ts,critical.ts,physical.ts,modifiers.ts,defense.ts}`
with tests; update `docs/formulas/pre-renewal-core.md`.

**Produces:**
- `Combatant` (contract A5): `{ kind: 'player' | 'monster' | 'pet' | 'homunculus' | 'mercenary'; id; level; hp; sp;
  maxHp; maxSp; stats; hit; flee; critical; perfectDodge; def; def2; mdef; mdef2; atkMin; atkMax; baseAtk; matkMin;
  matkMax; weapon info; element; elementLevel; race; size; monsterClass; attackDelayMs; attackMotionMs; bonuses;
  statuses: {}; attackersCount; attackRangeCells }`.
- `toCombatant(character, derived): Combatant`.
- `rollHit(attacker, defender, rng): 'hit' | 'miss' | 'perfectDodge'`,
  `rollCritical(attacker, defender, rng): boolean`,
  `physicalDamage(attacker, defender, opts: { critical: boolean; skill?: SkillUse }, rng, data): number`.
- `resolveNormalAttack(attacker, defender, rng, data): AttackResult` where
  `AttackResult = { outcome: 'hit' | 'critical' | 'miss' | 'perfectDodge'; damage: number; hits: number;
  leftHandDamage: number }`.

- [ ] Before coding: read `battle_calc_weapon_attack` and its helpers (`battle.cpp` around 5400–5760, 3645, 3781,
  769, 2277) and write the exact order of steps for a normal attack into the formulas file — base damage, size,
  critical bonus, defence, refine and mastery additions, element, card / gear modifiers by race, element, size and
  class, the defender's reductions, dual-wield penalties, minimum damage. Move those sections from "to check" to
  "read". The order is the deliverable; tests pin it.
- [ ] Tests, hit: attacker hit 149 against Anubis (flee 140) → 89% (assert by 100,000 seeded rolls within ±0.5%,
  and assert the computed chance exactly through an exported `hitChance()`); clamp at 5 and 100; with 4 monsters
  attacking a player, the player's flee is reduced by 20% before the roll (`agi_penalty`).
- [ ] Tests, critical: `critical 110`, target LUK 33 → chance `(110 − 66) / 10` %; a critical never misses and does
  the maximum weapon damage.
- [ ] Tests, damage with a stub rng returning its minimum and maximum: a weapon ATK 100, weapon level 1, DEX 50,
  `baseAtk 60`, medium target, size modifier 100, target hard DEF 25 and VIT 10 → minimum
  `(50 + 60) × 75 / 100 − 10` and maximum `(99 + 60) × 75 / 100 − 10`, written out in the test with the integer
  steps; then the same with size modifier 75, with an element modifier of 150, with a 20% race card, and all three
  together, each expected value derived in a comment from the order written in the formulas file.
- [ ] Tests: bow with arrows (arrow ATK added; DEX as main stat); bare hands; damage never below 1 unless the
  element modifier is 0 or negative; Review Focus 2.
- [ ] Implement; commit.

### Task 6: Magic damage

**Files:** `packages/game-core/src/combat/magical.ts` with tests; update the formulas file.

**Produces:** `magicalDamage(attacker, defender, skill: SkillUse, rng, data): number`, where
`SkillUse = { skillId: number; level: number; ratioPercent: number; hits: number; element: Element }` (the caller
supplies ratio and element; skill handlers arrive in stage 3).

- [ ] Before coding: read `battle_calc_magic_attack` (non-Renewal path) and write the order into the formulas file:
  MATK roll, skill ratio, hard MDEF as a percentage and soft MDEF2 as a flat amount, element, gear modifiers and
  reductions, hit count.
- [ ] Tests with stub rng: MATK 295–460, ratio 100, target MDEF 31 and MDEF2 `int + vit / 2` of Anubis
  (82 + 5 = 87) → min and max worked out in comments; a Fire spell against Anubis (Undead level 2) uses the table's
  modifier; a 3-hit skill returns the per-hit damage × 3 as the reference does.
- [ ] Implement; commit.

### Task 7: Monsters as combatants

**Files:** `packages/game-core/src/combat/monster.ts` with tests.

**Produces:** `monsterCombatant(mob: Mob, instanceId: string): Combatant` — HP, level, stats, `hit = level + dex`,
`flee = level + agi`, `def`, `mdef`, `def2 = vit`, `mdef2` as the reference computes for monsters, attack range from
`attackMin`–`attackMax`, element, race, size, class, `attackDelayMs` and `attackMotionMs` straight from the data, no
critical (default `enable_critical`), no perfect dodge.

- [ ] Before coding: read `status_calc_mob_` and `status_calc_misc` for the non-player branch and confirm each
  field; record any difference in the formulas file.
- [ ] Tests: Anubis → hit 152, flee 140, def 25, def2 10, mdef 31, attack 530–1697, delay 1250 ms, Undead 2,
  Demihuman, Large; Poring's values from `mobs.json` likewise; a monster attacking a player with flee 179 hits 53%
  of the time (`80 + 152 − 179`).
- [ ] Implement; commit.

### Task 8: Rewards

**Files:** `packages/game-core/src/rewards/{exp.ts,drops.ts}` with tests.

**Produces:**
- `killExp(mob: Mob, settings): { base: number; job: number }` — monster exp × `expRate / 100`.
- `rollDrops(mob: Mob, settings, rng): { itemId: number; amount: number }[]` — one roll per drop line at
  `rate × dropRate / 100` out of 10,000, capped at 10,000, minimum 1 as `mob.cpp:2818` (`mob_getdroprate`) does;
  MVP drop lines are returned separately (`mvpDrops`) and not rolled in this stage.
- `deathPenalty(character, data): Character` — lose 1% of the exp needed for the current level, never below 0
  (`death_penalty_type: 1`; read `pc_dead` to confirm what 1% is taken of).

- [ ] Before coding: read `mob.cpp:2818–2890` and `mob_dead` for drop order and any Pre-Renewal level rule.
- [ ] Tests: Anubis at rate 100 gives 28,000 / 22,000; at rate 300 gives three times that; over 1,000,000 seeded
  kills Sacred Masque drops 43.65% ± 0.2% and Anubis Card about 100 times (0.01%, assert between 60 and 150); a
  drop rate setting of 50,000% cannot push a line above 100%.
- [ ] Tests: death at 50% of the level's exp leaves 49%; death at 0% leaves 0.
- [ ] Implement; commit.

### Task 9: Fight engine

**Files:** `packages/game-core/src/fight/{encounter.ts,schedule.ts,step.ts,targeting.ts,events.ts}` with tests;
`packages/game-core/src/tuning.ts`.

**Produces:**
- `Encounter = { startedAtMs: number; nowMs: number; players: Combatant[]; monsters: Combatant[];
  next: Record<string, number>; damageBy: Record<string, Record<CharacterId, number>> }` — plain data, stored in
  `Party.encounter`. `damageBy[monsterId][characterId]` is the damage that character dealt to that monster (stage 4
  shares exp by it). `tankedBy: Record<string, Record<CharacterId, number>>` records the damage each monster dealt to
  each character (stage 6's MVP reward needs it). Monster combatant ids are unique inside an encounter.
- `stepEncounter` has three named call sites that do nothing in this stage and are filled in later, in this order
  at each step: `tickStatuses`, `tickZones`, and — before a monster acts — `chooseMonsterSkill` (contract A9).
- `startEncounter(players: Combatant[], monsters: Combatant[], nowMs: number): Encounter`
- `stepEncounter(enc: Encounter, untilMs: number, rng, data): { encounter: Encounter; events: GameEvent[];
  result: 'ongoing' | 'playersWon' | 'playersDead' | 'timeout' }` — runs every action due up to `untilMs`, in time
  order; ties broken by combatant id so results are deterministic.
- `GameEvent` union, first members: `{ kind: 'attack'; atMs; sourceId; targetId; outcome; damage; hits }`,
  `{ kind: 'death'; atMs; id }`, `{ kind: 'encounterStart' | 'encounterEnd'; atMs; partyId; result? }`,
  `{ kind: 'exp'; … }`, `{ kind: 'drop'; … }`, `{ kind: 'levelUp'; … }`.
- Targeting for this stage: every player attacks the first living monster; each monster attacks the first living
  player. `attackersCount` is kept current so the flee and defence penalties work.
- `tuning.fightTimeLimitMs = 600_000` (builder's call): a fight that lasts 10 minutes of game time ends as
  `timeout` and counts as a retreat with no reward.

- [ ] Tests: a level 99 Knight build against one Poring wins in one or two attacks, events arrive in time order, and
  two runs with the same seed give identical event lists; a different seed gives a different list.
- [ ] Tests: stepping in one call of 60,000 ms equals stepping in 600 calls of 100 ms (same final encounter, same
  events) — this is what makes background calculation trustworthy.
- [ ] Tests: time between a player's attacks equals `attackDelayMs`; a monster's equals its `attackDelayMs`.
- [ ] Review Focus 4: a level 1 Novice against Anubis ends in `playersDead`; a build that cannot hit a target with
  huge flee ends in `timeout` at exactly the limit.
- [ ] Implement; commit.

### Task 10: Engine entry points

**Files:** `packages/game-core/src/engine/{new-game.ts,commands.ts,advance.ts,spawn.ts,purity.test.ts}` with tests;
`packages/game-core/src/index.ts`.

**Produces:**
- `createNewGame(seed: number): GameState` — version 1, 12 slots, 0 zeny, empty storage, no characters, rates 100.
- `applyCommand` with the stage 2 commands: `createCharacter`, `raiseStat`, `learnSkill`, `equip`, `unequip`,
  `setTargetMap` (puts the character's one-member party on a map; no travel time yet), `setRates`,
  `debugGiveItem`, `debugSetLevel` (the two debug commands are refused unless `state.settings.debug` is true).
- In `packages/game-core/src/world/crowding.ts` (stage 3 and 4 build on these exact names):
  - `effectiveCount(spawn: Spawn): number` = `count` when `respawnMs` is 0, else
    `count × RESPAWN_REFERENCE_MS / (RESPAWN_REFERENCE_MS + respawnMs)` with `RESPAWN_REFERENCE_MS = 60_000`.
    Spawns with `boss: true` are left out.
  - `crowding(data, map): number` = sum of effective counts ÷ `walkableCells` (monsters per cell).
  - `searchMs(data, map): number` — time between fights (builder's call): the mean distance to the nearest monster
    at that density is `0.5 / √crowding` cells, a player walks a cell in 150 ms, real paths are not straight:
    `round(0.5 / √crowding × SEARCH_WALK_MS_PER_CELL × SEARCH_PATH_FACTOR)` clamped to `SEARCH_MIN_MS = 500` …
    `SEARCH_MAX_MS = 30_000`; `SEARCH_WALK_MS_PER_CELL = 150`, `SEARCH_PATH_FACTOR = 2`. A map with unknown
    walkable cells uses `SEARCH_UNKNOWN_MS = 10_000`.
  - `pickMonster(data, map, rng): number` — a monster id, weighted by effective count.
- `pickEncounter(map: string, rng, data): number[]` — monster ids for the next fight: `[pickMonster(…)]`. Extra
  monsters arrive in stage 4.
- `createCharacter` also creates a one-member party for the new character, with `town: 'prontera'`.
- `grantExp(state, data, characterId, base: number, job: number): { state; events }` — runs level ups; `advance`
  uses it, and stage 4 calls it with shared amounts.
- `mixSeed(a: number, b: number): number` in `rng.ts` — a 32-bit mix, for building a scratch `Rng` without touching
  the state's.
- Equipment that drops becomes an `EquipmentPiece` in `account.storage.pieces`; everything else goes to `stacks`.
- `advance` returns a new state that shares every unchanged part with its input (no deep copy per call).
- `advance(state, data, dtMs, watch?)`: for each party with a target map — search, start an encounter, step it, on
  a win grant exp to the character, put drops into `account.storage`, on death apply the penalty and restore HP
  (the town trip arrives in stage 3), then search again. Returns all events.

- [ ] Tests, real data: `crowding('prt_fild08')` = 140 / 90,798 and `searchMs` = 3,820; `pickMonster` on
  `prt_fild08` over 14,000 seeded rolls gives Poring 7,000 ± 300.
- [ ] Tests: `advance` on a state with two characters where only one fights returns the other character as the
  very same object (`toBe`).
- [ ] Tests: a new game → create a character → set level and gear by debug commands → target `prt_fild08` →
  `advance` for one hour of game time: kills > 0, exp gained equals the sum of `exp` events, every drop event's
  item is in storage, `state.clockMs` advanced by exactly one hour.
- [ ] Tests: `advance(s, 3_600_000)` equals 3,600 calls of `advance(s, 1_000)` (same final state).
- [ ] Tests: commands are refused with a `CommandError` (never thrown) for: unknown character, 13th character with
  12 slots, equipping an item not in storage, debug command with debug off.
- [ ] `purity.test.ts`: scans `packages/game-core/src/**/*.ts` except tests and `test-data.ts` and fails if it finds
  `Math.random`, `Date.now`, `new Date`, `setTimeout`, `setInterval`, or an import of `node:` / `fs` / `path`.
- [ ] Implement; commit.

### Task 11: Save

**Files:** `packages/game-core/src/save/{serialize.ts,migrate.ts}` with tests. Adds `fflate`.

**Produces:** `serializeSave(state): string` (JSON → gzip → base64), `parseSave(text): { state: GameState } |
{ error: 'notBase64' | 'notGzip' | 'notJson' | 'newerVersion' | 'invalid'; detail: string }`, and
`migrations: Record<number, (old: unknown) => unknown>` applied in order up to `CURRENT_SAVE_VERSION`.

- [ ] Tests: round trip of the one-hour state from Task 10 is deeply equal; the text contains only base64
  characters; continuing `advance` from the parsed state gives the same result as continuing from the original.
- [ ] Review Focus 5 tests; a version 0 fixture migrates to version 1 through a sample migration.
- [ ] Implement; commit.

### Task 12: Simulator and speed benchmark

**Files:** `tools/sim/{package.json,tsconfig.json,src/cli.ts,src/build-character.ts,src/report.ts}`; root
`package.json` script `sim`.

**Produces:** `pnpm sim --job Knight --level 70 --stats str=80,agi=60,dex=40 --weapon Blade_ --refine 7
--map in_sphinx4 --hours 8 [--seed 1]` printing kills, deaths, exp per hour, hours to next level, top drops, time
spent searching against fighting, and how long the calculation took.

- [ ] Test: the report for a fixed seed is stable (snapshot of the numbers, not of the formatting).
- [ ] `runBenchmark(data: GameData, nowMs: () => number): { fights: number; ms: number }` exported from game-core
  (the caller supplies the clock, so the library stays pure); the command line and, later, the app both call it.
- [ ] Benchmark test: 8 hours of game time for one character on `prt_fild08` computes in under 2 seconds on this PC
  (it must leave room for the phone and for 60 characters in stage 4); print the measured time. If it is slower,
  profile and fix before the stage is called done.
- [ ] Run it for three sensible builds on three maps and paste the output into
  `docs/superpowers/plans/2026-11-20-stage-2-results.md`, so the owner can see real numbers.
- [ ] Commit.

## Done when

`pnpm typecheck`, `pnpm test` and `pnpm sim …` pass from a clean checkout; the formulas file has no "to check" left
for the topics this stage uses; the results file exists.

## Covers

Design sections 5 (game-core, item scripts as effects), 6.2 (timing, real numbers — normal attacks only), 6.4
(1% death penalty), 8 (save format). Contract A2–A5.
