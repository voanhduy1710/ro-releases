# Cards and gear whose effects are not in the game yet: the plan

Written 2026-12-26 on branch `after-030-cards`, corrected the same day after its review (the counts were made again after
the repairs). A plan only: no code of it exists. The first page is for a player.

## In plain words

Some cards and some gear promise things the game does not do yet. A card that should stun a monster never stuns it. A
card that should give you back SP for every kill gives you nothing. Until now the game did not say so, and a card
cannot be taken out again.

From the next version the game tells you: in the item window, in the shop, in the list of gear to wear, and before you
put a card in for good. It says either that nothing of the card works yet, or which part is missing.

How many are there? Of the 436 cards you can find, 242 work in full, 72 work in part, and 122 do nothing yet. Of the
723 weapons, armour and accessories you can find, 109 lack a part and 36 have no working special effect. Their attack
and defence always count.

We would like to bring the missing effects in five steps:

1. **Staying power and exp.** HP or SP back per kill or per hit, draining HP, faster recovery while sitting, stronger
   healing, more exp from some monsters, and skills lent by a card. Hunter Fly, Vitata, Zombie, Sohee and Marine Sphere
   belong here.
2. **Stun, freeze, poison and the others**, when you hit or when you are hit. Savage Babe, Marina, Metaller, and the
   Stun, Freezing and Poison arrows.
3. **Spells that go off by themselves.** Turtle General, Dark Lord, Bongun, Wanderer.
4. **Extra drops**, such as the food and juice cards, also while you are away.
5. **The big and the odd ones.** Baphomet hitting everything around, Orc Lord and Maya sending damage back, short
   boosts such as Vanberk.

A few effects will probably never come, because they have no meaning here: walking faster on the map, seeing hidden
monsters, breaking the armour of monsters. The game will go on saying so on those cards.

Some missing parts are drawbacks. Ghostring should slow your recovery, for example, and today it does not. When its step
comes, such a card gets a little weaker, as in the original game. A few cards stop the recovery of their wearer
completely. We suggest that only the wearer pays for that, and that the rest of the party never waits longer than today.

You do not need to do anything. A card you already own or wear starts to work by itself when its step is out.

---

## 1. What was counted, and how

Source: `gearEffects` in `packages/game-core/src/equipment/effect-use.ts`, over the game data of 2026-12-26. "To be had"
means dropped by a monster that stands on a map, sold by a shop, or in a box that can be had. Sets and pets are not in
the table (section 6).

| | All | To be had | works in full | a part missing | nothing works | no effect at all |
|---|---|---|---|---|---|---|
| Cards | 520 | 436 | 242 | 72 | 122 | 0 |
| Weapons | 696 | 382 | 123 | 83 | 31 | 145 |
| Armour, accessories | 1,134 | 341 | 174 | 26 | 5 | 136 |
| Ammunition | 78 | 34 | 13 | 4 | 6 | 11 |

The review of 25 December counted 82 dead cards. The number here is higher, because skills lent by a card and better
healing from groups of items count as well. What an item takes from its wearer when it comes off is not counted
(section 5).

Two faults that the review found were repaired before this count. Resistance against petrifying was never read, because
the gear says `Stone` and the rules asked for `StoneWait`; nine items to be had needed it, Medusa Card first of all. A
test now lets a monster cause every status that gear resists. And Veteran Axe counted as complete, although seven of its
eight effects need smithing skills that are not in this version; a condition that nobody can meet now counts as missing.

The engine has one list of effect kinds (`equipment/bonus-homes.ts`, 130 kinds). The 42 that no rule reads are marked
`unread` there. Building one means: remove the mark, read it in a rule. The note in the app then disappears by itself.

## 2. Every kind that is not used

Numbers are cards and gear **to be had** (in brackets: in all data). "Line" is in `reference/src/map/`, pre-renewal
branch. Size of the work: S = one place and its tests, M = several places or a new hook, L = touches time away or balance
widely.

### Group A: staying power, exp, lent skills

