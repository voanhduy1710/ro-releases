# RO Idle — design

Date: 2026-11-20. Status: approved by the owner on 2026-11-20 ("approve all, anything else you decide").

Lines marked **(my call)** were decided by the writer, not the owner. The owner can overrule any of them.

## 1. Intent

A personal idle game for one player (the owner), built out of love for Ragnarok Online. It should feel like
Pre-Renewal RO — the same jobs, stats, monsters, items, numbers, sprites and windows — but play like an idle game in
the style of *Idling to Rule the Gods*: you set things up, leave, and come back to progress.

The player owns a roster of up to 30 characters, groups them into parties, and sends each party to a map to farm exp
and loot. A session of about ten minutes is spent on gearing, spending stat and skill points, moving parties, and
managing storage.

## 2. Goals, non-goals, anti-goals

**Goals**

- Pre-Renewal rules and real RO numbers and names, taken from the rAthena reference (`C:\rAthena\reference`).
- Jobs from Novice through 1st, 2nd and transcendent (Lord Knight, Paladin, Champion and the rest).
- Up to 30 characters per account; many parties farming different maps at the same time.
- Progress while the app is closed (offline calculation) with no cap on time away.
- Android APK, portrait only, installed directly (no Play Store), with an in-app update popup.
- A Windows exe of the same game.
- Real RO sprites, sounds and window art, extracted from the owner's client at `F:\ro-client`.
- A save that is one text blob: local file, export/import, and later online save through Supabase.

**Non-goals (not in this design)**

- iOS. Multiplayer, trading between players, a player market.
- Guilds, War of Emperium, PvP.
- RO's story and side quests (job change quests are in, see 6.9).
- Crafting (forging, potion making). The one exception is the arrow unlock in 6.6.
- Renewal content and 3rd / 4th jobs.
- Expanded jobs (Ninja, Gunslinger, Taekwon, Star Gladiator, Soul Linker, Super Novice). **(my call)** They can be
  added after stage 6.
- An endless loop beyond RO's own Rebirth. Left open on purpose; the design must not block adding one later.

**Anti-goals**

- Chores. Thirty characters must not mean thirty times the bag management. Loot handling and storage are automatic.
- A game that needs a server to run. Everything works with no network; network is only for updates and online save.
- Distribution. The game contains GPL-licensed rAthena data and Gravity's art. It is for the owner's own devices
  only. The repository stays private and the art never enters git.

## 3. Constraints

- Language: TypeScript everywhere.
- Reference data is the rAthena clone (read-only). Pre-Renewal files live in `db/pre-re/` and `npc/pre-re/`, shared
  ones in `db/` and `npc/`. Formulas are C++ in `src/map/` (`battle.cpp`, `status.cpp`, `pc.cpp`, `skill.cpp`,
  `mob.cpp`), inside the non-`RENEWAL` branches.
- Art source is `F:\ro-client`: `data.grf` (2.6 GB, 97,395 files) and `rdata.grf`. Both were opened and test files
  extracted on 2026-11-20; they are standard GRF version 0x200, not encrypted. `data.grf` is larger than 2 GB, so file
  offsets must be read as unsigned 32-bit. File names inside are Korean in code page 949.
- This PC has Node 22 and pnpm 11. It has no Java and no Android SDK yet; both are needed to build an APK locally.
- Project rule (`C:\rAthena\CLAUDE.md`): the owner's lists of points are tracked in `Task list.md`.
- No Claude or AI attribution in commits or pull requests.

## 4. Approaches considered

| | A. One web UI, wrapped | B. Orca's way (chosen) | C. Godot engine |
|---|---|---|---|
| Phone | Capacitor around a web app | Expo / React Native | native export |
| Exe | Electron | Electron | native export |
| Language | TypeScript | TypeScript | GDScript or C# |
| Trade-off | least work, less native feel | native phone feel, more work | best graphics, no TypeScript, hard to test automatically |

The writer recommended A. **The owner chose B**, the same setup the Orca app uses: an Expo / React Native app for the
phone and an Electron app for Windows.

