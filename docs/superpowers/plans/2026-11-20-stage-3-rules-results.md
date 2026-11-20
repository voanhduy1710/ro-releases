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
