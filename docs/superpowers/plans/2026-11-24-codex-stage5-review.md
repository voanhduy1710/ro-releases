# Codex stage 5 review — 2026-11-24

Reviewer: Opus 5.5 (Sonnet 5.5 for the mechanical test/contract audit, Opus 5.5 for formula checks; no Fable).
Scope: `codex-parallel` commits after the stage 3 tip `c9c0a12` up to `5a97945` — status/skill foundations (S0–S4),
Swordman line (Knight, Lord Knight, Crusader, Paladin, carry-over), Mage line (Wizard, High Wizard, Sage, Professor,
carry-over), skill importer level extension `a5fa8ac`, and the asset nits in `5a97945`.
Reference: `C:\rAthena\reference` (pre-renewal paths, default `conf/battle/*.conf`).
Codex's evidence: `docs/superpowers/plans/2026-11-23-codex-parallel-work.md`.

## Verdict: NEEDS FIXES

The structure is good: game-core stays pure and deterministic, integer arithmetic follows C truncation, state is
plain JSON, the save still writes v2 with a separate idempotent helper, and most skill formulas match the reference
(about 80 skills and status rules were checked and match; list at the end). The tests mostly assert numbers derived
from the reference, and the numbers we recomputed by hand agree.

Seven findings give wrong game results against the reference and must be fixed before merge (H1–H7). Three of them
(H1, H3 and part of H7) are regressions Codex introduced into code that was correct at stage 3, each justified in the
evidence doc by a reading of the reference that the source does not support.

## Gates

- `pnpm typecheck`: **exit 0**, all six projects. (A fresh checkout first needs the git-ignored generated data:
  `pnpm data:import` and the mobile `assets/game/asset-index.generated.ts`; without them typecheck fails on missing
  modules only.)
- `pnpm test --maxWorkers=2` (with `RO_REFERENCE_DIR=C:/rAthena/reference`): **1,492 passed, 17 skipped, 4 todo;
  150 files passed, 1 skipped**, 257.7 s. One file, `apps/mobile/src/data/asset-lookup.test.ts`, failed to load because
  the git-ignored `assets-out/manifest.json` is absent in a fresh checkout; with `assets-out` linked from the main
  checkout it passes **9/9**. No real test failures.
- The four todos are the Archer/Acolyte/Merchant/Thief coverage checks owned by the Opus worker, as documented.

## Findings — must fix (wrong results vs reference)

**H1. Negative skill range turned into "weapon range + n − 1".** `packages/game-core/src/skills/pipeline.ts:120`
(introduced in `2ba32d9`; test `pipeline.test.ts:104-109`).
Reference `skill.cpp:330-334`: `if( range < 0 ) { if( battle_config.use_weapon_skill_range&bl->type ) return
status_get_range(bl); range *=-1; }` and `conf/battle/skill.conf:83` `skillrange_from_weapon: 0`. So `-n` is plain
`n` cells (cap 14); even with the option on it would be the weapon range alone, never `weapon + n − 1`. Asura (−2) with
a 4-cell weapon must reach 2, not 5; Double Strafe (−9) with a 5-cell bow reaches 13 instead of 9. Because
`skillReachCells(...) > 3` also decides melee/ranged at `pipeline.ts:361` and `generic.ts:117`, hits flip to ranged
(Pneuma blocks them, Safety Wall does not), and they now disagree with `combat/physical.ts:438`, which still uses
`Math.abs`.
Fix: `Math.min(Math.abs(listed), MAX_SKILL_RANGE)`; change the Asura test to expect 2; correct the evidence-doc line.

**H2. Shield Chain misses its flat bonus damage.** `skills/second/paladin.ts:19-24`; expected value in
`paladin.test.ts:182-189` (700) is wrong.
Reference `battle.cpp:4496-4507` (no RENEWAL guard), applied after the ratio by `battle.cpp:5463-5469`:
`bonus = (7 * weight) / 100; bonus += pow(skill_lv + refine, 2); atk = max(100, rnd_value(100, bonus));`.
With the test's Buckler +7 at level 5 the bonus is 42 + 144 = 186, so each cast deals (140 + 100..186) × 5 =
1,200..1,630, not 700.
Fix: for a player with a shield, add `max(100, rng 100..bonus)` after the ratio, before the hit multiplication;
update the test with a seeded roll.

