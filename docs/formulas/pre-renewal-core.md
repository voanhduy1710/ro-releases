# Pre-Renewal core formulas

Read from the rAthena reference at commit `dd073ca` on 2026-11-20, non-`RENEWAL` branches only. This is the input
for stage 2 (rules core). Line numbers point into `reference/src/map/`. Integer division everywhere unless a formula
says otherwise; `rnd(a, b)` is a uniform integer from a to b inclusive.

Each section says **read** (taken directly from the source lines given) or **to check** (not yet read closely
enough to build from; read the source again when implementing).

## Settings that matter (rAthena defaults, `reference/conf/battle/`)

| Setting | Value | Meaning |
|---|---|---|
| `max_lv` | 99 | base level cap |
| `max_parameter` | 99 | stat cap |
| `max_aspd` | 190 | attack speed cap for players |
| `min_hitrate` / `max_hitrate` | 5 / 100 | hit chance is clamped to 5%–100% |
| `agi_penalty_type` / `count` / `num` | 1 / 3 / 10 | from the 3rd attacker on, the target's Flee drops 10% per attacker |
| `vit_penalty_type` / `count` / `num` | 1 / 3 / 5 | from the 3rd attacker on, the target's defence drops 5% per attacker |
| `agi_penalty_target`, `vit_penalty_target` | 1 | both penalties apply to players only |
| `enable_critical` | 17 | players and mercenaries can crit; monsters, pets and homunculi cannot |
| `attack_attr_none` | 14 | normal attacks of monsters, pets and homunculi skip the element table (100% against everything) |
| `attribute_recover` | no | an attack of an element the target absorbs does 0; it does not heal |
| `left_cardfix_to_right` | yes | bonuses of a left-hand weapon and its cards count for the right hand |
| `cardfix_monster_physical` | yes | a monster's attack counts as a weapon attack for the target's reductions |
| `skill_min_damage` | 0 | no minimum damage per hit |
| `enable_perfect_flee` | 1 | only players have Perfect Dodge |
| `max_def` | 99 | hard defence cap |
| `over_def_bonus` | 0 | hard defence above the cap gives nothing |
| `max_hp_lv99` / `max_sp` | 330,000 / 1,000,000 | caps on max HP (below level 100) and max SP |
| `death_penalty_base` / `job` | 100 / 100 | 1% exp loss on death |
| `party_share_level` | 15 | exp is shared only between members within 15 levels |

The Flee and defence penalties matter a lot for this game: when extra monsters join a fight, the character being
attacked gets easier to hit and takes more damage.

## Player derived stats — read

`status.cpp:2424` (base attack), `2511` (magic attack), `2600` (`status_calc_misc`).

- **Base attack (status ATK).** Melee weapons use STR as the main stat, bows / instruments / whips / guns use DEX:
  `main + (main/10)² + other/5 + LUK/5`, where `other` is DEX for melee and STR for ranged.
- **Magic attack.** `min = INT + (INT/7)²`, `max = INT + (INT/5)²`.
- **Hit.** `base level + DEX` (+ bonuses).
- **Flee.** `base level + AGI` (+ bonuses).
- **Soft defence (DEF2).** `VIT` (+ bonuses).
- **Soft magic defence (MDEF2).** `INT + VIT/2` (+ bonuses).
- **Critical.** Stored ×10: `10 + LUK×10/3` (+ bonuses). So 1 + LUK×0.33 percent.
- **Perfect Dodge.** Stored ×10: `LUK + 10` (+ bonuses).

## Max HP and SP — read

`pc.cpp:13710` (`calc_basehp`), `13756` (`calc_basesp`), `status.cpp:3511` (`status_calc_maxhp_pc`).

- Base HP at a level: `35 + floor(level × HpIncrease/100) + Σ(i = 2..level) round(HpFactor/100 × i)`. `HpFactor` and
  `HpIncrease` are per job in `job_stats.yml`. If the job file gives an explicit HP table, the table wins.
- Base SP: `10 + floor(level × SpIncrease/100) + Σ(i = 2..level) round(SpFactor/100 × i)`.
- Max HP: `base × (1 + VIT/100)`, then `× 1.25` for transcendent jobs, then `+ VIT gained from equipment`
  (equipment and combos, not cards), `+ flat bonuses`, then percentage bonuses from equipment and items, then
  percentage bonuses from statuses. The reference does this in floating point and cuts the fraction off once, at
  the end (a level 99 Lord Knight with VIT 1: `7978 × 1.01 × 1.25 = 10072.2` → 10072, not `8057 × 1.25`).
  Then capped at `max_hp_lv99` 330,000 (`status.cpp:4358`), never below 1.
- Max SP: the same shape with INT; capped at `max_sp` 1,000,000 (`player.conf:103`).

## Attack speed — read

`status.cpp:2400–2415` (`status_base_amotion_pc`), `4610–4637` (base status), `6390–6417` (final status),
`8376–8412` (`status_calc_fix_aspd`, `status_calc_aspd_rate`), `status.hpp:43–67`, `battle.cpp:8965`,
`pc.cpp:3972–3979` (gear bonuses), `13945–13983` (job table), `15251` (`pc_maxaspd`), `clif.cpp:3695`.

The reference works in **attack motion** (`amotion`): the milliseconds one swing takes. The units, end to end:

1. **Job table.** `job_aspd.yml` `BaseASPD` per weapon type is loaded as it is into `aspd_base` — it *is* an attack
   motion in ms (`Job.baseAttackDelay` in the game data). A weapon type the job has no entry for is 2000. Novice,
   bare hands: 500.
