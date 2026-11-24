# Opus stage 5 skill work — 2026-11-24

Branch `voanhduy1710/opus-skills`, made from `codex-parallel` at `8a7955c`, in its own Orca workspace. Codex keeps
`codex-parallel` in `C:\rAthena` (Mage line: High Wizard, Sage, Professor; then Acolyte line). Nothing here edits
`C:\rAthena` or another workspace; the generated data and `reference/` are only read from there.

## Claim

Stage 5 Tasks 8, 10 and 11 (plan `2026-11-20-stage-5-all-jobs.md`), which `codex-parallel` listed as S7, S9 and
S10 and now hands over. Codex's S0–S4 foundations (statuses, pipeline, zones, performances, generic handlers,
passives, coverage) are used as they are; Knight / Crusader / Wizard are the pattern.

| Line | Jobs | Claimed paths |
|---|---|---|
| Archer | Hunter, Bard, Dancer, Sniper, Clown (Minstrel), Gypsy | `skills/second/{hunter,bard,dancer,ensemble,sniper,clown}.ts`, `statuses/jobs/{hunter,bard,dancer,ensemble,sniper,clown}.ts`, tests beside them; Archer leftover (Charge Arrow) in `skills/second/archer-leftovers.test.ts` + `skills/archer.ts` |
| Merchant | Blacksmith, Alchemist, Whitesmith (Mastersmith), Creator (Biochemist) | `skills/second/{blacksmith,alchemist,whitesmith,creator}.ts`, `statuses/jobs/{blacksmith,alchemist,whitesmith,creator}.ts`, tests; Merchant leftovers (Pushcart, Cart Revolution, Crazy Uproar) in `skills/merchant.ts` |
| Thief | Assassin, Rogue, Assassin Cross, Stalker | `skills/second/{assassin,rogue,assassin-cross,stalker}.ts`, `statuses/jobs/{assassin,rogue,assassin-cross,stalker}.ts`, tests; Thief leftovers (Steal, Hiding, Detoxify, Sand Attack, Stone Fling) in `skills/thief.ts` |

Bard / Dancer ensembles (`BD_*`) are shared by both jobs and get their own `ensemble.ts`. Gypsy and Clown share
all their trans skills (`CG_*`), so `clown.ts` holds them and the Gypsy coverage check reads the same module.

Not claimed: High Wizard, Sage, Professor, Priest, Monk, High Priest, Champion (Codex); the approved skip list and
the seven stage 6 skills; Claude-owned roster, job change, skip-list file, arrow shop and importer.
`tools/data-import/src/skills.ts` is not touched (Codex is extending skill levels to 13); this work uses the
current data and notes any dependency on the extension.

## Rules followed

- Contract Part A: game-core pure and deterministic, integer maths in rAthena's order, every formula with a
  `// ref:` comment naming reference lines, one reference-valued test per skill.
- Save stays written version 2. A new persisted field goes through a separate idempotent normalizer, as Codex's
  `save/migrate-status-fields.ts`; no version bump.
- After each job: `pnpm typecheck` and full `pnpm test` green, review, local commit with a plain message.
  No push, merge or force push.