**H3. After-cast delay gets a 100 ms floor.** `skills/pipeline.ts:88` (changed from a correct `0` in `2ba32d9`).
Reference `skill.cpp:10493`: `return max((int32)time,0);`. The 100 ms `min_skill_delay_limit` applies to cast start
(`unit.cpp:1983`) and, via `no_skill_delay: 2` (`conf/battle/skill.conf:48`, `skill.cpp:10392-10393`), to
**monsters**, whose delay is always exactly 100 ms regardless of the database value.
Fix: players `Math.max(Math.trunc(time), 0)`; monsters `min_skill_delay_limit` (100) if they go through this
function. Keep the cast-start 100 ms rule (`freeAt`) as is.

**H4. Lord of Vermilion lands 3 waves instead of 4 (≈25% less damage).** `skills/generic.ts:64` (first pulse at
`nowMs + interval`), used by `skills/second/wizard.ts:43`; test `wizard.test.ts:47-53` pins 3.
Reference `skill.cpp:6766-6771` with `skill_unitgrouptickset_search` creating a new entry at the current tick
(`set[j].tick = tick`): a target is hit on the first 100 ms unit-timer pass after placement, then every interval.
LoV (interval 1250, life 4000) → hits ≈0/1250/2500/3750 = 4.
Fix: first damage pulse at placement for interval damage units; re-check Storm Gust (still 10), Gravitation (5–9),
Heaven's Drive and Meteor counts afterwards; update the LoV test to 4.

**H5. Auto Spell only rolls on attacks that land damage.** `statuses/jobs/sage.ts:40` (`onAttackLanded`, which
`fight/damage.ts:29` calls only when `taken > 0`).
Reference `battle.cpp:7489`: `if (sc && sc->getSCE(SC_AUTOSPELL) && rnd()%100 < sc->getSCE(SC_AUTOSPELL)->val4)` sits
at top level of `battle_weapon_attack`, after `battle_calc_attack`, with no damage condition — it rolls on misses and
blocked hits too.
Fix: roll from the normal-attack path regardless of the damage result.

**H6. Dispell refuses status-immune (boss) monsters.** `skills/second/sage.ts:73`
(`target.mobId!==null && ...immunities.statusEffects) return`).
Reference `skills/mage/dispell.cpp:20-33`: the only immunity gate is `status_isimmune(target)` (Hermode/GTB-style,
`status.cpp:9285-9300`); there is no MD_STATUSIMMUNE check.
Fix: remove that early return; keep the 50+10·lv roll and `status_isimmune`.

**H7. Catalysts ignore Mistress card / Into the Abyss.** `skills/pipeline.ts:178` (check) and `:301` (consume).
Reference `skill.cpp:9936-9946`: with `no_gemstone` or SC_INTOABYSS, gemstone requirements become 0, except Hocus
Pocus and Ganbantein, which use one fewer (minimum 1). The `noGemstones` bonus exists
(`equipment/bonus-homes.ts:96`) but nothing reads it, so Mistress wearers are blocked or charged.
Fix: one shared item-requirement function used by both check and consume, applying this rule; add a test.

## Findings — should fix (medium)

- **M1. Land Protector rules.** `skills/zones.ts:43,51`. Reference `skill.cpp:11217-11233`: LP on LP deletes both;
  LP otherwise removes everything except `IsTrap` / `IgnoreLandProtector` units (all pre-re songs are
  IgnoreLandProtector); placing under LP is only refused for Fire Pillar (`:5830`) and Pneuma (`:3369`), magic units
  are just ineffective on LP cells (`:6381`). Ours removes/blocks every unit, songs included, and replaces old LP.
  Fix: honour both flags (already in `skills.json`), LP-on-LP removes both.