| Effect | Cards | Gear | Well known | What rAthena does | What our engine needs | Size |
|---|---|---|---|---|---|---|
| HP recovery % | 13 (14) | 7 (12) | Zombie, Ghostring (−25 %), Muka; −100 %: Sky Deleter, Samurai Spector, Berserk Guitar | Scales natural recovery, `status.cpp:5278` | We have recovery only while sitting: scale the share in `rules/rest.ts` `regenBasisPoints`, never below 0. Three places read that share and must change together, see "Recovery that stops" below | M |
| SP recovery % | 8 (9) | 6 (17) | Sohee, Eggyra, Incubus (−20 %), Earth Deleter (−100 %) | `status.cpp:5290` | The same places | S after it |
| HP / SP per kill | 13 (13) | 5 (11) | Sky Deleter, Gig, Caterpillar | Melee weapon kills only, `skill.cpp:1759-1764` | A hook where the killing blow is known (`fight/damage.ts` `hurt`) | S |
| ... per ranged or magic kill | 0 | 0 (2) | none | `skill.cpp:1765-1773` | Comes with the hook | S |
| HP / SP per hit | 2 (4) | 3 (11) | Zipper Bear, The Paper (both −1 SP) | `battle_drain`, `battle.cpp:6983` | `passiveAttackLanded` is the place; it runs for normal blows and skills, so the trigger is checked. It skips a target that has just died (`skills/passives.ts:58`), and the original does not: without a change the killing blow gives nothing | S |
| Drain | 2 (3) | 1 (6) | Hunter Fly, Dracula | The same function, a chance and a share of the damage | The same hook, with the killing blow too: parties that kill with one blow would otherwise get nothing | S |
| Healing power % | 1 (1) | 6 (13) | White Lady, Healing Staff | `pc.cpp:9607`; for Heal, Sanctuary, Potion Pitcher, not Slim Pitcher or Apple (`conf/battle/skill.conf:301`) | One factor in the heal formula | S |
| Healing received % | 0 | 0 (2) | none | `pc.cpp:9639` | The same place | S |
| Better healing from a group of items | 5 (5) | 1 (1) | Galapago (juice), Dumpling Child | `pc.cpp:10710` | `items/consumables.ts` knows single items; add the group | S |
| More exp from a race | 10 (10) | 1 (14) | Skeleton General, Gajomart, Mini Demon | `pc.cpp:8373`: after the share, for the wearer only | `party/pay-kill.ts`, on the member's own share | S |
| Lent skill, active | 11 (13) | 7 (45) | Vitata (Heal), Smokie (Hiding), Poporing, Marine Sphere, Horong, Obeaune | `pc_skill` temporary, `pc.cpp:5466` | The rules already accept a lent skill (`skills/pipeline.ts` `knownLevel`). Only the rule editor offers learned skills alone (`skillChoices`). To decide in the build: what a rule does when the gear is off (it waits) | S |
| Full HP and SP when raised | 1 (1) | 0 | Osiris | After a fall `status.cpp:4384`, by Resurrection `skills/acolyte/resurrection.cpp:53` (`status.cpp:1725` is Kaizel only) | `fight/revive.ts` | S |

**Recovery that stops.** With −100 % the share of a pool is 0. Three places use the share, and they do not agree today:
- The watched rest (`engine/party-step.ts:361`) does not wait for a pool with share 0.
- The rest that is finished when a party goes off the screen (`background/apply.ts:410`) does wait. It then counts up to
  100,000 ticks, and the party earns nothing for almost 28 game hours. **This can happen today without any card**, also
  in 0.3.0: tried with a Champion under Fury who was resting with little SP when the game went away. After 8 hours the
  party had earned nothing. The repair is the condition of the watched rest; it should not wait for release 1.
- The "sit" rules: a wearer whose HP never come back would sit the party down after every fight, for nothing (read in the code, not tried). A rule that
  sits for HP or SP must not start a rest for a pool with share 0.

How long the others wait is question 6.

### Group B: statuses

