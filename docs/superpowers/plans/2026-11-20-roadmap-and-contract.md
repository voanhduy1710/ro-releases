# RO Idle — roadmap and shared contract

Date: 2026-11-20. This file sits above the per-stage plans. It fixes what every stage must agree on (names, shapes,
rules of the code) and lists every task of every stage in one place.

**Spec:** `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md`.
**Formula notes:** `docs/formulas/pre-renewal-core.md`.

| Stage | Plan file | State |
|---|---|---|
| 1 Foundations | `2026-11-20-stage-1-foundations.md` | built |
| 2 Rules core | `2026-11-20-stage-2-rules-core.md` | planned, 12 tasks |
| 3 First playable APK | `2026-11-20-stage-3-first-playable.md` | app software built; Android/device/release gates pending (SDK step skipped) |
| 4 Roster and parties | `2026-11-20-stage-4-roster-and-parties.md` | planned, 12 tasks |
| 5 All jobs | `2026-11-20-stage-5-all-jobs.md` | planned, 17 tasks |
| 6 Systems | `2026-11-20-stage-6-systems.md` | planned, 11 tasks |
| 7 Exe and online save | `2026-11-20-stage-7-exe-and-online-save.md` | planned, 6 tasks |

A later stage's plan is checked against what the earlier stages actually produced before it is built, and corrected
in place. Stage 1 already showed why: it found things no plan could have known (see "Known facts from stage 1").

## Part A — Shared contract

Every plan obeys this part. A plan that needs to change it changes this file in the same commit.

### A1. Workspace

```
packages/game-data    generated JSON + its types (stage 1). Loaders take a directory (Node only).
packages/game-core    all rules. Pure TypeScript: no fs, no timers, no Date.now(), no Math.random(), no React.
tools/data-import     reference → game-data (stage 1)
tools/asset-extract   GRF → assets-out (stage 1)
tools/sim             command-line runner of game-core, for balance checks and speed tests (stage 2)
apps/mobile           Expo / React Native app (stage 3)
apps/desktop          Electron shell around the web build of apps/mobile (stage 7)
```

Package names are `@ro-idle/<folder>`. Imports use the `.ts` extension. TypeScript is strict with
`noUncheckedIndexedAccess`. Tests are vitest files next to the code (`x.test.ts`).

### A2. Rules of game-core

1. **Pure and deterministic.** Same state, same data, same inputs → same output, on phone, exe and PC. Every random
   roll comes from the `Rng` in the state (`packages/game-core/src/rng.ts`).
2. **Time is an integer number of milliseconds of game time.** The engine is told how much time passed; it never
   reads a clock.
3. **Integer maths where the reference uses it.** rAthena truncates on integer division; copy that, in the same
   order of operations, or the numbers drift from real RO.
4. **Data comes in through `GameData`**, built once from parsed JSON objects. game-core never reads a file.
5. **State is plain JSON-serialisable data** (no classes, Maps, Dates or functions inside `GameState`), because the
   save is the state.
6. **No rAthena script text is interpreted at run time.** Only typed `Effect` records from game-data.
7. **Tunables live in one file**, `packages/game-core/src/tuning.ts`, each with a comment saying who chose the
   value (owner's rule, or builder's call).

### A3. Core types (names are fixed; fields may grow)