- **M2. Safety Wall / Pneuma can stack.** `skills/zones.ts:47-49`. Reference `skill.cpp:3369-3377` refuses any Safety
  Wall or Pneuma on a cell that already has either. Ours checks only the opposite type. Fix: block on either; block
  Pneuma under LP.
- **M3. Frozen/stoned/sleeping/stunned targets are not auto-hit.** `skills/generic.ts:122` and `combat/hit.ts`.
  Reference `battle.cpp:3250` (weapon) and `:6602` (misc): `opt1 && opt1 != OPT1_STONEWAIT && opt1 != OPT1_BURNING`
  → always hit. Stage 5 added these ailments but no hit path checks them. Fix: auto-hit when the target has an opt1
  status other than StoneWait.
- **M4. Golden Thief Bug / Hermode status immunity missing.** `statuses/resistance.ts:17`. Reference
  `status.cpp:9636-9647`, `:9297`: magic skills cannot apply statuses to `status_isimmune` players. Fix: rate 0 for a
  Magic source skill without IgnoreGTB when the target's magic immunity ≥ the GTB threshold.
- **M5. Joint Beat broken-neck ×2 does not double Berserk's +100%.** `skills/second/lord-knight.ts:38` with
  `combat/physical.ts:128`. Reference `battle.cpp:4429-4431` adds Berserk's +100 to the base ratio before
  `vitalstrike.cpp:14-18` doubles it: level 10 under Berserk = (200+50)×2 = 500%, ours 400%. Fix: pass the status
  ratio bonus into the skill ratio function (base ratio), add a Berserk test.
- **M6. Shield Chain +20 hit missing.** `skills/second/paladin.ts:23` → `pipeline.ts:395`. Reference
  `battle.cpp:3314-3315`: `hitrate += 20` after the cap. Fix: add it for skill 480 after clamping.
- **M7. Dispell removes songs outside their area.** `skills/second/sage.ts:73`. Reference `dispell.cpp`
  `if (!battle_config.dispel_song || ...val4 == 0) continue;` with `dispel_song: no` (`conf/battle/skill.conf:422`):
  the eight song statuses are never dispelled by default. Fix: always skip them.
- **M8. Mind Breaker treats Undead race as immune.** `skills/second/professor.ts:24-25`. Reference
  `battle_check_undead` with `undead_detect_type: 0` (`battle.cpp:7780-7782`, `conf/battle/battle.conf:72`) checks
  the Undead element only. Fix: element only.
- **M9. Two metadata reads bypass `skillLevel`.** `combat/magic-cardfix.ts:100` and `combat/physical.ts:438` still
  read `range[skill.level - 1]` directly (stage-3 code), so a monster skill above level 13 gets `undefined → 0`
  (melee). The S6a note says all level-dependent reads use the getter. Fix: use `skillLevel(...)` there too (keep
  `Math.abs`; see H1).

## Findings — low / nits

- `statuses/stealth.ts:156`: Hiding/Cloaking/Chase Walk end the moment SP hits 0; the reference ends only when an
  upkeep charge fails (`status.cpp:14172,14196`). This is a plan rule hard-coded outside `tuning.ts` — make it
  reference behaviour or a tuning key.
- `skills/second/wizard.ts:27`: Fire Pillar arms/ticks at a literal `1000` and falls back to `30000`; use
  `tuning.trapArmMs` (exists, unused here) and drop the fallback (Duration1 is imported). `skills/second/knight.ts:41`:
  Charge Attack's later distance `1` is a plan default not in `tuning.ts`.
- `skills/second/paladin.ts:71` Gospel recast: cancelling should not charge SP (`battlechant.cpp:17-22`,
  `SKILL_NOCONSUME_REQ`), and an enemy-Gospel debuff (`vals[0]===0`) must not count as the caster's own Gospel.
- `statuses/jobs/crusader.ts:35`: Reflect Shield damage not capped to the reflector's max HP (`battle.cpp:6903-6911`).
- `crusader.ts:31`, `paladin.ts:22`: monster Shield Boomerang/Chain omit ATK2 (`battle.cpp:4075-4076`).
  `lord-knight.ts:20-23`: monster Spiral Pierce should reuse base damage and be `BF_LONG|BF_MISC`
  (`battle.cpp:4040`, `spiralpierce.cpp:18-19`).
