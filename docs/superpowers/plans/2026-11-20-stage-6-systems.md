# Stage 6 — Systems Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** RO's long-term systems work: refine, card slotting, MVP bosses on real timers, pets, homunculus,
mercenaries, boxes that open, art for what the standard client lacks, and a picture behind each fight.

**Architecture:** Each system is a small module in `packages/game-core` driven by `Command`s and reported through
`GameEvent`s, reading the data stage 1 already generated (`refine.json`, `pets.json`, `homunculus.json`,
`mercenaries.json`) plus one new import (item groups). Homunculus and mercenaries are `Combatant`s of their own
kind in the same fight engine (contract A5); pets are bonuses only. Everything that RO makes the player repeat —
feeding, re-hiring, checking boss timers — is done by the engine.

**Tech Stack:** as stage 5. `tools/asset-extract` gains palette and map-image code; no new runtime dependency.

**Spec:** `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md` (sections 2, 6.6, 6.8, 6.10, 7, 11).
**Contract:** `docs/superpowers/plans/2026-11-20-roadmap-and-contract.md` Part A (A3 `bosses`, A5, A6, A7).
Values with a file and line were read from `reference/` at commit `dd073ca`, non-`RENEWAL` branch.

## Needs the owner

1. **Refine failure:** this plan destroys the piece and its cards on failure, as RO does. Say so if it should be
   milder (`tuning.refineFailure`).
2. **Pets do not fight** in the reference's default settings (`conf/battle/pet.conf`: `pet_attack_support: no`);
   they give their loyalty bonuses. Say so if pets should attack (`tuning.petsFight`).
3. **Backgrounds:** look at the three sample pictures Task 9 produces and pick the method.
4. Approve the mockups of the Refine, Card, Bosses and Companions screens before they are built.

## Risks, and the cheapest test that exposes each

| Risk | Cheapest early test |
|---|---|
| Rendering a still picture from RO's 3D map files (contract A7) is a project of its own. | Task 9 starts with a one-day spike on three maps. If no usable picture comes out, fall back at once to loading-screen art; the task is sized for the fallback. |
| Two more combatants per character (homunculus, mercenary) slow background parties and offline catch-up. | Task 4 ends with stage 4's speed benchmark, with 12 members each with a mercenary. Budget: at most 1.5× the time without. |
| Feeding and contracts worked out step by step make offline catch-up slow or wrong. | Task 4 defines upkeep as arithmetic over elapsed time (how many feedings, how much food, how many renewals), with a test that 8 hours in one step equals 8 hours in 1-second steps. |
| MVPs are trivial or impossible because boss rules are missing in stage 5's handlers. | Task 3's audit list: the 29 skill files of the six job lines in which the reference checks for a boss. One test per file before any boss balance run. |
| `Trinity.grf` may be encrypted or in a different format from `data.grf`. | First step of Task 8: open it with stage 1's `GrfArchive` and list it. Ten minutes. |

## Measured sizes

From `packages/game-data/data/` and the reference, 2026-11-20.

- **Refine:** 5 tables (armour, weapon levels 1–4), 10 steps each; 1,318 refinable items.
- **Cards:** 538 cards (449 dropped by some monster); 710 items with at least one slot.
- **Bosses:** 53 MVP monsters; 36 of them have a fixed spawn, on 45 map spawns (46 spawns carry the boss flag);
  respawn 60 to 1,440 minutes plus a random 10 or 60 minutes. 17 MVPs never spawn by themselves (quest and
  instance bosses) and stay out. 281 monsters are of class Boss, 292 are immune to status effects, 281 to
  knock-back, 7 to all skills.
- **Pets:** 57. Taming items: none is sold by a shop (drops only). Food: sold for 33 of 57. 43 have an accessory.
  54 of 57 bonus scripts are translated.
- **Homunculus:** 8 kinds (4 types × 2 looks), 16 skills, one exp table.
- **Mercenaries:** 44 in the data, 30 for hire (Archer, Lancer, Swordman × 10 grades) using 37 skills, most of
  them copies of player skills (`MS_BASH`, `ML_PIERCE`, `MA_DOUBLE`).
- **Item groups:** 62 groups in `db/pre-re/item_group_db.yml`; 37 items open one (`getgroupitem`); 10 more scripts
  mention groups in other ways.
- **Art gaps (stage 1):** 65 monsters without a sprite, 356 item icons missing.

## Global Constraints

- Contract A2: pure, deterministic, integer milliseconds, state is plain JSON, tunables in
  `packages/game-core/src/tuning.ts` with the name of who chose the value.
- Anti-goal (design 2): chores. No system in this stage may need a visit more often than the owner's own ten
  minutes a day; feeding, renewing and returning from a boss are automatic.
- A game that needs no server: boss timers, contracts and hunger run on game time in the save and are caught up
  offline.
- Art never enters git; `F:\ro-client` and `reference/` are read-only. A missing picture is reported, never fatal.
- Pre-Renewal only. Out: pet evolution, Homunculus S, enriched ores and Blacksmith Blessing (cash-shop items),
  instance and quest bosses.