Inside B, the screens are built once: the React Native UI also runs inside the Electron window through
`react-native-web` (Orca's mobile app ships the same library). This was offered as the default and the owner did not
object; it is not yet an explicit yes.

## 5. Architecture

A pnpm workspace in `C:\rAthena` with these parts:

| Part | What it is | Depends on |
|---|---|---|
| `packages/game-core` | All game rules as pure TypeScript. No screen code, no file access, no clock of its own. Given a state, a time step and a seeded random source, it returns the next state and a list of events. | `game-data` types |
| `packages/game-data` | Game data as JSON, generated from the reference. Never edited by hand. | — |
| `tools/data-import` | Reads rAthena YAML / txt / scripts and writes `game-data`. | reference clone |
| `tools/asset-extract` | Reads the GRF archives and writes PNG sprite sheets, animation timing JSON, UI images and sounds. | `F:\ro-client` |
| `apps/mobile` | Expo / React Native app: screens, fight scene, save files, updater. | `game-core`, `game-data`, extracted assets |
| `apps/desktop` | Electron shell that shows the same UI and adds the exe updater. | `apps/mobile` web build |

Why the split: the same rules must run in four situations — the fight on screen, parties in the background, the
offline calculation, and automated tests on a PC. Keeping rules free of screen code makes all four the same code.

**Fight scene drawing (my call):** `@shopify/react-native-skia`, which draws the same way on Android and in the
Electron window.

**Item scripts.** Item, card and equipment effects in the reference are small rAthena scripts
(`bonus bStr,3;`, `bonus2 bSubRace,RC_Angel,30;`). `data-import` translates them into structured effect records at
import time; `game-core` never parses script text. Effects the importer cannot translate are listed in a report so
they can be handled one by one. The same applies to monster skill lines in `mob_skill_db.txt`.

**Assets and git.** Extracted art is written to a git-ignored folder and bundled into the APK and exe at build time.
Only sprites the game uses are extracted.

**Matching data to art. (my call)** The reference gives ids and internal names; the client's own tables (its lua /
lub files inside the GRF) say which sprite file belongs to which id. The extractor uses those tables. `data.grf` is a
standard kRO client from January 2020, so Pre-Renewal content is expected to be complete, but gaps are allowed: a
missing sprite gets a visible placeholder and is written to a gap report, and the build does not fail.

## 6. Game rules

Unless a rule below says otherwise, the game follows Pre-Renewal rAthena behaviour with rAthena's default settings
(base level cap 99, stat cap 99, ASPD cap 190, exp sharing only between members within 15 levels).

### 6.1 Roster and parties

- 12 character slots at the start. Each further slot costs 1,000,000 zeny, up to 30.
- Owner 2026-12-01: the first character is always allowed. Creating any further character needs at least one
  existing character at base level 30 or above; both engine and UI enforce this. Existing saved rosters stay intact.
- Owner 2026-12-01: allocate the 48 starting stat points by hand in Make Your Character (hexagon, table, +/−).
  Every stat starts at 1; normal Pre-Renewal stat costs and cap apply (pc.cpp:8803; player.conf:114).
  char.cpp:1459-1460,2811 supplies the modern 48-point grant; the old pre-2012 30-point/paired 1–9 rules
  (char.cpp:1437-1458) are not used. Every point that can still buy a raise must be spent before Create is enabled;
  a remainder no raise can use (1 point) stays as unspent stat points. Owner follow-up:
  remove the build-plan picker entirely from creation; a new app character starts with an empty plan. Existing
  saved plans stay unchanged, and the existing later editor remains at Party → Roster → character → Build plan.
  The optional explicit plan command remains compatible with earlier callers.
  Tapping a triangular STR/AGI/VIT/INT/DEX/LUK label around the hexagon raises that stat by one; the table and
  hexagon update immediately. Minus lowers/refunds and Reset returns all stats to 1. Every touch area is ≥44 dp.
- A character has gender, hair style and hair colour; worn headgear shows on the sprite.
- Zeny is one account-wide purse. **(my call)**
- A party has 1 to 12 members. A character is in at most one party. Any number of parties can exist and each farms
  its own map.