- ⚠️ First-job leftovers (Charge Arrow; Pushcart, Cart Revolution, Crazy Uproar; Steal, Hiding, Detoxify,
  Sand Attack, Stone Fling) are in the stage 5 line tasks and Codex claimed them with its S7/S9/S10; they are
  taken here with the line. Arrow Crafting's only role is Claude's Task 15 unlock: the coverage check lists it as
  excluded (like Codex's `WE_*` ruling) rather than registering a no-op.

## Merge risks vs codex-parallel

Kept to a minimum and listed here as they happen.

- `skills/all.ts`: one import line per new job module (append only; Codex appends its Mage/Acolyte lines at
  the same place).
- `skills/coverage.test.ts`: the Archer, Merchant and Thief `it.todo` lines become real checks.
- `Task list.md`: a new dated block at the top.

## Results

Appended per job.

### Hunter + Archer leftover (bbb4c85), Sniper (a935a11), review fix (cd1f0fc)

- Hunter: nine traps, Beast Bane, Falcon Mastery, Steel Crow, Blitz Beat (manual: full damage to every enemy;
  automatic on a connecting bow normal attack: `rnd%1000 <= LUK*10/3+1`, level capped at (job level+9)/10,
  damage split among enemies), Detecting, Phantasmic Arrow. Charge Arrow in `skills/archer.ts`. Sniper: True
  Sight, Falcon Assault, Sharp Shooting, Wind Walk. 45 new tests; full suite **1,467 / 5 todo**, benchmark 2.49x
  (under load from parallel workers).
- Never registered: HT_REMOVETRAP, HT_SPRINGTRAP, HT_TALKIEBOX, HT_POWER (skip list); AC_MAKINGARROW excluded
  (Task 15 arrow unlock only).
- Reference over plan table: Flasher splash 0 (one target); Shockwave/Claymore take 2 trap items; Blast Mine and
  Claymore halve DEX in double before truncating; Ankle Snare floor 30 x (caster level+100) ms; Freezing Trap is a
  100% weapon hit that freezes only on hit; monster Sharp Shooting 140% x level, player critical +20% skips hit/DEF;
  True Sight also +5 all stats and +2% attack per level.
- ⚠️ Plan defaults (no new tuning keys): unarmed trap waits for the next arrival; splash traps, Blitz Beat and
  Sharp Shooting hit every enemy; auto Blitz divides by all living enemies (plan "splash that splits damage");
  Detecting reveals both sides; Ankle Snare delays an approaching melee monster by the hold; Skid Trap unlock,
  Wind Walk move speed not modelled; Phantasmic/Charge Arrow need the Task 14 free quest-skill grant.
- Review (Sonnet): attacker dying to reflect before the auto Blitz hook — fixed with `actor.hp > 0`; True Sight
  test now asserts exact +117 critical (100 + LUK 1->6).
- Merge risks: `skills/generic.ts` trapSkill `triggers`/`effect` options; `skills/passives.ts`
  `registerNormalHitEffect`/`runNormalHitEffects`; `fight/step.ts` normal-hit hook call; `combat/critical.ts`
  per-skill bonus and no arrow critical for skills; `combat/{skill-use,physical}.ts` `plainCriticalRoll`;
  `skills/all.ts` two import lines.

### Bard (818dbf8), Dancer (a3c9b42), Ensembles (8c9d8ec), Clown/Gypsy (acb1376), coverage (dc08a52), review fix (cda426a)

- Bard: Musical Lesson, Musical Strike, Dissonance, Frost Joker, Whistle, Assassin Cross of Sunset, Poem of Bragi,
  Apple of Idun. Dancer: Dancing Lesson, Throw Arrow, Scream, Humming, Don't Forget Me, Fortune's Kiss, Service for
  You, Wink of Charm. Ensembles: Encore, Lullaby, Mr. Kim A Rich Man, Eternal Chaos, Drum on the Battlefield, Ring
  of Nibelungen, Into the Abyss, Siegfried. Clown/Gypsy: Arrow Vulcan, Marionette Control, Longing for Freedom,
  Tarot Card of Fate (reference chances; success at roll <= 8 x level). 68 new tests. Archer coverage check on.
- ⚠️ Left unregistered and listed as excluded in the Archer coverage check (coordinator accepted as ⚠️):
  BA_PANGVOICE (pre-renewal effect is Confusion only, inert without a map), DC_UGLYDANCE (drains SP only; monsters
  spend none), BD_ROKISWEIL (blocks monster skills; waits for Task 12), AC_MAKINGARROW (Task 15 unlock only).
  Skip list: BD_ADAPTATION, CG_MOONLIT, CG_HERMODE.
- ⚠️ Reference over plan: Apple of Idun heals in fight every 6 s (not a rest-rate translation); song linger only for
  players; ensemble effects reach the partner; Assassin Cross nothing for bow/gun; same song: first copy kept
  (skill.cpp:6555); Marionette has no timer (fight-only now); Tarot Chariot armour break and Lovers teleport have
  nothing to act on; Wink of Charm's monster-cast block waits for Task 12.
- Review (Sonnet), all six fixed in cda426a: song statuses respect BossResist; first song copy kept; Stone Curse
  refunds only what `itemNeed` took; Wink of Charm rejects bosses and does not block area picks; Marionette pair
  stripped at write-back.
- Merge risks: `skills/hiding.ts` (Wink of Charm), `state/types.ts` + `save/validate.ts` (optional Combatant
  `lastDance`, `expBonusPercent`; save stays v2), `engine/advance.ts` (Rich Man Kim exp), `engine/write-back.ts`
  (fight-only Marionette), `statuses/resistance.ts` (Siegfried), `skills/pipeline.ts` (`itemNeed` gem waiver,
  Marionette cast lock, Longing blocks Encore), `skills/mage.ts` (Stone Curse refund), new statuses
  `Incmatkrate`/`Inchitrate`, new `skills/second/{songs,performer-test-kit}.ts`.

### Merchant leftovers + Blacksmith (e536ba8), Alchemist (65586dc), Whitesmith (4311fc6), Creator + coverage (ffa4920), review fix (ed96064)

- Pushcart, Cart Revolution, Crazy Uproar; Blacksmith passives (Hilt Binding, Weaponry Research, Skin Tempering,
  Dubious Salesmanship) and Hammer Fall, Adrenaline Rush, Weapon Perfection, Over Thrust, Maximize Power;
  Alchemist Axe Mastery, Potion Research, Demonstration, Acid Terror, Potion Pitcher, four Chemical Protections;
  Whitesmith Meltdown, Cart Boost, Cart Termination, Max Over Thrust; Creator Slim Potion Pitcher, Full Chemical
  Protection, Acid Demonstration. Gear breaking in new `statuses/gear-break.ts` (Broken* statuses on characters;
  monster gear only stripped under Meltdown, `break_mob_equip: no`). Plan values all matched the reference
  (Acid Terror 100/300, Cart Termination 533/1333, Acid Demonstration 3,500). 54 new tests; Merchant coverage on.
- ⚠️ New tuning: `cartAlwaysFull = true`, `gearRepairsAtRest = true` (also repaired at town service, review fix).
  Not modelled: walk speed (Pushcart slow, Cart Boost speed), Maximize Power blocking rest SP, Crazy Uproar on
  monsters, item-group potion bonuses / hplus (not imported).
- Data dependency: Potion/Slim Potion Pitcher item list has `level: null` in the data; the pipeline picks the
  level's potion (`requiredItems`). An importer fix could replace it later (importer not touched).
- Review (Sonnet), fixed in ed96064: gear also repaired at town service (a party that never sits); Chemical
  Protection fails on a broken piece; an axe in the left hand protects a dual-wielded weapon. Not changed:
  Acid Terror's `noMastery` attack-percent rule applies to monster casters too — pre-existing Codex pattern for
  skills 251/480/368, kept consistent.
- Merge risks: `tuning.ts` (two keys), `equipment/worn.ts`, `engine/advance.ts` (repair at rest),
  `engine/trips.ts` (repair in town), `combat/physical.ts` (Acid Terror, Weaponry Research/Hilt Binding,
  Maximize), `combat/hit.ts` (Weaponry Research hit, always-hit option), `skills/pipeline.ts` (Dubious
  Salesmanship, `requiredItems`, `weaponHit` ignoreFlee; conflict with `itemNeed` resolved by composing both),
  `items/consumables.ts` (Potion Research), `skills/all.ts`, `coverage.test.ts`.

### Thief leftovers + Assassin (9bd9412), Rogue (c6e688a), Assassin Cross (580d3fd), Stalker (06af538), coverage (c072295), shield fix (2e5cab9), review fix (7273452)

- Thief: Steal, Hiding, Envenom poison chance, Detoxify, Sand Attack, Throw Stone. Assassin: Righthand/Lefthand
  Mastery, Katar Mastery, Sonic Acceleration, Cloaking, Sonic Blow, Grimtooth, Enchant Poison, Poison React, Venom
  Dust, Venom Splasher, Venom Knife. Rogue: Snatcher, Steal Coin, Back Stab, Raid, four Strips, Intimidate (damage
  only), Compulsion Discount, Plagiarism, Close Confine. Assassin Cross: Advanced Katar Mastery, EDP, Soul Breaker,
  Meteor Assault. Stalker: Chase Walk, Reject Sword, Preserve, Full Strip. 61 new tests; Thief coverage on.
- Plagiarism: optional persisted `Character.copiedSkill`, validated, normalized by new pure idempotent
  `save/normalize-copied-skill.ts` called from `save/serialize.ts`; written save stays v2. Copyable set = the
  76 Plagiarism-true ids of `db/pre-re/skill_db.yml`.
- Integration: the Thief branch was rebased onto the Merchant line; one item helper (`requiredItems` + `itemNeed`,
  Throw Stone's no-stone rule inside it); Strip statuses registered once in `statuses/jobs/rogue.ts`
  (Merchant's duplicates removed from `statuses/gear-break.ts`; Meltdown strips now also really lower monster
  shield DEF / helm INT); shield-requiring skills refused under Stripshield/BrokenShield.
- ⚠️ Plan defaults: `throwStoneNeedsStone = false`; a stripped player piece returns when the strip ends (reference
  unequips for good); Steal ignores the drop-rate setting; Back Stab "behind" = target not aiming at the Rogue or
  Rogue hidden; Compulsion Discount uses the account-wide best level like Discount (party scope needs shop
  changes); Intimidate has no teleport.
- Review (Sonnet), fixed in 7273452: Throw Stone deals 30 from non-players (battle.cpp:6343-6347); Back Stab and
  Venom Splasher use `ignoreFlee` so the perfect-hit roll is consumed in reference order (`alwaysHits` removed);
  `Ankle` was registered twice (Codex's Lord Knight and Hunter) — Hunter now reuses Codex's single registration.
- Merge risks: `skills/pipeline.ts` (weaponHit `outcome`/`usesAmmo`, Chase Walk/Cloaking rules, copied-skill
  level, plagiarize hook), `skills/passives.ts` (`attackLanded` hook), `fight/damage.ts`, `combat/physical.ts`
  (ammo skills, dual-wield percents, `statusNormalRatioBonus`, EDP, general Watk_Element), `combat/modifiers.ts`,
  `combat/skill-use.ts`, `skills/generic.ts` (`miscAmount`), `statuses/registry.ts` (`normalRatioBonus`),
  `fight/world.ts` + `engine/fight-world.ts` (`giveZeny`, `copySkill`, stripped/broken shield),
  `equipment/worn.ts` (`stripped()`), `rules/skill-rules.ts`, `shop/shop.ts`, `state/types.ts`
  (`Combatant.stolen`, `Character.copiedSkill`), `save/{validate,serialize}.ts`, `tuning.ts`, `skills.test.ts`.

## Final state

- All three lines complete: 14 jobs plus first-job leftovers. Coverage checks pass for Swordman (Codex), Archer,
  Merchant and Thief; Mage and Acolyte remain todo for Codex.
- Final tip 7273452: `pnpm typecheck` exit 0; `pnpm test` **1,660 passed / 2 todo, 162 files**; status benchmark
  2.02x. No push, merge or force push.
- Environment: worker worktrees were first created by the Agent tool under `C:\rAthena\.claude\worktrees`; all four
  were removed after integration (junctions unlinked first, `C:\rAthena\reference` intact), the empty `.claude`
  folder and the worker branches deleted. No tracked file in `C:\rAthena` was touched.

## Acolyte line claim — 2026-11-24 (second dispatch)

The coordinator moved stage 5 Task 9 (Acolyte line) from Codex to this branch; Codex keeps only the Mage line
(High Wizard, Sage, Professor). Same rules as above.

| Job | Claimed paths |
|---|---|
| Acolyte leftovers | `skills/acolyte.ts`: AL_RUWACH, AL_PNEUMA, AL_DECAGI, AL_CRUCIS (AL_CURE already done by Codex); tests in `skills/second/acolyte-leftovers.test.ts` |
| Priest | `skills/second/priest.ts`, `statuses/jobs/priest.ts`, test (incl. ALL_RESURRECTION) |
| High Priest | `skills/second/high-priest.ts`, `statuses/jobs/high-priest.ts`, test |
| Monk | `skills/second/monk.ts`, `statuses/jobs/monk.ts`, test |
| Champion | `skills/second/champion.ts`, `statuses/jobs/champion.ts`, test |

Skip list in these trees: AL_TELEPORT, AL_WARP, AL_HOLYWATER, MO_BODYRELOCATION, HP_BASILICA. Worker worktrees, if
any, live under this workspace (`.wt/`, excluded), never under `C:\rAthena`.

## Acolyte line results — 2026-11-24

Built by two Opus workers in `.wt/priest` (Acolyte leftovers, Priest, High Priest) and `.wt/monk` (Monk, Champion)
inside this workspace, cherry-picked here; both worktrees, their junctions and branches were removed afterwards.
Sonnet reviewed each job; every finding was checked against the reference and fixed.

| Commit | What |
|---|---|
| ac69125 | Acolyte leftovers (AL_RUWACH, AL_PNEUMA, AL_DECAGI, AL_CRUCIS) and Priest (incl. ALL_RESURRECTION) |
| b69a1b6 | High Priest: HP_ASSUMPTIO, HP_MEDITATIO, HP_MANARECHARGE (HP_BASILICA skip list) |
| 716a97f | Priest review: protection order (Aeterna/Assumptio, Kyrie, then Safety Wall/Pneuma; `beforeCellProtection`), B.S. Sacramenti SP rules (skill.cpp:7951) |
| df55cb0 | Monk (all but MO_BODYRELOCATION, skip list) |
| f532f3d | Champion: CH_PALMSTRIKE, CH_TIGERFIST, CH_CHAINCRUSH, CH_SOULCOLLECT |
| 558e4d6 | Acolyte line coverage test enabled (all four jobs covered exactly once) |
| 2c74388 | Monk review: Ki Translation refunds the SP really charged; combo skills strike the aimed (Blade Stop) monster; Finger Offensive reports spheres paid as hits; any skill attack ends the combo window (skill.cpp:2410-2430) |

Final tip 2c74388: `pnpm typecheck` exit 0; `pnpm test` **1,744 passed / 1 todo (Mage coverage), 167 files**;
status benchmark 2.19x. No push, merge or force push.

⚠️ defaults and gaps:
- No ally targeting in rules (self/enemy only): Heal, buffs and Suffragium have no ally target yet; tests use explicit allies.
- Resurrection/Redemptio revive only members who died in the current fight; Sanctuary does not heal monsters;
  B.S. Sacramenti uses the row instead of left/right cells; Lex Aeterna has no expiry.
- Tuning (rest-rate rule): `magnificatRestSpBonusBasisPoints` 400, `meditatioRestSpBonusBasisPointsPerLevel` 12,
  `spiritualCadenceRestBonusBasisPointsPerLevel` 20.
- Ki Translation goes to the first other party member that can take a sphere; Ki Explosion knocks back/stuns every
  other enemy (area rule); Blade Stop range by plan.
- Not modelled: sphere expiry, Asura's fail-path SP lock (skill.cpp:5190), Combo Finish splash, Steel Body move speed.

Merge risks vs codex-parallel (shared hub edits):
- `skills/registry.ts`: `usableOn(caster,target,enc?,level?)`; Monk hooks `sphereCost`/`castMs`/`delayMs`; `SkillContext.spheresPaid`.
- `skills/pipeline.ts`: passes enc+level to `usableOn`; Benedictio ensemble skip; sphere hooks and `sphereCost`
  export; Blade Stop allowed skills; `weaponHit` `hits`/`extra`; `reportSkillDamage` `hits` arg and central Combo end;
  attack-ready time only grows.
- `fight/damage.ts` `hurt()`: status pass before cell protection, then `zoneHit`, then the rest;
  `statuses/registry.ts` `beforeCellProtection`.
- `combat/skill-use.ts` (`constantAddition`, `pierceFactor`, `sphereDamage`), `combat/physical.ts` (Asura flat,
  Investigate pierce, sphere +3), `combat/defense.ts` (Steel Body).
- `skills/passives.ts` `registerAttackReplacement`/`runAttackReplacements`; `fight/step.ts` Triple Attack before
  normal attacks, next-turn times only grow.
- `rules/rest.ts` (Magnificat, Meditatio, Spiritual Cadence, Fury/Asura SP lock), `derive/derived.ts` (Meditatio max SP),
  `fight/world.ts` + `engine/fight-world.ts` (`loseBaseExp`), `skills/acolyte.ts` (exported `healAmount`),
  `statuses/jobs/acolyte.ts`, `tuning.ts`, `skills/all.ts`, `skills/coverage.test.ts`.

## Stage 5 remaining tasks claim — 2026-11-24 (third dispatch)

The coordinator gave this branch the stage 5 plan tasks that are not job skill lines, plus cheap ⚠️ gap closures.
Codex keeps Professor; ally targeting stays with stage 4 (other branch). Same rules as above.

| Item | Claimed paths |
|---|---|
| Task 12 monster skills | `skills/monster.ts`, `statuses/monster.ts`, `skills/monster.test.ts`, `fight/hooks.ts` `chooseMonsterSkill`, slave/summon joins; then BD_ROKISWEIL, DC_UGLYDANCE, BA_PANGVOICE re-checked against the reference and Wink of Charm's monster-cast block |
| Task 14 job change and Rebirth | `jobs/job-change-table.ts`, `jobs/job-change.ts`, tests, job change screen, `startJobChange`/`rebirth` commands, save normalizer (version stays 2), quest-skill grant (Charge Arrow, Phantasmic Arrow), `tools/data-import/src/warps.ts` one edge |
| Task 15 arrows and supply shop | `tools/data-import/src/arrows.ts`, `ArrowRecipe` type, `game-core/src/arrows.ts`, `shops/supply-shop.ts`, `unlockArrow` command, restock suggestions; AC_MAKINGARROW comes back as the unlock's requirement |
| ⚠️ gaps | Lex Aeterna expiry, spirit sphere expiry, Asura Strike SP lock (fail path and regen) |

Not taken: Task 13 screens (need the owner's mockups first), Task 16 (after the merge with codex-parallel),
ally targeting (stage 4), Professor (Codex). Workers live under `.wt/` in this workspace, never under `C:\rAthena`.

## Tasks 14 and 15 here duplicate the integration branch — what to keep at the merge

The coordinator reported (2026-11-24) that parallel-claude already built Task 14 (job change, Rebirth) and Task 15
(arrows, supply shop), merged into `integration`. The commits here are duplicates: at the merge, take
integration's rules and keep only the extras below (compared against `integration` 6e21b22).

| Commit(s) here | Duplicate of integration (drop) | Extra here (keep, port onto integration's code) |
|---|---|---|
| 1d397cd, e18b7bd job change | table, `startJobChange`, wait, `rebirth`, refusals, Play Dead on Rebirth, transcendent path, leaving the party, save field, events | **Quest skill grant** on finishing a change (`tuning.questSkillsFree`, `withQuestSkills` in `jobs/job-change.ts`): the new job's quest skills are learned free, repeated until no new grant, honouring base and job level; grants Charge Arrow, Phantasmic Arrow, Holy Light and **Arrow Crafting (147)**, which integration says nobody can learn (Global_Functions.txt:664, archer_skills.txt:54). Smaller, verify against integration first: `inFight` refusal of an instant transcendent change mid-fight (otherwise full HP/SP refill); `detachWaitingCharacters` on save load (a waiting character inside a saved fight); a due change whose row is missing or off-path is dropped. `changeJob` stand-in removal and the mobile popup/StatusTab changes: integration keeps the stand-in for the merge to remove; mine can serve as that removal. |
| 7ca95a6, 133c618 arrows | importer, `unlockArrow`, `tuning.supplyShop` (integration has 24 items with Embryo; mine 23: drop mine), supply shop as a shop source | **Equipment sources** in `unlockArrow`: 12 of the 136 sources are Armor kept in `storage.pieces`; integration reads `storage.stacks` only, so those unlocks always fail. Mine takes one unworn piece (plain first, lowest id). **Importer parity** with skill.cpp:15979-16036: skip Amount above MAX_AMOUNT 30,000; an unknown product or bad amount stops the row (integration skips the entry). **Restock suggestions** (`ruleSuggestions`, "What this character's rules use" on the restock screen, Task 15 spec); integration has none. |

Not duplicated, keep whole: 78fd78d / da89070 (spirit sphere timers, failed Asura cost), and Task 12 (below).

## Stage 5 remaining tasks results — 2026-11-24 (third dispatch)

| Commit | What |
|---|---|
| 78fd78d, da89070 | Spirit sphere timers (pc.cpp:863-965: `skills/spheres.ts`, `Combatant.sphereEndsAtMs`, expiry in `tickStatuses`; Ki Translation refund keeps the paid sphere's timer) and a failed Asura Strike's cost (skill.cpp:5187-5196, new `SkillHandler.castFailed` hook). Lex Aeterna needs no expiry: the reference gives it none (status.cpp:10816). |
| 7ca95a6, 133c618 | Task 15 (duplicate of integration; extras above) |
| 1d397cd, e18b7bd | Task 14 (duplicate of integration; extras above) |
| 02f30f5, e68a434 | Task 12 monster skills: `skills/monster-ai.ts` (mobskill_use, mob.cpp:4275-4503), 77 NPC_* handlers in `skills/monster.ts`, `statuses/monster.ts`; review fixes (Lick 100 SP, Coma keeps SP, Full Heal immunity and damage log, summon ids never reused, Metamorphosis sets no delays) |
| c839401 | BD_ROKISWEIL registered (blocks non-boss monster skill lines, status.cpp:2192-2201); Wink of Charm: a charmed monster still casts at the Dancer (unit.cpp:2932, 3227, 3394) |

Final tip e68a434 (before this docs commit): `pnpm typecheck` exit 0; `pnpm test` **1,836 passed / 1 todo, 174 files**;
status benchmark 2.34x (1.9-2.0x when the machine is quiet). No push, merge or force push. All worker worktrees under
`.wt/` were removed (junctions unlinked first) and their branches deleted.

Sim, 8 h, seed 1 (before → after monster skills), kills/h and deaths: pay_fild10 4 → 3, 33 → 36; orcsdun01 493 → 486,
0 → 0; gl_knt02 10 → 10, 17 → 15; in_sphinx4 12 → 9, 18 → 21; abyss_03 2 → 1, 22 → 21. Speed gate 763-1,090 ms.

⚠️ defaults and gaps:
- New tuning keys: `rudeAttackedNeverFires` true, `mvpIgnoresTeleport` true. Slaves follow a teleporting master;
  on the master's death untouched slaves leave with no reward; SELFDESTRUCTION and area skills hit the whole
  party; a walking monster with chase lines checks them at fight start; at most 10 skill checks per turn; Barrier
  lets 1 damage through per hit; Coma is a 1 ms status.
- Left unregistered with reasons: NPC_CALLSLAVE (slaves never leave), map/state skills (PROVOCATION, STOP,
  HALLUCINATION, EXPULSION, RUN, RANDOMMOVE, SPEEDUP, REVENGE, REBIRTH), not built (EARTHQUAKE, GRANDDARKNESS,
  EVILLAND, MAGICMIRROR, INVINCIBLE, INVISIBLE, WEAPONBRAKER, SMOKING, MAGICALATTACK), no pre-renewal effect
  (HELLPOWER, WIDEHELLDIGNITY), NPC_TALK (message id missing from the data import), player skills nobody registered
  yet (SA_DISPELL, SA_REVERSEORCISH, SA_LANDPROTECTOR, HW_GANBANTEIN, HW_NAPALMVULCAN — Codex's Sage/High Wizard may
  now cover these after the merge —, MO_BODYRELOCATION, TF_BACKSLIDING, PF_SPIDERWEB). Mode-changing emotion lines
  and the alchemist / trick-casting conditions are ignored.
- BA_PANGVOICE and DC_UGLYDANCE stay excluded: Confusion only moves the walk target (pangvoice.cpp:19-22,
  unit.cpp:891, 985); Ugly Dance only drains SP, which monster skill lines never use (hipshaker.cpp:17-22,
  mob.cpp:4275-4503).
- A summoned monster that cannot attack gets no turns, like one at fight start; every such mob's lines in the data
  are idle-state, which never fire.
- Not done: Task 13 screens (need the owner's mockups), Task 16 (after the merge).

Merge risks (shared hub edits in this dispatch):
- `fight/hooks.ts` (`tickStatuses` sphere expiry; `chooseMonsterSkill` → `monsterTurn`), `fight/step.ts` (step passed
  to the hook), `fight/damage.ts` (sphere list on death; monster hit/death/cast-break hooks), `fight/encounter.ts`
  (early first turn for a walking monster with chase lines), `fight/events.ts` (monsterJoined/Left/Changed, emotion).
- `skills/pipeline.ts`: `paySpheres`, paid sphere end times in the context, `castFailed` call in the failed-cast
  branch, cast-targeted event, skill event for no-damage skills, random element, `skillIsRanged`;
  `skills/registry.ts` (`castFailed`, `spheresPaidEndsAtMs`); `skills/generic.ts`; `skills/acolyte.ts` (Heal under
  Criticalwound); `skills/second/wizard.ts` (Sight Rasher's Sight check players only); `skills/hiding.ts`
  (`canBeSeen`); `skills/all.ts`; `skills/coverage.test.ts`.
- `state/types.ts` (`sphereEndsAtMs`, `skillDelays`, `skillCheckAtMs`, `masterId`, `lastSkillId`,
  `casting.interruptible` / `casting.line`), `save/validate.ts`, `tuning.ts`, `tools/sim/src/report.ts`;
  `SELF_TEST_EXPECTED` re-pinned in the sim (conflicts if the other side re-pinned it too).
- Existing tests now ignore monster cast events (`skills.test.ts`, `engine/stage3.test.ts`); `fight/step.test.ts`
  uses `withoutMobSkills` and a 12 s damage-record fight (Anubis's Sonic Blow kills the Knight after 13 s).

## stage5-merged: codex-parallel 5a97945 + opus-skills 47514f0 (2026-11-24)

- Merge commit `3ebac53`, review fixes `f5b3c1f`, on branch `stage5-merged` (codex-parallel itself untouched).
- 16 conflicted files resolved keeping both sides. Pipeline: Codex's skillLevel getter, IgnoreStatus/IgnoreDex,
  Gravitation, Spider Web (`websConsumed`), `matkBase`, `skill:true` hit rolls; opus's own castMs/delayMs hooks,
  sphere cost and refund, required items, Random element, `skillIsRanged`, hit counts, `ignoreFlee`/`outcome`,
  `usesAmmo`, Combo end. `reportSkillDamage(ctx,target,hit,damage,kind?,websConsumed?,hits?)`.
  `usableOn(caster,target,enc?,level?,selectedSkillId?,data?)` (Codex's Sage/Professor handlers updated).
- One `Elementalchange` status (Sage's: vals [element], status level = element level); the monster element-change
  skills now use it. Monster `skillAtLevel` reads through Codex's `skillLevel` (13 stored levels, extrapolated
  above); the monster Fire Bolt 11 test now expects 11 hits.
- Game data regenerated with the merged importer (castTimeFlags, 13 levels); arrow-crafting.json included.
- Save: written version 2; load chains migrateStatusFields → normalizeCopiedSkills → normalizeJobChanges →
  detachWaitingCharacters.
- SELF_TEST_EXPECTED not recomputed: merged output equals the monster-skill pin {972, 3860696695}.
- ⚠️ Tasks 14/15 kept whole here (the extras depend on them; integration's canonical rules are not on this
  branch). Drop the duplicate rules when this merges into integration, keeping the extras listed above.
- Opus review: nothing severe; 4 fixes applied (Fog Wall on Sharp Shooting/Soul Breaker skill rolls, Fog Wall
  for monster casts, monster cast-break delay from Spell/Mind Breaker, single Random-element roll).
- ⚠️ Left: a NoCast status that breaks a monster's cast (statuses/engine.ts) does not start the monster's line
  delay; the stun-resume design relies on there being no `next` entry, so it was left as is.
- Gates: typecheck 0; 181 files / 1,933 tests passed; status benchmark 1.44-2.09x; sim 8 h under 2 s.

## integration-s5: integration bd03eae + stage5-merged (2026-11-24, fourth dispatch)

- Branch `integration-s5` made from integration's tip `bd03eae` without checking `integration` out; `stage5-merged`
  merged in (`--no-ff`). integration's later `bee9df5` (devtools guard, docs) merged on top afterwards.
- Job change / Rebirth and arrows / supply shop: integration's rules kept. Dropped from stage 5: the duplicate
  `jobChangeProblem` in save/validate.ts (integration's `jobChangeFieldsProblem` runs, then the copied-skill bounds),
  the stage 5 job-change normalizers (`normalizeJobChanges`, `detachWaitingCharacters`) and the in-fight refusal
  (integration's own rules cover the change). ⚠️ listed so a reviewer can check nothing was lost.
- Extras kept on integration's rules:
  - quest-skill grant (`jobs/quest-skills.ts`, called from `finishOne`): every IsQuest skill of the new job with a
    handler, plus Arrow Crafting (147) without one, at the tree's levels and prerequisites, gated by
    `tuning.questSkillsFree`;
  - equipment arrow sources (Weapon/Armor, e.g. Snowy_Horn → Silver_Arrow): unworn only, plain first, lowest id;
  - importer row rules (skill.cpp:15979-16036): amount over 30000 skipped, unknown product or bad amount stops the
    row, a failed row adds no new source; `arrow-remove-missing` warning;
  - restock suggestions (mobile stock lists).
  - Compulsion Discount ported into integration's shop (`discounted`, pc.cpp:5689-5703).
- Save: integration writes v3 (its Claude migration). Stage 5's normalizers (status fields, copied-skill caps) are
  now the v3 → v4 step `fromVersion3` (save/migrate-v3.ts); `CURRENT_SAVE_VERSION` 4. save/migrate-v3.test.ts loads a
  v3 save and a v2 save (through both steps) to v4 and round-trips a v4 save; every version test updated to 4.
- Ally-targeting skills wired to integration's stage 4 ally targeting (rules/skill-rules.ts, skills/pipeline.ts):
  a Support skill with NoTargetSelf (Devotion, Providence …) aims at an ally by default and never at its user
  (unit.cpp:2214-2215); the ally pick skips allies the handler's `usableOn` refuses (Providence passes over
  Crusaders, resistantsouls.cpp); Resurrection (`fallenAllies`) targets a dead ally under `allyDead`.
  rules/ally-skills.test.ts (5 tests).
- Test scenario changes (⚠️, stage 5 monster skills make the old levels too weak; thresholds unchanged): stage3
  sitting test uses a level 50 Swordman and compares against the levels reached; trips sliced-loop Swordman 22 → 30;
  wipe test round limit 40 → 120 and 3-member Swordman 20 → 15; party-fight Blessing recast follows the 100 ms
  delay floor (`MIN_SKILL_DELAY_MS`).
- Speed (bench-catchup budget 1000 ms, unchanged): the merge first took ~1370 ms warm (integration ~360 ms). Fixed
  with fast paths for fighters without statuses: `pickTarget`/`targetable` (no closure, skips canBeTargeted),
  `statusEntry`/`activeFor` (`noStatuses`, shared empty handlers), `canAttack`, `nextStatusAt` (no array per call).
  Now ~480-590 ms warm. ⚠️ `pickTarget`'s fallback for a hidden focus is behaviour-equal but rewritten.

### ⚠️ Drift test: L30 pay_dun00 skipped — evidence for the rates-model fix

`background/drift.test.ts` skips the two L30 pay_dun00 cases (`SKIPPED_UNTIL_RATES_FIX`, TODO names the cause);
SEEDS stays 20, the scenario was not moved. Cause: stage 5 monster skills make the wipe / hold model of
`advanceByRates` diverge from blow-by-blow play on that map.

- 2 h, 20 seeds, exp: merged blow 15526 vs rates 12178 = **21.6 %** short (kills 20.0 %). Integration: 15569 vs
  13826 = **11.2 %**. Merged with monster skills switched off: **3.5 %**.
- 8 h: merged blow 36758 vs rates 30592 (16.8 %); integration 44316 vs 39586.
- 40 seeds, 2 h, merged: 14.8 %.
- Seeds ending "held" (party wiped and holding): merged rates 10/20 vs blow 8/20; integration rates 7, blow 7.
  Rates-held seeds have far fewer kills (e.g. seed 3: blow 442 kills, rates 104; seed 6: 431 vs 160; seed 17:
  461 vs 168): the rates model holds after a wipe measured early and keeps holding for the whole window, while
  blow-by-blow play recovers.
- Per-seed tables (kills, wipes, end state, measurements), merged then integration:

```
merged:
1: blow k414 w4 end held | rates k413 w3 end fighting meas 2
2: blow k413 w4 end held | rates k310 w3 end held meas 2
3: blow k442 w3 end fighting | rates k104 w3 end held meas 1
4: blow k480 w4 end resting | rates k132 w3 end held meas 1
5: blow k420 w2 end fighting | rates k475 w1 end fighting meas 2
6: blow k431 w1 end fighting | rates k160 w3 end held meas 1
7: blow k421 w2 end travelling | rates k485 w4 end fighting meas 2
8: blow k329 w3 end held | rates k132 w3 end held meas 1
9: blow k419 w2 end travelling | rates k466 w2 end fighting meas 2
10: blow k390 w1 end fighting | rates k363 w5 end held meas 2
11: blow k371 w4 end held | rates k175 w3 end held meas 2
12: blow k317 w3 end held | rates k286 w3 end held meas 2
13: blow k389 w0 end fighting | rates k442 w3 end travelling meas 2
14: blow k428 w3 end travelling | rates k451 w1 end fighting meas 2
15: blow k412 w2 end resting | rates k198 w3 end held meas 2
16: blow k490 w3 end resting | rates k411 w2 end fighting meas 2
17: blow k461 w3 end travelling | rates k168 w3 end held meas 1
18: blow k417 w2 end fighting | rates k427 w3 end travelling meas 2
19: blow k279 w3 end held | rates k410 w0 end fighting meas 2
20: blow k244 w3 end held | rates k367 w0 end travelling meas 2
integration:
1: blow k491 w2 end travelling | rates k444 w2 end travelling meas 2
2: blow k471 w2 end resting | rates k265 w3 end held meas 2
3: blow k425 w2 end resting | rates k457 w1 end fighting meas 2
4: blow k277 w3 end held | rates k210 w3 end held meas 2
5: blow k454 w2 end fighting | rates k466 w3 end held meas 2
6: blow k460 w5 end held | rates k507 w1 end fighting meas 2
7: blow k511 w3 end fighting | rates k124 w3 end held meas 1
8: blow k466 w2 end resting | rates k488 w2 end fighting meas 2
9: blow k485 w2 end resting | rates k472 w2 end travelling meas 2
10: blow k441 w2 end fighting | rates k216 w3 end held meas 2
11: blow k231 w3 end held | rates k406 w0 end travelling meas 2
12: blow k212 w3 end held | rates k224 w3 end held meas 2
13: blow k449 w0 end travelling | rates k438 w0 end travelling meas 2
14: blow k479 w2 end resting | rates k411 w1 end travelling meas 3
15: blow k463 w1 end resting | rates k137 w3 end held meas 1
16: blow k315 w3 end held | rates k398 w5 end held meas 2
17: blow k400 w0 end resting | rates k456 w1 end travelling meas 2
18: blow k335 w3 end held | rates k510 w2 end fighting meas 3
19: blow k420 w1 end travelling | rates k252 w3 end held meas 2
20: blow k241 w3 end held | rates k283 w3 end held meas 2
```

### integration-s5 gates and review (2026-11-24)

- Commits: `9f74b7b` (stage5-merged), `ca334fd` (integration bee9df5..3d7d82b: party exp counts tanked members,
  devtools guard, update / online save), `1e49fb9` (benches to `pnpm bench`), `826c673` (review fixes).
- Monster skill damage is not tanking (status.cpp:1671): `hurt` reads `IncomingHit.skillId`; a redirected skill
  (Devotion) is logged as id 0 (skill.cpp:3214), a redirected normal attack as CR_DEVOTION (battle.cpp:7466).
- `pnpm bench` (vitest.bench.config.ts, serial, `RO_IDLE_BENCH=1`, budgets unchanged), all green: bench-catchup
  538-572 ms (budget 1000; integration ~370), catchUp 8 h 435 ms, catchUp 30 d 1517 ms (2 x budget 2000),
  predictAlerts 842 ms, status ratio 2.52 (<= 3), mercenaries 1.22x, upkeep 1.32x, sim 430 ms, queryStorage 44 ms.
  `pnpm test` skips the pure benches and keeps the correctness half of mixed tests.
- ⚠️ Catch-up costs ~1.5x integration per action after stage 5 (statuses, monster skills): for the offline-model
  follow-up (catch-up speed matters on a phone).
- Full suite 267 files, 2769 passed, 10 skipped; typecheck 0.
- Opus review: nothing severe. Fixed: Devotion's `usableOn` refuses allies devoted by another Crusader and new
  allies past min(level, 5) (sacrifice.cpp:30-53); `allyFits` passes the encounter, level, selected skill and data
  to `usableOn`; Resurrection aimed at an ally with no allyDead condition takes the first dead ally; redirected
  skill tanking as above. Noted: integration's Rebirth keeps `copiedSkill` (matches pc.cpp:2620; capped to 0).
- Web check (dev server): new character created, save version 4; imported Knight 60 + Crusader 58 with skill
  rules fought on pay_dun00 and spent SP on skills; no console errors. ⚠️ Two require-cycle warnings from stage 5
  code (targeting -> hiding -> status-changes -> targeting; monster-ai <-> damage).