```ts
// ids
type CharacterId = string          // 'c1', 'c2' …
type PartyId = string              // 'p1' …
type ItemInstanceId = string       // 'i1' … for unique equipment pieces

// data
type GameData                      // indexed, read-only view over game-data; createGameData(files): GameData

// state — the save
type GameState = {
  version: number                  // save format version, for migrations
  clockMs: number                  // game time since the save was created
  rngState: number
  settings: { expRate: number; dropRate: number; debug: boolean }   // rates in percent; 100 = 1×
  account: Account
  characters: Record<CharacterId, Character>
  parties: Record<PartyId, Party>
  bosses: Record<string, BossTimer>                 // key: `${map}:${mobId}`; fields are fixed by stage 6
}
type Account = { zeny: number; slots: number; storage: Storage; unlockedArrows: number[]; autoSellRules: AutoSellRule[] }
type Storage = { stacks: Record<number, number>; pieces: Record<ItemInstanceId, EquipmentPiece> }
type EquipmentPiece = { id: ItemInstanceId; itemId: number; refine: number; cards: number[] }
type Character = {
  id: CharacterId; name: string; gender: 'Male' | 'Female'; hair: { style: number; color: number }
  job: string; baseLevel: number; jobLevel: number; baseExp: number; jobExp: number
  stats: Stats; statPoints: number; skillPoints: number; skills: Record<number, number>
  equipment: Partial<Record<EquipSlot, ItemInstanceId>>
  carried: Record<number, number>                    // consumables carried, item id → amount
  hp: number; sp: number
  buildPlan: BuildPlan; skillRules: SkillRule[]; restock: RestockRule[]
  partyId: PartyId | null
}
type Party = {
  id: PartyId; name: string; members: CharacterId[]
  targetMap: string | null; town: string
  location: string                                   // the map it is on; while travelling, the one it set out from (stage 3 Task 7)
  activity: PartyActivity                            // idle | travelling | fighting | resting | restocking | held
  encounter: Encounter | null                        // live fight; null when not fighting
  wipeStreak: number
}
```

### A4. Engine entry points (game-core's public face)

```ts
createGameData(files: GameDataFiles): GameData
createNewGame(seed: number): GameState

/** Player actions. Never throws for a rule violation; returns why it was refused. */
applyCommand(state: GameState, data: GameData, command: Command): { state: GameState; error: CommandError | null }

/** Step every party forward. `watch` parties are simulated blow by blow and report events; others are advanced by
 *  measured rates (stage 4), sampled over whole cycles from full HP and SP to full again, so that time away earns
 *  the same as watching (item 307, 2026-12-24). A party with no sit rule that uses its HP and SP up over hours is
 *  measured in stretches from the HP and SP it really has, which go down while it is away; once some hours of its
 *  whole lives are known, it is paid at their mean and loses as regularly as they did. In
 *  stages 2–3 every party is simulated blow by blow. */
advance(state: GameState, data: GameData, dtMs: number, watch?: PartyId[]): { state: GameState; events: GameEvent[] }

/** Offline progress (stage 4): advance by a long time, return what happened in summary. */
catchUp(state: GameState, data: GameData, elapsedMs: number): { state: GameState; summary: CatchUpSummary }

computeDerived(character: Character, state: GameState, data: GameData): Derived   // ATK, HIT, FLEE, ASPD, max HP…

serializeSave(state: GameState): string      // JSON → gzip → base64
parseSave(text: string): { state: GameState } | { error: SaveError; detail: string }   // reverses it, migrates old versions
```

`Command` and `GameEvent` are discriminated unions (`{ kind: 'equip', … }`, `{ kind: 'damage', … }`). The app
animates and logs from `GameEvent`s only; it never looks inside an `Encounter` to decide what to draw.

Owner request 2026-12-02 (Norvane ideas), updated 2026-12-03: Optional active `Party.bossQueue` / `Party.roam`
configurations use exact encounter events even while unwatched; the background wrapper reports their offline
summaries. Parties without active automation keep the existing rate simulation and pins. Named lists, loadouts
and saved parties are optional fields, first released with save v5 (0.3.0); older releases answer a v5 save with
"update the game". Offline and online share reward rules and rates; the welcome-back summary remains. Retired optional bank fields are ignored and dropped when old v4 saves load. Automatic queue/roam
transitions preserve wipe streaks and use existing hunt, routing, entry and equipment/assignment rules.
`CommandResult.notices` reports partial preset application and is not saved as game state.

### A5. Fights