- Leaving a party that is in a fight loses that fight (moving a member out, disbanding the party, deleting a member, a
  member starting a job change that takes it away): every member still standing dies and pays the death penalty, and
  the party wipes to its town. (Owner decision, 2026-11-25.)
  - The wipe streak becomes the old one plus 1 and is kept: the same change does not reset it. (Approved 2026-11-30.)
  - A party calculated by rates, offline included, loses only if a seeded draw puts it inside a fight at that moment,
    with the chance of its measured share of time in fights. (Approved 2026-11-30.)
  - Sending the party to another map or home, and starting or calling off a boss hunt that moves it, during a fight
    loses that fight the same way (deaths, companions, wipe streak + 1, the seeded draw for a party calculated by
    rates); the party then sets out for the new map from its town once served. A command that changes nothing (the
    party already farms that map) loses nothing. (Owner decision O2, 2026-11-30.)
  - A command that throws the rates away first (a join, rename, gear, restock, rule change...) does not make a leave
    after it free: until the party is measured again, the draw uses the share of time in fights of its last rates.
    (Owner decision O3, 2026-11-30.)
- Joining a party that is in a fight loses nothing (owner, 2026-11-30). The fight runs on without the newcomer, who gets
  nothing from it and fights from the next one. If that fight is lost, the newcomer goes to town with the party and
  pays no penalty. A member who joined and leaves again during the same fight is a member leaving. A party calculated
  by rates is measured again with the newcomer from that moment. **(how the newcomer is handled is my call)**
- Stat and skill resets are free and unlimited (for now).
- Each character has a build plan: an order for stat points and an order for skill points. Points gained on level up
  are spent from the plan automatically, also while the player is away. A plan can be copied to another character.
  Gear is always changed by hand. (Approved 2026-11-20.)

### 6.2 Fights

- There is no walking and no map on screen. A party at a map meets one monster after another.
- The time between fights comes from how crowded the map is: the real spawn count for that map divided by its real
  walkable area (both in the reference).
- Extra monsters can join a fight. The chance rises with crowding, and follows the monster's real behaviour flags:
  aggressive kinds join by themselves, assist kinds join when their own kind is being fought, passive kinds never
  join. The exact formula is left to the builder and must be tunable.
- The whole party fights the same monster. Area skills (Storm Gust, Magnum Break and the like) hit every monster in
  the fight.
- Timing is real RO timing: attack speed, cast time, skill delay. A game-wide rate setting multiplies exp and drops
  (starts at 1×).
- Positions are abstract. **(my call)** Ranged attackers and casters get free time before a melee monster reaches
  them, based on the monster's real walk speed and the attacker's range. Monsters choose targets by their real AI
  mode; tanking skills such as Provoke matter.
- Each character has an ordered list of skill rules with conditions, for example "Heal when an ally's HP is under
  50%", "Storm Gust when 3 or more monsters", "use a White Potion when own HP is under 30%". The first rule whose
  condition holds is used.
- A skill rule may aim at the **tank**, the **front row** or the **back row** (owner decision, 2026-11-25). The tank
  is the member the most monsters are going for; while no monster goes for anyone it is the first front-row member.
  Rows are the reach split: a fighter whose reach is at most 3 cells (`frontLineMaxCells`) stands in front. A
  support skill aimed at a row picks among the allies of that row; an attack aimed at a row goes at the party's
  focus target if it stands in that row, else at the first monster of that row.