2. **Weapons held** (`pc.cpp:1516–1555`). One weapon: its entry, whichever hand holds it. Dual wield (only pairs of
   dagger / one-handed sword / one-handed axe): `(right + left) × 7 / 10`. Any other pair counts as the right-hand
   weapon alone.
3. **Stats.** `amotion −= amotion × (4 × AGI + DEX) / 1000` — the share is cut to a whole number, then subtracted
   (550 with AGI 1 / DEX 1: `550 × 5 / 1000 = 2`, so 548; not `550 × 995 / 1000 = 547`).
4. **Flat bonus.** `amotion += aspd_add`, where gear's `bonus bAspd,n` is `aspd_add −= 10 × n`: one ASPD point is
   10 ms of motion.
5. **Percentages.** All of them are added into one rate out of 1000 first (`aspd_rate` starts at 1000; gear's
   `bonus bAspdRate,n` is `−10 × n`; passive skills and riding add to the same number: Peco riding `+500 − 100 ×
   Cavalier Mastery`, Advanced Book `−5 × level`; statuses go through `status_calc_aspd_rate`), kept within
   0–32767, then applied once: `amotion = amotion × aspd_rate / 1000`.
6. **Limits.** At least 1 (`status_calc_fix_aspd`), then between `pc_maxaspd / 2` and `MIN_ASPD / 2`.
   `max_aspd: 190` is turned into `(2000 − 190 × 10) × 2 = 200` when the settings load, so the fastest motion is
   100; `MIN_ASPD` is 8000, so the slowest is 4000.
7. **Time between two normal attacks.** `adelay = 2 × amotion` (`AMOTION_DIVIDER_PC`), always, for players.
8. **Shown ASPD.** The client is sent `amotion` and shows `(2000 − amotion) / 10`, which is `200 − adelay / 20`
   cut to a whole number.

So: motion 500 → one attack every 1,000 ms → ASPD 150. Motion 100 → one attack every 200 ms (5 per second) → ASPD
190, the cap. With no job data the motion is 2000 as it is (ASPD 0).

Monsters use `AttackDelay` and `AttackMotion` from `mob_db.yml` directly.

## Stats, gear and the order of the player recalculation — read

`status.cpp:3754–4660` (`status_calc_pc_sub`), `pc.cpp:3725–3983` (`pc_bonus`).

- Order: worn equipment (its defence, weapon attack, refine, script), ammunition, combos, then cards. Stat bonuses
  gathered up to the combos are "from equipment" (`param_equip`), the ones from cards are kept apart
  (`param_bonus`, `status.cpp:4093–4094`); only max HP / SP tell them apart.
- **Stats** (`4248–4302`): job bonus for the job level (a running total per level) + passive skills (Owl's Eye
  DEX and the like) + stat points + cards + equipment, each kept within 0–65535.
- **Weapon attack** (`3940–3989`): the weapon's `Attack` plus flat `bonus bAtk` of gear goes to the hand's `atk`;
  the refine bonus `bonus / 100` goes to `atk2`, the over-refine range to `overrefine`. A weapon held in the left
  hand alone fills the left-hand values; every other weapon the right-hand ones. Bare hands: attack 0, weapon level
  0, type fist — flat `bAtk` from other gear still counts.
- **Ammunition** (`4042–4053`): its `Attack` is `arrow_atk`, apart from weapon attack. Its script runs with the
  arrow flag: only hit, critical, element, range and damage-by-target bonuses count. With a bow or gun its element
  becomes the weapon's (`pc.cpp:3883–3893`).
- **Flat bonuses** to hit, flee, critical (`× 10`), perfect dodge (`× 10`), soft defence and soft magic defence are
  added before `status_calc_misc` puts the stat part on top; `bonus bBaseAtk` likewise for status attack.
- **Percentages from gear** (`4407–4446`): magic attack, hit, flee, soft defence, soft magic defence each
  `× (100 + n) / 100`, the rate never below 0. Magic attack: flat `bonus bMatk` first, then the rate
  (`6239–6255`).
- **Passive skills** add to hit and flee *after* the percentage (`4480–4524`).
- **Weight** (`3653–3690`): limit = job `MaxWeight` + STR × 300 (STR as raised with points, no bonuses) + flat
  `bonus bAddMaxWeight` + Enlarge Weight Limit 2000 per level (+ 10000 on a Peco). Carried = every inventory item
  × amount, worn pieces included.
- Players are medium, race "player human", defending element Neutral level 1 unless `bonus bDefEle` (armour
  cards) changes it (`3829–3841`).

## Defence values — read

`status.cpp:3917` (gear), `4013–4014` and `4096` (refine), `4573–4608` (percentage and cap), `2712–2719` (soft),
`pc.cpp:3782–3815`, `src/config/const.hpp:53–55`, `conf/battle/player.conf:132–137`, `battle.conf:117–120`.

Hard defence (`def`, a percentage off physical damage):

1. Every worn piece's `Defense` is added, and each `bonus bDef,n` on top; in Pre-Renewal the value is a signed 8-bit
   number, so after each bonus it is kept within −128…127.
2. **Refine.** The refine table's bonus for each refined armour piece (hundredths: 70 per level) is summed over all
   pieces, then `(sum + 50) / 100` is added once. So two +7 pieces give `(980 + 50) / 100 = 10`, and two +1 pieces
   give 1, not 0.
3. **Percentage.** `def = def × (100 + bDefRate) / 100`, the rate never below 0, result within −128…127.
4. **Cap.** If `def > max_def` (99): `def2 += over_def_bonus × (def − 99)` and `def = 99`. `over_def_bonus` is 0, so
   everything above 99 is lost. (This is the `weapon_defense_type: 0` path.)

