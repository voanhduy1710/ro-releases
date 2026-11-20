# Stage 2 results: simulator runs

Made with `pnpm sim` (tools/sim) on the stage 2 rules core, seed 1, 8 game hours each, rates 100%.

**What stage 2 plays.** Normal attacks only: no skills (no Bash, no Double Strafe), no potions, no resting, no
buffs, no kiting, and every fight starts from full HP and SP (the engine heals everyone between fights). The
character stands and trades blows with whatever it meets, so a real player's strategy is missing: these numbers
are what a bare auto-attacker does, not what a skilled player earns. "Deaths" are lost fights; each costs 1% exp
as in the reference's death penalty. Gear is only what is named on the command line (all unrefined except the
weapon). Hours to the next level use the net exp pace (exp gained minus exp lost to deaths).

The plan's example build (`str=80,agi=60,dex=40` at level 70) costs 829 stat points and a level 70 character has
710, so the simulator refuses it with the engine's own message ("Raising DEX costs 2 points, 0 left"). The
builds below fit the points.

## 1. Swordman level 30 on pay_dun00

Level 30 Swordman with a Blade (+0), STR 35 / AGI 20 / DEX 20, on Payon Cave floor 1.

```
pnpm sim --job Swordman --level 30 --stats str=35,agi=20,dex=20 --weapon Blade_ --map pay_dun00 --hours 8

Character: HP 834  ATK 50+53  HIT 62  FLEE 60  ASPD 150  DEF 0+3
Map pay_dun00, 8 hours of game time

Fights 4,803 (won 4,803, lost 0, timed out 0)
Kills per hour 600   (4,803 in total)
Deaths 0
Base exp per hour 21,873, job exp per hour 13,647
Levels gained: base 10, job 14
Hours to the next base level at the end: 0.8
Time fighting 75.9%, searching 24.1%
Average fight 4.5 s

Monsters (share of the fights they appeared in):
  Skeleton                38.7%    1,857 fights
  Zombie                  23.0%    1,103 fights
  Poporing                16.8%      805 fights
  Familiar                15.8%      760 fights
  Red Plant                5.2%      251 fights
  Black Mushroom           0.6%       28 fights

Top drops:
  Decayed Nail                      986
  Sticky Mucus                      556
  Jellopy                           552
  Tooth of Bat                      444
  Red Herb                          334
  Skel-Bone                         159
  Garlet                            106
  Green Herb                         44
  Mushroom Spore                     33
  Flower                             27
  Shoot                              27
  Grape                              26
  Poison Spore                       17
  Phracon                            15
  Apple                              13

Calculation took 277 ms
```

Looks about right for the fights themselves and a little too good for the pace. The data is the real Pre-Renewal data (Skeleton 234 HP / 18 exp, Zombie 534 HP / 50 exp, Poporing 81 exp), a fight takes 4.5 s on average and nothing is lost. Exp per hour averages 21,900 and the character climbs from level 30 to 40 in 8 hours, about 600 kills an hour. Two things push that above what a person does: nothing ever stops the character to rest, heal or sit, and the search time between fights is only about 1.4 s (24% of the time), shorter than a person walking a dungeon floor. Expect real play to be roughly a half to two thirds of this. Drops look plausible (Decayed Nail, Sticky Mucus, Jellopy, Tooth of Bat lead; Skel-Bone and Garlet are common).

## 2. Knight level 70 on in_sphinx4 (naked)

Level 70 Knight, naked, with a +7 Claymore (two-handed sword), STR 70 / AGI 55 / DEX 40, on Sphinx floor 4.

```
pnpm sim --job Knight --level 70 --stats str=70,agi=55,dex=40 --weapon Claymore --refine 7 --map in_sphinx4 --hours 8

Character: HP 4,499  ATK 133+180  HIT 113  FLEE 126  ASPD 159  DEF 0+9
Map in_sphinx4, 8 hours of game time

Fights 1,783 (won 4, lost 1,779, timed out 0)
Kills per hour 1   (4 in total)
Deaths 1,779
Base exp per hour 1,375, job exp per hour 690   (deaths cost 11,000 base and 5,516 job exp in total)
Levels gained: base 0, job 0
Hours to the next base level at the end: never at this rate
Time fighting 79.2%, searching 20.8%
Average fight 12.8 s

Monsters (share of the fights they appeared in):
  Minorous                57.5%    1,026 fights
  Pasana                  22.9%      409 fights
  Anubis                  19.2%      343 fights
  Mimic                    0.3%        5 fights

Top drops:
  Nose Ring                           1
  Potato                              1

Calculation took 245 ms
```

