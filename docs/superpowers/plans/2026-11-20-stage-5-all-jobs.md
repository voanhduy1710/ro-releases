# Stage 5 — All Jobs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every 2nd and transcendent job is playable with its skills and statuses, monsters use their real skills,
job change is a hand-in quest with a waiting time, and Rebirth works.

**Architecture:** Four shared pieces land first in `packages/game-core`: a status engine, a skill pipeline (cast,
delay, costs), the rules that replace the map (rows, zones, knock-back, hiding, songs), and generic skill handlers.
After that the six job lines are written in parallel, one file per line in `src/skills/`, each skill a handler
registered by id, each status a handler registered by name in `src/statuses/`. Screens only send `Command`s and
read `GameEvent`s.

**Tech Stack:** TypeScript (strict, `noUncheckedIndexedAccess`), vitest, the existing workspace. No new runtime
dependency.

**Spec:** `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md` (sections 2, 6.2, 6.3, 6.6, 6.9, 10).
**Contract:** `docs/superpowers/plans/2026-11-20-roadmap-and-contract.md` Part A (A2, A3, A4, A5, A7).
**Formula notes:** `docs/formulas/pre-renewal-core.md`. Every value below marked with a file and line was read from
`reference/` at commit `dd073ca`, non-`RENEWAL` branch.

## Needs the owner

1. **Approve the skip list** (section "Skills proposed to leave out", 54 skills). Blocks nothing: a skipped skill
   simply has no handler, and can be added later by writing one.
2. **Edit the job change table** (Task 14). The draft is built as written unless edited before Task 14 starts.
3. **Approve the mockups** of the skill tree and skill rule screens before Task 13 builds them (design section 7).
4. Decide the builder's calls listed under "Decisions for a fight with no map" if any reads wrong. They are all
   tunables in `packages/game-core/src/tuning.ts`.

## Risks, and the cheapest test that exposes each

| Risk | Cheapest early test |
|---|---|
| The engine shapes this plan builds on (see "Needs from earlier stages"; taken from the stage 2–4 plans as written, not from code) differ from what was built. | Task 0: `skills/contract.test.ts` only imports the names and types. If it does not compile, correct this plan first. Half a day. |
| A status engine that recomputes derived stats on every blow makes background parties slow (design 6.7: 8 hours, 5 parties, under 5 seconds). | Task 1 ends with a benchmark: 12 members with 10 statuses each against 5 monsters, 1 hour of game time. Derived stats are recomputed only when a status starts or ends. Fail the task if it is over 3× slower than the same fight without statuses. |
| Ground effects, traps and songs invented for a fight with no map feel wrong or break balance (Safety Wall that never runs out, Storm Gust on every monster). | Task 3 is small and comes before any job line. Its tests are the rules table below, one test per row. `pnpm sim` compares a Wizard on `gl_knt02` with and without zones before the job lines start. |
| 249 skills is too many to review one by one. | Task 4's coverage test: every skill in the six trees is either registered, on the skip list, or on the stage 6 list. The test prints the missing ones; it must be empty at release. |
| Skill order of operations (ratio, defence, masteries, element, cards) drifts from RO. | Each job line carries at least six damage tests with fixed inputs and an expected number computed by hand from the reference formula. A shared fixture (`skills/testkit.ts`) keeps them short. |
| Monster skills make early maps deadly or bosses trivial. | Task 12 ends with `pnpm sim` on five maps (payon forest, orc dungeon 1, Glast Heim knights 2, Sphinx 4, Abyss Lake 3) before and after; deaths per hour are written to the task's commit message. |

## Measured sizes

Counted from `packages/game-data/data/` and `reference/src/map/skills/` on 2026-11-20.

**Skills.** The six job lines hold 344 distinct skills: 68 belong to 1st jobs, 276 to 2nd and transcendent jobs.
Each skill is counted once, in the line that owns it (a Crusader's Heal and a Rogue's Double Strafe are 1st-job
skills that only need their tree entry). Stage 3 builds 34 of the 68 1st-job skills and leaves the ones that need
ailments or ground effects to this stage: 23 to build here, 11 on the skip list.

| Line (jobs) | 2nd + trans | skipped | to stage 6 | to build | passive | status only | ratio only | own logic | + 1st-job left over | **total here** |
|---|---|---|---|---|---|---|---|---|---|---|
| Swordman (Knight, Lord Knight, Crusader, Paladin) | 36 | 1 | 0 | 35 | 4 | 9 | 4 | 18 | 2 | **37** |
| Mage (Wizard, High Wizard, Sage, Professor) | 50 | 6 | 0 | 44 | 4 | 3 | 2 | 35 | 6 | **50** |
| Archer (Hunter, Sniper, Bard, Clown, Dancer, Gypsy) | 57 | 7 | 0 | 50 | 5 | 1 | 5 | 39 | 2 | **52** |
| Acolyte (Priest, High Priest, Monk, Champion) | 42 | 2 | 0 | 40 | 6 | 5 | 2 | 27 | 5 | **45** |
| Merchant (Blacksmith, Whitesmith, Alchemist, Creator) | 53 | 21 | 7 | 25 | 6 | 4 | 2 | 13 | 3 | **28** |
| Thief (Assassin, Assassin Cross, Rogue, Stalker) | 38 | 6 | 0 | 32 | 8 | 2 | 5 | 17 | 5 | **37** |
| Total | 276 | 43 | 7 | 226 | 33 | 24 | 20 | 149 | 23 | **249** |

How the four middle columns were measured: by what the reference does for the skill. *Passive* — no implementation
class at all (the effect lives in the stat and damage formulas). *Status only* — `StatusSkillImpl`: the skill starts
its status and nothing else. *Ratio only* — a damage ratio, a hit bonus or an added status chance, nothing else.
*Own logic* — everything else. The 149 are not 149 one-offs: 56 of them fall into six families that share one
helper each (Task 4): 10 songs and dances, 8 ensembles, 9 traps, 11 damaging ground spells, 13 "status with a
condition" supports (4 endows, 5 chemical protections, 4 element changes), 5 strips. About 93 are real one-offs.

Among all 344, 36 are quest skills (20 of them 2nd-job), 22 have knock-back, 47 of the 2nd-job skills place a
ground effect.

**Statuses.** The kept skills name 123 distinct statuses in `skills.json` (22 already needed by 1st jobs, 101 new).
Monster skills add 21 more. The status database has 699 entries (`db/pre-re/status.yml`), 64 of them flagged
`BossResist`. This stage writes about 145 status handlers; most are five lines.

**Monster skills.** 703 of 1,004 monsters have skills: 5,494 skill lines using 193 distinct skills — 98 monster-only
(`NPC_*`) and 95 player skills (94 from the six lines, plus `SA_REVERSEORCISH`). In the reference 89 of the 98 have
own logic, 3 are plain weapon attacks, 6 are status only. Conditions used: always 3,879; HP below 617; rude-attacked
305; slaves at most 209; friend HP below 128; skill used on it 115; ranged-attacked 90; attackers at least 73; on
spawn 30; cast targeted 26; others 22. 408 lines cast above the skill's max level (contract A7).

## Global Constraints

- game-core stays pure and deterministic (contract A2): every roll from the state's `Rng`, time in integer
  milliseconds, integer maths in the reference's order of operations, no script text interpreted at run time.
- Skills are handlers by skill id in `packages/game-core/src/skills/<job line>.ts`; statuses are handlers by status
  name in `packages/game-core/src/statuses/` (contract A5). A skill with no handler cannot be learned and is shown
  as "not in this version".
- State stays plain JSON (A2.5). New state fields come with a save version bump and a migration.
- Every tunable is in `packages/game-core/src/tuning.ts` with a comment naming who chose it (A2.7).
- Pre-Renewal only: read `reference/src/map` inside non-`RENEWAL` branches, `db/pre-re/`, `npc/pre-re/` and the
  shared `db/`, `npc/`. `reference/` is read-only.
- Anti-goal: chores. Anything RO makes the player do by hand every hour (renting a Peco, filling a cart, repairing
  gear) is automatic here.
- Non-goals stay out: crafting (except the arrow unlock), expanded jobs, guilds, PvP, baby jobs.
- Agents working in parallel do not run `git add` / `git commit`; the main agent commits. No Claude / AI
  attribution in commits. Each agent ticks its own lines in `Task list.md`.
- Model choice per the owner's policy: the six job lines and the shared engine tasks are difficulty 5+ (Opus);
  the skip-list file, table data and release steps are 4 or lower (Sonnet).

## Review Focus

1. A skill rule that can never fire (not enough SP, no catalyst, wrong weapon, skill on the skip list in an old
   save): the rule is passed over, the next rule or a normal attack is used, and time always moves forward — no
   endless loop of zero-time actions. → Task 2 test.
2. A handler that throws or is missing while a party runs in the background or during offline catch-up: the skill
   is treated as unusable for that fight, one `engineWarning` event is recorded, catch-up finishes. → Task 4 test.
3. A job change that is waiting while the app is closed, the party wipes, or the save is exported and imported:
   the timer is game time in the save and finishes during `catchUp`. → Task 14 test.
4. Statuses at the edges: a buff outlives the fight and is still there in the next one with the right time left;
   a monster's debuffs vanish with the monster; a status ending at the same millisecond as the killing blow; a
   status on a dead member. → Task 1 test.
5. An ensemble whose partner dies, is silenced or runs out of SP: it ends for both performers at once. → Task 3
   test.

---

## Decisions for a fight with no map