- `skills/mage.ts:84`: Fire Wall's no-knockback test should be Fire element or Undead element
  (`skill.cpp:2966-2970`), not race.
- `skills/second/wizard.ts:35`: Meteor Storm meteors land at 700 + 1000·(i−1) ms, not 1000·i
  (`skill.cpp:12436-12437`); count, hits, ratio and stun are correct.
- `skills/pipeline.ts:59-74`: truncate cast time to int after `skill_castfix` (`skill.cpp:10194`) before
  Slowcast/Suffragium; those apply to players only (`skill.cpp:10210`). `pipeline.ts:221-226`: Memorize charge is
  consumed only for learned skills and not at DEX ≥ 150 (`skill.cpp:10140,10172`). `afterCastDelayMs` ignores
  delaynodex bits, negative delays (`-time + amotion`, `skill.cpp:10397`) and `bSkillDelay`.
- `statuses/resistance.ts`: pre-re Siegfried `sc_def += val3*100` (`status.cpp:9906-9907`) missing — harmless until
  Siegfried exists.
- `skills/performance.ts:12`: ensemble partner check uses `sp>0`/NoCast instead of the reference's not sitting /
  can move / not dancing / same party (`skill.cpp:7975-7983`).
- Documented plan choice, not a bug: Ganbantein removes only the oldest hostile zone; the reference clears every unit
  in its area (`ganbantein.cpp`).

## Contract check

- **Pure and deterministic:** no `Math.random`, `Date.now`, `performance.now`, timers, fs/path or console in changed
  game-core files. Module-level Maps/WeakMaps are handler registries and caches keyed on immutable status records,
  never stored in state.
- **Integer maths:** 104 `Math.trunc` sites, matching C truncation toward zero; no unsafe `Math.floor` on negative
  values in the stage-5 files.
- **State JSON:** zones, timers, spheres, counters and markers are plain fields; save validation covers them.
- **Save:** `CURRENT_SAVE_VERSION` is still 2 (`save/migrate.ts:7`). `save/migrate-status-fields.ts` copies on write,
  does not mutate a frozen input, and `migrateStatusFields(migrated)` returns the same reference
  (`migrate-status-fields.test.ts:20-28`). Called from `serialize.ts` as a marked temporary seam until the reserved v4.
- **Tuning:** 14 new keys in `tuning.ts`, all used. Exceptions listed in the low findings (stealth SP-0 rule, Fire
  Pillar literals, Charge Attack later distance).

## Tests

- Per-skill tests assert exact reference-derived numbers; no test relies only on `not.toThrow`/`toBeTruthy`. About
  40 expected values were recomputed by hand across both lines and match, except Shield Chain (H2) and the LoV wave
  count (H4), which pin the wrong behaviour.
- Determinism: same-seed uneven-slice replay in `statuses/ailments.test.ts:105-119`, Free Cast uneven chunks in
  `sage.test.ts:162`, frozen-input checks in `zones.test.ts:47,116` and `engine.test.ts:73`, RNG-untouched checks in
  `contract.test.ts:25-32`, save round trips in `save/stage5-fight-fields.test.ts`.
- Gap (should add): no uneven-step / same-seed replay for zone ticks, performances, stealth upkeep, or any second-job
  file (Knight, Lord Knight — whose Berserk drain is scheduled noncombat — Crusader, Paladin, Wizard, High Wizard,
  Professor). One cheap replay test per job file (one call vs uneven slices, `toEqual` on encounter + events) is wanted.
- `statuses/benchmark.test.ts` and the 100,000-attack speed check are timing-based; Codex already saw one 1,022 ms
  vs 1,000 ms flake under load. Consider a looser bound or skipping under CI load.

## a5fa8ac — level extension

Matches the reference.
- `tools/data-import/src/skills.ts` `perLevel` reproduces `SkillDatabase::parseNode` (`skill.cpp:14705-14765`): 13
  storage levels, scalar fill, skip entries without the value key, step search up to `listed/2`, linear extension,
  the "drop below 1 after non-negative → 1, step 1, diff 0" rule, last-value fill. Levels above 13 are an import
  error (the reference rejects the node).