- Homunculus and mercenary skills (owner decisions, 2026-11-25): the reference leaves their use to a client-side AI
  script, so the choice orders are ours and are approved as built (`companions/homunculus-turn.ts`,
  `companions/mercenary-turn.ts`; tunables in `tuning.ts`). A mercenary does not use Berserk by itself
  (`mercenaryUsesBerserk`, off by default; it empties the mercenary's SP), nor Scapegoat (`mercenaryUsesScapegoat`, off),
  and it lays a trap only when none of its own traps is on the field. A dead homunculus cannot learn skills: the Learn
  button is disabled with the reason and the engine refuses the command.
- Monsters use their real skills from the reference.
- The rule list exists from stage 3 in a small form (potion and basic skill rules) with the same interface that
  stage 5 extends, so nothing is rebuilt later. **(my call)**
- Pace: faithful RO pace is the baseline (real exp tables, real timing). The rate setting is the only pacing dial;
  there is no target time to level 99. This follows the owner's "real RO numbers for now".

### 6.3 Rest and regeneration (owner's rule, replaces RO's)

- There is no regeneration while standing or fighting. **(my call, from "regen follows another rule")**
- Between fights a character sits when a rule says so (for example "sit when SP is under 20%"). After 10 seconds of
  sitting, HP and SP regenerate at 4% of maximum per second, so a full rest takes at most 35 seconds. The party waits
  for its sitting members.
- Owner 2026-12-11: new characters start with: Red Potion below 30% HP, First Aid below 60% HP, sit below 70% HP, sit
  below 20% SP (was sit below 90% HP; first set to 50% HP, raised to 70% the same day). Existing characters keep their
  rules.
- RO's passive recovery skills (Increase HP Recovery, Increase SP Recovery, Spiritual Cadence) raise the 4% rate.
  **(my call)** The amounts are left to the builder and must be tunable.

### 6.4 Death

- A dead character loses 1% exp, as in RO.
- If the whole party dies it goes back to town, is healed, and travels back to the map by itself.
- After 3 wipes in a row the party stays in town and the player gets an alert. (Approved 2026-11-20.)
- A single dead member can be revived by a party member's Resurrection or a Yggdrasil Leaf; otherwise they stand up
  at the party's next rest. **(my call)**

### 6.5 Travel

- Any party may go to any map at any time. There are no unlocks.
- Travel costs 2 minutes for every map on the shortest route, using the reference's real warp connections.
- Each party's town is the closest town to its farming map. **(my call)** Trips to town cost the same travel time
  each way.
- **City list (owner, 2026-11-30):** a Kafra-style list of every town, opened by the Warp button on the Fight screen;
  one tap sends the watched party to that town to stay (`sendPartyToTown`). It uses the travel rules above unchanged
  (2 minutes a map, Kafra teleports when the party uses them and the purse pays). Owner 2026-12-01:
  the city list works only while standing in a town; elsewhere disabled with “Go to a town first”. It never loses
  or cuts a fight. Ayothaya, Brasilis, Gonryun, Louyang and Moscovia have direct city-list links from any town
  (and back), one map / 2 minutes with no priced Kafra edge, hence no fee. This deliberately departs from the
  reference's Alberta ships and 10,000 zeny outbound fee (npc/cities/ayothaya.txt:61, brasilis.txt:27,41,
  gonryun.txt:105, louyang.txt:75, moscovia.txt:82), as confirmed by the coordinator: no ship fee or Alberta detour.
  Normal field routing still uses the reference graph.

### 6.5a Start of the game (owner, 2026-11-30)

The owner's eight points, in order:

1. Create character.
2. It is automatically a Novice.
3. It starts in the Novice Training Grounds.
4. That map exists: the Pre-Renewal training field `new_1-3` with its real spawns (10 Poring, 10 Drops, 10 Lunatic,
   10 Chonchon, 5 Fabre; npc/pre-re/jobs/novice/novice.txt:4278-4281, 4298). The client has its art (`new_1-1` to
   `new_1-4` extracted from F:/ro-client). The party's home is `new_1-1`, where a Pre-Renewal character is made
   (conf/char_athena.conf:116); a wipe sends it there and it walks back (2 maps).
5. It farms the training ground with the same idle fight loop as any map. No town's warp leads in: once the party
   leaves, it cannot go back, as in RO.
6. Choosing a job (Status, "Choose a job") warps the character's party at once and for free to the town of that job's
   guild, as Hanson does at the end of the training (novice.txt:3376-3728): Swordman Izlude, Mage Geffen, Archer
   Payon, Acolyte Prontera, Merchant Alberta, Thief Morroc; the 2nd jobs to their guild's town (Knight, Crusader,
   Priest, Monk Prontera; Wizard Geffen; Sage, Rebirth and every transcendent job Juno; Hunter Hugel; Bard, Dancer
   Comodo; Blacksmith Einbroch; Alchemist Al De Baran; Assassin, Rogue Morroc). Table: `jobs/job-guilds.ts`.
   Owner 2026-12-01: choosing or clearing this goal is town-only. A Novice's first choice is also allowed in
   `new_1-1`..`new_1-4`, between fights only; an active encounter or background fight must finish first.
   Elsewhere the buttons are disabled with “Go to a town first”; there is no confirm-and-lose path.