Design 6.2: positions are abstract, ranged attackers get free time before a melee monster arrives, area skills hit
every monster in the fight. Everything below is a **(builder's call)** unless marked otherwise; the name in
brackets is the tunable.

**Rows.** Stage 4 already splits the party with `isFrontLine(member)`: attack range of 3 cells or less is the
front line, everyone else the back line. This stage uses the same split and calls the two *rows*. The reference
draws the same line between short and long range (`battle.cpp:2671`, `battle_range_type`: over 3 is long).

**Size of an effect.** Nothing has coordinates, so the size of an effect in cells is translated once:

| Reference effect | In this game | Tunable |
|---|---|---|
| Aimed at enemies, any area (Storm Gust, Magnum Break, Arrow Shower, Grimtooth) | every monster already in the fight (owner's rule) | `enemyAreaHitsAll = true` |
| Splash that splits damage (Napalm Beat, Fire Ball's edge, auto Blitz Beat) | every monster, damage divided by their number as the reference does | — |
| On allies, 1 cell (Safety Wall) | one party member | — |
| On allies, 3 × 3 (Pneuma) | every member of the target's row | `allyRowRadius = 1` |
| On allies, 5 × 5 and larger (Sanctuary, songs, Gospel, Volcano / Deluge / Violent Gale, Fog Wall) | the whole party | `allyPartyRadius = 2` |

**Ground effects with a duration (zones).** A ground skill creates a `Zone` on the encounter: side
(`monsters` / `party` / `both`), who it covers, end time, tick interval, and the handler that runs on each tick.

| Skill kind | Rule |
|---|---|
| Storm Gust, Lord of Vermilion, Thunder Storm, Heaven's Drive, Magnus Exorcismus, Grand Cross, Demonstration, Venom Dust, Quagmire, Gravitation Field | A zone on the monsters' side for `duration1`, ticking every `unit.intervalMs`. A monster that joins later is hit by the remaining ticks. Storm Gust: 4,600 ms at 450 ms = 10 hits, every third hit on the same monster freezes it (`mage/stormgust.cpp:38–40`). |
| Meteor Storm | `hitCount` hits per meteor, meteors as the reference spaces them; every meteor hits every monster [`meteorHitsAll = true`] (meteors land within 3 cells of the centre and splash 3 cells, so a monster at the centre is always hit). |
| Sanctuary | A party zone healing each tick; against Undead and Demon monsters it is also a monsters' zone dealing the heal as damage. |
| Safety Wall | Covers one member chosen by the skill rule. Blocks melee hits until its hit count or duration runs out (`battle.cpp:1440`). Lost if the member is knocked back [`cellCoverLostOnKnockback = true`]. |
| Pneuma | Covers the target's row for 10 s. Blocks ranged, non-magic attacks (`battle.cpp:1475`). Safety Wall and Pneuma do not stack on one member, as in RO. |
| Fire Wall | Works only on melee monsters that have not arrived yet, or arrive while it stands: each takes hits at 50% MATK (`mage/firewall.cpp:19`) until the wall's hit count is used up (read at `skill.cpp:5791`), each hit pushing its arrival back 2 cells of its walk time. Knock-back-immune and Undead monsters take the hits at once and are not delayed. |
| Ice Wall | Skip list (it only blocks walking). |
| Fire Pillar and the Hunter traps | Armed when cast. A trap goes off `trapArmMs = 1000` after placing, on the caster's target, or on the next monster to arrive if there is none. Area traps (Blast Mine, Claymore, Sandman, Freezing, Flasher) then follow the area rule. One trap item is used per trap, as in RO. |
| Land Protector | A zone on both sides: removes every other zone and blocks new ones while it lasts. |
| Ganbantein | Removes one zone (the oldest hostile one). |
| Volcano, Deluge, Violent Gale | Party zone giving the reference's bonuses to members of the matching element; one of the three at a time per party. |

**Songs, dances, ensembles.**
- A performer enters the `Dancing` status: no normal attacks, only skills flagged `AllowWhenPerforming` (Musical
  Strike, Throw Arrow, Longing for Freedom's allowances), SP drained at the reference's interval.
- A song aimed at allies covers the whole party except the performer (RO's rule); one aimed at enemies (Dissonance,
  Ugly Dance, Don't Forget Me, Eternal Chaos, Loki's Veil, Lullaby) covers every monster.
- The effect lasts while the song lasts and for `songLingerMs = 20000` after it stops, as when leaving the area in
  RO. The skill rule recasts it.
- Two different songs from two performers both apply [`songsOverlap = true`]; the same song twice does not stack.
- **Ensembles** need a Bard-class and a Dancer-class member in the same party, both alive, both knowing the skill,
  neither performing, neither silenced. Standing next to each other is dropped [`ensembleNeedsAdjacent = false`].
  Level used = the average of the two levels, as the reference does (`skill.cpp:8005`, `skill_check_pc_partner` —
  read when implementing). Both enter `Dancing`; it ends for both when either stops (Review Focus 5).

**Knock-back.** [`knockbackIsDelay = true`] A melee combatant pushed back n cells must walk back: its next action
is delayed by n × its walk time per cell (monsters: `walkSpeed` from the data; players: `playerWalkMsPerCell = 150`).
Back-row members and ranged monsters are not delayed. Monsters with the knock-back immunity (281 monsters in the
data) ignore it. Knock-back interrupts nothing else.

**Range.** Used in three places only: the row; the free time before a melee monster arrives, which uses the range
of the action the character opens with (a Wizard opening with a 9-cell spell gets 9 cells of free time); and
whether a monster's attack counts as ranged (its attack range is 4 or more), which decides Pneuma, Safety Wall and
ranged-reduction cards. Distance-scaled skills use fixed distances: Charge Attack counts
`chargeAttackOpeningCells = 14` when it opens a fight (500%) and 1 cell afterwards (100%)
(`swordman/chargeattack.cpp:47`).

**Shapes with no meaning without cells.** Brandish Spear and Magnum Break use their inner-area ratio on every
monster. Bowling Bash hits twice when the fight has `bowlingBashDoubleHitAt = 2` or more monsters, once otherwise.
Back Stab needs no "behind": it needs the target not to be targeting the Rogue, or the Rogue to be hidden.

**Hiding, Cloaking, Chase Walk.** A hidden character cannot be targeted by monsters that are not detectors; they
pick another member, or wait if there is none. Detectors are monsters with the `detector` flag (442 in the data;
the reference checks only this flag, `status.cpp:2241`). Hiding drains SP as in RO and ends at 0 SP, on being hit by an
area skill, or by Sight / Ruwach / Detecting. Uses kept: escaping a monster's attention, Grimtooth and Raid (need
hiding), Back Stab. Cloaking is the same but ends on attacking; Chase Walk also grants its strength bonus. Hidden
*monsters* cannot be targeted by single-target skills or attacks until revealed by Sight, Ruwach, Detecting or any
area hit. Hiding outside a fight has no meaning and no rule may use it there.

**Teleport-like skills.** Teleport, Warp Portal, Body Relocation and Back Slide are on the skip list. Monsters:
`AL_TELEPORT` has 316 lines, 283 of them on the rude-attacked condition (attacked from where it cannot reach). In
an abstract fight a monster can always reach, so **rude-attacked never fires** [`rudeAttackedNeverFires = true`],
and the 22 idle- or walk-state lines never fire because a monster in a fight is not idle. The 11 remaining lines
make an ordinary monster leave the fight with no reward [`monsterTeleportLeavesFight = true`]; MVPs ignore them.

**Things RO makes you fetch.** Peco, falcon and cart are free and always present once the skill is learned
[`rentalsFree = true`]. The cart counts as full (8,000 weight) for Cart Revolution and Cart Termination
[`cartAlwaysFull = true`] because filling a cart with stones is a chore; the cart's real extra capacity is added
to what the character may carry. Broken gear (Meltdown, monster break skills, Acid Terror) repairs itself at the
party's next rest [`gearRepairsAtRest = true`]. Quest skills are learned free on reaching the job
[`questSkillsFree = true`]. Throw Stone needs no stone.

**Rest (design 6.3).** No regeneration while standing or fighting, so skills that raise regeneration raise the 4%
rest rate instead [`restRateBonus`]: Spiritual Cadence, Meditatio and Magnificat (SP), Tension Relax (HP). Values
are the builder's and sit next to stage 3's Increase HP / SP Recovery values.

**Shared merchant passives.** Discount, Overcharge and Compulsion Discount apply to a party's own restocking and
auto-selling using the best level in that party [`merchantPassiveScope = 'party'`].

## Skills proposed to leave out (for the owner)

54 of 344 skills (43 of the 276 2nd-job and transcendent ones). Each has no handler, so the skill tree shows it as
"not in this version". Seven more are not skipped but built in stage 6 because they need companions, refine or item
groups: Call Homunculus, Resurrect Homunculus, Bioethics, Summon Flora, Summon Marine Sphere, Weapon Refine, Ore
Discovery.

| Group | Skills | Reason |
|---|---|---|
| Travel and movement (7) | Teleport, Warp Portal, Body Relocation, Back Slide, Tunnel Drive, Ice Wall, Moonlit Water Mill | There is no map to move on; travel is the party's 2 minutes per map. |
| Shops and other players (5) | Vending, Buying Store, Change Cart, Decorate Cart, Item Appraisal | No player market; drops arrive identified. |
| Crafting (20) | Iron / Steel Tempering, Enchanted Stone Craft, Oridecon Research, Smith Dagger / Sword / Two-handed Sword / Axe / Mace / Knuckle / Spear, Pharmacy, Twilight Alchemy 1–3, Create Deadly Poison, Aqua Benedicta, Create Elemental Converter, Plant Cultivation, Pick Stone | Crafting is a non-goal (design 2). What these made and skills still need is sold by an NPC (Task 15). |
| Soul Link only (4) | One-Hand Quicken, Beast Strafing, Advanced Adrenaline Rush, Berserk Pitcher | Need a Soul Linker, an expanded job that is not in the game. |
| Nothing to act on (15) | Remove Trap, Spring Trap, Talkie Box, Graffiti, Flag Graffiti, Cleaner, Gangster's Paradise, Sense, Greed, Repair Weapon, Cast Cancel, Amp (Adaptation), Soul Burn, Moving HP Recovery, Homunculus Rest | Traps go off at once; loot is automatic; monster data is always shown; gear repairs itself; songs stop by themselves; monsters do not spend SP; nothing regenerates while moving. |
| Owner decides (3) | Abracadabra, Basilica, Wand of Hermode | Abracadabra: half its outcomes are outside this game (class change, summons). Basilica: a zone where nobody can attack only pauses the fight. Hermode: only works beside a warp. Each can be built later. |

Kept although they look doubtful: Sight, Ruwach and Detecting (monsters hide: 72 skill lines), Discount / Overcharge
(prices are real), Steal and Snatcher (an extra drop roll), Pushcart (carrying capacity), Riding, Falcon Mastery,
Loki's Veil (monsters only), Intimidate (its damage only), Hiding, Cloaking, Chase Walk, Plagiarism, Marionette
Control, Redemptio.

---

## Order and parallel work

All game-core paths below are under `packages/game-core/src/`. Stage 3 created `skills/pipeline.ts`, the six
`skills/<line>.ts` files and `statuses/{registry.ts,buffs.ts}`; this stage extends them and does not replace them.

```
Task 0 (check assumptions) → Task 1 (statuses) → Task 2 (pipeline) → Task 3 (no-map rules) → Task 4 (generic)
   → Task 5 (skip list file)            ┐
   → Tasks 6–11 (six job lines)         ├ all in parallel, one agent each, after Task 4
   → Task 12 (monster skills)           │
   → Task 13 (screens, needs mockups)   │
   → Task 14 (job change), Task 15      ┘
   → Task 16 (integration, speed, release 0.3.0)
```

Tasks 1–4 are the shared piece and are done one after another by one agent (they share types). Tasks 6–11 each
touch only their own `skills/<line>.ts`, `statuses/<line>.ts` and tests; the only shared files are `tuning.ts` and
the two registries, which they append to. A status used by two lines (Stun, Blind, Poison) lives in `ailments.ts`
from Task 1 so no two agents write it.

---

### Task 0: Check the assumptions

**Files:** `packages/game-core/src/skills/contract.test.ts`.

- [ ] Write a test file that imports every name listed in "Needs from earlier stages" and assigns each to a
  variable of the listed type (type-level only, no behaviour).
- [ ] `pnpm typecheck`. Where it fails, correct this plan's signatures in place (contract, top of Part A) and tell
  the main agent before going on.
- [ ] Add the three hooks the fight loop needs if they are missing (see the last row of that table), with a test
  that an empty hook list changes no result of stage 2's fight tests.

### Task 1: Status engine

**Files:** `statuses/engine.ts`, `statuses/ailments.ts`, `statuses/registry.ts` (extended), tests beside;
`tuning.ts`; `tools/data-import/src/statuses.ts` if `statuses.json` lacks `states`, `fail` or `endOnStart`.

**Consumes:** stage 2's `Combatant`, `Encounter`, `data.status(name)`; stage 3's `registerStatus(name, handler)`
and its timed-buff entries `{ name; level; untilMs }`, which stay valid (all new fields are optional).

**Produces:**

```ts
type ActiveStatus = { name: string; level: number; untilMs: number | null       // stage 3's three fields
                      sourceId?: string; vals?: number[]; nextTickAtMs?: number | null }
type StatusHandler = {                                 // stage 3's type, grown; every member optional
  start?(c: StatusCtx): number[]                       // returns vals (the reference's val1..val4)
  modify?(self: Combatant, s: ActiveStatus): void      // stat changes; called on recompute only
  tickMs?: number; tick?(c: StatusCtx): void
  onDamageTaken?(c: StatusCtx, hit: IncomingHit): IncomingHit   // Kyrie, Safety Wall, Assumptio, Lex Aeterna
  onAttackLanded?(c: StatusCtx, hit: OutgoingHit): void          // Enchant Poison, Auto Spell
  end?(c: StatusCtx, reason: 'expired' | 'removed' | 'death' | 'replaced'): void
}
type StatusCtx = { enc: Encounter; data: GameData; rng: Rng; self: Combatant; status: ActiveStatus; nowMs: number }
type IncomingHit = { sourceId: string; amount: number; kind: 'weapon' | 'magic' | 'misc'; ranged: boolean
                     skillId: number | null; blocked: boolean }
type OutgoingHit = { targetId: string; amount: number; kind: 'weapon' | 'magic' | 'misc'; skillId: number | null }
applyStatus(enc: Encounter, data: GameData, rng: Rng, target: Combatant, name: string,
            o: { level: number; durationMs: number; ratePer10000: number; source: Combatant
                 noRateDef?: boolean; noTickDef?: boolean }): boolean
endStatus(enc: Encounter, target: Combatant, name: string, reason: 'removed' | 'death' | 'replaced'): void
hasStatus(c: Combatant, name: string): boolean
statusResist(source: Combatant, target: Combatant, name: string, ratePer10000: number, durationMs: number)
            : { ratePer10000: number; durationMs: number }
tickStatuses(enc: Encounter, data: GameData, rng: Rng, nowMs: number): void   // called by the fight loop
```

`Combatant.statuses` is `Record<string, ActiveStatus>`. A character's buffs are copied to a new field
`Character.statuses` between fights so they carry over. `GameEvent` gains `statusApplied` and `statusEnded`.
A combatant's stat fields are recomputed (base values, then every status's `modify`) only inside `applyStatus` /
`endStatus`. States (`NoMove`, `NoCast`, `NoAttack`) and the `Fail` / `EndOnStart` lists come from the status
data, not from handlers.

- [ ] Tests for `statusResist` (`status.cpp:9620–9972`), source and target the same level:
  - Stun, rate 10000, 5,000 ms, target VIT 50, LUK 0 → rate 5000, 2,500 ms (`9681–9685`, `9930`, `9957`).
  - Stun, target VIT 50, LUK 30 → rate 4700 (5000 − 300), 2,200 ms (2,500 − 300).
  - Freeze, rate 10000, target hard MDEF 30 → rate 7000 (`9731–9734`).
  - Curse on a target with LUK 0 → never (`9743`).
  - Poison on a monster: duration halved before resistance (`9673`).
  - Rate 4,703 after resistance is rounded up to 4,710 (`9942`).
  - A status flagged `BossResist` on a monster with the status immunity → never (`status.cpp:10193`); a status
    without the flag (Provoke) → applies.
  - A status with no resistance rule (a buff) → applies at its rate, full duration (`9858–9862`).
- [ ] Tests for the ten ailments in `ailments.ts`, one each, from `status.cpp` `status_calc_*`: Blind lowers Hit
  and Flee by 25%; Curse sets LUK to 0 and lowers attack by 25%; Poison ticks HP and lowers defence; Stone has its
  wait phase then full phase; Freeze and Stone change the defender's element (Water 1, Earth 1) — read each value
  at the line when writing the test and put the line number in the test name.
- [ ] Review Focus 4 tests (four cases).
- [ ] Implement.
- [ ] Benchmark from the risk table; record the figure in the commit message.

### Task 2: Skill pipeline — cast time, delays, costs

**Files:** `skills/pipeline.ts` (stage 3's, extended), test beside; `GameEvent` gains `castStarted`,
`castInterrupted`, `skillFailed` (`skillUsed` exists).

**Consumes:** Task 1; stage 3's `registerSkill(skillId, handler)`, `SkillHandler`, `SkillContext`,
`castTimeMs(skill, level, dex)`, `chooseAction`.

**Produces:**

```ts
type UseCheck = { ok: true } | { ok: false; why: 'sp' | 'hp' | 'item' | 'ammo' | 'weapon' | 'state' | 'status'
                                | 'spheres' | 'zeny' | 'cooldown' | 'delay' | 'silenced' | 'noHandler' | 'target' }
canUseSkill(enc: Encounter, data: GameData, caster: Combatant, skillId: number, level: number): UseCheck
                                                   // chooseAction's "action is possible" check calls this
effectiveCastMs(data: GameData, caster: Combatant, skillId: number, level: number): number   // castTimeMs, then reductions
afterCastDelayMs(data: GameData, caster: Combatant, skillId: number, level: number): number
beginSkill(enc: Encounter, data: GameData, rng: Rng, caster: Combatant, skillId: number, level: number,
           targetId: string | null): void      // pays nothing yet; sets pendingCast
finishCast(enc: Encounter, data: GameData, rng: Rng, caster: Combatant): void   // pays costs, runs the handler
interruptCast(enc: Encounter, caster: Combatant, reason: 'hit' | 'status' | 'targetGone'): void
```

Rules, from the reference:
- Cast time `= base × (150 − DEX) / 150`, zero at DEX 150 or more (`skill.cpp:10136–10139`,
  `conf/battle/skill.conf:51`); then percentage reductions from equipment and statuses (Suffragium, Poem of Bragi).
- After-cast delay from the data, reduced by Bragi, never under 100 ms (`skill.conf:16`, `25`). This floor is what
  keeps a zero-cost rule from looping (Review Focus 1).
- A cast is interrupted by a hit when `castInterruptible` is true and the caster has no Endure-like protection;
  SP is not spent, catalysts are not used. Defence drops by `castDefenseReduction` while casting.
- Costs paid at cast end: SP, HP, percent costs, zeny, spirit spheres, ammunition (free and weightless once the
  arrow type is unlocked, Task 15), catalyst items from `Character.carried`. Requirements checked at cast start:
  weapon type, shield, cart, riding, falcon (the last three true once the skill is learned), needed statuses.
- Monsters use the cast time and delay written on their skill line, not the skill's.
- `Combatant` gains `pendingCast: { skillId: number; level: number; targetId: string | null; endsAtMs: number } |
  null` (named in contract A5), `canActAtMs: number`, `cooldowns: Record<number, number>`, `spheres: number`,
  `combo: { skillId: number; untilMs: number } | null`.

- [ ] Tests: Storm Gust level 10 has base cast 15,000 ms and delay 5,000 ms in the data; at DEX 75 the cast is
  7,500 ms, at DEX 150 it is 0; Fire Bolt level 10 at DEX 1 casts 6,953 ms (7,000 × 149 / 150) and hits 10 times;
  a hit during the cast cancels it and leaves SP untouched; Asura Strike refuses without 5 spheres
  (`why: 'spheres'`) and without Fury (`why: 'status'`); a Bard skill refuses with a bow in hand (`why: 'weapon'`);
  Safety Wall refuses without a Blue Gemstone and consumes one when cast.
- [ ] Review Focus 1: a character whose every rule is unusable falls back to normal attacks; with normal attacks
  also impossible (frozen) the engine waits to the next event; game time in a 10-minute fight strictly increases.
- [ ] Implement.

### Task 3: Rules that replace the map

**Files:** `skills/zones.ts`, `skills/performance.ts`, tests beside; `tuning.ts`.

**Consumes:** Tasks 1–2; stage 4's `isFrontLine(member)`, `focusTarget(encounter)`, `forceTarget`; stage 3's
`approachMs(mob, targetRangeCells)`.

**Produces:**

```ts
type Row = 'front' | 'back'
rowOf(c: Combatant): Row                                     // isFrontLine(c) ? 'front' : 'back'
type Zone = { id: string; skillId: number; level: number; ownerId: string; side: 'monsters' | 'party' | 'both'
              covers: 'all' | 'row' | 'one'; targetId: string | null; row: Row | null
              endsAtMs: number; tickMs: number | null; nextTickAtMs: number | null; hitsLeft: number | null }
placeZone(enc: Encounter, z: Omit<Zone, 'id'>): Zone        // honours Land Protector and activeInstances
removeZone(enc: Encounter, zoneId: string, reason: 'expired' | 'used' | 'removed'): void
zonesCovering(enc: Encounter, c: Combatant): Zone[]
tickZones(enc: Encounter, data: GameData, rng: Rng, nowMs: number): void
enemiesInArea(enc: Encounter, caster: Combatant): Combatant[]   // every arrived, targetable enemy
alliesInArea(enc: Encounter, target: Combatant, radius: number): Combatant[]   // one / row / party by radius
knockBack(enc: Encounter, target: Combatant, cells: number): void
canBeTargeted(enc: Encounter, attacker: Combatant, target: Combatant, area: boolean): boolean   // hiding rules
reveal(enc: Encounter, target: Combatant): void
startPerformance(enc: Encounter, data: GameData, performer: Combatant, skillId: number, level: number): boolean
stopPerformance(enc: Encounter, performer: Combatant): void     // ends the partner's too
ensemblePartner(enc: Encounter, performer: Combatant, skillId: number): Combatant | null
```

`Encounter` gains `zones: Zone[]`. `GameEvent` gains `zonePlaced`, `zoneEnded`, `knockedBack`. Zone tick handlers
are looked up by `skillId` in a second registry: `registerZone(skillId, { tick?, onEnter?, onHit? })`.

- [ ] Tests, one per row of the "Decisions" tables: a 3-monster fight where a damaging zone hits all three and a
  fourth that joins at 2,000 ms is hit only by later ticks; Safety Wall blocks exactly its hit count of melee hits
  and no ranged hit; Pneuma blocks a ranged monster's attacks on the whole back row and none on the front row;
  a monster with walk speed 200 knocked back 2 cells acts 400 ms later, a knock-back-immune one does not; a hidden
  Thief is skipped by a non-detector and attacked by a detector; Sight reveals a hidden monster; Land Protector
  removes a Storm Gust zone and blocks a new one; a trap goes off 1,000 ms after placing on the caster's target.
- [ ] Review Focus 5: Bard and Dancer start Lullaby; the Dancer dies → both `Dancing` statuses end in the same
  event batch; with `ensembleNeedsAdjacent` false the two may be in different rows.
- [ ] `pnpm sim` comparison from the risk table (Wizard with and without zones); numbers into the commit message.
- [ ] Implement.

### Task 4: Generic handlers, passives, coverage

**Files:** `skills/generic.ts`, `skills/passives.ts`, `skills/testkit.ts`, `skills/coverage.test.ts`.

**Consumes:** Tasks 1–3; stage 2's `physicalDamage`, `magicalDamage`, `SkillUse`, `rollHit`; stage 3's
`registerSkill(skillId, handler)`, `hasSkillHandler(skillId)`.

**Produces** (each helper looks the skill up with `data.skillByName` and calls `registerSkill` with its id):

```ts
ratioSkill(aegisName: string, o: {
  ratio(level: number, c: SkillContext, target: Combatant): number     // percent; 100 = a normal attack
  hitBonus?(level: number): number
  inflict?: { status: string; ratePer10000(level: number, c: SkillContext): number; durationMs?(level: number): number }
  after?(c: SkillContext, target: Combatant, dealt: number): void
}): void            // type, element, hit count, area, knock-back, range come from skills.json
statusSkill(aegisName: string, o?: { status?: string; on?: 'self' | 'target' | 'party'; ratePer10000?(level: number): number }): void
groundDamageSkill(aegisName: string, o: { ratio(level: number, c: SkillContext, target: Combatant): number
                  inflict?: …; side?: 'monsters' | 'both' }): void    // a Zone that ticks ratio damage
trapSkill(aegisName: string, o: { damage?(level: number, c: SkillContext): number; inflict?: …; area: boolean }): void
songSkill(aegisName: string, o: { side: 'party' | 'monsters'; status: string
                                  vals(level: number, c: SkillContext): number[] }): void
supportSkill(aegisName: string, o: { status: string; canTarget?(c: SkillContext, t: Combatant): boolean
                                     ratePer10000?(level: number, c: SkillContext): number }): void
registerPassive(aegisName: string, o: { modify?(self: Combatant, level: number): void
                mastery?(level: number, self: Combatant, target: Combatant): number }): void
miscDamage(c: SkillContext, target: Combatant, amount: number, o: { element?: Element; ignoreFlee?: boolean }): number
                                                   // fixed-formula skills: traps, Blitz Beat, Pressure, Gravitation
skillTest(o: { job: string; baseLevel: number; stats: Partial<Stats>; weapon?: number; skills: Record<string, number>
               target: string | Partial<Combatant>; seed?: number }): TestFight     // testkit
```

A passive registered here makes `hasSkillHandler` true, which is how the 33 passives become learnable under
contract A5 although the reference has no class for them. Stage 2's `collectBonuses` already covers passives that
are pure bonuses; `registerPassive` without `modify` is enough for those.

- [ ] Tests: `ratioSkill('KN_SPEARBOOMERANG', …)` at level 5 deals exactly 3.5 × the normal attack of the same roll
  (same seed, no variance weapon); `statusSkill('KN_TWOHANDQUICKEN')` puts `TwoHandQuicken` on the caster for
  300,000 ms at level 10; a `groundDamageSkill` creates one zone and its ticks match `unit.intervalMs`.
- [ ] Coverage test: for every job of the six lines, every skill in `skill-trees.json` is registered, or in
  `skip-list.ts`, or in `stage6-list.ts`; no skill is in two of them. The test lists offenders by `aegisName`. It is
  marked `todo` per line until that line's task turns it on.
- [ ] Review Focus 2 (`GameEvent` gains `{ kind: 'engineWarning'; atMs; skillId; message }`): a handler that
  throws inside a background fight → the fight goes on, one `engineWarning` event names the skill, the skill is unusable for the rest of that fight.
- [ ] Implement.

### Task 5: Skip list as data

**Files:** `skills/skip-list.ts`, `skills/stage6-list.ts`.

**Produces:** `skippedSkills: Record<string, { group: SkipGroup; reason: string }>` (54 entries, the table above
with any owner edits) and `stage6Skills: string[]` (7 entries). The skill tree screen shows the reason.

- [ ] Test: every key is an `aegisName` in `skills.json`; the counts are 54 and 7 unless the owner changed the list
  (then update the numbers in this plan in the same commit).
- [ ] Implement. Tick the owner's item 1 in `Task list.md` when approval arrives; do not wait for it.

### Tasks 6–11: the six job lines (parallel)

Common to all six. **Files:** `skills/<line>.ts`, `statuses/<line>.ts`, `skills/<line>.test.ts`,
`statuses/<line>.test.ts`. **Consumes:** Tasks 1–4. **Produces:** handlers only; no new exports.

Steps for each line:
- [ ] Build the line's 1st-job skills stage 3 left out (listed per line), and give stage 3's handlers of the line
  what ailments and zones now allow (Bash's stun from level 6, Envenom's poison, Magnum Break's fire bonus,
  Thunderstorm as a zone). Stage 3's tests keep passing.
- [ ] Register the passives, then the status-only and ratio-only skills through `generic.ts` — one line each.
- [ ] Write the tests listed for the line (they fail), then the own-logic handlers and status handlers.
- [ ] For every skill, read its file in `reference/src/map/skills/<dir>/` (the file name is in the factory file
  `skill_factory_<dir>.cpp`) and put `// ref: <file>:<line>` above the handler.
- [ ] Turn on the line's part of the coverage test; it passes.
- [ ] Tick the line in `Task list.md`.

Each damage test uses `skillTest` with fixed stats and checks the ratio through the result: expected damage =
normal-attack damage of the same roll × ratio ÷ 100 (integer division where the reference divides).

#### Task 6: Swordman line — 37 skills (35: 4 passive, 9 status only, 4 ratio only, 18 own logic; + 2 from 1st job)

1st job left over: Fatal Blow, Auto Berserk. Status only: Two-Hand Quicken, Aura Blade, Parrying, Concentration, Berserk, Auto Guard, Defender, Spear Quicken,
Shrink. Ratio only: Spear Boomerang, Shield Charge, Holy Cross, Shield Chain. Own logic: Pierce (hits by target
size), Brandish Spear, Spear Stab, Auto Counter, Bowling Bash, Charge Attack, Tension Relax (rest rate), Spiral
Pierce (weapon weight), Head Crush, Joint Beat (six ailments), Shield Boomerang (shield weight and refine),
Reflect Shield, Grand Cross (zone, hurts the caster), Devotion (damage redirect), Providence, Pressure, Sacrifice,
Gospel (random party buffs, zone).

| Test | Level 1 | Max level | Reference |
|---|---|---|---|
| Pierce ratio | 110% | 200% | `swordman/pierce.cpp:20` |
| Bowling Bash ratio | 140% | 500% | `swordman/bowlingbash.cpp:33` |
| Brandish Spear ratio (inner area) | 120% | 562% (300 + 150 + 75 + 37) | `swordman/brandishspear.cpp:65–73` |
| Spear Boomerang | 150% | 350% | `swordman/spearboomerang.cpp:10` |
| Holy Cross | 135% | 450% | `swordman/holycross.cpp:22` |
| Shield Chain | 130% | 250% | `swordman/shieldchain.cpp:38` |
| Head Crush | 140% | 300% | `swordman/traumaticblow.cpp:14` |
| Joint Beat | 60% | 150% | `swordman/vitalstrike.cpp:14` |
| Pressure, fixed damage | 800 | 2,000 | `battle.cpp:6428–6429` |
| Two-Hand Quicken | attack speed +30% | same | `status.cpp:11052`, `8417` |
| Spear Quicken | +21% | +30% | `status.cpp:11061` |
| Parrying block chance | 23% | 50% | `status.cpp:11344` |
| Reflect Shield | 13% | 40% | `status.cpp:10953` |
| Defender ranged reduction | 20% | 80% | `status.cpp:11317` |
| Concentration | +5% attack, +10 Hit, −5% defence | +25%, +50, −25% | `status.cpp:11614–11617` |
| Berserk | Flee −50%, defence 0, attack speed +30% | — | `status.cpp:7680`, `7754`, `8472` |

Spiral Pierce (`battle.cpp:4027` onward) and Gospel (`battle.cpp:6432–6447`, `swordman/battlechant.cpp`) are read
in full when written; their tests are added then with the line numbers.

#### Task 7: Mage line — 50 skills (44: 4 passive, 3 status only, 2 ratio only, 35 own logic; + 6 from 1st job)

1st job left over: Sight, Safety Wall, Frost Diver, Stone Curse, Fire Wall, Energy Coat. Families: ground damage (Fire Pillar, Meteor Storm, Lord of Vermilion, Storm Gust, Heaven's Drive, Gravitation
Field), element zones (Volcano, Deluge, Violent Gale, Land Protector, Quagmire, Fog Wall), endows (4), element
changes (4). One-offs: Jupitel Thunder, Water Ball (no water needed: builder's call, `waterBallNeedsWater = false`),
Earth Spike, Sightrasher (needs Sight), Frost Nova, Sight Blaster, Magic Crasher, Napalm Vulcan, Ganbantein, Magic
Rod, Spell Breaker, Auto Spell, Dispell, Free Cast, Soul Drain, Health Conversion, Soul Change, Mind Breaker,
Memorize, Spider Web, Double Casting, Dragonology.

| Test | Level 1 | Max level | Reference |
|---|---|---|---|
| Storm Gust, per hit | 140% | 500% | `mage/stormgust.cpp:25` |
| Storm Gust hits and freeze | 10 hits; third hit on a monster freezes | — | data: 4,600 ms ÷ 450 ms; `mage/stormgust.cpp` |
| Lord of Vermilion, per hit | 100% | 280% | `mage/lordofvermilion.cpp:30` |
| Meteor Storm, per hit | 100% | 100%, 5 hits per meteor | `mage/meteorstorm.cpp:25–29`; data `hitCount` |
| Water Ball | 130% | 250% | `mage/waterball.cpp:16` |
| Fire Pillar, per hit | 60% | 240% | `mage/firepillar.cpp:20` |
| Sightrasher | 120% | 300% | `mage/sightrasher.cpp:27` |
| Frost Nova | 73% | 133% | `mage/frostnova.cpp:28` |
| Napalm Vulcan, per hit | 125% | 125% | `mage/napalmvulcan.cpp:18` |
| Fire Wall, per hit | 50% | 50% | `mage/firewall.cpp:19` |
| Gravitation Field, fixed | 400 | 1,200 | `battle.cpp:6418–6419` |
| Soul Strike vs Undead | +5% | +50% | `mage/soulstrike.cpp:15` |
| Quagmire on a monster | AGI and DEX −10 | −50 | `status.cpp:11644` |
| Magic Power | MATK +5% | +50%, one spell | `status.cpp:10924–10926` |
| Double Casting chance | 40% | 80% | `status.cpp:11799` |

#### Task 8: Archer line — 52 skills (50: 5 passive, 1 status only, 5 ratio only, 39 own logic; + 2 from 1st job)

1st job left over: Charge Arrow, Arrow Crafting (only its role in Task 15's unlock). The largest line. Families: 9 traps, 10 songs and dances, 8 ensembles. One-offs: Frost Joker and Scream (hit the
party too, at a lower chance), Blitz Beat (and its automatic cast), Detecting, Falcon Assault, Sharp
Shooting, Wind Walk, Encore, Pang Voice, Wink of Charm, Marionette Control, Longing for Freedom, Tarot Card of
Fate (14 cards), Phantasmic Arrow. Gender decides Bard or Dancer.

| Test | Level 1 | Max level | Reference |
|---|---|---|---|
| Double Strafe (1st job, anchor) | 100% × 2 | 190% × 2 | `archer/doublestrafe.cpp:10` |
| Arrow Vulcan | 300% | 1,200% | `archer/vulcanarrow.cpp:18` |
| Sharp Shooting | 250% | 450% | `archer/focusedarrowstrike.cpp:25` |
| Musical Strike / Throw Arrow | 100% | 260% | `archer/melodystrike.cpp:15`, `slingingarrow.cpp:15` |
| Blitz Beat, per hit | (DEX/10 + INT/2 + Steel Crow × 3 + 40) × 2 | same, 5 hits | `battle.cpp:6387` |
| Falcon Assault | Blitz Beat (5 hits) × 220% | × 500% | `battle.cpp:6392–6394` |
| Land Mine | 1 × (DEX + 75) × (100 + INT) / 100 | 5 × … | `battle.cpp:6364` |
| Blast Mine | 1 × (DEX/2 + 50) × (100 + INT) / 100 | 5 × … | `battle.cpp:6367` |
| Claymore Trap | 1 × (DEX/2 + 75) × (100 + INT) / 100 | 5 × … | `battle.cpp:6370` |
| Dissonance, per tick | 40 + Musical Lesson | 80 + 5 × Musical Lesson | `battle.cpp:6399–6400` |
| Poem of Bragi | cast −(3 × lv + DEX/10 + lesson)%; delay −(3 × lv + INT/5 + 2 × lesson)% | delay base 50 at level 10 | `skill.cpp:5919–5927` |
| Assassin Cross of Sunset | attack speed +(5 + lv + AGI/20 + lesson/2)% | — | `skill.cpp:5954–5958` |
| A Whistle | Flee +(lv + AGI/10 + lesson/2) | — | `skill.cpp:5905–5911` |
| Wind Walk | Flee +1 | +5 | `status.cpp:11348` |
| True Sight | critical +10, Hit +3 | +100, +30 | `status.cpp:11631–11632` |
| Ankle Snare hold | 4,000 ms | 20,000 ms, shorter by AGI; bosses a fifth | data `duration2`; `archer/anklesnare.cpp` |

#### Task 9: Acolyte line — 45 skills (40: 6 passive, 5 status only, 2 ratio only, 27 own logic; + 5 from 1st job)

1st job left over: Ruwach, Pneuma, Decrease AGI, Signum Crucis, Cure; Heal and the buffs also get ally targets if
stage 4 did not finish that. One-offs: Resurrection (design 6.4), Aspersio, B.S. Sacramenti (needs two more Acolyte-class members alive in the
party — the ensemble rule), Sanctuary, Status Recovery, Kyrie Eleison, Magnificat, Gloria, Lex Divina, Turn Undead,
Lex Aeterna, Magnus Exorcismus, Redemptio, Assumptio, Slow Poison, Impositio Manus, Suffragium; Monk: spirit
spheres (Call, Absorb, Ki Translation, Zen), the combo chain (Triple Attack → Chain Combo → Combo Finish → Tiger
Fist → Chain Crush, each only inside the previous one's window), Investigate (target's defence as bonus), Finger
Offensive, Steel Body, Blade Stop, Fury, Asura Strike (uses all SP, no SP regeneration for 5 minutes — under the
rest rule it blocks SP gain from resting for that time), Ki Explosion, Palm Strike.

| Test | Level 1 | Max level | Reference |
|---|---|---|---|
| Triple Attack | 120% | 300% | `acolyte/ragingtrifectablow.cpp:16` |
| Chain Combo | 200% | 400% | `acolyte/ragingquadrupleblow.cpp:35` |
| Combo Finish | 300% | 540% | `acolyte/ragingthrust.cpp:32` |
| Investigate | 175% | 475% | `acolyte/occultimpaction.cpp:24` |
| Finger Offensive, per sphere | 150% | 350% | `acolyte/throwspiritsphere.cpp:47` |
| Asura Strike ratio | (800 + 10 × SP)% | same; with 1,000 SP: 10,800% | `acolyte/asurastrike.cpp:55` |
| Palm Strike | 300% | 700% | `acolyte/ragingpalmstrike.cpp:28` |
| Tiger Fist | 140% | 540% | `acolyte/glacierfist.cpp:18` |
| Chain Crush Combo | 500% | 1,400% | `acolyte/chaincrushcombo.cpp:18` |
| Magnus Exorcismus vs Undead / Demon | 130% per hit | same | `acolyte/magnusexorcismus.cpp:22` |
| Kyrie Eleison | absorbs 12% of max HP, 5 hits | 30%, 10 hits | `status.cpp:10919–10920` |
| Impositio Manus | attack +5 | +25 | `status.cpp:11624` |
| Gloria | LUK +30 | — | `status.cpp:7130` |
| Steel Body | defence and magic defence 90, attack speed −25% | — | `status.cpp:7763`, `7933`, `8492` |
| Fury | critical +100 (stored × 10) | +200 | `status.cpp:11128` |
| Assumptio | damage taken ÷ 2 | — | `battle.cpp:1820–1824` |
| Lex Aeterna | next damage × 2, then ends | — | `battle.cpp:1743–1750` |

Asura Strike's flat bonus and Turn Undead's chance are read from `battle.cpp:4493` and `acolyte/turnundead.cpp`
when written.

#### Task 10: Merchant line — 28 skills (25: 6 passive, 4 status only, 2 ratio only, 13 own logic; + 3 from 1st job)

1st job left over: Pushcart, Cart Revolution, Crazy Uproar. The smallest line after the skip list (21 crafting
and shop skills out, 7 moved to stage 6). One-offs: Hammer Fall,
Adrenaline Rush (party, weapon-type condition), Weapon Perfection, Over Thrust, Maximize Power (SP drain), Cart
Boost, Meltdown, Maximum Over Thrust, Cart Termination, Demonstration (zone), Acid Terror (ignores defence, breaks
armour), Potion Pitcher and Slim Potion Pitcher (heal by throwing a carried potion), four Chemical Protections and
Full Chemical Protection, Acid Demonstration. Passives: Hilt Binding, Weapon Research, Skin Tempering, Axe Mastery,
Potion Research (potion healing +5% per level), Dubious Salesmanship.

| Test | Level 1 | Max level | Reference |
|---|---|---|---|
| Mammonite (1st job, anchor) | 150% | 600% | `merchant/mammonite.cpp:10` |
| Cart Revolution, full cart | 250% | — | `merchant/cartrevolution.cpp:13–15` |
| Cart Termination, full cart (weight 80,000 in data units) | 533% | 1,333% | `merchant/carttermination.cpp:15–19` |
| Acid Terror | 100% | 300% | `merchant/acidterror.cpp:23` |
| Demonstration, per tick | 120% | 200% | `merchant/bomb.cpp:21` |
| Acid Demonstration, per hit, target VIT 100, caster INT 100 | 3,500 | 3,500 × 10 hits | `battle.cpp:6463–6465` |
| Over Thrust | damage +5% | +25% | `status.cpp:11599` |
| Maximum Over Thrust | +20% | +100% | `status.cpp:11586` |
| Meltdown | weapon break 1%, armour break 0.7% per hit | 10%, 7% | `status.cpp:11627–11628` |

Cart Termination check: `i = 10 × (16 − lv)`; final ratio `= weight / i × 80000 / max cart weight`. Level 10:
80000 / 60 = 1,333; level 1: 80000 / 150 = 533.

#### Task 11: Thief line — 37 skills (32: 8 passive, 2 status only, 5 ratio only, 17 own logic; + 5 from 1st job)

1st job left over: Steal, Hiding, Detoxify, Sand Attack, Stone Fling. One-offs: Cloaking, Grimtooth (needs hiding), Enchant Poison, Poison React, Venom Dust (zone), Venom Splasher
(delayed blast), Enchant Deadly Poison, Soul Breaker (weapon part + magic-like part), Meteor Assault, Steal Coin,
Back Stab, Raid, four Strips and Full Strip, Close Confine, Chase Walk, Reject Sword, Preserve, Plagiarism (keeps
the last player skill a monster hit the Rogue with: `Character.copiedSkill: { skillId: number; level: number } |
null`, usable in skill rules), Snatcher (automatic Steal). Passives: Righthand / Lefthand Mastery, Katar Mastery,
Advanced Katar Mastery, Sonic Acceleration.

| Test | Level 1 | Max level | Reference |
|---|---|---|---|
| Sonic Blow | 350% | 800%; with Sonic Acceleration 880% | `thief/sonicblow.cpp:24–26` |
| Grimtooth | 120% | 200% | `thief/grimtooth.cpp:13` |
| Venom Splasher | 550% | 1,000%, +20% per Poison React level | `thief/venomsplasher.cpp:21–24` |
| Soul Breaker, weapon part | 100% | 1,000% | `thief/souldestroyer.cpp:21` |
| Soul Breaker, second part | 500 + rnd(0..499) + 5 × INT | … + 50 × INT | `battle.cpp:6413–6414` |
| Meteor Assault | 80% | 440% | `thief/meteorassault.cpp:19` |
| Back Stab | 340% | 700% | `thief/backstab.cpp:29` |
| Raid | 140% | 300% | `thief/sightlessmind.cpp:18` |
| Intimidate | 130% | 250% | `thief/snatch.cpp:10` |

Strip chances, Steal's chance and Enchant Deadly Poison's multiplier are read from `thief/divest*.cpp`,
`thief/steal.cpp` and `battle.cpp` (search `SC_EDP`) when written, each with a test.

### Task 12: Monster skills

**Files:** `skills/monster.ts`, `statuses/monster.ts`, `skills/monster.test.ts`.

**Consumes:** Tasks 1–4; `GameData.mobSkills(mobId)` (typed conditions and targets from stage 1); the six line
files for the 94 player skills monsters cast (a monster casting Storm Gust runs the same handler with a monster as
caster — handlers must not assume a `Character`).

**Produces:** `chooseMonsterSkill(enc: Encounter, data: GameData, rng: Rng, mob: Combatant): { skillId: number;
level: number; targetId: string | null; castMs: number; delayMs: number } | null`, called by the fight loop before
each monster action; 98 `NPC_*` handlers; 21 monster-only statuses.

Rules:
- The chooser follows `mobskill_use` (`mob.cpp:4275`): lines for the monster's current state in file order, each
  with its own delay, rate per 10,000 and condition. State mapping in a fight: `attack` when in melee or attacking
  from range, `chase` while a melee monster has not arrived, `angry` as `attack`, `idle` / `walk` / `follow` /
  `loot` never, `dead` on death, `any` always.
- Conditions: all stage 1 kinds are supported except rude-attacked (never fires, see decisions).
  `rangedAttacked` fires when hit by a back-row member; `attackersAtLeast` counts members targeting it;
  `slavesAtMost` counts its living slaves in the fight; `castTargeted` when a cast is aimed at it.
- Skill above max level: last level's values (contract A7), then the monster rules of the reference where the
  handler's file has a monster branch (`src->type == BL_MOB`).
- Summon Slave / Call Slave / Summon Monster add monsters to the fight the way stage 4's `rollJoiners` does, as
  `JoinEvent`s with a master id (240 + 135 + 16 lines). Slaves give exp and drops as the reference does. Metamorphosis swaps the monster. Emotion, Talk
  and Emotion On only emit an event for the screen (427 lines).
- Element attacks, status attacks and breath skills are `ratioSkill`s: about 45 of the 98 are one line each.

- [ ] Tests: `NPC_FIREATTACK` level 1 = 100%, level 3 = 300% (`npc/fireattributeattack.cpp:10`); `NPC_DARKCROSS`
  level 1 = 135% (`npc/crossofdarkness.cpp:16`); `NPC_SELFDESTRUCTION` deals the caster's current HP and kills it
  (`battle.cpp:6403–6404`); Anubis (id 1098) with HP under 20% casts Heal level 5 on itself (stage 1's fixture);
  a line with rate 2,000 fires about 20% of the times its condition holds (10,000 trials, ±1%); a monster's
  `AL_TELEPORT` on rude-attacked never fires; a teleport line in `attack` state removes an ordinary monster from the
  fight with no exp and is ignored by an MVP; a level-11 monster cast of a 10-level skill uses level 10 values.
- [ ] `pnpm sim` on the five maps of the risk table, before and after.
- [ ] Implement.

### Task 13: Skill tree and full skill rule screens

**Files:** `apps/mobile/src/screens/character/{SkillTreeScreen,SkillRulesScreen,RuleEditor}.tsx`, component tests;
`packages/game-core/src/rules/conditions.ts` (extended).

**Consumes:** stage 3's `SkillRule = { when: RuleCondition; then: RuleAction }`, `chooseAction`, the
`setSkillRules` command and its screen; stage 4's ally conditions (`allyHpBelow`); the registries; `skip-list.ts`.

**Produces:**
- `RuleCondition` kinds added (the existing six stay): `targetIsBoss`, `targetRaceIs`, `targetElementIs`,
  `targetSizeIs`, `targetHasStatus`, `targetLacksStatus`, `allyLacksStatus`, `allyDead`, `spheresAtLeast`,
  `inCombo` (skill id), `targetCasting`, `partnerAvailable` (ensembles), `zoneAbsent` (skill id), `fightStart`,
  and `all` (a list of conditions that must all hold).
- `RuleAction` of kind `skill` gains an optional `target: TargetSelector` — `'focus'` (default for attacks),
  `'self'`, `'lowestHpAlly'`, `'deadAlly'`, `'allyWithoutStatus'`, `'tank'` (the member most monsters target), [built as `RuleAction.pick` on the skill action, `fight/row-pick.ts`; definitions approved by the owner 2026-11-25, design 6.2]
  `'frontRow'`, `'backRow'`. A rule saved without it behaves as before.
- Skill tree screen in RO's layout: learned level, max level, prerequisites, points left, "not in this version"
  with the skip reason, reset (free, design 6.1).
- Rule editor: add, reorder by drag, enable / disable, choose level, copy the list to another character.
- No new command: `setSkillRules` and `resetSkills` exist since stage 3.

- [ ] Mockups approved by the owner first (Needs the owner 3).
- [ ] Tests: each new condition and selector has a unit test in game-core; the editor writes a rule list that
  `applyCommand` accepts; a skipped skill cannot be added to a rule; a rule list survives save and load.
- [ ] Implement.

### Task 14: Job change quests and Rebirth

**Files:** `jobs/job-change-table.ts`, `jobs/job-change.ts`, tests; `apps/mobile/.../JobChangeScreen.tsx`;
`tools/data-import/src/warps.ts` (one added edge); save migration.

**Produces:**

```ts
type JobChangeRow = { toJob: string; fromJob: string; minJobLevel: number; minBaseLevel: number
                      gender?: 'Male' | 'Female'; zeny: number; items: { itemId: number; amount: number }[]
                      waitMs: number; source: 'reference' | 'chosen'; note: string }
jobChangeTable: JobChangeRow[]
// Character gains: jobChange: { toJob: string; readyAtMs: number } | null
// Commands: { kind: 'startJobChange', characterId, toJob } | { kind: 'rebirth', characterId }
// Errors: 'jobLevelTooLow' | 'missingItems' | 'notEnoughZeny' | 'unspentSkillPoints' | 'alreadyChanging'
// Events: { kind: 'jobChangeStarted' } | { kind: 'jobChanged', characterId, job }
```

Rules:
- Items are taken from shared storage and zeny from the purse when the change starts. The timer is game time
  (`state.clockMs`), so it runs while the app is closed.
- While waiting, the character leaves its party and cannot fight [`jobChangeAwayDuringWait = true`,
  builder's call]: the wait is the test. It rejoins by hand afterwards.
- Unspent skill points block a change, as in RO (`npc/jobs/2-1/knight.txt:132`); the build plan normally leaves
  none.
- Waiting times are the owner's rule (design 6.9): 1 h, 4 h, 8 h [`jobChangeWaitMs`]. Changes on the transcendent
  path have no items and no extra wait: the 8 hours of Rebirth cover them (builder's call).
- Rebirth (`npc/jobs/valkyrie.txt:57`, `235`): base level 99, job level 50, a 2nd job, 1,285,000 zeny. After the
  wait: High Novice, base level 1, job level 1, 100 stat points, skills cleared, quest skills kept, gear taken off
  into storage (most of it has a level requirement), build plan kept. Transcendent job is fixed by the old 2nd job
  (Knight → Lord Knight), as in RO.
- Stage 3's stand-in is removed: the `changeJob` command is refused with `useStartJobChange`, and
  `jobChangeOptions(character, data)` now reads the table.
- Thief's and Archer's hand-in items drop only from Willow and Thief Mushroom; Thief Mushroom spawns only on the
  quest maps `job_thief1` (180) and `job_monk` (70), which no warp reaches. The importer adds one edge
  `moc_prydb1 ↔ job_thief1` so a party can farm it (builder's call; listed in the import report).

**Draft table — the owner edits this.** "Set 1 of n" means the real quest picks one of n lists at random; the
first is used. Zeny is the real fee where the quest has one.

> **Changed 2026-11-30 (owner: quest items from the reference only).** The four "chosen" rows below (Swordman,
> Acolyte, Priest, Assassin) now ask no item; their test is the wait. See `jobs/job-change-table.ts` and design 6.9.

| To | From | Job level | Zeny | Items to hand in | Wait | Source |
|---|---|---|---|---|---|---|
| Swordman | Novice | 10 | 0 | 1 Sword, 5 Red Potion | 1 h | chosen (real quest is an obstacle course) |
| Mage | Novice | 10 | 0 | 2 Jellopy, 3 Fluff, 1 Milk | 1 h | `npc/pre-re/jobs/1-1/mage.txt:558` (solution 1 of 4) |
| Archer | Novice | 10 | 0 | 13 Barren Trunk (26 points; 25 needed) | 1 h | `…/archer.txt:139–164` |
| Acolyte | Novice | 10 | 0 | 10 Green Herb, 5 Red Herb | 1 h | chosen (real quest is a pilgrimage) |
| Merchant | Novice | 10 | 1,000 | — | 1 h | `…/merchant.txt:329` (fee; the delivery is the wait) |
| Thief | Novice | 10 | 0 | 9 Orange Net Mushroom (3 points each = 27; 25 needed) | 1 h | `…/thief.txt:390–392`, `414–419` |
| Knight | Swordman | 40 | 0 | 5 each: Elder Pixie's Moustache, Wing of Red Bat, Orcish Voucher, Moth Dust, Reptile Tongue, Mane | 4 h | `npc/jobs/2-1/knight.txt:578` (set 1 of 2) |
| Crusader | Swordman | 40 | 0 | 10 each: Decayed Nail, Stinky Scale, Worn-out Prison Uniform, Daenggie; 1 Holy Water | 4 h | `npc/jobs/2-2/crusader.txt:220–238`, `902` (set 1 of 3) |
| Wizard | Mage | 40 | 0 | 10 Red Gemstone, 10 Blue Gemstone, 10 Yellow Gemstone | 4 h | `npc/jobs/2-1/wizard.txt:197` (set 1 of 2) |
| Sage | Mage | 40 | 30,000 | 50 Feather of Birds, 50 Fluff, 25 Iron Ore | 4 h | `npc/jobs/2-2/sage.txt:530–547` (set 1 of 3; or 70,000 zeny alone, `:519`) |
| Hunter | Archer | 40 | 0 | 5 Claw of Desert Wolf, 5 Trunk, 3 White Herb | 4 h | `npc/jobs/2-1/hunter.txt:484` (set 1 of 7) |
| Bard | Archer (male) | 40 | 0 | 1 Hinalle, 60 Trunk | 4 h | `npc/jobs/2-2/bard.txt:268`, `866` |
| Dancer | Archer (female) | 40 | 10,000 | 20 Sticky Mucus, 3 Jellopy, 5 Red Potion, 1 Shoes | 4 h | `npc/jobs/2-2/dancer.txt:292–310` (set 1 of 3) |
| Priest | Acolyte | 40 | 0 | 1 Rosary, 5 Blue Gemstone | 4 h | chosen (real quest is a pilgrimage and a zombie test) |
| Monk | Acolyte | 40 | 0 | 5 Sticky Mucus, 10 Earthworm Peeling, 20 Green Herb | 4 h | `npc/jobs/2-2/monk.txt:383` (set 1 of 7) |
| Blacksmith | Merchant | 40 | 0 | 1 Steel, 1 Rotten Bandage, 2 Blue Gemstone, 1 Arc Wand | 4 h | `npc/jobs/2-1/blacksmith.txt:586` (set 1 of 5) |
| Alchemist | Merchant | 40 | 50,000 | 7 Berserk Potion, 3 Medicine Bowl, 3 Empty Bottle, 1 Red Herb, 1 Yellow Herb, 1 White Herb | 4 h | `npc/jobs/2-2/alchemist.txt:174`, `257`, `1100` |
| Assassin | Thief | 40 | 0 | 1 Jur, 10 Venom Canine, 5 Poison Spore | 4 h | chosen (real quest is a quiz and a maze) |
| Rogue | Thief | 40 | 10,000 | 6 Blue Herb, 10 Skel-Bone, 10 Decayed Nail, 10 Horrendous Mouth | 4 h | `npc/jobs/2-2/rogue.txt:655`, `980` (set 1 of 3) |
| High Novice | any 2nd job, base 99 | 50 | 1,285,000 | — | 8 h | `npc/jobs/valkyrie.txt:57`, `235` |
| High Swordman … High Thief (6 rows) | High Novice | 10 | 0 | — | 0 | `valkyrie.txt` (instant in RO) |
| Lord Knight, Paladin, High Wizard, Professor, Sniper, Clown, Gypsy, High Priest, Champion, Whitesmith, Creator, Assassin Cross, Stalker (13 rows) | matching High 1st job | 40 | 0 | — | 0 | `npc/jobs/2-1a/LordKnight.txt:39` and the like |

Holy Water and Medicine Bowl are not sold by any imported shop; Task 15's supply shop sells them.

- [ ] Tests: the table has 39 rows and covers every job in `jobs.json` of stages `first` and `second`, both tiers,
  except the expanded jobs; every item id exists and can be obtained (a monster drops it, a shop sells it, or the
  supply shop does) — the test lists offenders; starting Knight with 4 of the 6 item kinds → `missingItems`,
  nothing taken; with everything → items gone, `readyAtMs = clockMs + 14,400,000`; `advance` past it → job is
  Knight, job level 1, Knight's tree learnable; Rebirth at base 98 → refused; at 99 / 50 with 1,285,000 zeny →
  High Novice after 28,800,000 ms with 100 stat points; a female Archer cannot start Bard.
- [ ] Review Focus 3 test: start a change, `serializeSave` → `parseSave`, `catchUp` 5 hours → changed.
- [ ] Implement; migration adds `jobChange: null` and `copiedSkill: null` to every character.

### Task 15: Arrow unlock; catalysts in shops and restock

**Files:** `tools/data-import/src/arrows.ts`, `packages/game-data/src/types/tables.ts` (`ArrowRecipe`),
`packages/game-core/src/arrows.ts`, `packages/game-core/src/shops/supply-shop.ts`, tests.

**Produces:**
- `arrow-crafting.json` from `reference/db/create_arrow_db.yml` (136 source items producing 21 of the 22 arrow
  types): `{ sourceItemId: number; makes: { arrowItemId: number; amount: number }[] }[]`.
- `{ kind: 'unlockArrow', arrowItemId, sourceItemId }` (design 6.6: crafted once): needs a character with Arrow
  Crafting in the roster, consumes one source item from storage, adds the arrow to `Account.unlockedArrows`.
  Errors: `noArrowCrafter`, `missingItems`, `alreadyUnlocked`. The one arrow no recipe makes (Holy Arrow, `Arrow_Of_Counter_Evil`) unlocks by handing in one of that arrow.
- An unlocked arrow type costs nothing, weighs nothing and never runs out; a locked type cannot be equipped.
  Other ammunition kinds (throwing weapons, 56 items) belong to expanded jobs and stay out, except Venom Knife.
- **Supply shop** (builder's call, because crafting is a non-goal and 22 of the 40 catalyst items are sold by no
  imported shop): every town's tool dealer also sells the items in `tuning.supplyShop`, at the reference's own
  buy price where it is a real price, otherwise at a price chosen here:

  | Item | Price | Used by |
  |---|---|---|
  | Red Gemstone, Yellow Gemstone | 600 (reference) | Stone Curse, Venom Dust, Sage zones, Dispell |
  | Bottle Grenade, Acid Bottle, Glistening Coat, Plant Bottle, Marine Sphere Bottle | 200 → **2,000** chosen | Alchemist skills |
  | Poison Bottle | 5,000 (reference) | Enchant Deadly Poison |
  | Holy Water | 20 → **200** chosen | Aspersio, Crusader's quest |
  | Medicine Bowl | 8 (reference) | Alchemist's quest |
  | Red / Yellow / White Slim Potion | 150 / 600 / 1,650 (reference) | Slim Potion Pitcher |
  | Blue Potion | 5,000 (reference) | Potion Pitcher level 5 |
  | Red Blood, Crystal Blue, Wind of Verdure, Green Live | 1,000 (reference) | Sage endows |
  | Cobweb | 184 (reference) | Spider Web |
  | Elemental converters (4) | 2 → **1,500** chosen | Elemental Change |

  Yggdrasil Berry, Yggdrasil Seed and Royal Jelly stay drop-only.
- Restock (stage 3, `RestockRule = { itemId; amount }`) already buys any item up to a set amount from the town's
  shops (`data.shopsOn(map)`); this task makes the supply shop one more source and adds a suggestion list, "what
  this character's rules use", to the restock screen.
- Stage 3 starts `account.unlockedArrows` as `[1750]`; that stays.

- [ ] Tests: `arrow-crafting.json` has 136 entries and 21 distinct arrows; unlocking Fire Arrow with a Flame
  Heart in storage works once and refuses twice; a Hunter with only Arrow unlocked cannot equip Silver Arrow; a
  party whose Wizard runs out of Blue Gemstones returns to town and comes back with the set amount; a Creator's
  restock buys Bottle Grenades and Acid Bottles from the supply shop at the tuned price.
- [ ] Implement.

### Task 16: Integration, speed, release 0.3.0

- [ ] Coverage test fully on: of the 344 skills, 283 registered (34 from stage 3 + 249 here), 54 skipped, 7 for
  stage 6 (or the owner's edited numbers).
- [ ] `pnpm typecheck`, `pnpm test` pass.
- [ ] `pnpm sim` party runs: a 12-member party of every 2nd job on `gl_knt02` for 8 game hours; a transcendent
  party on `abyss_03`. No `engineWarning` events. Kills, exp, deaths per hour into the release notes.
- [ ] Speed (design 6.7): stage 4's benchmark again with full skill rules — 8 hours, 5 parties, under 5 seconds on
  the reference phone. If it fails, the first lever is the measured-rate sample length in stage 4's tuning, not
  removing skills.
- [ ] Old save from 0.2.0 loads, characters keep jobs and skills, new fields are filled (Review Focus: migration).
- [ ] Whole-branch review (Opus), then release 0.3.0 with stage 3's release script. Tick "Stage 5" lines in
  `Task list.md`.

---

## Needs from earlier stages

None of this is in contract Part A. The names are the ones the stage 2, 3 and 4 plans use as written on
2026-11-20; Task 0 checks them against the code. The last three rows are not in those plans at all.

| From | Used here |
|---|---|
| Stage 2 Task 1 | `data.status(name)`, `data.skill(id)`, `data.skillByName(aegis)`, `data.skillTree(job)`, `data.mobSkills(mobId)`, `data.shopsOn(map)`. **Needed in addition:** each status entry carries `flags: string[]` (with `BossResist`), `states: string[]` (`NoMove`, `NoCast`, `NoAttack`), `fail: string[]`, `endOnStart: string[]` from `status.yml`; Task 1 adds them to the importer if absent. |
| Stage 2 Tasks 5–6 | `Combatant` (flat stat fields, `statuses`, `bonuses`, `monsterClass`), `rollHit`, `rollCritical`, `physicalDamage(attacker, defender, opts: { critical: boolean; skill?: SkillUse }, rng, data): number`, `magicalDamage(attacker, defender, skill: SkillUse, rng, data): number`, `SkillUse = { skillId; level; ratioPercent; hits; element }`. |
| Stage 2 Task 9 | `Encounter = { startedAtMs; nowMs; players: Combatant[]; monsters: Combatant[]; next: Record<string, number> }`, `stepEncounter`, the `attack` / `death` events. |
| Stage 2 Task 11 | `migrations: Record<number, (old: unknown) => unknown>`. |
| Stage 3 Task 6 | `registerSkill(skillId: number, handler: SkillHandler)`, `SkillHandler = { use(ctx: SkillContext): void }`, `hasSkillHandler`, `castTimeMs(skill, level, dex)`, `registerStatus(name, handler)`, statuses as `{ name; level; untilMs }`, `SkillRule = { when: RuleCondition; then: RuleAction }`, `chooseAction`, `approachMs(mob, targetRangeCells)`, the rest-rate tunables, commands `setSkillRules`, `resetSkills`. 34 1st-job skills registered. |
| Stage 3 Tasks 7, 9 | `RestockRule = { itemId; amount }` and the restock trip; `changeJob`, `jobChangeOptions(character, data)`. |
| Stage 4 Tasks 2–3 | `isFrontLine(member)`, `focusTarget(encounter)`, `forceTarget(monster, characterId)`, `onMonsterHit`, `rollJoiners(…): JoinEvent[]`, support skills on allies. |
| Stage 4 Tasks 6–7 | `measureRates(state, data, partyId): PartyRates` runs the real fight engine, so skills need no second implementation; the speed benchmark script. |
| **Not in any plan** | `SkillContext` fields: assumed `{ enc: Encounter; data: GameData; rng: Rng; caster: Combatant; target: Combatant \| null; skill: Skill; level: number; nowMs: number; emit(e: GameEvent): void }`. |
| **Not in any plan** | Fight-loop hooks: `stepEncounter` calls, in this order at each step, `tickStatuses`, `tickZones`, and — before a monster acts — `chooseMonsterSkill`. Task 0 adds the three call sites if missing. |
| **Not in any plan** | A `JoinEvent` (or an equal entry point) that can carry `masterId`, for slaves summoned by monster skills. |

## Where the design or the contract did not fit

1. **Contract A5** says a skill without a handler cannot be learned, but the reference gives passives no
   implementation at all. Solved by `registerPassive` (Task 4), which counts as a handler. A5 should say so.
2. **Design 6.9** lists Dancer as "only a test"; the real quest asks for items and 10,000 zeny
   (`npc/jobs/2-2/dancer.txt:292–310`), so they are used. Merchant's real quest asks for a fee, not items.
   Thief's mushrooms exist only on a quest map no warp reaches (one edge added in Task 14).
3. **Crafting is a non-goal**, but 22 of the 40 catalyst items the kept skills consume are sold by no imported
   shop and most are made only by crafting. Solved by the supply shop (Task 15), a builder's call the owner may
   prefer to answer differently (for example drops only).
4. **Design 6.3** (no regeneration outside rest) removes the point of several skills and statuses that speed up
   regeneration. They raise the rest rate instead; Moving HP Recovery is skipped.
5. **Design 6.2** says area skills hit every monster. Taken literally this also makes one-cell splash skills
   (Napalm Beat, Grimtooth) hit everything; kept as written, with `enemyAreaHitsAll` as the dial.
6. **Contract A3** has no place for statuses that outlive a fight, a waiting job change or a copied skill;
   `Character` gains `statuses`, `jobChange`, `copiedSkill` (fields may grow, per A3).