Expected deaths, and a lot of them: 1,779 of 1,783 fights were lost, 4 kills in 8 hours. A naked level 70 Knight with 4,499 HP faces Minorous (7,431 HP, ATK 590), Pasana (8,289 HP) and Anubis (38,000 HP) with only normal attacks of about 300 damage: he needs about 25 hits, they need about 8. That matches the real game, where a Knight here lives on Bash, Two-Hand Quicken, Pierce and potions, none of which exist in stage 2. The 1,375 base exp per hour shown is only gross exp from the 4 kills; the deaths take exactly that back (11,000 exp lost), so there is no net progress. Nothing here looks like an engine fault, but it is not a map this build could farm in stage 2.

## 3. Archer level 50 on yuno_fild08

Level 50 Archer with a Composite Bow, Arrows, Cap, Muffler and Boots, AGI 40 / VIT 10 / DEX 60, on a field with monsters of level 21 to 58 (average 42).

```
pnpm sim --job Archer --level 50 --stats agi=40,vit=10,dex=60 --weapon Composite_Bow --armor Arrow,Cap,Muffler,Boots --map yuno_fild08 --hours 8

Character: HP 1,027  ATK 99+29  HIT 113  FLEE 90  ASPD 145  DEF 10+10
Map yuno_fild08, 8 hours of game time

Fights 3,598 (won 680, lost 2,918, timed out 0)
Kills per hour 85   (680 in total)
Deaths 2,918
Base exp per hour 13,271, job exp per hour 8,523   (deaths cost 106,166 base and 68,180 job exp in total)
Levels gained: base 0, job 0
Hours to the next base level at the end: never at this rate
Time fighting 63.0%, searching 37.0%
Average fight 5.0 s

Monsters (share of the fights they appeared in):
  Grand Peco              56.3%    2,027 fights
  Geographer              21.0%      755 fights
  Dustiness               13.5%      487 fights
  Wild Rose                3.8%      136 fights
  Green Plant              1.9%       69 fights
  Yellow Plant             1.7%       62 fights
  Red Plant                1.7%       62 fights

Top drops:
  Moth Dust                         443
  Insect Feeler                      99
  Red Herb                           88
  Green Herb                         51
  Yellow Herb                        35
  Stem                               33
  Flower                             27
  Moth Wings                         21
  Shoot                              12
  Pointed Scale                       7
  Fluff                               5
  Star Dust                           1

Calculation took 240 ms
```

Mostly deaths again: 2,918 of 3,598 fights lost, 680 won (85 kills an hour). The Archer has 1,027 HP and about 60 to 130 damage per arrow while Grand Peco-class monsters hit for several hundred, so in a straight trade she loses; a real Archer kites and uses Double Strafe, which stage 2 cannot do. Gross exp is 13,300 base an hour but deaths cost 106,000 over the run, so net exp is negative and the report says the next level is never reached. Search time is about 3 s per fight (37%). The numbers are consistent with the rules as built; the map is simply too strong for a skill-less Archer. Note: arrows cannot be worn through the commands (see the engine problem in the report), so the simulator puts an Arrow piece in the storage itself and wears it with the real equip command.

## 4. Extra: Knight level 70 on in_sphinx4 (armoured)

Extra: the same Knight dressed (Chain Mail, Helm, Muffler, Boots) with some VIT, to see whether armour changes Sphinx 4.

```
pnpm sim --job Knight --level 70 --stats str=70,agi=40,vit=20,dex=35 --weapon Claymore --refine 7 --armor Chain_Mail,Helm,Muffler,Boots --map in_sphinx4 --hours 8

Character: HP 5,283  ATK 132+180  HIT 108  FLEE 111  ASPD 156  DEF 20+28
Map in_sphinx4, 8 hours of game time

Fights 1,494 (won 0, lost 1,494, timed out 0)
Kills per hour 0   (0 in total)
Deaths 1,494
Base exp per hour 0, job exp per hour 0   (deaths cost 0 base and 0 job exp in total)
Levels gained: base 0, job 0
Hours to the next base level at the end: never at this rate
Time fighting 82.6%, searching 17.4%
Average fight 15.9 s

Monsters (share of the fights they appeared in):
  Minorous                56.7%      848 fights
  Pasana                  24.7%      370 fights
  Anubis                  18.2%      272 fights
  Mimic                    0.3%        5 fights

Top drops:
  none

Calculation took 245 ms
```

Armour (DEF 20+28, 5,283 HP) does not help: 1,494 of 1,494 fights lost, 0 kills, no exp and no drops. The damage a Minorous or Pasana does through 20 hard defence is still about 400 to 500 a hit, and the Knight deals too little to finish 7,000 or more HP before dying, so the extra HP and DEF buy a longer fight (15.9 s against 12.8 s) but not a win. This confirms the first Knight run: Sphinx 4 is far beyond a skill-less level 70 Knight.

