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
- Max HP: `base × (1 + VIT/100)`, then `× 1.25` for transcendent jobs, then `+ VIT gained from equipment`,
  `+ flat bonuses`, then percentage bonuses from equipment and items, then percentage bonuses from statuses.
- Max SP: the same shape with INT.

## Attack speed — partly read

`status.cpp:2355` (`status_base_amotion_pc`), `4615–4637`.

- Start from the job's delay for the weapon type (`job_aspd.yml`). Dual wield: `(right + left) × 7/10`.
- `delay -= delay × (4×AGI + DEX) / 1000`, then `+ flat ASPD bonus`.
- **To check:** how that delay is scaled, capped by `max_aspd` 190, reduced by percentage bonuses (potions, Two-Hand
  Quicken, Adrenaline Rush), and turned into the time between two attacks (`adelay = 2 × amotion` for players,
  `status.cpp:4620–4637`). Known anchor for a test: ASPD 190 is 5 attacks per second.
- Monsters use `AttackDelay` and `AttackMotion` from `mob_db.yml` directly.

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

Level-up and stat point costs, weight, cast time and skill delay, status effect chances and durations, monster AI
modes, exp sharing in parties, MVP exp and drops. All are needed in stage 2 or 3 and are read then.