- Elements are explicit per-level assignments with a Neutral default, matching `skill.cpp:14968-15022`.
- `game-core/src/skills/level.ts` reproduces `skill_get_lv` (`skill.cpp:161-173`): index `min(lv,13)−1`,
  extrapolation only when `lv > 13` and the stored value `> 1`, `a,b,c = arr[10..12]`, each half truncated
  separately; element ids follow `map.hpp:390-406` (10/11 = All/Max unmapped, 12–14 Weapon/Endowed/Random).
  Test values (20, 23, 8; Storm Gust 20 cast 25,500 ms) recomputed and correct.
- Requirements stay capped at 13, matching `skill_get_requirement` (`skill.cpp:9757`).
- Only gap: the two direct reads in M9.

## 5a97945 — asset nits

All four done: malformed 1,023-byte palette becomes a report gap with a test (`palettes.test.ts`); palette archives
join the single GRF set and the dead switch path is gone (`run.ts`, `grf/grf-set.ts:23-30`, `run-palettes.test.ts`);
viewer caches dyes and draws an overlay without true-colour readback (`viewer/index.html:126-146`,
`viewer-controls.test.ts`); sheets reference shared `palettes/base-<sha256>.pal` files (`sheet.ts`,
`write-sprite.ts:58-61`, `write-sprite.test.ts`). No further findings.

## Checked and correct (summary)

- Swordman: Bash/Fatal Blow stun, Auto Berserk, Pierce, Brandish Spear, Spear Stab, Bowling Bash, Charge Attack, Auto
  Counter, Two-Hand Quicken, Spear/Riding/Cavalier mastery, Spiral Pierce (player), Head Crush, Joint Beat (apart from
  M5), Aura Blade, Parrying, Concentration, Berserk, Faith, Smite, Holy Cross, Shield Boomerang, Grand Cross, Auto
  Guard, Shrink, Defender, Reflect Shield rate, Spear Quicken, Providence, Devotion, Pressure, Sacrifice, Gospel tables.
- Mage: Jupitel Thunder, Storm Gust (counter/freeze/pulses), Frost Nova, Fire Pillar, Water Ball, Sightrasher, Sight
  Blaster, LoV ratio/Blind, Heaven's Drive, Earth Spike, Thunderstorm, Quagmire, Napalm Vulcan, Soul Drain,
  Gravitation, Magic Power, Auto Spell levels/chance/SP, Free Cast ASPD, endows, Volcano/Deluge/Violent Gale, Magic
  Rod, Spell Breaker, Health Conversion, Soul Change, Mind Breaker chance, Double Casting, Spider Web, Fog Wall, Frost
  Diver, Stone Curse, Safety Wall hits, Fire Wall charges, Energy Coat tiers.
- Foundations: status resistance per status (`status.cpp:9662-9779`), caps and order; status start/fail/immunity
  lists; Blind/Curse/Stone/Freeze/Poison/Deadly Poison/Bleeding effects and ticks; percentage/gear SP costs, level-13
  requirement cap, cast-end payment; Safety Wall/Pneuma hit filtering; Hiding upkeep; dance upkeep and ensemble level;
  BF_MISC arithmetic.

## Fix list for Codex (in order)

1. H1 negative range → `Math.abs`, fix Asura test and doc.
2. H3 after-cast delay → player `max(time,0)`, monster fixed 100.
3. H2 + M6 Shield Chain bonus damage and +20 hit; fix test.
4. H4 first pulse at placement; LoV test to 4 waves; recheck other ground skills.
5. H5 Auto Spell roll on every normal attack.
6. H6 + M7 Dispell: no boss gate; never dispel songs by default.
7. H7 Mistress / Into the Abyss gemstone rule, shared check/consume.
8. M1–M5, M8, M9, then the low list; add one uneven-step replay test per job file.
Re-run `pnpm typecheck` and the full suite after each group.
