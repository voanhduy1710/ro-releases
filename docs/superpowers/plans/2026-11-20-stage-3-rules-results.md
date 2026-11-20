# Stage 3 Task 6 results: the three stage 2 builds with skills, potions and rest

Made with `pnpm sim` (tools/sim) on 2026-11-21, on the rules of stage 3 Task 6, seed 1, 8 game hours each, rates
100%. The same three builds as `2026-11-20-stage-2-results.md`, now with first-job skills, a rule list, potions
and the owner's sit-and-regenerate rule.

**What is in and what is not.** In: skills with real SP cost, cast time and delay; the rule list; potions that
take no time (up to 3 a turn); no healing between fights except by sitting (10 s, then 4% a second); free time
for ranged attackers before a monster arrives; the 1% death penalty. Not in yet: trips to town and restocking
(Task 7), so each character has only the potions it started with and a dead character stands up again on the
spot at full HP; monster skills, ailments and second-job skills (stage 5); parties (stage 4). The Knight has only
Swordman skills. Skills are given by debug command, without the skill tree; the levels chosen are ones the
character could have bought.

Speed: the 8 hours took 0.5 to 0.9 s each to work out with events collected (the skill-less benchmark Knight on
`prt_fild08`: about 230 ms cold, 85 ms warm; stage 2's code measured on the same machine the same day: 216 ms
cold).

## 1. Swordman level 30 on pay_dun00

Bash 5, Sword Mastery 5, Increase HP Recovery 4; 100 Red Potions. Rules: a potion under 35% HP; sit when under
50% HP after a fight; Bash while SP is at least half.

```
pnpm sim --job Swordman --level 30 --stats str=35,agi=20,dex=20 --weapon Blade_ --map pay_dun00 --hours 8 --skills SM_BASH=5,SM_SWORD=5,SM_RECOVERY=4 --carry Red_Potion=100 --rules "hp<35:item=Red_Potion;hp<50:sit;sp>=50:skill=SM_BASH"

Character: HP 800  ATK 50+53  HIT 61  FLEE 59  ASPD 150  DEF 0+3
Map pay_dun00, 8 hours of game time

Fights 4,326 (won 4,326, lost 0, timed out 0)
Kills per hour 541   (4,326 in total)
Deaths 0
Base exp per hour 19,825, job exp per hour 12,378
Levels gained: base 9, job 13
Hours to the next base level at the end: 0.0
Time fighting 45.1%, resting 33.2% (sat down 394 times), searching 21.7%
Average fight 3.0 s

Skills used:
  Bash                            2,259
  casts broken by a hit              0

Items used (and still carried at the end):
  Red Potion                         52   (48 left)

Monsters (share of the fights they appeared in):
  Skeleton                39.3%    1,701 fights
  Zombie                  23.1%    1,000 fights
  Poporing                16.6%      719 fights
  Familiar                16.3%      705 fights
  Red Plant                4.1%      179 fights
  Black Mushroom           0.5%       22 fights

Top drops:
  Decayed Nail                      893
  Jellopy                           488
  Sticky Mucus                      481
  Tooth of Bat                      398
  Red Herb                          288
  Skel-Bone                         152
  Garlet                             99
  Green Herb                         39
  Mushroom Spore                     29
  Apple                              19
  Flower                             18
  Grape                              16
  Mace                               16
  Shoot                              16
  Poison Spore                       13

Calculation took 633 ms
```

This now behaves like Ragnarok. The Swordman opens fights with Bash while his SP lasts, falls back to plain
swings, sits down 394 times in 8 hours (a third of the time, about 50 times an hour) and drinks a potion only
when a fight goes badly: 52 in 8 hours, never dying. Fights are shorter than in stage 2 (3.0 s against 4.5 s)
because of Bash and Sword Mastery, but the hour holds fewer of them (541 kills against 600) because of the
resting, and exp per hour drops from 21,900 to 19,800. That is the right direction: stage 2's number was too good
because nothing ever stopped the character. It is probably still on the generous side, because the time between
fights is the 1.4 s that stage 2 already found short (Task 7 looks at that), and because the monsters do not use
their skills yet.

## 2. Knight level 70 on in_sphinx4 (naked)