7. The job change asks the real requirements (job level, Basic Skill 9 for a Novice, the quest's hand-in items and
   fee from the reference) as a checklist; each missing item shows the maps that drop it (best chance per monster
   first, with a Farm button) and the towns that sell it.
8. A city list makes going to any town one tap (see 6.5).

### 6.6 Loot, storage, weight, consumables

- Everything that drops is picked up and goes straight into one storage shared by all characters. This replaces the
  earlier idea of an autoloot list.
- Storage is unlimited: no slot limit and no stack limit. It has search, sort and filters, and rules to auto-sell
  chosen items to NPCs. **(auto-sell is my call)** No auto-sell rule is on by default; nothing is sold unless the
  player sets a rule.
- Plain items stack. Equipment that is refined, carded or otherwise unique is stored as its own piece with its own
  id, from stage 2 on. **(my call)** Storage screens and the save must cope with tens of thousands of entries.
- Weight still applies to what a character carries — equipment, potions, gemstones — with RO's 50% and 90% limits.
  Because loot does not go to bags, a party only returns to town to restock.
- Potions and other consumables are bought from NPCs at real prices and restocked automatically on a town trip, up
  to an amount the player sets per character. A party that runs out returns to town by itself.
- Arrows: each arrow type is unlocked by crafting it once. After that it is unlimited and weighs nothing.
- Skill catalysts (Blue Gemstone and similar) are consumed and must be bought.
- Economy: NPC shops with real prices, selling loot to NPCs, no player market. Cards and rare gear come only from
  drops.

### 6.7 Background and offline progress

- Only the party being watched is animated. Every other party advances by calculation.
- When the app opens after being closed, every party is advanced by the time away, with no cap.
- Method: the engine runs fights without drawing, much faster than real time, to measure a party's rates on its map
  (kills, exp, drops, consumables used, deaths per hour). Those rates are applied over the elapsed time in chunks,
  and re-measured whenever something changes the outcome: a level up, running out of potions, a town trip, a wipe.
  Exact chunking is left to the builder.
- Owner 2026-12-11: catch-up never drops time; all owed time is calculated in slices in the background, yielding to
  the screen between them, with progress shown on the Welcome back notice. The old 8-second cut-off is gone.
- Owner 2026-12-11 (offline rewards = online rewards): a homunculus's chance of dying by rates comes from following it,
  in the measurement, from the end of the sample until it dies, at most 30 more minutes out
  (`tuning.measureHomunculusLifeMs`). One still alive after that counts as time out with no death; its HP at that
  moment is not counted as part of a death (it made a sturdy Amistr die by rates in a third of the hours where it
  nearly never dies blow by blow).
- Owner 2026-12-11 (offline rewards = online rewards): a mercenary dies in the background as in a watched fight: its
  chance of dying comes from the measurement (with `autoRenew` followed for 30 more minutes out, every death counted;
  without it, up to its first death). When it dies it leaves (loyalty −1); with `autoRenew` a new one is hired at the
  next chunk start, the fee paid; without it the party's rates are measured again at once, without the mercenary.
  Before this a mercenary never died by rates.
