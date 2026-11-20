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

## Not yet covered

Exp and level-up, stat point costs, drop rolls, weight, cast time and skill delay, status effect chances and
durations, monster AI modes, exp sharing in parties. All are needed in stage 2 or 3 and are read then.