Bash 10, Two-Handed Sword Mastery 10, Increase HP Recovery 10, Provoke 5 and Endure 3 learned but not in the
rules; 150 White Potions. Rules: a potion under 40% HP; sit under 60% HP or 15% SP; otherwise Bash.

```
pnpm sim --job Knight --level 70 --stats str=70,agi=55,dex=40 --weapon Claymore --refine 7 --map in_sphinx4 --hours 8 --skills SM_BASH=10,SM_TWOHAND=10,SM_RECOVERY=10,SM_PROVOKE=5,SM_ENDURE=3 --carry White_Potion=150 --rules "hp<40:item=White_Potion;hp<60:sit;sp<15:sit;always:skill=SM_BASH"

Character: HP 4,499  ATK 133+180  HIT 113  FLEE 126  ASPD 159  DEF 0+9
Map in_sphinx4, 8 hours of game time

Fights 1,543 (won 932, lost 611, timed out 0)
Kills per hour 117   (932 in total)
Deaths 611
Base exp per hour 347,951, job exp per hour 176,246   (deaths cost 2,783,605 base and 1,407,690 job exp in total)
Levels gained: base 0, job 0
Hours to the next base level at the end: never at this rate
Time fighting 36.0%, resting 46.0% (sat down 426 times), searching 18.0%
Average fight 6.7 s

Skills used:
  Bash                           13,172
  casts broken by a hit              0

Items used (and still carried at the end):
  White Potion                      150   (0 left)

Monsters (share of the fights they appeared in):
  Minorous                60.2%      929 fights
  Pasana                  22.3%      344 fights
  Anubis                  17.3%      267 fights
  Mimic                    0.3%        4 fights

Top drops:
  Nose Ring                         424
  Potato                            118
  Broken Sword                       69
  Honey Pot                          38
  Lemon                              24
  Rough Oridecon                     15
  Axe                                12
  Falchion                           10
  Stiletto                            4
  Hammer of Blacksmith                2
  Undershirt                          1

Calculation took 513 ms
```

Closer to Ragnarok than stage 2, and honest about what is still missing. With Bash 10 (400%) the naked Knight now
wins 932 of 1,543 fights instead of 4 of 1,783: about 117 kills an hour and 348,000 base exp an hour gross. He
still dies 611 times, and the deaths take back all 2.78 million exp he gained (the penalty is 1% of what the
level needs, and it cannot take more than he holds), so the net is zero - as it should be for a Knight without
armour, without Two-Hand Quicken and with 150 potions that are soon gone and cannot be restocked before Task 7. He sits for 46% of the time. One thing to read with care: Bash is used 13,172
times, about one every 510 ms while SP lasts, which is the reference's limit (one swing plus 100 ms; Bash has no
delay of its own). A person would not hold that pace for hours, so the kill speed inside a fight is an upper
bound. The verdict on the map is the same as before - not farmable by this build - but for the right reasons now.

## 3. Archer level 50 on yuno_fild08

Owl's Eye 10, Vulture's Eye 10, Double Strafe 10, Improve Concentration 5; 100 Orange Potions; plain Arrows
through `equipAmmo` (unlimited, weightless). Rules: a potion under 40% HP; keep Improve Concentration up; sit
under 60% HP or 20% SP; otherwise Double Strafe.