- Rates made stale by a level up are measured again after a wait as long as the time the party has spent in the
  background so far, at least 10 minutes: measures at 10, 20, 40, 80, 160, 320 minutes, … **(owner's call,
  2026-11-30: the middle setting of `docs/superpowers/plans/2026-11-30-catchup-8h-rootcause.md`)** Before, the wait
  tripled (10, 30, 90, 270, then 810 minutes), and a party that kept levelling ran on rates of a lower level for the
  second half of an 8-hour catch-up, which paid a level 30 Swordman on pay_dun00 about 7% too little exp. Doubling
  halves that (−3.6%, the same as measuring every 10 minutes) and keeps the number of measurements small; up to
  12 measurements per bench party in 30 days (the tests' cap is 15, it was 10).
- Target: 8 hours away with 5 parties is calculated in under 5 seconds on a mid-range phone. **(my call)**
- The game does not run while the app is closed. Phone notifications for "party wiped" and "restock failed" are
  scheduled from predictions made when the app goes to the background. **(my call)**

### 6.8 Bosses

- MVP bosses have their real respawn timers. The player sends a party when a boss is up.

### 6.9 Job change and Rebirth

- Job change is a quest reduced to: collect the items, hand them to the NPC, wait some hours, done.
- The reference has the real quest for every job (`npc/jobs/`, `npc/pre-re/jobs/`). Where the real quest asks for
  items (Archer, Mage, Merchant, Thief and most 2nd jobs) those items are used. Where it is only a test and hands in
  nothing the player farms, the owner (2026-12-01) now asks 20 each of 2–3 simple training-ground drops:
  Swordman Jellopy + Clover; Acolyte Clover + Fluff; Priest all three; Assassin Jellopy + Fluff.
  These are owner-selected hand-ins, not the reference quests. The items come from the actual `new_1-3` spawns
  (novice.txt:4278-4281,4298): Poring Jellopy (db/pre-re/mob_db.yml:161), Lunatic Clover (:2943),
  training Fabre `FABRE_` 1184 Fluff (:8632), Clover (:8642). The checklist shows counts, the training source
  and reachable farm maps; the training grounds cannot be re-entered after leaving.
- Owner 2026-12-11: the character keeps its party: it leaves the fight while it waits and is put back in the same
  party (wherever that party is) when the wait ends; if the party is gone or full it stays out. Rejoining a fighting
  party is not a loss (owner rule 2026-11-30). A character alone in its party: the emptied party is removed as
  always, its settings (name, map, town, Kafra, roam; boss queue stopped) are kept with the change, and the party
  is made again under the same id on its map (no trip, no fee) when the wait ends.
  When several members all leave for a job change, whichever finishes first makes the party again from the last
  leaver's settings and the others join it as they finish.
- The player first chooses the job to work toward; that warps the party to the guild's town (6.5a point 6). Built in
  stage 5 Task 14 (the table, the wait, Rebirth); the choice, the guild towns and the farm hints were added
  2026-11-30.
- The tests, mazes and quizzes become the waiting time: 1 hour for a 1st job, 4 hours for a 2nd job, 8 hours for
  Rebirth. **(my call)** The writer drafts the full table in stage 5 and the owner edits it.
- Rebirth follows RO: base 99 / job 50 → High Novice → transcendent job, with RO's zeny cost.

### 6.10 Systems included from the reference

Refine, card slotting, pets, homunculus and mercenaries, with their real data. Homunculus needs an embryo, which in
RO is crafted; here it is sold by an NPC. **(my call)**

## 7. Screens

Portrait only. A tab bar at thumb reach: Fight, Party, Character, Storage, More.

- **Fight:** monsters at the top, the party's sprites below, damage numbers, then a status row per member (HP, SP,
  current action), then the loot and exp log. With up to 12 members the status rows become a compact grid that
  expands on tap. A switcher at the top changes which party is watched. A Warp button opens the city list (6.5).
- **Party:** list of parties, members, target map, travel and restock settings.
- **Character:** RO-style status, equipment, skill tree and skill rule windows.
- **Make Your Character:** manual 48-point stat allocation, plus/minus and a live hexagon/table; Create stays
  disabled until every usable point is spent, the name is valid, and the level-30 roster rule allows another character.
  No plan picker; triangular hexagon labels raise stats, with table minus buttons and Reset.
- **Storage:** the shared storage, shop, Refine and card slotting. Owner 2026-12-02: compact RO windows;
  Usable / Equipment (Weapon, Armor) / Ammo / Pets / Misc / Premium, no All tab and no shop card sales.
  Plain unworn copies share a visual stack while their equipment ids remain distinct. Select quantities or many
  item types for one confirmed sale; worn gear is never sold and refined/carded gear needs the extra tick.
  Stack transfers to a character are atomic and obey the existing carry restrictions and weight limit.
- **Items:** another view of the account's shared inventory, opened from Storage. Owner 2026-12-02:
  Usable / Weapon / Armor / Card / Premium / Misc, with the same quantities and multi-select. This adds no second
  inventory to the save. Equipment stays shared and is equipped from Character.