Hard magic defence (`mdef`) is the same without gear values and refine: `bonus bMdef` within −128…127, then
`bMdefRate`, then the same cap of 99 (`magic_defense_type: 0`).

Soft defence (`def2`) = `bonus bDef2` + VIT, kept within 0–32767, then `× (100 + bDef2Rate) / 100`.
Soft magic defence (`mdef2`) = `bonus bMdef2` + INT + VIT/2, the same way.

Hard defence can be negative; it then adds damage in `battle_calc_defense_reduction`.

## Order of a normal attack — read

`battle.cpp:5387–5792` (`battle_calc_weapon_attack`) and the functions it calls; settings from
`conf/battle/battle.conf`, `player.conf`, `items.conf`, `skill.conf`. Implemented in
`packages/game-core/src/combat/physical.ts`; the tests in `physical.test.ts` pin this order. Each later section
gives the details of one step.

**Rolls, in this order** (`5424–5450`):

| # | Roll | Where | Notes |
|---|---|---|---|
| R1 | Perfect dodge | `5424` | `rnd(0, 999) < perfect dodge` of the target. First of all: it beats even a critical. Only players have it. |
| R2 | Double attack | `5433`, `4311–4330` | `rnd(0, 99) < chance`. Players with a weapon in the right hand. Gear's `bDoubleRate`; the skill joins in stage 3. |
| R3 | Critical | `5436`, `3017` | `rnd(0, 999) < critical chance`. Rolled only if the attacker's critical is not 0. |
| R4 | Hit | `5450`, `3228` | Skipped by a critical. First gear's perfect hit (`rnd(0, 99) < percent`), then `rnd(0, 99) < hit chance`. |

A miss ends the attack with 0 damage (stage 3: Weaponry Research and Star Crumbs still add theirs on a miss).

**Damage of a hit, in this order.** `D` is the damage of one hand; a dual wielder carries two numbers (right, left)
through steps 1–8.

| # | Step | Where | What happens |
|---|---|---|---|
| 1 | Base damage | `5456`, `4138–4228`, `2515–2635` | Weapon roll (+ arrow roll), × size modifier, + base attack, + over-refine roll. A critical takes the top of the weapon roll and the full arrow, then `D += D × critical damage % / 100`. |
| 2 | Skill ratio | `5465–5489` | `D = D × ratio / 100` — 100 for a normal attack. Then the skill's flat addition, gear's `bSkillAtk` for that skill, the target's `bSubSkill`. |
| – | Status bonuses | `5614` | Stage 3 (`battle_attack_sc_bonus`). |
| 3 | Defence | `5625`, `4720–4883` | Only if the damage so far is not 0. `D = D × (100 − DEF) / 100 − soft DEF`. Ignored by a critical and by ignore-defence gear; turned into a multiplier by defence-ratio gear. One soft-defence roll serves both hands. |
| 4 | Refine attack, floor | `4903–4912` | `D += refine attack` of that hand's weapon (players). Then right hand at least 1, left hand at least 0. |
| 5 | Masteries | `4914`, `3781`, `2277` | Stage 3. Added after the floor, so they are not reduced by defence but are multiplied by element and cards. Floor of 1 again (`4931`). |
| 6 | Element | `5643`, `3645–3703`, `511–717` | `D = D × table % / 100`, each hand with its own weapon's element, only while a hand is above 0. Skipped entirely for normal attacks of monsters, pets and homunculi (`attack_attr_none: 14`). A negative result becomes 0 (`attribute_recover: no`, `3769`): no healing. |
| – | Star Crumb, Spirit Spheres, Weaponry Research, Hilt Binding | `3709–3717`, `5723–5728` | Stage 3. Flat, after the element table, before cards. |
| 7 | Attacker's gear and cards | `5741`, `940–1087` | One rate out of 1000 built from the percentages by race, element, size, race group, class, this monster, melee / ranged; applied once. Players only. |
| 8 | Defender's gear and cards | `5753`, `1089–1154` | The same for the target's reductions. Players only, so in this game: monster attacking player. |
| 9 | Number of hits | `5768`, `4247` | Right hand × 2 on a double attack (skills: × their hit count). The left hand is not multiplied. |
| 10 | Two hands | `5770`, `5027–5075` | Dual wield: right × 50 %, left × 30 % (before the Assassin masteries of stage 3), each at least 1 if it was not 0. Katar: the left number is replaced by `right × (1 + 2 × Double Attack level) / 100`. |
| 11 | What the target takes | `5129–5153`, `1668–2064` | Player target: gear's `bNoWeaponDamage` percentage off. Monster target: `× damage taken % / 100`, at least 1. Statuses (stage 3) sit between the two. |

After that the total of both hands is looked at: below 1 it is shown as a miss (`6766`).

**Player attacking monster:** steps 1–7, 9–11. **Monster attacking player:** step 1 is `rnd` from Attack up to but
not including Attack2, + 0 base attack; steps 3 (with the player's soft-defence formula and the attacker-count
penalty), 4's floor of 1, 8, 11. No critical (R3 is not rolled), no element table (step 6), no gear of its own
(step 7). The player's perfect dodge (R1) and the Flee penalty apply.

**Plant-type targets** (monsters that ignore melee or ranged weapon damage, `2890`, `5452`, `4951–5017`): none of
steps 1–8 run. A hit does 1 with the right hand (× hits) and 1 with a second weapon (0 with a katar); if both hands
hit and the right did more than 1, both are 1.