| Effect | Cards | Gear | Ammo | Well known | What rAthena does | What our engine needs | Size |
|---|---|---|---|---|---|---|---|
| Status on attack | 14 (15) | 37 (70) | 10 (11) | Savage Babe, Marina, Metaller, Familiar, Stormy Knight | `skill.cpp:1271-1301`: each blow that lands, by weapon, magic, melee or ranged | `applyStatus` with its resistance and boss rules exists, and so do all ten statuses. New: the trigger check on a landed blow. The gear's `Stone` has to start `StoneWait`, the turning to stone (`Eff_Stone` is SC_STONEWAIT) | M |
| Status when hit | 23 (23) | 1 (3) | 0 | Nightmare Terror, Dark Frame, Chimera, Hatii | `skill.cpp:1708` | The same check, seen from the one who is hit | S |
| Status with a skill | 0 | 4 (7) | 0 | Krierg | `skill.cpp:1312` | The same check with the skill's number | S |
| Coma by race or class | 0 (1) | 0 (7) | 0 | Lord of The Dead | `battle.cpp:6930` | Nothing to be had has it: only if an item brings it | S |

### Group C: spells that go off by themselves

| Effect | Cards | Gear | Well known | What rAthena does | What our engine needs | Size |
|---|---|---|---|---|---|---|
| On attack | 25 (25) | 43 (88) | Turtle General, Bongun, Wanderer, Randgris | `skill.cpp:1498-1577`: the spell's level, half the chance with arrows, its after-cast delay counts | `skills/autocast.ts` `castTriggeredSkill` exists (Hindsight uses it). New: the trigger, the delay, "at itself or at the target" | M |
| When hit | 20 (22) | 10 (45) | Dark Lord, Detardeurus, Ifrit, Alarm | `skill.cpp:1796` | The same from the other side | M |
| With another skill | 0 | 5 (20) | Elemental Sword, Croce Staff | `skill.cpp:1595` | The same with the skill's number; must not set itself off in a circle | M |

28 of the 106 different spells these items cast are not in our game (Critical Wounds most often, 16 effects). Items with
such a spell keep their note.

### Group D: extra drops and zeny

| Effect | Cards | Gear | Well known | What rAthena does | What our engine needs | Size |
|---|---|---|---|---|---|---|
| An extra item | 31 (31) | 7 (25) | Galapago, Mimic, Myst Case, Giant Hornet | `mob.cpp:3274`: the gear of the **killer** counts; negative chances grow with the monster's level | Watched: `party/loot.ts`. Away: drops are rolled later from the kills, when nobody knows the killer any more, so the hidden sample must count them, as it does for stolen items (`stolenPerHour`) | L |
| An item of a group | 2 (2) | 0 (2) | Blazer, Tengu | the same, by the group's own chances | the same | S after the first |
| Zeny per kill | 1 (1) | 0 (1) | Cramp | `mob.cpp:3315` | The zeny rate of the sample exists | S |
| More drops from a race | 0 | 0 | none | `mob.cpp:2847` | No item to be had has it: leave it | - |

### Group E: the big and the odd ones

| Effect | Cards | Gear | Well known | What rAthena does | What our engine needs | Size |
|---|---|---|---|---|---|---|
| Normal blows hit all around | 1 (1) | 6 (8) | Baphomet, Rolling Stone, Thunder P (shop) | `battle.cpp:7401` | The area rule of the skills (`skills/area.ts`) on a normal blow | M, balance |
| Reflect melee | 2 (2) | 1 (6) | Orc Lord, High Orc | `battle.cpp:6825` | `fixedHit` exists (Reflect Shield uses it) | S |
| Reflect magic | 3 (3) | 1 (1) | Maya, Cat o' Nine Tails, Frus | `skill.cpp:2291` | A turn in the magic pipeline | M |
| A short boost | 5 (5) | 12 (35) | Vanberk, Isilla, Atroce, Angelic Ring | `skill.cpp:1868` and `1903` | A boost with an end time on the fighter. The one thing here that may need a new save version (section 4) | M |
| Push back with a skill | 2 (2) | 4 (5) | Bongun, Great Axe | `battle.cpp:2751` | `knockBack` exists and means a delay here | S |
| Not pushed back | 1 (1) | 1 (3) | RSX-0806 | `unit.cpp:1398`, used by `skill_blown` (`skill.cpp:2246`) | One check in `knockBack` | S |
| HP or SP over time | 1 (1) | 0 (6) | General Egnigem Cenia | `pc_regen`, `pc.cpp:12945` | A timer beside the statuses | M |
| HP or SP lost over time | 1 (1) | 3 (7) | Samurai Spector, Cursed Star | `pc_bleeding`, `pc.cpp:12915`; never kills | the same timer | S after it |
| Lent passive skill | 2 (2) | 1 (9) | Sidewinder (Double Attack), Pirate Skeleton (Discount) | `pc.cpp:5466` | Passives read the learned list in many places; one helper for all of them. Discount must count for one buyer | M |
| Turn a monster into another | 1 (1) | 1 (1) | Hylozoist, Azoth | `skill.cpp:1580` | A monster swapped in the middle of a fight, with its reward | M |
| Burn SP | 0 (1) | 1 (2) | Immaterial Sword | `battle.cpp:6717` | Monsters use no SP here: see section 5 | - |