```
pnpm sim --job Archer --level 50 --stats agi=40,vit=10,dex=60 --weapon Composite_Bow --armor Arrow,Cap,Muffler,Boots --map yuno_fild08 --hours 8 --skills AC_OWL=10,AC_VULTURE=10,AC_DOUBLE=10,AC_CONCENTRATION=5 --carry Orange_Potion=100 --rules "hp<40:item=Orange_Potion;no=Concentrate:skill=AC_CONCENTRATION;hp<60:sit;sp<20:sit;always:skill=AC_DOUBLE"

Character: HP 1,027  ATK 128+29  HIT 139  FLEE 93  ASPD 147  DEF 10+10
Map yuno_fild08, 8 hours of game time

Fights 722 (won 298, lost 424, timed out 0)
Kills per hour 37   (298 in total)
Deaths 424
Base exp per hour 54,540, job exp per hour 39,730   (deaths cost 427,180 base and 130,952 job exp in total)
Levels gained: base 0, job 7
Hours to the next base level at the end: 92.9
Time fighting 68.3%, resting 24.3% (sat down 207 times), searching 7.4%
Average fight 27.2 s

Skills used:
  Double Strafe                   3,382
  Improve Concentration             572
  casts broken by a hit              0

Items used (and still carried at the end):
  Orange Potion                     100   (0 left)

Monsters (share of the fights they appeared in):
  Grand Peco              57.6%      416 fights
  Geographer              20.5%      148 fights
  Dustiness               13.4%       97 fights
  Wild Rose                2.8%       20 fights
  Red Plant                2.4%       17 fights
  Yellow Plant             1.9%       14 fights
  Green Plant              1.4%       10 fights

Top drops:
  Maneater Blossom                   98
  Moth Dust                          84
  Maneater Root                      73
  Insect Feeler                      32
  Red Herb                           17
  Cyfar                               6
  Green Herb                          6
  Yellow Herb                         6
  Flower                              5
  Shoot                               5
  Stem                                5
  Moth Wings                          4
  Arrow of Shadow                     2
  Level 5 Heal                        2
  Pointed Scale                       2

Calculation took 911 ms
```