**Minimum damage.** The floor of 1 is at step 4, before the element table. So a hit is at least 1 unless the element
percentage is 0 or negative — or below 100 on a very small number (`1 × 25 / 100 = 0`: Neutral on Ghost level 1
against a hit of 1 to 3 does 0). Card reductions cut the *part taken off*, so they never bring 1 down to 0 short of
a 100 % reduction. `skill_min_damage: 0`: no per-hit minimum.

**What a critical changes (Pre-Renewal).** It cannot miss (R4 skipped). The weapon roll is its maximum and the arrow
its full attack. Both defences are ignored (`3336`), which also means defence-ratio gear does nothing. Gear's
`bCritAtkRate` is added at step 1. There is **no** × 1.4: that line is `#ifdef RENEWAL` (`2630`, `5646`). Size,
refine attack, element and cards apply as usual.

**Not built in stage 2, by decision:** masteries and other passive skills, statuses, damage reflection, HP / SP
drain, statuses and auto-casts on hit. The bonus records of gear for these are stored, but no rule reads them yet:
the kinds marked `unread` in `equipment/bonus-homes.ts`.
A bow or gun without ammunition cannot attack at all in the reference (`7163–7200`); the damage rules here would
let it shoot with arrow attack 0, so the fight engine must refuse the attack.

## Does an attack hit — read

`battle.cpp:3228` (`is_attack_hitting`), `5424` (perfect dodge).

1. Perfect dodge, before everything else and only for normal attacks: `rnd(0, 999) < flee2` (R1 above).
2. A critical hits. Otherwise gear's perfect hit is rolled: `rnd(0, 99) < percent`, where the percent is the highest
   `bPerfectHitRate` plus the sum of `bPerfectHitAddRate` (`pc.cpp:4063–4069`, `status.cpp:4222`).
3. `hit chance % = 80 + attacker Hit − target Flee`. The target's Flee is first reduced when it is a player with 3
   or more attackers: `Flee × (100 − (attackers − 2) × 10) / 100`, never below 1 (`3265–3276`).
4. A player who shoots (bow or gun) adds the Hit of the ammunition (`3284`).
5. Skill and passive adjustments — stage 3 (Double Attack +1 per level on a double hit `3297`, Weaponry Research
   `hit += hit × 2 × level / 100` `3304`, per-skill bonuses). Vulture's Eye is already in Hit in Pre-Renewal.
6. Clamp to 5–100, roll `rnd(0, 99) < chance`.

## Is it a critical — read

`battle.cpp:3017` (`is_attack_critical`).

- Nothing is rolled when the attacker's critical is 0. `enable_critical: 17` gives critical to players and
  mercenaries; monsters, pets and homunculi have 0.
- `chance (×10) = attacker Critical + gear's critical against the target's race (bCriticalAddRace, × 10)`; when a
  player shoots, also `+ ammunition's critical + bCriticalLong` (`3049–3053`).
- `− target LUK × 2`. The factor is 3 when something that is not a player attacks a player (`3061`).
- Doubled against a sleeping target (stage 3). Skills crit only if flagged as able to.
- A player target's `bCriticalDef` then cuts it: `chance × (100 − n) / 100` (`3150`).
- Roll `rnd(0, 999) < chance`.
- Gear's double attack and a critical can happen together; a learned Double Attack skill stops the critical
  (`3038`, stage 3).

## Physical base damage — read

`battle.cpp:2515` (`battle_calc_base_damage`), called from `4138–4228` (`battle_calc_skill_base_damage`).

Player, per hand, in this order:

1. `max = weapon ATK` of the hand (the weapon's attack + flat `bAtk`; not the refine attack).
2. `min = DEX`; if the hand holds a weapon, `min = DEX × (80 + weapon level × 20) / 100`; capped at `max`.
3. Shooting (a bow always; a gun unless the hit is critical, `4152–4166`): `min = min × max / 100`; if that
   exceeds `max`, `max = min`.
4. `D = min + rnd(0, max − min − 1)` — the top of the range is never rolled. A critical: `D = max`. (A critical
   that is not shooting skips steps 2–3.)
5. Shooting: `D += rnd(0, arrow ATK − 1)`, or the full arrow ATK on a critical (`2577`).
6. `D = D × size modifier / 100` (`size_fix.yml`, the weapon type of that hand against the target's size), unless
   gear has `bNoSizeFix` (`2581`). Only the weapon and arrow part is scaled.
7. `D += base attack` (status ATK) (`2624`).
8. Over-refine: `D += rnd(1, over-refine value)` of that hand's weapon (`2407–2424`).
9. On a critical: `D += D × bCritAtkRate / 100` (`4197–4200`).

Bare hands: `max` is 0 (+ flat `bAtk` of other gear), so the hit is base attack alone.

Monster (and every non-player): `min = Attack`, `max = Attack2` (the minimum lowered to the maximum if above),
`D = min + rnd(0, max − min − 1)`, `+ base attack` (0 for monsters). No size modifier.

A skill in Pre-Renewal first works this out as a normal attack and keeps it aside (`basedamage`, used by Magnum
Break's fire bonus), then works it out again for the skill (`5456–5461`): two sets of rolls. Stage 3.

Maximize Power makes `min = max`. Weapon Perfection skips the size modifier. Both stage 3.

## Defence — read

`battle.cpp:4720` (`battle_calc_defense_reduction`), `3328` (`attack_ignores_def`), `3165`
(`is_attack_piercing`), `4894` (`battle_calc_attack_post_defense`).

Both values are prepared once per attack, in this order:

1. Start from the target's hard `DEF` and soft `DEF2`.
2. Attacker's gear `bIgnoreDefRaceRate` + `bIgnoreDefClassRate` for the target (sum, at most 100):
   `DEF −= DEF × n / 100`, the same for `DEF2` (`4735–4741`).
3. Target is a player with 3 or more attackers (counted up to 22): both `× (100 − (attackers − 2) × 5) / 100`.
   A player's `DEF2` is then at least 1 (`4780–4798`).
4. Soft defence. Player being hit: `DEF2×3/10 + rnd(0, max(0, DEF2²/150 − DEF2×3/10 − 1)) + DEF2/2`
   (`4810–4812`). Monster being hit: `DEF2 + rnd(0, (DEF2/20)² − 1)` (`4831–4832`).
   Divine Protection adds `(base level/25 + 3) × skill level` against Undead and Demon monsters (stage 3).
5. Hard `DEF` above 100 counts as 100 (`4872`).

Then per hand (`4873–4881`):

- Normal: `D = D × (100 − DEF) / 100 − soft DEF`. The result can be 0 or negative here; hard defence can be
  negative and then adds damage.
- **Ignores defence** — `D` unchanged: a critical; a skill flagged `IgnoreDefense`; gear `bIgnoreDefRace`,
  `bIgnoreDefEle` or `bIgnoreDefClass` matching the target.
- **Pierces** (Ice Pick; `bDefRatioAtkRace`, `bDefRatioAtkClass`), only when not ignoring and not critical:
  `D = D × (DEF + soft DEF) / 100`, nothing subtracted.
- `left_cardfix_to_right: yes` (`player.conf:20`): ignore / pierce rules on a left-hand weapon count for the right
  hand; they count for the left hand only when there is no right-hand attack (weapon in the left hand only).

After defence (`4903–4912`): `D += refine attack` of the hand's weapon (`rhw.atk2` / `lhw.atk2`: the refine table's
bonus per level, `status.cpp:3956`), then the right hand is floored at 1 and the left at 0, then masteries.

## Element, size, race, cards — read

`battle.cpp:511` (`battle_attr_fix`), `3460` (`battle_get_weapon_element`), `3645` (`battle_calc_element_damage`),
`769` (`battle_calc_cardfix`).

**Attack element.** Right hand: the weapon's element (`bAtkEle` of gear replaces it; when shooting, the arrow's
element replaces that, `3476`); left hand: the left weapon's. Monsters: Neutral. Endows override all (stage 3).

**Element table.** `D = D × percent / 100` with the percent from `attr_fix.yml` for attack element × target element
× target element level (`527`, `712`). Applied after defence, refine and masteries, only while a hand is above 0.
Not applied to normal attacks of monsters, pets and homunculi (`3669`). The call passes flag 1, so a negative
percent stays negative and gives negative damage, which `attribute_recover: no` then cuts to 0 (`3769`).

**Size.** Part of base damage (step 6 there), not of the card step.

**Attacker's gear and cards** (`940–1087`; players only; skipped by skills flagged `IgnoreAtkCard`). A rate starts
at 1000 and is multiplied by `(100 + n) / 100` once per kind, the fraction cut off each time; bonuses of one kind
add up first, and the entry for "all" is added to the entry for the target. Then
`D = D − D × (1000 − rate) / 1000` (`806`): the *added part* is cut to a whole number.

- Shooting (bow or gun): race → target element → size → race groups (summed) → class; each is gear + ammunition
  (`943–970`). A left-hand weapon's bonuses are not looked at.
- Melee, with `left_cardfix_to_right: yes`: target element → race → size → race groups (one factor per group) →
  class; each is right hand / ordinary gear + left-hand weapon (`1020–1053`). Advanced Katar Mastery multiplies in
  here (stage 3).
- Then for both: the bonus against this very monster (`bAddDamageClass`, `1062`) → `bShortAtkRate` for melee or
  `bLongAtkRate` for ranged (`1077–1080`).
- The left hand of a dual wielder gets its own rate: only the left weapon's bonus against this very monster
  (`1068–1083`).

**Defender's gear and cards** (`1089–1154`; players only; skipped by `IgnoreDefCard`). The same kind of rate with
`(100 − n) / 100` factors, in this order: the attack's element (`bSubEle`, with the forms limited to some attacks)
→ the attacker's size (`bSubSize`) → its race groups, summed (`bSubRace2`) → its race (`bSubRace`, with the
limited forms) → its class (`bSubClass`) → this very monster (`bAddDefMonster`) → `bNearAtkDef` for melee or
`bLongAtkDef` for ranged. A rate below 0 counts as 0. Because the *part taken off* is what gets cut,
`99 − 99 × 300 / 1000 = 99 − 29 = 70`, not 69.

**Melee or ranged.** Normal attack of a player: ranged with a bow or gun, else melee. Of anything else: ranged when
its attack range is above 3 cells (`2943`, `5316`). `cardfix_monster_physical: yes`: every attack of a monster
counts as a weapon attack for the limited forms.

Not in the game data, so not applied: `bSubDefEle`, `bWeaponSubSize`, `bCritDefRate`, `bWeaponDamageRate`,
`bNonCritAtkRate`.

Masteries (Sword Mastery and the like): `battle.cpp:2277`, `3781` — stage 3; their place is step 5 of the order.

## Magic damage — read