## 3. Releases, by use to the player per amount of work

"Come alive" = cards to be had that do nothing today and then do something. "Complete" adds up over the releases. The
numbers for step 3 are the most that is possible, as 28 spells are missing.

| Release | Cards touched | Cards that come alive | Cards complete of 194 | Gear touched | Gear complete of 145 | Work |
|---|---|---|---|---|---|---|
| 1. Group A | 61 | 33 | 54 | 35 | 20 | small, only the recovery is medium; one optional save field |
| 2. Group B | 37 | 25 | 90 | 42 (and 10 ammunition) | 51 (ammunition: all 10) | medium |
| 3. Group C | 45 | 31 | 133 | 52 | 99 | medium to large |
| 4. Group D | 34 | 22 | 167 | 7 | 106 | large for what it gives: time away |
| 5. Group E | 19 | 5 | 186 | 30 | 136 | medium, most of the balance risk |

**The first release** is good on its own: twelve effects, eleven of them small, at five places (rest, the landed blow, healing, exp, the
rule editor), and it holds some of the most wanted cards for an idle game, because a party that needs fewer rests earns
more. If it has to be smaller still, take the lent skills, drain, per kill and per hit, and the recovery first.

Each release has the same shape: remove the mark, read the effect, a real fight that shows it, the numbers of the pinned
parties before and after, the speed before and after, a changelog line.

## 4. What it changes elsewhere

**Time away and the forecast.** Both take their numbers from a hidden sample of real fights (`background/measure.ts`).
Everything in A, B, C and E that happens inside a fight or a rest is therefore in them without extra work. Three things
need care:
- A party keeps its measured numbers until something about it changes. After an update a party that wears such a card
  would go on being paid by the old numbers, so each release must have them measured once more when the game is opened,
  for the parties concerned only. The stored numbers carry no mark that says which rules made them, so without one they
  would be thrown away at every start, or never. One new optional field on a party's stored numbers is needed.
- Rare events (3 % and below) make a short sample jump more. The existing test "away = watched" gets a party with such
  cards in every release; if it jumps too much, chances are counted instead of rolls, as for Steal.
- Extra drops (D) need their own rate, as described above.

**Saves.** A brings the optional field that says which rules made the stored numbers; B and C use it and store nothing
more. An optional field is allowed in version 5, so the version stays 5. D adds an optional rate that 0.3.x skips, as it skips the
rate for stolen items. E: a short boost has to survive saving in the middle of a fight; whether 0.3.x opens such a save
must be tried with the save guard, and if not, the save version goes up. That is one more reason to keep E last.

**Speed.** B and C put a check on every landed blow. Fighters without such gear must pay one lookup and no more. The limit
for each release: the two bench tests (30 days away 1,555 ms, one day forecast 934 ms on 25 December) not more than 5 %
slower. Automatic spells cost most, because each one is a skill use with an area.

## 5. Balance, and effects that make no sense here