- A fight is a **discrete-event simulation**: each combatant has a "next action at" time; the engine jumps from one
  action to the next. No fixed tick. This is what makes fast background and offline calculation possible.
- `Combatant` is one shape for players, monsters, pets, homunculus and mercenaries: derived stats, HP / SP, element,
  race, size, statuses, pending cast. Damage functions take two `Combatant`s and never ask what kind they are, except
  where the reference does (player-only penalties, monster-only rules).
- Skills are implemented as **handlers** registered by skill id in `packages/game-core/src/skills/`, one file per job
  line. A skill with no handler cannot be learned in the UI (shown as "not in this version"). A passive skill
  counts as handled when it is registered as a passive: either a pure bonus picked up by `collectBonuses`, or a
  handler with the hooks it needs.
- Statuses (buffs, debuffs, ailments) are handlers by status name in `packages/game-core/src/statuses/`.

### A6. App

- State store: one zustand store holding `GameState`, the `GameData`, and the event feed. Screens read from the
  store and send `Command`s; they contain no game rules.
- Game loop: on each animation frame, `advance(state, data, realDtMs)`. When the app returns from the background or
  starts, `catchUp` with the wall-clock gap (stage 3 uses a simple capped `advance` loop until stage 4 brings
  `catchUp`).
- Wall-clock time enters only here: the app measures elapsed real time and hands it to the engine.
- Data: the generated JSON is bundled into the app at build time and turned into `GameData` once at start.
- Art: a script copies what the app needs from `assets-out/` into `apps/mobile/assets/game/` (git-ignored). The
  renderer goes through `manifest.json`; a missing sprite draws a visible placeholder.
- Drawing: `@shopify/react-native-skia` for the fight scene; ordinary React Native views for windows.

### A7. Decisions made here (builder's calls, the owner can overrule)

| Topic | Decision |
|---|---|
| Update hosting (design open point 1) | GitHub Releases on the **public** repo `voanhduy1710/ro-releases` (owner 2026-11-30; replaces the private repo with a built-in read-only token). Neither app carries or reads a token; unauthenticated checks are limited to 60 requests an hour. |
| Fight background (open point 2) | Stage 3: plain colour by map type. Stage 6: one still picture per map, rendered once from the client's map files, if that proves practical; otherwise the client's loading-screen art. |
| `Trinity.grf` (open point 3) | Used only as a fallback for icons and sprites missing from the standard archives. |
| Kafra travel | Kafra and similar town-to-town teleports are added to the map graph as ordinary connections (2 minutes, plus their real zeny price). |
| Baby jobs | Not in the game. |
| Monster skill above the skill's max level | Use the last level's values, then apply the monster-skill rules of the reference where they exist. |
| Time between fights | `searchMs` from map crowding, defined in stage 2 Task 10: 3.8 s on `prt_fild08`. |
| Towns | A map counts as a town by its `town` flag; `morocc` lacks the flag in this reference (`moc_ruins` has it), so stage 3 pins the exception list in a test. |
| Save cadence | Local autosave every 60 s and when the app goes to the background. |
| APK build | Built on this PC (JDK 17 + Android SDK installed in stage 3), no cloud build service. |

### A9. Hooks between stages (agreed in the consistency review, 2026-11-20)

Things one stage's plan needs from another that no single plan owned. The owner of each is named.