- New state fields come with a save version bump and a migration. No Claude / AI attribution in commits. Parallel
  agents do not commit; each ticks its own lines in `Task list.md`.

## Review Focus

1. Refining or carding a piece that is being worn by a character in a fight, or that a background party's
   measured rates depend on: the change applies, derived stats are recomputed, the party's rates are re-measured.
   → Tasks 1 and 2 tests.
2. A boss killed while the app is closed, or a boss that respawns during a long absence: after catch-up the timer
   shows the right state, and an 80-hour absence does not kill the same boss more often than its timer allows.
   → Task 3 test.
3. No food, no zeny for a contract, or the Alchemist dead: upkeep stops quietly, nothing goes negative, the
   companion is not lost, the party is not held. → Task 4 test.
4. A box whose group refers to an item that does not exist in the data, or a box that opens into another box:
   the bad entry is skipped and reported at import; opening never loops. → Task 7 test.
5. A character whose job, hair style or dye has no art in any archive: drawn with the placeholder, the fight goes
   on. → Task 8 test.

---

## Order and parallel work

```
Tasks 1, 2 (gear)   Task 3 (bosses)   Task 4 (companion base) → Tasks 5, 6 (homunculus, mercenary)
Task 4b (pets, after 4)   Task 7 (boxes)   Tasks 8, 9 (art)                       → Task 10 (release)
```

Four agents can run at once: gear (1, 2), bosses (3), companions (4, 4b, 5, 6 — one agent, they share the base),
data and art (7, 8, 9). The only shared files are `tuning.ts`, the `Command` / `GameEvent` unions and the save
migration; each agent appends, the main agent merges and commits. Part B's task 4 (Pets) is split here into a
companion base (Task 4) and pets (Task 4b) because homunculus and mercenary need the base and pets barely do.

All game-core paths are under `packages/game-core/src/`.

---

### Task 1: Refine

**Files:** `gear/refine.ts`, test beside; `apps/mobile/src/screens/storage/RefineScreen.tsx`.

**Consumes:** `data.refine`, `EquipmentPiece` (contract A3), stage 2's `collectBonuses` (already applies refine
bonuses), stage 4's `measureRates`.

**Produces:**

```ts
refineInfo(piece: EquipmentPiece, data: GameData): { group: 'Armor' | 'Weapon'; weaponLevel: number | null
            nextLevel: number; ratePer10000: number; zeny: number; oreItemId: number; safe: boolean } | null
// Commands
{ kind: 'refine'; pieceId: ItemInstanceId; times: number; stopAtSafeLimit: boolean }
{ kind: 'combineOre'; oreItemId: 984 | 985; amount: number }      // 5 rough ore → 1 (npc/merchants/refine.txt:251–271)
// Errors: 'notRefinable' | 'maxRefine' | 'noOre' | 'notEnoughZeny'
// Events: { kind: 'refined'; pieceId; level } | { kind: 'refineFailed'; pieceId; itemId; lostCards: number[] }
```

Real rates, from `db/pre-re/refine.yml` (chance type `Normal`; as imported in `refine.json`):

| | +1 | +2 | +3 | +4 | +5 | +6 | +7 | +8 | +9 | +10 | Safe to | Fee | Ore |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Armour | 100 | 100 | 100 | 100 | 60 | 40 | 40 | 20 | 20 | 10 | +4 | 2,000 | Elunium |
| Weapon level 1 | 100 | 100 | 100 | 100 | 100 | 100 | 100 | 60 | 40 | 20 | +7 | 50 | Phracon |
| Weapon level 2 | 100 | 100 | 100 | 100 | 100 | 100 | 60 | 40 | 20 | 20 | +6 | 200 | Emveretarcon |
| Weapon level 3 | 100 | 100 | 100 | 100 | 100 | 60 | 50 | 20 | 20 | 20 | +5 | 5,000 | Oridecon |
| Weapon level 4 | 100 | 100 | 100 | 100 | 60 | 40 | 40 | 20 | 20 | 10 | +4 | 20,000 | Oridecon |

Rules:
- One try costs the fee and one ore. Phracon (200 zeny) and Emveretarcon (1,000 zeny) are bought on the spot at the
  reference's price (`npc/merchants/refine.txt:163`); Oridecon and Elunium come from drops and from `combineOre`.