- **More:** Settings: version/build date, existing updater, Connect (RO LogOn), local save/load/export/backups,
  online save/load with explicit conflicts, read-only server rates, working display preferences, draft legal/terms/
  privacy pages and repository release notes. Owner 2026-12-02: boss hunts open from Fight, Refine/Cards from
  Storage; Debug and its routes exist only in development. Owner 2026-12-02 ("Yes, add music"): a Sound window with
  Sound and Music switches and a Music volume slider (default on, 50%). Background music is the client's BGM: the
  watched party's map track from `data\mp3NameTable.txt`, the login track (`bgm\01.mp3`) on creation, one looping
  track with a short crossfade, paused while the app is in the background, silent when no music was bundled.
  Display and sound preferences are device-local and outside the game save; save remains v4.
  Owner 2026-12-01: remove About, including its dead code.

The look uses RO's real window art. The sketch in the conversation showed layout only; the owner asked for a better
UI, so each screen gets a real mockup for the owner's approval before it is built.

Map backgrounds: RO maps are 3D models, not pictures. What is shown behind a fight is left open (see 11).

## 8. Save

- The save is the whole game state as JSON, compressed and base64-encoded into one text blob, like the owner's
  example file. It carries a version number, and every later version can read older saves.
- Local: written automatically (every minute and when the app goes to the background **(my call)**) and on a
  "save local" button. Export and import as text.
- Online (stage 7): Supabase, with a "save online" button and an automatic upload every 15 to 30 minutes. Phone and
  exe share one save; the newest wins, and the app warns before overwriting a newer save.

## 9. Updates

- **Phone:** on start and on "check for updates", the app asks GitHub Releases for a newer version tag with an APK
  attached, shows a popup, downloads the APK and hands it to Android's installer. This is Orca's method.
- **Exe:** `electron-updater`, as Orca's desktop app does.
- Every APK must be signed with the same key or Android refuses the update. The key is created once and kept out of
  git.
- GitHub serves release files without a login only from public repositories, and this repository must stay private.
  Where releases are hosted is left open (see 11).

## 10. Stages

Approved by the owner. Each stage ends with something that runs. Each gets its own implementation plan.

| # | Stage | Result | Rough time |
|---|---|---|---|
| 1 | Foundations | workspace, data importer, asset extractor | 1–2 weeks |
| 2 | Rules core | stats, damage, hit / flee, ASPD, elements, exp, drops, checked against real RO numbers | 2–3 weeks |
| 3 | First playable APK | one character, Novice and 1st jobs, fight screen, gear, potions, weight, travel, local save, update popup | 3–4 weeks |
| 4 | Roster and parties | parties of 12, many parties, background and offline calculation, shared storage, slot buying | 3–4 weeks |
| 5 | All jobs | 2nd and transcendent skills, skill rules, area skills, job quests, Rebirth | 6–10 weeks |
| 6 | Systems | refine, cards, MVPs, pets, homunculus, mercenary | 4–6 weeks |
| 7 | Exe and online save | Windows build, Supabase save | 1–2 weeks |

About 5 to 7 months in total. Stage 5 is the largest: several hundred skills, each with its own logic.

Stage 3 runs before some later pieces exist, so it uses stand-ins **(my call)**: job change is instant at job level
10 until the quests arrive in stage 5 (done: stage 5 Task 14 replaced it, and the stand-in command is refused since),
and the fight backdrop is a plain colour until open point 2 is settled. The
update popup needs open point 1 (where update files are hosted) answered before stage 3 can finish.

Skills that have no meaning in this game (Teleport, Warp Portal, Vending, Hiding outside combat and the like) are
listed for the owner at the start of stage 5 and left out with their agreement.

## 11. Open points

For the owner, none of them blocking stages 1 and 2:

1. Where update files are hosted while the repository is private. Needed before stage 3 finishes.
2. What is shown behind a fight (loading-screen art, minimap art, or one rendered still per map).
3. Whether to include the TrinityRO server's custom sprites (`Trinity.grf`) or only the standard client's.
4. The `C:\rAthena\PAT` file is gone, so pushing to GitHub does not work until it is put back.

## 12. Left to the builder

- Internal data shapes and file layout inside each part.
- The crowding formula and the extra-monster formula (tunable).
- Chunking of the background and offline calculation.
- Sprite sheet format and how animation timing is stored.
- How the APK is built (local Android SDK or a cloud build).
- Test approach, as long as stage 2's formulas are checked against known RO values.