`battle.cpp:5801–6281` (`battle_calc_magic_attack`), `511–717` (`battle_attr_fix`), `769–936`
(`battle_calc_cardfix`, `BF_MAGIC`), `4238–4257` (hit count), `1668–2065` (`battle_calc_damage`), `2671–2747`
(melee or ranged), `pc.cpp:9571–9605`; settings `battle.conf:75`, `120`, `items.conf:144`, `skill.conf:78`, `108`.
Built in `packages/game-core/src/combat/magical.ts` and `magic-cardfix.ts`.

The order for an ordinary spell; every division cuts the fraction off:

1. **Plants** (`5828`, `5869`, `2903`). A target with the ignore-magic mode takes 1; steps 2–8 are skipped.
2. **MATK roll** (`5969–5973`). `min + rnd() % (max − min)` when max is above min, else min: the maximum itself is
   never rolled (MATK 295–460 rolls 295–459).
3. **Skill ratio** (`5996`). `damage × ratio / 100`.
4. **Gear bonus for the skill** (`6026–6027`, `6039–6040`). Caster: `damage += damage × bSkillAtk / 100`; then
   the target: `damage −= damage × bSubSkill / 100`. Both look the exact skill up, there is no "all skills" entry.
5. **Magic defence** (`6031–6036`, `6071–6114`). Skipped when the skill is flagged `IgnoreDefense` or the caster
   has `bIgnoreMdefRace` for the target's race. Otherwise the ignored share is `bIgnoreMdefRaceRate` (race + all)
   plus `bIgnoreMdefClassRate` (class + all), kept within 0–100; `mdef −= mdef × share / 100`; then
   `damage = damage × (100 − mdef) / 100 − mdef2` (`magic_defense_type: 0`).
6. **Minimum** (`6209`). Below 1 becomes 1.
7. **Element** (`6238`, `705–712`). Unless the skill is flagged `IgnoreElement`: `damage × modifier / 100` with
   the table entry for spell element × target element × its level. `attribute_recover: no` turns a negative
   modifier into 0, so a 0 or negative entry means the spell does 0 — step 6 does not bring it back to 1, and
   nothing is healed. A weak spell (1 after step 6) against a resisting element also ends at 0.
8. **Gear and cards** (`6241`, `769–936`). Each side builds one rate out of 1000, cutting after every factor, and
   applies it once as `damage − damage × (1000 − rate) / 1000` (the part taken off or added is what is cut).
   - Caster (players only; not for `IgnoreAtkCard` skills), in this order: magic damage against the target's race
     (race + all), against its element, of the spell's own element (`bMagicAtkEle`) — the two element ones not for
     `IgnoreElement` skills — against its size, against its class (`853–860`).
   - Then the target (players only; not for `IgnoreDefCard` skills) on the result: reduction from the spell's
     element, from the caster's size, from the caster's race group, from its race, from its class, the melee
     **or** ranged reduction, the magic reduction (`875–930`). `bNearAtkDef` / `bLongAtkDef` do count against magic
     in Pre-Renewal (`924–928`).
   - Reductions limited to some attacks (`bonus3 bSubEle`, `bonus3 bSubRace`) see a **monster's** spell as a
     physical skill, not a magical one: `cardfix_monster_physical: yes` (`800–803`).
   - Melee or ranged (`2671–2747`): a player's spell by the skill's cast range (under 4 cells is melee); everyone
     else by the distance to the target, 3 cells or less being melee (`skillrange_by_distance: 14`). The game has
     no positions, so a monster is taken to stand at its own attack range.
9. **Hit count** (`6263`, `4238–4257`). The skill database's count for the level: positive → `damage × count`;
   negative (one hit shown as several: Lord of Vermilion −10) → `damage / count × count`. Nothing happens to a
   damage of 0. `skill_min_damage: 0`: nothing lifts the total to 1 per hit afterwards, so a plant takes 0 from a
   split-hit spell.
10. **Final reductions** (`6267`, `1676–1698`, `2046–2051`). A player target: `damage −= damage × bNoMagicDamage /
    100` (Golden Thief Bug card: 100, the spell does 0). A monster target whose damage-taken rate is not 100:
    `max(damage × rate / 100, 1)`.

A monster casts with the same steps; it has no gear, so only its own roll and the target's side of 4, 8 and 10
apply.

Left for stage 3: every status on either side (`battle_attr_fix`'s Volcano / Deluge / Violent Gale, Lex Aeterna,
Assumptio, Energy Coat and the rest of `battle_calc_damage`), skills with their own base damage (Heal, Turn
Undead, Grand Cross, Fire Pillar's flat part, `5890–5967`, `6000`, `6171–6207`, `6244–6258`), and the split of an
area spell's MATK over its targets (`SplashSplit`, `5975–5980`).

Gear bonuses the reference reads here that the game data has no bonus kind for yet: `bSkillRatio`,
`bMagicAddRace2`, `bAddMagicDamageClass`, `bAddMDefMonster`, `bMagicSubDefEle`, `bMagicSubSize`,
`bIgnoreMdefEle`, `bIgnoreMdefClass`, `bIgnoreMdefRace2Rate`.

## Monster stats — read

`status.cpp:2600` (`status_calc_misc`), `2775` (`status_calc_mob_`), `mob.cpp:5104–5226` (database load).

- With no special state (no level-up, size change, guardian, slave) the monster's status is copied straight from
  the database (`status.cpp:2830–2836`). HP, STR…LUK, Attack, Attack2, Defense, MagicDefense, range, element and
  its level, delays all come from `mob_db` as they are.
- `hit = level + DEX`, `flee = level + AGI` (both clamped to at least 1), `def2 = VIT`,
  `mdef2 = INT + VIT/2` (`status.cpp:2735–2751`). Anubis: hit 152, flee 140, def2 10, mdef2 87.
- `matk = INT + (INT/7)²` to `INT + (INT/5)²` (`status.cpp:2735–2737`), the same as for players.
- Critical and perfect dodge are 0: `enable_critical: 17` is players and mercenaries, `enable_perfect_flee: 1` is
  players only, so `cri` and `flee2` are set to 0 (`status.cpp:2754–2766`).
- Base attack (`batk`) is 0: `enable_baseatk: 0x9` is players and homunculi only (`status.cpp:2424–2430`). A
  monster's hit is `rnd between Attack and Attack2` (`battle.cpp:2530–2538`, the minimum is lowered to the maximum
  if it is above it) plus 0.