| Hook | Shape | Owner |
|---|---|---|
| Fight-loop call sites | `stepEncounter` calls `tickStatuses`, `tickZones`, then `chooseMonsterSkill` before a monster acts. As built in stage 3: `tickStatuses(enc, nowMs, step: FightStep)` - the third argument carries events, the random source and the `FightWorld` | stage 2 Task 9 leaves them empty; stage 3 Task 6 and stage 5 Tasks 1, 3, 12 fill them |
| `SkillContext` | `{ enc: Encounter; data: GameData; rng: Rng; caster: Combatant; target: Combatant \| null; skill: Skill; level: number; nowMs: number; emit(e: GameEvent): void; step: FightStep }` (`step` added when built: the helpers of `skills/pipeline.ts` need it) | stage 3 Task 6 |
| `FightWorld` | what a fight may read and change outside its encounter (`character(id)`, `zeny()`, `spendZeny`, `takeCarried`, `rebuilt(fighter)`); `advance` passes one made by `worldOver(draft, data)`; without it players only attack | stage 3 Task 6 |
| Damage records | `Encounter.damageBy` and `Encounter.tankedBy` | stage 2 Task 9 |
| `JoinEvent.masterId` | optional id of the monster that summoned the joiner | stage 4 Task 3 |
| `BossTimer` fields, `initBossTimers` | defined by stage 6 Task 3 (built 2026-11-23). Timers are stored lazily: a boss with no entry in `bosses` is alive and was never killed, so `createNewGame` keeps `bosses` empty and no migration needs the data. Read with `bossTimer(state, data, key)` / `bossTimers(state, data)`; 45 MVP spawns | stage 6 |
| `petIntimacy` in effect conditions | `evalAmount` returns 0 when the character has no pet out | stage 2 Task 3 (the 0), stage 6 (the real value) |
| `invalidateRates(state, partyId)` | marks a party's measured rates stale after gear, refine, card or companion changes | stage 4 Task 6 |
| Extra `Character` fields | `statuses`, `jobChange` (with optional `partyId`, the party to go back to when the wait ends, and optional `party`, the settings to make a solo party again; left out = none, no migration; owner 2026-12-11), `copiedSkill`, companions — added by the stage that needs them, each with a save migration; `jobGoal` (optional, left out = none, no migration; start of the game 2026-11-30) | stages 5, 6 |
| Web twins | every native-only module gets a `.web.ts` twin so the exe build keeps working | whichever stage adds the module |

### A8. Known facts from stage 1

- Generated data: 1,004 monsters (703 with skills), 6,169 items, 1,228 skills, 46 jobs, 1,265 maps, 3,461 warps,
  3,911 spawns, 186 shops. 97.1% of scripted items are fully translated into `Effect`s; the rest are in
  `import-report.json` and keep `fullyTranslated: false`.
- Not imported yet: the status database (`db/pre-re/status.yml`), item groups (box contents), Kafra teleports,
  job-change quest requirements.
- `packages/game-data` loaders use Node `fs`; the phone needs the JSON bundled instead.
- 408 monster skill lines cast above the skill's max level.
- `bonus bAtkRate` does nothing on a Pre-Renewal server and is left untranslated on purpose.
- Sprites: monsters have a front and a back view plus mirrors; many use layers with scale, rotation and alpha, so the
  renderer must support all of those. 65 monsters (guardians, Emperium, treasure chests) have no sprite; 356 item
  icons are missing. Head and body are joined through anchor points carried in the JSON.
- `Job.baseAttackDelay` is the swing time (attack motion) in ms; the time between two attacks is twice that:
  500 = one attack per second = ASPD 150.

## Part B — Every task of every stage

One line each. Detail, interfaces and tests are in the stage's own plan.

### Stage 2 — Rules core (2–3 weeks)

Result: `pnpm sim` runs a character against a map's monsters with real RO numbers and prints kills, exp and drops
per hour.

1. Import the status database; `GameData` with indexes.
2. Characters: creation, stat point costs, job-level bonuses, exp and level up, skill points.
3. Equipment and effects: wearing rules, collecting item / card / combo / refine effects into one bonus set.
4. Derived stats: ATK, MATK, HIT, FLEE, DEF, MDEF, critical, perfect dodge, ASPD, max HP / SP, weight limit.
5. Physical damage: hit, critical, base damage, size, defence, element, race / size / element modifiers, masteries.
6. Magic damage.
7. Monsters as combatants; monster normal attacks.
8. Rewards: exp with rate setting, drop rolls, level-difference rules that Pre-Renewal has.
9. Fight engine: one character against one or more monsters, normal attacks, death.
10. `advance`, `applyCommand` (first commands), `createNewGame`.
11. Save: `serializeSave` / `parseSave` with version and migration hook.
12. `tools/sim` command and a speed benchmark.