| Effect | What it does to the game | Recommendation |
|---|---|---|
| Drawbacks (Ghostring, Incubus, Zipper Bear, The Paper, Sky Deleter, Berserk Guitar) | Players wear them today without the price | Build the price together with the gain, and say so in the changelog |
| Drain and SP per kill | A party with no sit rule may never have to rest | Build as in the original; measure two such parties before and after |
| +exp cards (10 % and more for one race) | The best farm changes by map | Build; that is their purpose |
| Stun, Freeze, Stone, Sleep on normal monsters | Monsters strike back less; bosses are immune as in the original | Build; watch maps far above the party's level |
| Automatic spells | More damage for fast attackers | Build with the original's delays and half the chance for arrows |
| Baphomet, splash guns | A normal blow hits a whole pack: the largest single change | Build last, alone, with numbers per map |
| Extra food and juice, zeny | More healing items and zeny, also through auto-sell | Build at the original chances |
| Walking speed (Moonlight Flower, Bloody Axe) | Nobody walks on a map here; only the search between two fights takes time | **Do not build.** Shorter searches would make it the best card for every party |
| Seeing hidden monsters (Maya Purple) | No hidden monster has to be found here | **Do not build** |
| Not flinching when hit (Eddga) | There is no flinching; blows do not stop an attack | **Do not build** |
| Breaking monsters' weapons and armour (Atlas Weapon, Doom Slayer, Jitte) | Off for monsters in the original's settings too (`conf/battle/battle.conf:201`, `skill.cpp:1436-1449`) | **Do not build**: they would do nothing there either |
| Burning monsters' SP | Monsters use no SP | **Do not build** |
| Losing HP or SP when a card's gear is taken off (16 cards: Gig, Pitman, Caterpillar and others; Cursed Star) | A trick against changing gear in a fight | **Do not build.** The note and the counts leave it out already |
| No natural recovery, coma, drops by race | No item to be had has them | Leave the mark; nothing to do |
| Teleport and Sense from cards (Creamy, Beholder, Stapo) | The skills are not in the game | Leave the note |

For the "do not build" kinds the mark gets a second value, "not meant for this game", so that the note can say "has no use
in this game" instead of "not in this version". That is part of release 1.

## 6. Also open

- **Sets.** 46 of the 98 sets of gear have a part that is not used, and the app says nothing about sets. Their effects
  come with the same releases, because they pass through the same list.
- **Pets.** The bonus of 5 pets (Rocker, Marionette, Succubus, Evil Nymph, Loli Ruri) has such a part. The same applies.
- **Samurai Spector Card:** its take-off script (it costs 999 HP) is the one part the import could not translate. It falls
  under "do not build", so the note leaves it out.
- **Veteran Axe** gives +10 attack for each of seven smithing skills. It stays incomplete until those skills exist.
- Nothing in this plan has been measured by a build of it. The sizes of the work are estimates from reading the code.

## 7. Questions for the owner

1. **Is the order right: staying power and exp, statuses, automatic spells, extra drops, the rest?**
   Recommended: yes. Release 1 is the smallest and helps an idle game most.
2. **Shall the drawbacks come too, although some worn cards then get weaker?**
   Recommended: yes, in the same release as the gains, named in the changelog.
3. **Baphomet and the splash guns at full strength, as in the original?**
   Recommended: yes, but last and with numbers per map shown to you first.
4. **Shall extra drops from cards count while away and go through auto-sell like every drop?**
   Recommended: yes. Otherwise a card is worth less when the game is closed.
5. **The kinds that have no use here (walking speed, seeing hidden and so on): only a clear note, or a replacement
   effect of our own?** Recommended: only the note. An own effect would no longer be the card of the original.
6. **What does a card with −25 % or −100 % recovery do to the rest of a party?** The design (6.3) promises a full rest in
   at most 35 seconds. A wearer of Ghostring would need 44 seconds, and one with −100 % would never be full.
   Recommended: only the wearer pays. The party gets up as soon as everybody else is full, after 35 seconds at the latest,
   and does not wait for the wearer. A wearer whose HP or SP never come back does not make the party sit down for them,
   and lives on potions and healing. Watched and away alike.