- The monster's attack element is Neutral: `mob.cpp` never sets `rhw.ele`, and the weapon is bare-hand-like.
  Its own element (`def_ele`, `ele_lv`) is the database's Element and level (`mob.cpp:5322–5341`).

## Exp, drops and death penalty — read

`mob.cpp:3105–3230` and `3326–3355` (`mob_dead`), `4808` (`mob_drop_adjust`), `2818` (`mob_getdroprate`),
`pc.cpp:9999–10050` (`pc_dead`), `conf/battle/exp.conf`, `drops.conf`.

- **Exp.** The database exp is multiplied by `base_exp_rate` / `job_exp_rate` (100) and cut to a whole number when
  the database loads (`mob.cpp:5077`, `5086`). A lone killer has a 100% share, so he gets exactly that (the
  `exp_bonus_attacker` 25% only applies from two attackers on). There is no Pre-Renewal level-difference rule: the
  level penalty sits inside `#ifdef RENEWAL_EXP` (`mob.cpp:3211`).
- **Drop rate.** Each normal line is `rate × item_rate / 100`, kept between 1 and 10,000, applied when the database
  loads (`mob_drop_adjust`, `mob.cpp:4808–4820`). Cards, equipment, healing, usable and common items each have
  their own `item_rate_*` setting in `drops.conf`; all are 100, and the game has one `dropRate` for all of them.
  `mob_getdroprate` adds nothing at defaults (`drops_by_luk` 0, no bonus items, `mob_size_influence` off) and caps
  at 10,000, minimum 1 (`mob.cpp:2879–2886`). The 90% `drop_rate_cap` only matters when a bonus raises a rate.
- **Drop order.** One `rnd() % 10000 >= rate` roll per line, in database order; a pass drops one item
  (`mob.cpp:3326–3355`). MVP lines are rolled separately for the MVP player only.
- **Death penalty.** `death_penalty_type: 1`, base and job `100` (= 1%): the penalty is 1% of the exp the *current
  level needs* (`pc_nextbaseexp`, `pc_nextjobexp`), cut to a whole number, never more than the exp held
  (`pc.cpp:10019–10039`). Novices lose nothing (`pc.cpp:10000`), and nothing is lost at the maximum level
  (`death_penalty_maxlv: 0`). Zeny penalty is 0.

## Skills: cast, delay, cost, and the first-job numbers — read (stage 3 Task 6)

`skill.cpp:10122–10200` (`skill_castfix`), `10385–10486` (`skill_delayfix`), `9300–9690` (requirements),
`5060–5072` and `unit.cpp:1880–1990` (when the next action is allowed), `battle.cpp:2277–2347`
(`battle_addmastery`), `3706–3765`, `4311–4330`, `4355–4375`, `4816–4818`; `src/map/skills/<job>/<skill>.cpp`.

- **Cast time.** `castTime × (150 − DEX) / 150`, cut off; instant from DEX 150 (`castrate_dex_scale: 150`). Then
  gear: the bonus for the one skill is added as a percentage of the time, then the general cast bonus scales the
  result (in single precision). Being hit breaks a cast that the data marks interruptible, unless gear protects
  it (`unit_skillcastcancel`, `unit.cpp:3405–3431`); nothing has been paid then, and the caster may act at once.
- **Cost.** SP, HP and zeny are checked when the cast begins and taken when it ends (`skill.cpp:9600–9690`).
  A skill with an HP cost is refused when it would leave no HP (`9496`).
- **After-cast delay.** The skill's own, from the data; DEX and AGI do not shorten it (`delay_dependon_dex: no`,
  `delay_dependon_agi: no`). Gear's delay bonus scales it. The per-skill cooldown is separate (Provoke 1 s,
  Endure 10 s) and blocks only that skill.
- **When the next action is allowed.** For a skill begun at S that lands at L: the next skill at the latest of
  `L + delay`, `S + amotion + 100 ms` and `S + 100 ms` (`min_skill_delay_limit`); the next normal attack not
  before `S + adelay` either. After a normal attack a skill may follow after `amotion + 100 ms`.
- **Skill range.** A negative range in the data is that many cells for a player (`skill_get_range2`,
  `skill.cpp:330–346`), at most 14; skills flagged `AlterRangeVulture` gain a cell per level of Vulture's Eye.
- **Weapon skills** roll to hit like a normal attack, with the skill's own change to the hit chance (Bash + 5% of
  the chance per level, Magnum Break + 10%); they are never critical and are not dodged by luck. Ratios:
  Bash 100 + 30/level, Magnum Break 100 + 20/level (inner cells), Mammonite 100 + 50/level, Double Strafe
  100 + 10 × (level − 1) twice, Arrow Shower 75 + 5/level, Envenom 100 plus a flat 15/level that is dealt even on
  a miss and has the element table applied once more.
