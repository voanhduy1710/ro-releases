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
| `enable_critical` | 17 | players and homunculus can crit; ordinary monsters cannot |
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

## Does an attack hit — read

`battle.cpp:3228` (`is_attack_hitting`).

1. Perfect Dodge is checked first for players being hit (**to check** exact order and roll).
2. `hit chance % = 80 + attacker Hit − target Flee`, with the target's Flee first reduced by the attacker-count
   penalty above.
3. Skill and passive adjustments (Vulture's Eye +1 per level for bows, Double Attack +1 per level, per-skill
   bonuses).
4. Clamp to 5–100, roll `rnd(0, 99) < chance`.
5. Critical hits never miss.

## Is it a critical — read

`battle.cpp:3017` (`is_attack_critical`).

- `chance (×10) = attacker Critical + race bonuses − target LUK × 2`. When a monster attacks a player the factor is
  ×3, but ordinary monsters cannot crit at all with default settings.
- Doubled against a sleeping target. Skills crit only if flagged as able to.
- A critical does maximum weapon damage and ignores Flee. **To check:** the ×1.4 damage bonus and whether it ignores
  defence in Pre-Renewal.

## Physical base damage — read

`battle.cpp:2515` (`battle_calc_base_damage`).

Player, normal attack:

- `max = weapon ATK`.
- `min = DEX × (80 + weapon level × 20) / 100`, capped at `max`.
- Bows: `min = min × max / 100`; if that exceeds `max`, `max = min`.
- `damage = min + rnd(0, max − min − 1)`; on a critical, `damage = max`.
- Bows add arrow ATK: `rnd(0, arrow ATK − 1)`, or the full arrow ATK on a critical.
- Multiply by the weapon's size modifier (`size_fix.yml`) for the target's size.
- Add base attack (status ATK).

Monster: `damage = rnd between Attack and Attack2 from mob_db + its base attack`.

Maximize Power makes `min = max`.

## Defence — read

`battle.cpp:4720` (`battle_calc_defense_reduction`).

- Hard defence `DEF` (armour, 0–99 after the cap; monsters' `Defense`) is a percentage:
  `damage = damage × (100 − DEF) / 100`.
- Soft defence is then subtracted. For a player being hit:
  `VIT×3/10 + rnd(0, max(0, VIT²/150 − VIT×3/10 − 1)) + VIT/2`, where VIT here is DEF2.
  Divine Protection adds `(base level/25 + 3) × skill level` against Undead and Demon monsters.
- For a monster being hit: `VIT + rnd(0, (VIT/20)² − 1)`.
- The attacker-count penalty reduces both parts first (players only).
- Cards and skills that ignore defence skip it; piercing attacks (Ice Pick) turn defence into bonus damage.

## Element, size, race, cards — to check

- Element: `battle.cpp:511` (`battle_attr_fix`) multiplies by the percentage in `attr_fix.yml` for attack element ×
  defender element × defender element level.
- Card and equipment modifiers by race, element, size and class: `battle.cpp:769` (`battle_calc_cardfix`).
- Masteries (Sword Mastery and the like): `battle.cpp:2277`, `3781`.
- The order in which skill ratio, defence, masteries, element and card modifiers are applied is decided in
  `battle_calc_weapon_attack` (around `battle.cpp:5400–5760`). The order changes results, so stage 2 must copy it
  exactly and pin it with tests.

## Magic damage — to check

`battle_calc_magic_attack` in `battle.cpp`. Expected shape: `rnd(MATK min, MATK max) × skill ratio`, reduced by
`MDEF` as a percentage and soft `MDEF2` as a flat amount, then element and card modifiers.

## Monster stats — read

`status.cpp:2600` (`status_calc_misc`), `2775` (`status_calc_mob_`), `mob.cpp:5104–5226` (database load).

- With no special state (no level-up, size change, guardian, slave) the monster's status is copied straight from
  the database (`status.cpp:2830–2836`). HP, STR…LUK, Attack, Attack2, Defense, MagicDefense, range, element and
  its level, delays all come from `mob_db` as they are.
- `hit = level + DEX`, `flee = level + AGI` (both clamped to at least 1), `def2 = VIT`,
  `mdef2 = INT + VIT/2` (`status.cpp:2735–2751`). Anubis: hit 152, flee 140, def2 10, mdef2 87.
- `matk = INT + (INT/7)²` to `INT + (INT/5)²` (`status.cpp:2735–2737`), the same as for players.
- Critical and perfect dodge are 0: `enable_critical: 17` and `enable_perfect_flee: 1` only include players and
  homunculi, so `cri` and `flee2` are set to 0 (`status.cpp:2754–2766`).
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

## Not yet covered

Level-up and stat point costs, cast time and skill delay, status effect chances and durations, monster AI
modes, exp sharing in parties, MVP exp and drops. All are needed in stage 2 or 3 and are read then.