### Stage 3 — First playable APK (3–4 weeks)

Result: an APK on the owner's phone: one character, Novice and 1st jobs, fighting on a chosen map, with gear, potions,
travel, local save and the update popup.

1. Android build tools on this PC; Expo app skeleton; portrait lock; a signed APK that installs.
2. Data and art into the app: bundling, copy script, manifest loader.
3. Sprite renderer: actions, layers, mirroring, head on body, damage numbers.
4. UI kit from RO's window art; mockups of every stage 3 screen approved by the owner before the screens are built.
5. Store and game loop; background / foreground handling.
6. Rules: Novice and 1st-job skills (35 of them), the small form of cast time / delay / SP cost / timed buffs
   that those skills need, small skill-rule list, consumables, weight, sit-and-regen rule, death penalty.
7. Rules: travel (2 minutes per map), town, shops, automatic restock.
8. Screens: Fight, Character (status, equipment, skills, rules), Storage (simple), Map picker, More.
9. Character creation; stand-in instant job change.
10. Local save: autosave, export / import text.
11. Updater: release check, download, install; release script; signing key handling.
12. Release 0.1.0 and install on the phone.

### Stage 4 — Roster and parties (3–4 weeks)

Result: many characters in parties of up to 12, several parties farming at once, progress while the app is closed.

1. Roster: up to 30 characters, buying slots.
2. Party rules: targeting, monster target choice, support skills on allies, exp sharing, loot to shared storage.
3. Extra monsters joining a fight, from map crowding and monster behaviour.
4. Party wipe, return, the 3-wipes hold.
5. Build plans: automatic stat and skill points; copying a plan.
6. Background parties by measured rates.
7. Offline catch-up and its summary; speed target.
8. Shared storage screen: unlimited, search, sort, filters, auto-sell rules.
9. Party screens: list, members, map, restock; compact 12-member fight view; party switcher.
10. Kafra connections in the map graph.
11. Notifications for "party held" and "restock failed".
12. Release 0.2.0.

### Stage 5 — All jobs (6–10 weeks)

Result: every 2nd and transcendent job playable with its skills; job change by quest; Rebirth.

1. Status engine: buffs, debuffs, ailments, durations, resistances — extending stage 3's `statuses/registry.ts`.
2. Cast time, delays, SP and item costs, ammunition, catalysts; area and ground skills in an abstract fight —
   extending stage 3's `skills/pipeline.ts`, not starting new files.
3. List of skills with no meaning in this game, for the owner's approval.
4. Skills by job line: Swordman line; Mage line; Archer line; Acolyte line; Merchant line; Thief line (six tasks).
5. Monster skills.
6. Full skill rule editor and skill tree screens.
7. Job change quests: table draft for the owner, timers, hand-in; Rebirth.
8. Arrow unlock; catalysts in shops and restock.
9. Release 0.3.0.

### Stage 6 — Systems (4–6 weeks)

Result: the long-term systems of RO.

1. Refine. 2. Card slotting. 3. MVP bosses and timers. 4. Pets. 5. Homunculus. 6. Mercenaries.
7. Item groups (boxes). 8. Fallback art from `Trinity.grf`; hair and clothes dyes. 9. Fight backgrounds.
10. Release 0.4.0.

### Stage 7 — Exe and online save (1–2 weeks)

Result: the same game as a Windows exe that updates itself, and one save shared with the phone through Supabase.

1. Web build of the app. 2. Electron shell and portrait window. 3. Installer and self-update.
4. Supabase project, login, save table with access rules. 5. Save online / load online, automatic upload, conflict
warning. 6. Release 1.0.0 for both.