- **Failure destroys the piece and the cards in it**, as the reference does (`breakRate` 10,000 on every unsafe
  step). (builder's call; `tuning.refineFailure: 'destroy' | 'downgrade' | 'keep'`, default `'destroy'`.)
- `times` and `stopAtSafeLimit` exist so "refine these 20 Knives to the safe limit" is one command, not 140 taps.
- Refining works from anywhere (no trip to a smith) and on worn pieces. A stackable piece of equipment becomes a
  unique `EquipmentPiece` on its first refine.
- Whitesmith's Weapon Refine (held back from stage 5): when a Whitesmith in the roster knows it, weapons up to
  the level the skill allows are refined with no fee and with the reference's job-level bonus to the rate. Read
  `skill_weaponrefine` (`skill.cpp:10593`) for both numbers when writing it; the best Whitesmith applies.
- Enriched ores and Blacksmith Blessing are in the data but have no source in this game; ignored.

- [ ] Tests: `refineInfo` for a +4 armour gives 6,000 / 2,000 zeny / Elunium / not safe; for a +7 level-1 weapon
  6,000 / 50 / Phracon; for a +5 level-3 weapon 6,000 / 5,000 / Oridecon; +10 → `maxRefine`. 10,000 seeded tries
  of armour +4 → +5 succeed 6,000 ± 150 times. A failed try removes the piece and its cards from the state and
  names them in the event. `times: 4, stopAtSafeLimit: true` on a +0 armour ends at +4 having spent 8,000 zeny and
  4 Elunium. No ore → `noOre`, nothing spent. `combineOre` with 9 rough Oridecon makes 1 and leaves 4.
- [ ] Review Focus 1: refine the weapon of a character in a live fight → its next attack uses the new attack; the
  party's `PartyRates` are marked stale.
- [ ] Implement; screen after mockup approval.

### Task 2: Card slotting

**Files:** `gear/cards.ts`, test beside; `apps/mobile/src/screens/storage/CardScreen.tsx`;
`tools/data-import/src/item-script.ts` (more statements).

**Produces:**

```ts
compatibleCards(piece: EquipmentPiece, storage: Storage, data: GameData): number[]      // card item ids
{ kind: 'slotCard'; pieceId: ItemInstanceId; cardItemId: number }
// Errors: 'noFreeSlot' | 'wrongSlot' | 'noSuchCard' | 'notEquipment'
// Event: { kind: 'cardSlotted'; pieceId; cardItemId }
```

Rules:
- A card fits when the piece has a free slot (`Item.slots` > cards already in it) and the card's own wearing
  place matches the piece's (`pc_insert_card`, `pc.cpp:5596`): weapon cards in weapons, shield cards in shields,
  and so on. No chance of failure.
- Slotting is permanent, as in RO: there is no card removal (builder's call; `tuning.cardRemoval = false`).
  The screen says so before confirming.
- A stackable piece of equipment becomes a unique `EquipmentPiece` on its first card. Combos are recomputed by
  stage 2's `collectBonuses`.
- `import-report.json` lists 107 item scripts the importer could not fully translate. This task sorts them by
  kind of statement, translates the kinds that cards and MVP drops use (expected: `autobonus` variants, `bonus`
  with conditions on refine or job), and writes the new coverage figure into the report. What stays untranslated
  is shown on the item as "effect not in this version".

- [ ] Tests: Anubis Card (4138) into a one-slot Guard → the piece holds `[4138]`, and stage 2's bonus test (30%
  less damage from race Angel) passes for a character wearing it; the same card into a weapon → `wrongSlot`; a
  second card into the one-slot Guard → `noFreeSlot`; the card leaves the storage stack; a two-card combo from
  `item-combos.json` turns on when the second card is slotted.
- [ ] Review Focus 1: slot a card into armour worn in a live fight → the next hit taken uses the new reduction.
- [ ] Implement; screen after mockup approval.

### Task 3: MVP bosses and timers

**Files:** `bosses/{timers.ts,hunt.ts,mvp-reward.ts}`, tests beside; `background/predict.ts` (one more alert
kind); `apps/mobile/src/screens/party/BossesScreen.tsx`.

**Consumes:** `spawns.json` entries with `boss: true` (stages 2 and 3 leave them out of ordinary fights), stage 4's
`shareExp`, `predictAlerts` and notification scheduling, stage 5's monster skills and status engine.

**Produces:**

```ts
type BossTimer = { map: string; mobId: number; respawnAtMs: number | null      // null = alive now
                   lastKilledAtMs: number | null; lastMvp: CharacterId | null; watched: boolean }
initBossTimers(data: GameData): Record<string, BossTimer>     // key `${map}:${mobId}`; 46 entries, all alive
bossIsUp(t: BossTimer, clockMs: number): boolean
// Party gains: bossOrder: { key: string; thenMap: string | null; auto: boolean } | null
// Commands: { kind: 'huntBoss'; partyId; key; auto: boolean } | { kind: 'cancelBossHunt'; partyId }
//           { kind: 'watchBoss'; key; watched: boolean }
// Events:   { kind: 'bossDefeated'; key; partyId } | { kind: 'mvp'; characterId; exp; itemId: number | null }
//           { kind: 'bossRespawned'; key }
```

Rules:
- **Timers.** A new game starts with every boss alive (builder's call). On death:
  `respawnAtMs = clock + respawnMs + rng.int(0, respawnVarianceMs − 1)` (`mob.cpp:1071–1073`). Timers run on game
  time, so they move while the app is closed. No two boss spawns share a key (checked in the data).
- **Sending a party (design 6.8).** `huntBoss` makes the party travel to the boss's map. Boss alive on arrival →
  one fight against the boss; its slaves come through its own skills, and the map's other monsters may join by
  stage 4's normal rules. Boss not alive → the party farms that map as usual until the boss respawns, then fights
  it at the next fight start. After the boss dies the party goes back to `thenMap` (where it came from). A wipe
  counts as any wipe (design 6.4); the boss is at full HP for the next attempt [`bossHealsBetweenFights = true`,
  builder's call].
- **`auto: true`** (builder's call, off by default): the party goes again by itself every time this boss respawns.
  The design's "the player sends a party when a boss is up" is the default; this is for the owner who is tired of
  it.
- **Who gets the MVP reward.** As the reference: the living party member with the highest damage dealt plus damage
  taken from the boss (`mob.cpp:2906–2927`) receives the boss's MVP exp (`mob.cpp:3445–3465`, scaled by the exp
  rate setting) and at most one MVP item: the boss's MVP drops are rolled in order and the first success ends the
  rolling (`mob.cpp:3470–3532`, `item_drop_mvp_mode: 0`). The item goes to shared storage like all loot. Ordinary
  exp and drops are shared as for any monster. Homunculus and mercenary damage counts for their owner.
- **Telling the owner.** The Bosses screen lists the 46 timers: alive, or time left, last MVP. A boss marked
  `watched` adds a `bossUp` alert to stage 4's `predictAlerts`, so a phone notification is scheduled for its
  respawn time when the app goes to the background — the time is known exactly at the kill. Inside the app a
  `bossRespawned` event shows a banner.
- **Boss immunities.** Already data: `class`, `immunities`, `detector`. Enforced in three central places — the
  status engine (statuses flagged `BossResist`, `status.cpp:10193`), `knockBack`, and the pipeline (the 7
  skill-immune monsters, `skill.cpp:2719`) — and in single handlers where the reference has a boss rule of its own.
  The audit: for each of the 29 files under `reference/src/map/skills/{swordman,mage,archer,acolyte,merchant,
  thief}` that mention `CLASS_BOSS`, `MD_STATUSIMMUNE` or `status_isboss`, one test that stage 5's handler does
  what that line says (Ankle Snare holds a boss a fifth as long, Steal and Coma fail, Dispell and Elemental Change
  fail, Turn Undead cannot kill outright).

- [ ] Tests: `initBossTimers` has 46 entries, Baphomet's key is `prt_maze03:1039`; killing it at clock 1,000 with
  the seeded roll sets `respawnAtMs` between 7,201,000 and 7,800,999 (120 minutes + up to 10); a fight where A
  deals 60% of the damage and B takes most of the hits picks by dealt + taken; Baphomet's MVP exp is 53,625 at 1×
  and 107,250 at exp rate 200; with a rigged roll that passes every MVP drop only the first is given; a party of
  dead members gets no MVP; Stun on Baphomet never lands; a `huntBoss` party arriving 30 minutes early fights map
  monsters first and the boss within one fight of its respawn, then returns.
- [ ] Review Focus 2: `catchUp` 80 hours with an `auto` hunt on a 2-hour boss → at most 40 kills, timers correct
  at the end; with the boss too strong → the 3-wipes hold stops the party once.
- [ ] The 29-file audit tests.
- [ ] Implement; screen after mockup approval.

### Task 4: Companion base — combatants and upkeep

**Files:** `companions/{types.ts,combatant.ts,upkeep.ts}`, tests beside; `fight/` targeting (small changes).

**Consumes:** stage 2's `Combatant` (kinds `'pet' | 'homunculus' | 'mercenary'` already exist), stage 4's
`focusTarget`, `shareExp`, `measureRates`; stage 5's skill pipeline and handlers.

**Produces:**

```ts
companionCombatant(owner: Character, c: Homunculus | Mercenary, data: GameData): Combatant   // id `${ownerId}:hom` / `:merc`
upkeep(state: GameState, data: GameData, fromMs: number, toMs: number): { state: GameState; events: GameEvent[] }
   // hunger, feeding, intimacy, contract ends and renewals for every character, as arithmetic over the interval
// tuning: companionsCountAsMembers = false   (builder's call: a party is still 1–12 characters)
```

Rules:
- A companion fights beside its owner: it attacks the party's focus target, can be targeted by monsters like a
  member of its owner's row, and uses its own skills through a fixed rule list per kind (builder's call; an editor
  can come later). When the owner dies the companion leaves the fight; it is back when the owner is.
- Companions do not take exp from the party: a mercenary earns none; a homunculus earns by the reference's rule
  (Task 5). Their kills count as their owner's for sharing and for the MVP reward.
- **Upkeep is automatic and is arithmetic, not simulation.** `advance` and `catchUp` call `upkeep` once per step
  with the elapsed interval. Food is taken from what the owner carries, then from shared storage; food is added to
  the owner's restock list automatically when a companion is obtained (and can be edited). Nothing here can hold a
  party: with no food or zeny the companion's upkeep simply stops and one `upkeepStopped` event is raised.
- **Nobody runs away** (builder's call; `tuning.companionsCanLeave = false`). In RO a starved pet or homunculus is
  lost for good; here intimacy cannot drop below 1.

- [ ] Tests: `upkeep` over 8 hours in one call equals 28,800 calls of 1 second (same state, same food used); a
  mercenary as a combatant has the HP, attack and attack delay of its data row; a monster with random targeting
  can pick the companion; the owner's death removes the companion from `encounter.players`.
- [ ] Review Focus 3 (three cases).
- [ ] Speed benchmark from the risk table; figure into the commit message.
- [ ] Implement.

### Task 4b: Pets

**Files:** `companions/pets.ts`, test beside; `apps/mobile/src/screens/character/PetWindow.tsx`.

**Produces:**

```ts
type Pet = { id: string; mobId: number; name: string; intimacy: number; hunger: number; accessory: boolean }
// Account gains: pets: Record<string, Pet>; tameOrders: { mobId: number; characterId: CharacterId }[]
// Character gains: petId: string | null
// Commands: { kind: 'orderTame'; characterId; mobId } | { kind: 'cancelTame'; mobId }
//           { kind: 'assignPet'; characterId; petId: string | null } | { kind: 'equipPetAccessory'; petId }
// Events: { kind: 'tameTried'; mobId; success: boolean } | { kind: 'petLoyal'; petId }
```

Rules:
- **Not a fighter.** Reference default (`pet_attack_support: no`, `pet_damage_support: no`). A pet gives the
  bonuses of its script, which the data already holds as effects with a `petIntimacy` condition (loyal = 910 and
  up, `pet.hpp:81`). (`tuning.petsFight = false`.)
- **Taming.** Taming items come only from drops. `orderTame` reserves one from storage; the next time that
  character's party starts a fight against that monster, the item is used on it. Chance per 10,000:
  `captureRate + (100 − HP%) × captureRate / 100` (`pet.cpp:1332`, the default with `pet_legacy_formula: no`), so
  the plain `captureRate` at full HP and up to double on a weakened monster. The item is used at fight start
  (builder's call; `tuning.tameAtHpPercent = 100`, lower it to let the party weaken the monster first at the risk
  of killing it). Success: the monster leaves the fight and a `Pet` with `intimacyStart` appears. No incubator is
  needed (builder's call).
- **Hunger and feeding.** Hunger falls by the pet's `fullness` every `hungryDelay` (60 s) (`pet.cpp:852–863`). The
  engine feeds when hunger first reaches `tuning.petFeedAtHunger = 25` or less (`PET_HUNGRY_HUNGRY`,
  `pet.hpp:88`; builder's call: the cheapest point). Any feeding at 75 or less gives the full `intimacyFed`; above
  75 it is halved and above 90 it is the overfeeding penalty (`pet.cpp:1652–1671`), so the engine never does
  either. Each feeding uses one food and adds `hungerIncrease`. With no food: at hunger 0, `intimacyHungry` every 20 s
  (`pet.cpp:865–876`), floored at 1.
- Owner's death: `intimacyOwnerDie` (−20 in the data). Accessory: needed for the bonuses, as the reference's
  `pet_equip_required: yes`; it is an item from drops or shops, put on once.
- 24 pets eat food no shop sells; the Pet window says where the food drops, and those pets are the owner's choice.

- [ ] Tests: Poring (id 1002; capture 2,000, fullness 3, fed +50, start 250): taming at full HP succeeds at 2,000
  per 10,000 and at 50% HP at 3,000; from hunger 100 the
  first feeding comes after 25 hunger ticks (25 minutes) and each later one after 7 ticks; reaching loyal from 250
  takes 14 feedings (intimacy 950), after which LUK +2 and critical +1 apply; without food intimacy stops at 1.
- [ ] Implement; window after mockup approval.

### Task 5: Homunculus

**Files:** `companions/homunculus.ts`, `skills/homunculus.ts`, `statuses/homunculus.ts`, tests beside;
`skills/merchant.ts` (the five skills held back from stage 5); `apps/.../HomunculusWindow.tsx`.

**Produces:**

```ts
type Homunculus = { kind: string; name: string; level: number; exp: number; hp: number; sp: number
                    maxHp: number; maxSp: number; stats: Stats; intimacy: number; hunger: number   // intimacy × 100, as the reference
                    skills: Record<number, number>; skillPoints: number; evolved: boolean; alive: boolean }
// Character gains: homunculus: Homunculus | null
// Commands: { kind: 'createHomunculus'; characterId } | { kind: 'evolveHomunculus'; characterId }
//           { kind: 'learnHomunculusSkill'; characterId; skillId }
```

Rules:
- **Getting one.** An Alchemist or Creator with Bioethics and Call Homunculus uses one Embryo, sold by the supply
  shop of stage 5 for `tuning.embryoPrice = 50_000` (design 6.10; price is the builder's). The kind is rolled
  among the 8 in the data. Call Homunculus is then automatic; Rest (vaporize) is on stage 5's skip list.
- **Fighter.** A combatant with the kind's base stats; each level adds a roll between `growthMin` and `growthMax`
  per stat, in tenths (`homunculus.cpp:526–533`). Level cap 99 (`homunc.conf`). It receives the full base exp of
  every monster it damaged, on top of what the party gets (`mob.cpp:3205–3206`). 16 skills, 4 per type, the last
  of each needing evolution and intimacy 910; handlers follow `reference/src/map/skills/homunculus/`.
- **Hunger.** −1 every `hungryDelay` (60 s) (`homunculus.cpp:946`); starts at 32 (`:1258`). The engine feeds when
  hunger reaches 25, inside the 11–25 band that gives the most intimacy, +1.00 per feeding
  (`homunculus.cpp:890–909`); a feeding adds 10 hunger and uses one of the kind's food item. Unfed: at hunger 0,
  −1.00 intimacy per tick, floored (Task 4).
- **Evolution.** Intimacy 911.00 or more (`homunculus_evo_intimacy_need: 91100`) and one Stone of Sage (item
  12040) from storage. Stats get the evolution rolls (`homunculus.cpp:619–622`), intimacy returns to 10.00.
- **Death.** A dead homunculus comes back through Resurrect Homunculus, or by itself at the owner's next town
  trip (builder's call).
- Also built here, from stage 5's stage-6 list: Bioethics, Call Homunculus, Resurrect Homunculus, and the two
  plant summons (Summon Flora, Summon Marine Sphere) as short-lived companions of kind `'mercenary'`-like
  combatants using Task 4's base and Plant Bottles / Marine Sphere Bottles from the supply shop.

- [ ] Tests: a new Lif has HP 150, SP 40, STR 17, INT 35 (data); after one level its HP grew by 60 to 100; hunger
  goes 32 → 25 in 7 minutes, then one feeding makes it 35 and intimacy +1.00; a Lif that hit a Zombie gets 50 base
  exp from its death; `evolveHomunculus` at intimacy 900.00 is refused, at 911.00 with a Stone of Sage it works and
  intimacy is 10.00; the fourth skill cannot be learned before evolution.
- [x] Implement; window after mockup approval. [Built 2026-11-25: learnHomunculusSkill 8ea74f6, skills in fights 92b3d26, window 8379f83. Urgent Escape skipped (walk speed), Castling keeps only its taunt, Summon Flora / Marine Sphere not built (need a party-side fighter kind). Skill choice is a builder's call (`companions/homunculus-turn.ts`).]

### Task 6: Mercenaries

**Files:** `companions/mercenary.ts`, `skills/mercenary.ts`, tests beside; `apps/.../MercenaryWindow.tsx`.

**Produces:**

```ts
type Mercenary = { mercId: number; hp: number; sp: number; contractEndsAtMs: number; kills: number }
// Character gains: mercenary: Mercenary | null
//                  mercenaryOrder: { type: 'Archer' | 'Lancer' | 'Swordman'; grade: number; autoRenew: boolean } | null
//                  mercenaryLoyalty: { Archer: number; Lancer: number; Swordman: number }
// Commands: { kind: 'hireMercenary'; characterId; type; grade; autoRenew } | { kind: 'dismissMercenary'; characterId }
// Errors: 'baseLevelTooLow' | 'notEnoughZeny' | 'loyaltyTooLow'
```

Rules, from the reference's hiring NPC (`npc/other/mercenary_rent.txt:48–87`) and item scripts:
- Grade g (1–10) needs base level `5 + 10 × g`, capped at 90 as the script intends, and costs `7,000 × g` zeny. Grades 8, 9 and 10 need
  loyalty 50, 100 and 300 with that guild. A contract lasts 30 minutes (`mercenary_create <id>,1800000`).
- Loyalty: +1 when a contract ends with the mercenary alive, −1 when it dies (`mercenary.cpp:310`, `315`).
- **Automated:** with `autoRenew` the same mercenary is hired again the moment the contract ends, wherever the
  party is, the fee taken from the purse (builder's call; `tuning.mercenaryRenewAnywhere = true`). Not enough zeny
  → no mercenary, the order stays and is tried again at each fight start. A dead mercenary is replaced the same
  way at the next fight start.
- Fighter through Task 4's base. 37 skills; those that copy a player skill (`MS_`, `ML_`, `MA_` names) reuse stage
  5's handler with the mercenary as caster; the `MER_` ones are small and follow
  `reference/src/map/skills/mercenary/`. Lex Aeterna only doubles a mercenary's normal attacks
  (`battle.cpp:1744–1745`).

- [ ] Tests: grade 3 needs base level 35 and 21,000 zeny; grade 10 needs level 90 (not 105), 70,000 zeny and
  loyalty 300; a contract started at clock 0 ends at 1,800,000 and, with `autoRenew` and enough zeny, a new one
  runs to 3,600,000 with loyalty +1; 8 hours of `catchUp` with `autoRenew` cost 16 fees; `MS_BASH` level 5 deals
  the same ratio as Bash level 5.
- [x] Implement; window after mockup approval. [Built 2026-11-25: handlers 1406e8a, turn 55bf7b7, window ba5dc00. MER_ESTIMATION and MA_REMOVETRAP skipped. Skill choice is a builder's call (`companions/mercenary-turn.ts`).]

### Task 7: Item groups (boxes)

**Files:** `tools/data-import/src/item-groups.ts`, `packages/game-data/src/types/item-group.ts`,
`packages/game-core/src/items/boxes.ts`, tests.

**Produces:** `item-groups.json` (62 groups: sub-groups with algorithm `Random`, `All` or the shared kind, each
entry item id, rate, amount); the importer turns `getgroupitem(IG_X)` into `Effect { kind: 'openGroup'; group }`
for the 37 box items and reports the other 10 group scripts. `openBox(state, data, rng, itemId, amount)` and the
command `{ kind: 'openBoxes'; itemId; amount }` (many at once; results go to shared storage, summarised in one
`boxesOpened` event). Ore Discovery (held back from stage 5) uses the reference's finding-ore group
(`IG_FINDINGORE`): its chance and call site are read in `mob.cpp` when written.

- [ ] Tests: 62 groups; Old Blue Box's group holds Red Potion at rate 12 (`item_group_db.yml:229–230`); opening
  1,000 Old Blue Boxes with a fixed seed gives 1,000 items, all from the group, in shares within 2 points of their
  rates; an Old Card Album gives exactly one card.
- [ ] Review Focus 4: a fixture group naming an unknown item → reported, entry skipped; a box that yields a box
  is not opened again by itself.
- [ ] Implement.

### Task 8: Fallback art from `Trinity.grf`; hair and clothes dyes

**Checked against the repo on 2026-11-25 (plan corrected in place).** The extractor half was already done by Codex
(`docs/superpowers/plans/2026-11-23-codex-parallel-work.md`): `03392ae` adds `Trinity.grf` to `GrfSet` as the lowest
priority, `3486fbc` writes `*.indices.png` palette-slot masks next to player sheets, `ac259a5` extracts the hair and
clothes palettes, `d78e817` adds dye controls to the viewer, `5a97945` fixes review nits. What was left, and is done
by this task's commit, is the game and app half.

**Files:** `packages/game-core/src/engine/command-look.ts` (+ test), `state/types.ts`, `save/validate.ts`;
`apps/mobile/scripts/copy-game-assets.mjs`, `src/data/asset-lookup.ts`, `src/render/sprite-cache.ts`,
`src/screens/character/{LookCard.tsx,look-view.ts}`, the fight scene, character card and party portrait.

**Produces:**
- `Trinity.grf` as the **lowest** priority fallback (contract A7), done by Codex. Coverage after it: monsters 939 of
  1,004 (65 gaps, unchanged), icons 55 recovered and 301 still gaps, player sheets 269 of 291, palettes 3,838 of
  3,924. **Correction:** the old line "none is a monster a party can meet" is wrong: the guardians 1829 and 1830
  spawn on `thor_v01`-`thor_v03` and have no sprite; they keep the placeholder.
- Dyes: the app offers only the **standard** client dyes from `data.grf` / `rdata.grf` (hair 1-8 for styles 1-31,
  clothes about 1-4 per job); the hundreds of custom palettes in the other archives are left out (builder's call).
  The copy script writes, per sheet with dyes, the palette-slot mask and a palette strip PNG (row n = palette n);
  the sprite cache recolours the sheet once at load (`dyePixels`), and anything that does not fit draws the
  sheet's own colours (Review Focus 5). Only the standard head styles 1-31 are copied into the app (the Trinity
  extra styles would only grow the bundle; Metro on web failed with EMFILE with them).
- `Character.hair.color` becomes selectable; `Character` gains `clothesColor?: number` (absent means 0, so no save
  version bump, the stage 5 convention; the validator names a bad value). Command `{ kind: 'setLook'; characterId;
  hairStyle?; hairColor?; clothesColor? }`, each a whole number 0-999, free (builder's call; RO charges dyestuffs,
  which is crafting). Status tab gains a Look card (style stepper, hair dye and clothes dye rows).

- [x] Tests: `Trinity.grf` priority and fallback (Codex, `tools/asset-extract`); `setLook` changes, refusals and save
  round trip; dye lookup falls back to the plain sheet; `dyePixels` swaps only masked pixels; Look card sends
  `setLook`.
- [x] Extraction run, coverage above. **Correction:** the "ten recovered sprites" check is ten recovered **icons**
  (no monster sprite was recovered); done by Codex in the viewer. Dyes checked by eye on the web build
  (`assets-out/stage6-task8-*.png`, not committed).

### Task 9: Fight backgrounds

**Checked against the repo on 2026-11-25 (plan corrected in place).** Nothing existed: the scene drew
`backgroundFor(map, inTown)`'s plain colour. Paths corrected: the app has no `src/fight/`; the component is
`apps/mobile/src/screens/fight/Background.tsx`.

**Files:** `tools/asset-extract/src/backgrounds/{gnd.ts,gat.ts,ground.ts,extract.ts}` (+ test), `jpeg-js` in the
extractor; `apps/mobile/scripts/copy-game-assets.mjs`, `src/data/asset-lookup.ts`,
`src/screens/fight/{Background.tsx,FightScene.tsx}`.

**Produces:** `assets-out/backgrounds/<map>.jpg` (480 × 336, quality 80, about 24 MB for all) for every map with
spawns, listed in `manifest.json` under `backgrounds`; maps without a ground file go to `gap-report.json`. The
client's `data\resnametable.txt` aliases are followed (`pvp_n_8-1` draws `prt_maze02`, `new_1-3` draws
`new_zone03`). Coverage: **343 of 343**. The scene draws the picture behind the sprites (`resizeMode="cover"`) and
keeps stage 3's plain colour underneath for a map without one or a picture that fails to load. Towns with spawns
(Prontera) get one too, shown while a party travels from there.

- [x] Spike (contract A7) on `prt_fild08`, `pay_dun00`, `gl_knt02`; pictures in `assets-out/backgrounds-spike/`
  (not committed):
  (a) the ground drawn straight from above from the `.gnd` (textures + lightmaps; no models, water or heights);
  (b) loading screens: **correction**, the client has 12 generic `loading00-11.jpg` (character art with the
  Gravity logo), none per map, so (b) cannot give a map its own backdrop;
  (c) the minimap: a flat grey walk/wall schematic, not usable as a backdrop.
  Builder's pick: (a). The owner still confirms (Needs the owner 3); switching later only changes the extractor.
- [x] Built (a) for all maps with spawns: the 20 × 14 ground-cell window with the most walkable `.gat` cells (rAthena
  `map.cpp:3285-3292`), so dungeons show floor, not the void around them.
- [x] Tests: GND / GAT parsing, drawing and window choice on made-up files; aliases; every wanted map is drawn or a
  gap (made-up archive, and the real `assets-out` manifest when present); the three spike maps plus an alias from
  the real client (skipped without it); the lookup asks for a picture only when drawn; a map without one draws
  nothing over the plain colour.

### Task 10: Integration and release 0.4.0

- [ ] `pnpm typecheck`, `pnpm test` pass; a 0.3.0 save loads with empty pets, no companions, 46 boss timers.
- [ ] `pnpm sim`: a 12-member party with mercenaries and one homunculus for 8 game hours; a boss hunt on
  `prt_maze03`. Speed benchmark of stage 4 still under 5 seconds for 8 hours and 5 parties.
- [ ] Phone check: refine a stack, slot a card, watch a boss notification arrive, open 100 boxes, change a dye.
- [ ] Whole-branch review (Opus), release 0.4.0 with stage 3's release script; tick "Stage 6" in `Task list.md`.

---

## Needs from earlier stages

Names are the ones the stage 2–5 plans use as written on 2026-11-20. The last four rows are in none of them.

| From | Used here |
|---|---|
| Stage 2 Tasks 1, 3 | `data.refine`, `collectBonuses(character, state, data)` applying refine, cards and combos; `EquipmentPiece` ids for unique pieces. |
| Stage 2 Task 10 / stage 3 Task 7 | Spawns with `boss: true` left out of ordinary fights. |
| Stage 4 Tasks 2, 6, 11 | `focusTarget`, `shareExp(kill: { mob; damageBy }, …)`, `measureRates`, `predictAlerts(state, data, horizonMs)` and its scheduling. |
| Stage 5 | Status engine with `BossResist`, `knockBack`, the skill pipeline, the supply shop (`tuning.supplyShop`), `stage6-list.ts`. |
| **Not in any plan** | Contract A3 names `bosses: Record<string, BossTimer>` but gives `BossTimer` no fields; Task 3 defines them. `createNewGame` must call `initBossTimers`. |
| **Not in any plan** | `shareExp`'s `kill` needs `tankedBy: Record<CharacterId, number>` next to `damageBy` for the MVP rule; the fight loop must record damage a monster deals per target. |
| **Not in any plan** | `collectBonuses` must evaluate the `petIntimacy` operand in effect conditions (it is in `pets.json` since stage 1), reading the character's pet. |
| **Not in any plan** | A way to mark a party's `PartyRates` stale from outside the party code: `invalidateRates(state, partyId): GameState` (refine, cards, companions). |

## Where the design or the contract did not fit

1. **Design 6.10** lists pets among fighters by implication ("with their real data"), but with the reference's
   default settings pets do not attack. Followed the reference; one tunable turns it around.
2. **Design 6.6** says cards and rare gear come only from drops, and crafting is a non-goal, yet taming items,
   24 pets' food, Oridecon and Elunium also exist only as drops. That is consistent, but it means some pets and
   high refines depend on farming specific monsters; the windows show where each item drops.
3. **Mercenary contracts are 30 minutes**, which is exactly the kind of chore the design forbids; solved by
   automatic renewal anywhere, which departs from RO (the scroll is bought in town).
4. **Contract A7** on backgrounds ("one still per map, if practical") cannot be judged before the spike; Task 9
   is written so the fallback is the plan and the render is the bonus. **Result (2026-11-25):** the render won;
   the loading-screen fallback turned out not to be per map at all (see Task 9).
5. **Part B** lists "Pets" as one task; it is split into the companion base and pets, and the seven skills stage 5
   held back are spread over Tasks 1, 5 and 7.