Partly like Ragnarok. What is right: the Archer starts every fight 15 cells away (bow 5 + Vulture's Eye 10) and
shoots while the monster walks up; the plants and Geographers, which cannot move, never touch her; Double Strafe
at 380% takes her SP (about 10 uses) and then she is back to plain arrows; net exp is positive for the first
time (54,500 an hour gross, 53,400 an hour lost to 424 deaths, and 7 job levels gained). What is still not right
for this map: a real Archer keeps walking away from a Grand Peco, and here the distance only closes, so once the
Peco arrives (it walks fast) she trades blows at 1,027 HP and loses 424 of 722 fights; fights are long (27 s)
because 10 Double Strafes do not kill an 8,000 HP monster and the rest is plain arrows. So the free hits are
counted but kiting is not, and this map stays too strong for the build. On a map of her level the same Archer
works as expected: `--job Archer --level 20 --stats agi=20,dex=30 --weapon Bow --armor Arrow --map prt_fild08
--hours 2` gives 596 kills an hour with 3 deaths, and the test `free time for ranged attackers` shows her killing
more with the approach time than without it.

## Also tried: Mage level 30 on pay_dun00

Not one of the three, but the build that shows the cast rule. Fire Bolt 5, Increase SP Recovery 5, a Rod, INT 40,
DEX 20: 158 kills an hour, 100 deaths in 2 hours, 372 bolts landed and 1,406 casts broken by a hit. A bolt cast
from 9 cells kills or nearly kills a Skeleton before it arrives; when it does not, the Mage is hit every two
seconds, a level 5 bolt takes 3 seconds to cast, and so it never finishes one - which is what happens to a Mage
in Ragnarok who lets a monster reach him. A player answers with a shorter bolt, Fire Wall or Frost Diver; the
rule list can pick a lower level but has no rule for "when being hit" yet, and the two skills are stage 5.

---

# Stage 3 Task 7 results: travel, town, shops, restock

Made with `pnpm sim` on 2026-11-21, on the rules of stage 3 Task 7, seed 1, 8 game hours each, rates 100%. The
simulator now starts the party in Prontera with a purse (`--zeny`) and a restock list (`--restock`), and sends it
to the map with `setPartyMap`: it is served in town, walks there, fights, goes back to town when a listed item
runs out or it dies, and returns. The report gained the time travelling and in town, the trips by reason, the zeny
spent on restocking and what the loot sells for.

**What is in.** Travel at 2 minutes a map over `warps.json` (design 6.5); towns by the `town` flag plus `morocc`
and `moscovia`; a party's town is the closest town with a Tool Dealer; a trip to town when a listed item reaches
0 and after a death; 10 seconds of service in town (full HP and SP, restock from the shared storage first, then
from the town's shops, never past 49% of the weight limit); the commands `buy` and `sell`.
**What is not.** Nothing sells loot by itself (auto-sell rules are stage 4), so the purse only goes down during a
run; "sells for" is what the `sell` command paid for the whole loot after the run. The hold after 3 wipes in a
row is stage 4, so a party that is too weak for its map walks back to it for ever. Kafra and ships are stage 4.

## Builder's calls made in this task

| Topic | Decision | Where |
|---|---|---|
| `npc` warps | Count as free connections, 2 minutes like a portal (owner's instruction for stage 3). This makes some odd short cuts: Prontera to Payon Cave is 6 maps through the church and the Monk guild (`prt_church`, `prt_monk`, `monk_in`, `payon`). | `tuning.travelWarpKinds` |
| No route | `setPartyMap` refuses with `noRoute` when no route leads from where the party is. No route is invented. | `engine/command-party.ts` |
| Towns without the flag | `morocc` (the plan's exception) and `moscovia` (a town with shops and one Wild Rose, no flag). | `TOWNS_WITHOUT_FLAG`, `world/town.ts` |
| A party's town | The closest town **that has a Tool Dealer** (its shops sell Red Potion), counted going out from the town; ties go to the first in the alphabet. `pay_arche`, `umbala`, `brasilis` and `morocc` have none in the data and are never a party's town. | `tuning.townStapleItemId` |
| A town's shops | On the town map and on maps one **portal** away that have no monsters and are not towns. | `tuning.townShopHops` |
| Trip home | Costs what the trip out from the town costs (design 6.5), even over one-way warps. | `party/travel.ts` |
| Leaving a town | A party given a map while it stands in a town is served first (10 s), so a new party sets out healed and stocked. | `engine/command-party.ts` |
| A new map on the road | The new trip starts from the last map reached; the part of the current map already walked is lost. A party with a dead member goes to town first. | `engine/command-party.ts` |
| Restock failed | A party that still has none of a listed item after the service stays in town (`held`), also when the reason is the weight limit. `buy`, `setRestock` and `setPartyMap` make it try again. | `engine/trips.ts` |
| Prices | `buy` charges the lowest price of any shop in the game and works anywhere; restocking pays the lowest price of the town's shops. Discount and Overcharge count at the best level on the account. | `shop/shop.ts` |
| Job change | Only the six 1st jobs; Super Novice, Gunslinger, Ninja and Taekwon also follow Novice in the data and wait for stage 5. | `character/job-change.ts` |
| Debug | `debugGiveZeny` added (not in the plan), so the app's debug screen and the simulator can fill the purse. | `engine/command-shop.ts` |
| Save | Still version 2: `Party.location` and the new activities went into the one step from version 1. No version 2 save exists outside tests. | `save/migrate-v1.ts` |

## Farmable maps and the ones that cannot be reached

343 maps have monsters. 19 of them are towns (17 flagged ones, `morocc`, `moscovia`; nearly all hold just a Wild Rose), which
leaves **324 farmable maps** (the plan said 326, before the two corrections). **59 of them have no route from
Prontera** (the plan said 60; `moscovia` is now a town). `setPartyMap` refuses them with `noRoute`; the test
`world/town.test.ts` pins both lists.

**30 are real maps whose ship, airship or warp NPC is not in `warps.json`** (they return when stage 4 adds
those connections):

- Byalan, by ship from Izlude: `iz_dun00` `iz_dun01` `iz_dun02` `iz_dun03` `iz_dun04`
- Turtle Island, by boat from Alberta: `tur_dun01` `tur_dun02` `tur_dun03` `tur_dun04` `tur_dun05`
- Lutie, by the warp NPC of Al De Baran: `xmas_fild01` `xmas_dun01` `xmas_dun02` (its town `xmas` also has no
  `town` flag)
- Ayothaya, by ship from Alberta (own town `ayothaya`): `ayo_fild01` `ayo_fild02` `ayo_dun01` `ayo_dun02`
- Kunlun (own town `gonryun`): `gon_fild01` `gon_dun01` `gon_dun02` `gon_dun03`
- Louyang (own town `louyang`): `lou_fild01` `lou_dun01` `lou_dun02` `lou_dun03`
- Moscovia (own town `moscovia`): `mosk_fild02` `mosk_que` `mosk_dun01` `mosk_dun02` `mosk_dun03`

The 17 on the four islands have a town of their own and a route from it; only the way from the mainland is
missing. A party that starts in Prontera cannot get there yet.

**7 are real farming maps entered through an NPC script the import does not read** (they need hand-written
connections, or a better import): the guild dungeons `gld_dun01` `gld_dun02` `gld_dun03` `gld_dun04`
`arug_dun01` `schg_dun01`, and Clock Tower basement 4 `alde_dun04`.

**22 are not places to farm**: the training ground `new_1-3` `new_2-3` `new_3-3` `new_4-3` `new_5-3`, PvP rooms
`pvp_n_8-1` to `pvp_n_8-5`, quest copies `que_qaru01` to `que_qaru05` and `que_qsch01` to `que_qsch05`, the
quest map `jupe_core`, and `sec_in02`. They could simply be left out of the map list.

Also seen: `gefenia01`-`04` and `tha_t05`-`tha_t12` can be entered and not left by warp. The trip home costs what
the trip out cost, so they work.

## 1. Swordman level 30 on pay_dun00, living on potions

No sitting: a Red Potion under 50% HP, 50 carried, 200,000 zeny. Payon is two maps from the cave.

```
pnpm sim --job Swordman --level 30 --stats str=35,agi=20,dex=20 --weapon Blade_ --map pay_dun00 --hours 8 --skills SM_BASH=5,SM_SWORD=5,SM_RECOVERY=4 --restock Red_Potion=50 --zeny 200000 --rules "hp<50:item=Red_Potion;sp>=50:skill=SM_BASH"

Fights 3,080 (won 3,080, lost 0, timed out 0)
Kills per hour 385   (3,080 in total)
Deaths 0
Base exp per hour 14,170, job exp per hour 8,830
Levels gained: base 8, job 12
Time fighting 36.1%, resting 0.0% (sat down 0 times), searching 15.5%, travelling 47.5%, in town 1.0%
Trips to town: 27 to restock, 0 after a death. At the end the party is fighting.
Zeny: 200,000 at the start, 70,000 spent restocking (1,400 items bought, 0 taken from storage), 130,000 left; the loot sells for 114,508
```

The loop works as designed: 27 times the potions ran out, the party walked two maps to Payon, bought 50 for 2,500
zeny and walked back, with nobody touching it. What it shows is how dear a trip is under the 2-minutes-a-map
rule: 50 potions last about 10 minutes and a round trip takes 8, so almost half the day is walking. The amount
carried is the player's knob: the same run with `--restock Red_Potion=250` makes 9 trips, travels 17.5% of the
time and kills 604 an hour for 125,000 zeny of potions against 172,435 of loot. That second figure is as fast as
stage 2's character that never needed healing (600 an hour), which says potions are cheap for what they give at
this level; that is true of Ragnarok too. With the Task 6 rules (sit under 50% HP, a potion under 35%) and
5,000 zeny the same Swordman makes one trip in 8 hours, travels 4.2% and kills 516 an hour.

The purse is the weak point until stage 4: with 20,000 zeny the potion drinker is out of money after 8 trips and
then stands in town, held, for 72% of the run, while 42,338 zeny of loot lies unsold in the storage. The player
can sell by hand; nothing does it for him yet.

## 2. Knight level 70 on in_sphinx4 (naked)

As in the Task 6 run, with 30 White Potions restocked (1,200 zeny each) and 5,000,000 zeny. The party's town is
`moc_ruins`, 5 maps from the fourth floor; the first walk, from Prontera, is 9 maps.

```
pnpm sim --job Knight --level 70 --stats str=70,agi=55,dex=40 --weapon Claymore --refine 7 --map in_sphinx4 --hours 8 --skills SM_BASH=10,SM_TWOHAND=10,SM_RECOVERY=10,SM_PROVOKE=5,SM_ENDURE=3 --restock White_Potion=30 --zeny 5000000 --rules "hp<40:item=White_Potion;hp<60:sit;sp<15:sit;always:skill=SM_BASH"

Fights 105 (won 84, lost 21, timed out 0)
Kills per hour 11   (84 in total)
Deaths 21
Base exp per hour 33,053, job exp per hour 16,842   (deaths cost 257,238 base and 62,813 job exp in total)
Levels gained: base 0, job 0
Time fighting 4.7%, resting 6.1% (sat down 54 times), searching 1.2%, travelling 87.3%, in town 0.7%
Trips to town: 0 to restock, 21 after a death. At the end the party is travelling.
Zeny: 5,000,000 at the start, 756,000 spent restocking (630 items bought, 0 taken from storage), 4,244,000 left; the loot sells for 27,821
```

This is what a death now costs, and it is what the design asks for: the dead party is carried 5 maps to town (10
minutes), healed, and walks 5 maps back, so each of the 21 deaths took 20 minutes and the Knight spent 87% of the
day on the road. Before Task 7 the same build lost 611 fights and stood up on the spot each time. It drinks all
30 potions and then dies, every life: 756,000 zeny for 84 kills, and the 1% penalties eat nearly all the exp it
makes. The map is too strong for an unarmoured Knight and the game now says so clearly. What is missing is the
design's stop: after 3 wipes in a row the party should stay in town with an alert (design 6.4). That is stage 4
Task 4; until then such a party marches for ever, losing exp and zeny.

## 3. Archer level 50 on yuno_fild08

As in the Task 6 run, with 40 Orange Potions restocked and 1,000,000 zeny. The party's town is Al De Baran, 3
maps away.

```
pnpm sim --job Archer --level 50 --stats agi=40,vit=10,dex=60 --weapon Composite_Bow --armor Arrow,Cap,Muffler,Boots --map yuno_fild08 --hours 8 --skills AC_OWL=10,AC_VULTURE=10,AC_DOUBLE=10,AC_CONCENTRATION=5 --restock Orange_Potion=40 --zeny 1000000 --rules "hp<40:item=Orange_Potion;no=Concentrate:skill=AC_CONCENTRATION;hp<60:sit;sp<20:sit;always:skill=AC_DOUBLE"

Fights 70 (won 36, lost 34, timed out 0)
Kills per hour 5   (36 in total)
Deaths 34
Base exp per hour 5,662, job exp per hour 4,072   (deaths cost 38,427 base and 5,042 job exp in total)
Levels gained: base 0, job 2
Time fighting 7.0%, resting 2.9% (sat down 25 times), searching 0.7%, travelling 88.1%, in town 1.2%
Trips to town: 0 to restock, 34 after a death. At the end the party is travelling.
Zeny: 1,000,000 at the start, 99,800 spent restocking (499 items bought, 0 taken from storage), 900,200 left; the loot sells for 3,747
```

The same picture on a smaller scale: she loses every second fight, each loss is 12 minutes of walking to Al De Baran and back, and she
is topped up to 40 potions at every visit (99,800 zeny for 3,747 zeny of loot). The loop itself behaves; the build
does not belong on this map, as Task 6 already found, and the missing 3-wipes hold is again what would have told
the player after the first half hour instead of letting her walk all day.

## Other things these runs showed

- **A new character cannot farm at all.** A level 1 Novice has no weapon: on `prt_fild08` it loses its first
  fight, and each loss is now four minutes of walking. With a Knife it wins four fights in five. Ragnarok hands a new character a
  Knife and a Cotton Shirt; `createCharacter` gives nothing. For the owner: starting gear, or a few Red Potions
  and a restock list by default.
- **`townOf('prt_fild08')` is Izlude, not Prontera** (both are one map away and Izlude comes first in the
  alphabet). A party sent from Prontera to that field restocks in Izlude from then on. Harmless, but it may
  surprise; preferring the town the party is in when two are equally close would be a small change.
- **Time between fights.** Unchanged (3,820 ms on `prt_fild08`, 1,446 ms on `pay_dun00`). With sitting, potions
  and trips the Swordman's searching share is 15% to 24% of the day and his pace is 385 to 604 kills an hour
  depending on how he heals, against stage 2's 600 with no healing at all. The pace is no longer set by the
  search time but by how the build heals, so no change to `searchPathFactor`, `searchWalkMsPerCell` or
  `searchMinMs` is proposed here; the playtest in Task 12 is the better place to judge it.
- Speed: each run took 0.1 to 0.7 s to work out; the benchmark Knight plays 8 hours in about 0.4 s.