- **Magic skills** always hit. Bolts 100% per hit, one hit per level; Soul Strike 100% (+ 5%/level against the
  Undead element); Napalm Beat 70 + 10/level, the MATK roll divided by the number of targets; Fire Ball
  70 + 10/level; Thunderstorm 80% per hit; Holy Light 125%. Heal: `(base level + INT) / 8 × (4 + 8 × level)`;
  against the Undead element half of that as Holy damage that ignores magic defence.
- **Masteries** are added after defence and the floor of 1, before the element table: Sword and Two-Handed Sword
  Mastery 4/level with their weapon types; Demon Bane `level × (base level / 20 + 3)` against the Undead element
  or the Demon race. Divine Protection adds `(base level / 25 + 3) × level`, rounded, to soft defence against
  such monsters. Double Attack: 5%/level with a dagger (the higher of skill and gear counts), never a critical,
  + level to the hit chance.
- **Buffs.** Blessing: STR, INT, DEX + level. Increase AGI: AGI + 2 + level. Improve Concentration: AGI and DEX
  + (2 + level)% of the stat without the part cards give, taken before the other two. Angelus: soft defence
  + 5%/level. Endure: MDEF + level, ends after 7 hits by monsters. Provoke on a monster: attack + (2 + 3 × level)%,
  both defences − (5 + 5 × level)%; chance 70 + 3 × level + user's level − target's level; not on bosses or the
  Undead element. Magnum Break leaves a 10 s bonus of 20% of a plain attack's damage as Fire.
- **Items.** `itemheal` amounts are multiplied by `100 + 2 × VIT + 10 × Increase HP Recovery level` percent
  (INT and Increase SP Recovery for SP), plus gear's item-heal bonuses (`pc_itemheal`, `pc.cpp:10695–10745`).
- **Not the reference's:** regeneration. The owner's rule replaces it (design 6.3; `rules/rest.ts`,
  `tuning.ts`).

## Skill metadata above the learnable cap

The generated skill arrays retain their existing field names and zero-based indexes, but contain thirteen
server levels independently of `maxLevel`. That field still limits player learning. The source is
`reference/src/map/skill.hpp:43` (`MAX_SKILL_LEVEL = 13`) and `SkillDatabase::parseNode`,
`reference/src/map/skill.cpp:14704-14765`: scalars fill every slot; lists assign their explicit levels, then
try constant differences with periods from one through half the listed range. The first matching period
continues to thirteen. A descending continuation crossing below one after a nonnegative value stays at one;
non-pattern lists repeat their final value. Element lists instead leave unlisted levels Neutral
(`skill.cpp:14968-15022`); scalar elements fill all slots.

The pure `skills/level.ts` getter follows `skill_get_lv` (`skill.cpp:161-173`). For level L > 13 and the
thirteenth value c > 1, with a and b the eleventh and twelfth values, it returns
`c + trunc((L - 13 + 1) * (b - a) / 2) + trunc((L - 13) * (c - b) / 2)`.
Each signed half is truncated separately, as in C++; values <= 1 stay at c. Formulas still receive actual L,
without clamping to the player's maximum. Element names use their reference enum values (`map.hpp:390-406`).
Paid requirements use a different rule: `skill_get_requirement` caps L to 1..13 (`skill.cpp:9757`).

Reference examples: Fire Bolt 20 has twenty Fire hits and costs 36 SP (the level-13 requirement);
Jupitel Thunder 20 has twenty-two hits. Storm Gust 20 keeps Water and a 4,600 ms lifetime, while its DEX-zero
cast time is 25,500 ms: `18,000 + 8*1,000/2 + 7*1,000/2`. The extra half-step follows the source expression.
Generated JSON remains ignored; regenerate with `pnpm data:import` when checking out this change.

## Sage casting and fields

Free Cast keeps a separate cast completion time while normal attacks use the same actor schedule. Its
Pre-Renewal motion is `motion + trunc((2000-motion)*(55-5*(level+1))/100)`, after rate changes and before
the final ASPD limits (`reference/src/map/status.cpp:6398-6417`). Motion 500 becomes 1,175 at level 1 and
stays 500 at level 10; pre-limit motion 20 becomes 911 at level 1. Interrupted/completed casts rebuild
ordinary attack speed. No movement speed is invented for the abstract fight map.

Auto Spell accepts optional `selectedSkillId` on a skill rule and pending cast. Without one it picks the
first learned and unlocked entry in the reference menu order (`clif.cpp:8428-8437`): Napalm Beat, Cold Bolt,
Fire Bolt, Lightning Bolt, Soul Strike, Fire Ball, Frost Diver. The menu unlocks and maximum spell levels
follow `skill.cpp:10725-10748`; casting chance is `5+2*level` percent (`status.cpp:10984-10993`).
On a normal weapon hit, the reference rolls the stored maximum spell level down one at rolls 15..49,
or halves it at 50..99, then charges `trunc(base SP*2/3)` (`battle.cpp:7489-7529`). Trigger effects have no
cast timer. Their skill-only delay blocks new skills while preserving an already pending spell.

Volcano, Deluge and Violent Gale share one party field. Their secondary ATK, HP and Flee bonuses require
matching armor elements; the 10/14/17/19/20 percent attacking-element bonus does not
(`status.cpp:10994-11038`, `battle.cpp:531-551`). Pre-Renewal applies that bonus to damage before the element
table. A same-caster replacement field refunds the Yellow Gemstone (`mage/volcano.cpp:10-28` and siblings).

## Not yet covered

Status ailment chances and durations, monster skills and AI modes, exp sharing in parties, MVP exp and drops.
They are read by the stage that needs them.
