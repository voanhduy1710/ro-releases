# Parallel asset work — 2026-11-23

Branch `codex-parallel`, created in `C:\rAthena` from `stage-3-first-playable` at `c9c0a12`.
Claude's claim document was read without changing its checkout. This claims the asset slice of stage 6 Task 8,
including the remaining-icon carry-over from stage 1, in the following implementation order.

| # | Task | Files claimed | Acceptance |
|---|---|---|---|
| 1 | Stage 1 remaining icons / stage 6 Task 8 archive fallback | `tools/asset-extract/src/{paths,run,names,items,monsters,manifest}.ts`, `grf/grf-set.ts`, adjacent tests as needed | Standard archives retain priority; optional Trinity supplies only missing names; before/after coverage and residual gaps reported |
| 2 | Stage 6 Task 8 indexed palette fidelity | `tools/asset-extract/src/sprite/{spr,types,sheet}.ts`, `write-sprite.ts`, adjacent tests | Retain source indexes separately from RGBA frames; alternate palettes change only indexed colors, preserve transparent index zero and true-color pixels |
| 3 | Stage 6 Task 8 palette extraction | new `tools/asset-extract/src/palettes.ts` and tests; `players.ts`, `run.ts`, `manifest.ts`, `paths.ts` | Extract actual client palette files with explicit job/style/gender/color mapping; missing/corrupt entries reported; no guessed RGB replacement |
| 4 | Stage 6 Task 8 viewer and art verification | `tools/asset-extract/viewer/index.html`, new viewer palette helper/tests if needed; results section here | Select hair/clothes dyes in viewer; unsupported dye stays visibly unavailable; verify local extraction and visual samples |

Each task runs `pnpm typecheck` and full `pnpm test` before a local commit. No push, merge, Android build,
asset commits or edits in Claude's folder. Source client files remain read-only. Generated work stays under
ignored `assets-out/` and `.superpowers-*.log`.

## Boundaries and merge risks

- No `commands.ts`, `state/types.ts`, `tuning.ts`, save-version or companion edits. The game command/UI half of
  `setLook` and `Character.clothesColor` remains for integration; this claim is extraction plus the existing viewer.
- No baby jobs: roadmap A7 and stage 5 Global Constraints explicitly exclude them.
- No second-job skill handlers claimed: stage 5 Tasks 6–11 require its unbuilt Tasks 1–4 and stage 4 party
  targeting/support hooks. Registering partial/no-op handlers would incorrectly make those skills learnable.
- Claude owns the listed roster, plans/presets, Kafra, storage/auto-sell, skip list, job changes, arrows/shop,
  refine/cards/importer, bosses, boxes, companions, desktop shell and sync work; all are excluded here.
- Expected merge risk: none of the implementation paths appear in Claude's claim list; only shared reporting
  documents could conflict. This plan is independent of Claude's document and the stage 3 ledger.
- ⚠️ Optional `Trinity.grf` stays below `rdata.grf` and `data.grf`, as the plan specifies. Auxiliary client dye
  archives are used only as palette sources, with explicit provenance; absent palettes retain placeholders.

## Results

Claim committed before implementation. Results and observed counts will be appended per task.

### Task 1: archive fallback

- Standard-only extraction: monsters 939/1,004 (65 gaps); items 5,813/6,169 (356 gaps); players 132/132.
- Initial raw Trinity lookup: monsters 946/1,004 (58 gaps); items 5,868/6,169 (301 gaps).
  Task 4 visual QA found that the seven apparent monster recoveries were Poring proxies; final usable monster
  coverage is **939/1,004 (65 gaps)** after correcting the lookup. Player discovery grows to 269/291:
  additional custom head styles expose 22 holes in numbering; no standard sprite is displaced.
- Added `--fallback none` for repeatable baseline comparisons, and archive provenance to item/monster manifests.
  Optional absent archives are ignored, required archives remain required, already-opened handles close on failure.
- Tests prove standard precedence and reading an actual Trinity-only SPR (the proxy is readable but is not
  accepted as guardian art). One unrelated
  non-art entry in Trinity is corrupt; selecting it as an arbitrary test fixture exposed that fact, so the
  regression now uses the recovered art fixture. No corrupt file is silently accepted by the decoder.
- `pnpm typecheck` passed; full tests: **1,180 / 118 files**, 79.95 seconds. The Trinity-only regression was
  observed failing before implementation and passes after it. Local extraction outputs remain ignored under
  `tools/asset-extract/assets-out/{standard-audit,fallback-audit}`.

### Task 2: indexed palette fidelity

- Player/head extraction retains the original SPR palette slots and emits a same-size `*.indices.png` mask
  alongside the existing RGBA sheet. Its red channel is the original slot, alpha 255 means indexed, and alpha
  zero means true-color/padding. Sheet rectangles and animation metadata are unchanged.
- SPR decoding accepts an alternate 1,024-byte palette. Index zero always remains transparent, even if the
  replacement palette gives it a color; true-color frames retain their pixels and alpha.
- Duplicate RGB colors at different indexes remain distinct. This prevents the irreversible color-matching
  error a recolor of the old RGBA-only sheet would introduce. Monster output does not gain unused mask files.
- Both decoder and packed-sheet regressions failed before implementation, then passed. `pnpm typecheck`
  passed; full tests: **1,182 / 119 files**, 102.83 seconds. Task 1 commit: `03392ae`.

### Task 3: palette extraction

- Added the `palettes` command (also part of `all`), using exact client filename mapping for supported jobs,
  genders, hairstyle numbers and dye numbers. Transcendent first-job aliases point to their normal body.
- Each output `.pal` is the original 1,024 bytes, with source filename/archive in the manifest. Costume
  subfolders and unsupported jobs are excluded. Malformed palette lengths are listed as gaps, never guessed.
- ⚠️ Palette lookup priority: standard `rdata.grf`, `data.grf`, then optional `pal.grf`, `hair-dyes.grf`, then
  `Trinity.grf` last. These auxiliary archives are used only for palette extraction, never sprites or icons.
  `--palette-archives none` omits them; `--fallback none` independently omits Trinity.
- Local extraction in `C:\rAthena\assets-out\stage6`: **59,997 / 60,308 palettes**, 311 explicit gaps,
  93.9 seconds, no warnings. Player extraction also produced the new indexed masks.
- `pnpm typecheck` passed; full tests: **1,185 / 120 files**, 160.50 seconds. Tests cover malformed sizes,
  exact bytes, mapping/unsupported inputs, provenance and aliases. Task 2 commit: `3486fbc`.

### Task 4: viewer, visual QA and final corrections

- Added clothes/hair selectors to the existing offline file-picker viewer, using the original index mask at
  load/selection time. True-color pixels, layer tint, head anchors, facings and animation metadata are preserved.
  Missing palettes/masks disable the corresponding selector and explain why; viewing a monster disables hair
  dyes even if a head was previously selected. A rendered DOM wiring test reproduces that transition.
- Pixel tests cover two identical RGB colors at different slots, true-color alpha and transparent index zero.
  The controls and pixel regressions were observed failing before their changes, then passing.
- Visual QA caught Trinity's guardian `*.gr2.spr` files drawing Porings. Lookup now honors the client table's
  `.gr2` model marker before considering a same-named sprite proxy. The regression failed before that correction.
  Final monster extraction is **939/1,004; 65 gaps**, with the 55 recovered item icons unchanged.
- **Plan discrepancy:** two of those model gaps can actually be encountered: Sword Guardian 1829 and Bow
  Guardian 1830 spawn on `thor_v01`, `thor_v02`, `thor_v03`. The other 63 missing monster records have no
  imported spawns. They keep the existing visible placeholder; the plan's expectation that none could be met
  was incorrect. Poring proxy art is not presented as a genuine guardian recovery.
- Only icons were genuinely recovered, so the plan's "ten recovered sprites" check became ten recovered
  icons: 5054, 5308, 5310, 5311, 5316, 5321, 5322, 5335, 5358, 5385. All were visually inspected in the local
  Orca browser. Screenshots (ignored): `assets-out/stage6/recovered-icons-qa.png`,
  `assets-out/stage6/dye-viewer-qa.png`. The latter shows clothes dye 12 plus hair dye 2 on a joined Novice/head.
  The viewer reported no load errors or console errors during the dye check.
- Coverage checking also found High Priest and Assassin Cross use palette stems different from their SPR
  stems (`하이프리스트` vs `하이프리`, `어세신크로스` vs `어쌔신크로스`). Explicit mappings and regressions fix both.
  Final palette extraction: **62,185 / 62,524; 339 malformed-size gaps**, 116.8 seconds. Raw 1,028-/1,048-byte
  custom palettes remain rejected rather than truncated. Final targets: 66 body/gender, 106 head-style/gender,
  plus 14 transcendent first-job aliases.
- ⚠️ Four mounted targets (`Lord_Knight2_m/f`, `Paladin2_m/f`) retain their base SPR colors. Candidate palette
  names exist, but their color-zero bytes differ from the mounted SPR palette; no mapping was guessed.
  Custom head styles outside the 106 mapped style/gender targets likewise keep their base colors.
- Remaining icons (301) are still explicit gaps. Trying Trinity's own lookup tables recovered none of them;
  those tables are missing/corrupt there. Standard lookup tables remain authoritative.
- Task 3 commit: `ac259a5`. Game commands/state/save fields, native palette loading and the `setLook` app UI
  remain outside this asset/viewer claim; second-job skills and baby jobs were not added.
- Final `pnpm typecheck`: exit 0, all six workspace projects passed. Final `pnpm test`: exit 0,
  **1,190 tests / 122 files**, 81.32 seconds. Both ran after the model-marker, palette-stem and selector fixes.
  `git diff --check` passed. Final evidence logs: `.superpowers-parallel-final-{tests,typecheck}.log`.

## Handoff and merge surface

- Implementation changes are confined to `tools/asset-extract/**`; reporting adds this file and
  `.tasks/ro-idle-codex-parallel-assets.md`. No claimed Claude implementation path was changed.
- No `game-core` changes, save-version bump, package/dependency/lockfile changes, push, merge or force push.
  Owner files remain untouched and untracked; all art, audit HTML/scripts, screenshots and logs are ignored.
- Workboard executor start was attempted using the installed skill's command and rejected: "The plan file is
  not in the Tasks folder or in a workspace plan folder that Agent Ops reads." The installed protocol defines
  no `task-sync.mjs`; no successful Workboard refresh is claimed.

## Stage 5 continuation claim — 2026-11-23

The coordinator explicitly authorized the remaining foundations and second/transcendent job effects after
the asset work. Implementation stays on `codex-parallel`, with no edits in Claude's checkout and no merge.

| Order | Stage 5 task | Claimed paths |
|---|---|---|
| S0 | Task 0: check actual engine contracts and existing hooks | `skills/contract.test.ts`, this plan's interface findings |
| S1 | Task 1: status resistance, lifecycle, ailments, hooks and benchmark | `statuses/{engine,resistance,ailments,registry}.ts`, adjacent tests, `fight/{hooks,status-changes,schedule,step,damage}.ts` as required |
| S2 | Task 2: full skill usability, costs, cast/delay and cancellation | `skills/pipeline.ts`, `skills/registry.ts`, `rules/skill-rules.ts`, `fight/world.ts`, tests |
| S3 | Task 3: zones, rows, hiding, knockback and performances | `skills/{zones,performance}.ts`, tests, minimal targeting/hook call sites |
| S4 | Task 4: generic handlers, passive hooks, test kit, coverage and handler failure isolation | `skills/{generic,passives,testkit,coverage.test}.ts`, registry extensions |
| S5 | Task 6: Swordman line | one job per `skills/second/{knight,lord-knight,crusader,paladin}.ts`, corresponding `statuses/jobs/*`, tests; first-job leftovers in the Swordman files |
| S6 | Task 7: Mage line | `skills/second/{wizard,high-wizard,sage,professor}.ts`, corresponding statuses/tests; Mage leftovers; required cast/attack scheduling in `fight/step.ts`, `derive/{attack-speed,derived,passives}.ts`, optional selection/cast/delay fields and validation, `skills/autocast.ts`, world unequip callback and element-table source-status seam |
| S6a | Above-cap reference metadata, coordinator approved 2026-11-23 | `tools/data-import/src/skills.ts`, adjacent tests, generated `packages/game-data/data` skill output and skill types, `game-core/src/skills/level.ts`, metadata-read call sites and tests; exact parseNode and skill_get_lv parity |
| S7 | Task 8: Archer line — transferred to Opus 2026-11-24 | Released: `skills/second/{hunter,sniper,bard,clown,dancer,gypsy}.ts`, corresponding statuses/tests; Archer leftovers |
| S8 | Task 9: Acolyte line — transferred to Opus 2026-11-24 | Released: `skills/second/{priest,high-priest,monk,champion}.ts`, corresponding statuses/tests; all Acolyte leftovers |
| S9 | Task 10: Merchant line — transferred to Opus 2026-11-24 | Released: `skills/second/{blacksmith,whitesmith,alchemist,creator}.ts`, corresponding statuses/tests; Merchant leftovers |
| S10 | Task 11: Thief line — transferred to Opus 2026-11-24 | Released: `skills/second/{assassin,assassin-cross,rogue,stalker}.ts`, corresponding statuses/tests; Thief leftovers |

Contract Part A applies throughout: deterministic RNG, integer reference arithmetic, no script interpretation
or external I/O in game-core. Every nontrivial skill formula gets a reference-valued regression. A registered
passive must have its effect implemented; unavailable skills stay unlearnable rather than gaining no-op handlers.
The approved 54-skill skip list and seven stage-6 skills remain excluded; Claude owns their canonical data files.

⚠️ Plan defaults for abstract rows, area effects, zones, knockback, songs, rentals and free quest skills apply,
with values centralized in tuning. No owner approval is requested again for those defaults.

### Stage 5 merge risks and prerequisites

- Stage 3 already has `CombatantStatus { endsAtMs, level }`, `FightStep`, `FightWorld`, timed-buff rebuilds,
  `casting`, `cooldowns`, status hooks and normal-action scheduling. Extend these actual interfaces instead of
  renaming them to the draft plan's `untilMs` / `pendingCast` shapes.
- The local branch still lacks stage 4 party support targeting/rows and joiners. Claude is building that branch;
  stage 5 adapters must expose compatible seams without reproducing Claude's party or roster implementation.
- Shared edits may be required in `state/types.ts`, `fight/events.ts`, `skills/all.ts`, `tuning.ts`,
  `derive/*`, `combat/*`, `save/validate.ts`, migrations and public exports. Keep them minimal and list each
  in results; Claude has independent additions to state, save migrations, events, tuning and fighter rebuilding.
- No canonical skip-list, job-change, arrow shop, roster, boss or companion implementation is claimed here.
  Integration across the two branches remains the coordinator's responsibility.

Initial stage 5 claim committed first: `37caa68`.

### S0: actual contract check

- Existing call sites already run `tickStatuses(enc, nowMs, FightStep)`, `tickZones(enc, nowMs)` and
  `chooseMonsterSkill(enc, actor, rng, data)`. A regression proves that empty hooks change neither encounter,
  events nor RNG state. Damage functions and the actual `SkillContext` types are pinned at compile time.
- The imported status database already carries `states`, `flags`, `fail`, `endOnStart`, `endReturn`,
  `endOnEnd`, minimum rate and minimum duration. No importer rewrite is needed for S1.
- Read-only inspection of Claude's stage 4 interfaces: `fight/line.ts:isFrontLine`,
  `fight/focus.ts:focusTarget` returns an id (not a fighter), and forced target/on-hit/joiner APIs receive
  context objects. Those modules remain Claude-owned; stage 5 will use compatible seams, not replace them.
- `pnpm typecheck` passed; full tests **1,191 / 123 files**, 93.99 seconds. No product behavior changed.

### Asset-review follow-up (after this stage 5 batch)

The coordinator reported the asset batch READY, with these four nits explicitly deferred until stage 5 ends:
test bad-size palette extraction as a gap; remove the unused palette switch path and simplify reopening;
re-dye previously selected heads and avoid true-color unpremultiply drift; share the base palette file rather
than embed its 1,024 numbers in each sheet JSON. Do not alter asset code during the stage 5 batch.

### S1 checkpoint: reference resistance arithmetic

- Added pure `statuses/resistance.ts:statusResist`, with 14 reference-valued tests covering VIT/LUK ordering,
  Freeze hard MDEF and caster LUK, zero-LUK Curse immunity, player/monster Poison duration rules, Sleep,
  StoneWait, Blind, reversed Confusion fixed resistance, Aegis rounding, item rate resistance, Decrease AGI,
  independent bypass flags and database floors. Values are from `status.cpp:9620–9972` and battle defaults
  `battle.cpp:8604–8607`.
- `pnpm typecheck`: exit 0, six projects; full tests **1,205 / 124 files**, 86.23 seconds. The new test was
  observed failing with the missing module, then all 14 cases passed. This is a foundation checkpoint;
  lifecycle, ailment ticks/stat effects, immunity/fail lists and the benchmark are still outstanding in S1.
- Before adding persistent tick/value fields: this branch still writes save version 2; Claude's branch writes
  version 3 and owns its stage-4 `migrate-v2.ts`. The coordinator must select the shared version/migration
  composition contract before both branches independently claim version 3. No state/save schema was changed
  by this checkpoint. S0 commit: `8a12d93`.

### S1 checkpoint: status-field normalization

- Coordinator ruling: reserve version **4** for stage 5; leave Claude's version 3 and `migrate-v2.ts` alone.
  This branch continues writing version 2. `save/migrate-status-fields.ts` is a separate pure, idempotent helper,
  called after the existing load migrations for now; integration moves it into v3 -> v4 and bumps the version.
- Missing `sourceId`, `vals`, `nextTickAtMs` become null, an empty integer list, and null on characters and both
  encounter sides. Present fields stay intact. Malformed containers/values stay available for validation,
  which rejects unsafe fractional/negative tick times and non-integer values. No input mutation or version change.
- 12 normalizer/load/validation tests plus existing save regressions pass. `pnpm typecheck` passed; full tests
  **1,217 / 125 files**, 113.56 seconds. Resistance checkpoint commit: `b996af1`.
- Merge risks now realized: optional additions in `state/types.ts`, status validation in `save/validate.ts`, and
  the temporary post-migration call in `save/serialize.ts`. The new helper file does not collide with Claude's.

### S1: lifecycle, ailments and event scheduling

- Status application now uses imported immunity, fail, cure, end and state metadata, with normalized names
  (the database spells Increaseagi differently from existing skill code). Status hooks preserve immutable
  entries and recompute derived stats only on start/end. Derived lookup caches do not enter saved state.
- Implemented Blind, Curse, Poison, Deadly Poison, Bleeding, Stone wait/full phases, Freeze, Stun, Sleep,
  Silence and Confusion's applicable state behavior. Numeric tests pin integer-order defense/Hit/Flee changes,
  element changes, periodic damage, initial poison damage and Sleep critical chance to reference lines.
- Status expiry/ticks are independent scheduled events, including incapacitated monsters; expiry precedes an
  attack/killing blow at the same millisecond. Normal damage clears RemoveOnDamaged statuses, death clears
  ordinary statuses, and NoRemoveOnDead survives death/town service until expiry. Existing cross-fight Blessing
  and deterministic uneven-step regressions pass. Monster statuses belong only to their encounter fighters.
- Draft correction: actual Provoke **and Blessing** carry BossResist; Angelus is the tested unrestricted buff.
  The imported reference wins over the draft's incorrect Provoke example. No balance changes.
- Typecheck passed; full suite **1,240 tests / 128 files**, 68.60 seconds. The required 12-member / ten-status /
  five-monster hour benchmark measured **708.0 ms plain, 1,188.6 ms active, 1.68x**, below the 3x gate
  (isolated run: 297.5 / 474.8 ms, 1.60x). No player stats are rebuilt per blow.
- Additional merge risks: `combat/{combatant,critical}.ts`, `data/game-data.ts`, `engine/trips.ts`,
  `fight/{damage,events,hooks,schedule,status-changes,step,targeting}.ts`. Claude's stage-4 hook changes must be
  composed with status event scheduling. New status files are isolated; save integration remains the v4 ruling.

### S2: skill pipeline

- Extended the existing pipeline instead of renaming its interfaces: percentage costs use current/maximum
  HP/SP and then gear in reference order; catalysts and spheres are checked before casting, rechecked at the
  end, and paid only then. Interruption spends neither. Spirit spheres are optional encounter state, default
  zero when absent, and removed on death; cast defense reduction travels on the pending cast and affects hard
  DEF only. No written save version or Claude migration changed.
- Checks include Silence/NoCast, performing allowances, required statuses, HP triggers, shield versus offhand
  weapon, free learned rentals and existing weapon/ammo checks. No kept second/trans skill requires specific
  equipment ids in the imported data (all `requires.equipment` lists are empty). Unlimited equipped ammunition
  remains the stage-3/Claude supply contract.
- Bragi stacks additively with general gear cast reduction; Memorize then status cast adjustments use reference
  order. Suffragium and Memorize uses are consumed at cast start even on interruption. After-cast delay has
  the 100 ms floor; failed cast-end checks also move time forward. Skill buffs now pass through lifecycle metadata.
- Negative range (corrected after review H1, 2026-11-24): `-n` is plain `n` cells, capped at 14 (`skill.cpp:330-334`
  `range *= -1`; the weapon range only with `skillrange_from_weapon`, off). Asura with a four-cell weapon reaches 2.
- Reference correction: Endure is not cast-cancel protection in `unit.cpp:3405-3431`; the existing gear protection
  remains authoritative. The draft's loose "Endure-like" wording did not add a non-reference immunity.
- ⚠️ Plan defaults centralized in tuning: `rentalsFree=true`, `waterBallNeedsWater=false`.
- Typecheck passed; full suite **1,251 tests / 129 files**, 69.81 seconds; 11 focused pipeline tests include
  reference cast values, costs, spheres/Fury, catalyst rechecks/interruption, hard DEF, buff consumption and
  a ten-minute incapacitated fight. S1 lifecycle commit: `5083825`.
- Shared merge risks extended to `skills/pipeline.ts`, `combat/defense.ts`, optional `Combatant.spheres` /
  `PendingCast.defenseReduction`, `save/validate.ts` and the two tuning keys. Stage-4 support targeting must be
  composed with these requirements and cost paths. Missing optional sphere/cast fields retain zero defaults.

### S3: zones, stealth and performances

- Added JSON zones with deterministic ids, exact scheduled ticks/expiry, enter/end/hit hooks, imported instance
  caps, Land Protector suppression, mutually exclusive Pneuma/Safety Wall and hit consumption. Party area
  adapters preserve the stage-4 row split; knockback delays melee by reference walk speed and ignores immunity.
- Hiding/Cloaking/Chase Walk use reference upkeep and reveal/target rules. Area skills can select a hidden enemy;
  single-target attacks cannot. Dancing pairs terminate together on death, Silence or SP exhaustion, use the
  truncated mean skill level, and suppress attacks. Fight-only stealth/performances are stripped at writeback.
- Added save validation for zones, spheres, cast reduction and serials without changing written v2. The mobile
  save-proof golden changed because encounter fighters now carry job identity for ensemble eligibility.
- Typecheck passed; full tests **1,282 / 133 files**, 47.16 seconds. Thirty S3 focused cases plus an observed
  RED -> GREEN area-target regression pass. No runtime I/O or wall clock was added to game-core.
- Scheduling-only Wizard probe on gl_knt02 (level 99, INT80/DEX99/VIT20, Arc Wand, reference All In One Ring,
  SG1, seed7, one hour): without repeated zone ticks 0 kills / 3 deaths / 3 casts; with ticks 1 kill / 3 deaths /
  5 casts. The ignored simulator adapter intentionally excludes S6's freeze/knockback logic; this measures the
  foundation, not final Wizard balance. Initial interrupted/unfinished-cast runs were discarded as uninformative.
- Merge risks vs parallel-claude: state optional zone/job fields, fight scheduling/targeting/damage/events,
  writeback, tuning, save validation, pipeline and mobile save-proof golden. Compose these with stage-4 party
  targeting, joiners and save v4 integration; new zone/performance/stealth modules are isolated.
- Workboard executor reporting again rejected the mandated .tasks path; no successful sync is claimed and the
  installed task-plan skill still defines no task-sync.mjs.
### S4: generic handlers, passives, coverage and failure isolation

- Added ratio/status/ground/trap/song/conditional-support families and reference BF_MISC arithmetic, with
  reference-valued Spear Boomerang, Storm Gust tick and elemental fixed-damage tests. Generic registration uses
  numeric reference ids, matching the existing registry; metadata is read from SkillContext, with no global
  data loading or runtime I/O. Added a shared disk-backed test fixture used only by test files.
- Passive modify hooks run on fighter rebuild before statuses; mastery hooks run at the existing pre-renewal
  mastery seam. Empty passive declarations remain allowed only for effects already implemented elsewhere.
- Throwing active use, target predicates and zone hooks cannot abort catch-up. Each failing skill emits one
  engineWarning and stays disabled for the encounter, including save/load; normal attacks continue and time
  advances. Costs and effects already completed before an exception remain committed (no speculative rollback).
- Added a pure coverage checker that names missing and overlapping skills. Six job-line checks are explicitly
  todo until those lines are complete, as the stage-5 plan requires; Claude's canonical skip/stage6 files were
  read without being copied or changed.
- Observed missing-module failures for generic/passive tests and thrown-handler failures before implementation.
  Focused tests cover all six generic families, passive hooks, failure paths and save validation. Typecheck exit
  0 across all six projects; full suite **1,295 passed / 137 files, six todo**, 61.07 seconds. Diff check passed.
- Shared merge risks vs parallel-claude now include rules/skill-rules.ts callback plumbing, optional
  Encounter.disabledSkills validation, engineWarning events and combat mastery/rebuild seams. New helper and
  test files are isolated. Save output remains v2 for integration into the coordinator-reserved v4.
- S2 commit was 2ba32d9; S3 commit was b4f04b7. No push, merge or asset nit changes.
### S5 checkpoint: Knight

- Implemented the 11 kept Knight skills in skills/second/knight.ts with statuses/jobs/knight.ts. One-Hand
  Quicken stays excluded as approved. Pierce uses target size and its hit bonus; Brandish sums each truncated
  inner-area term; Spear Stab maps its line splash to enemies; Bowling Bash uses the approved double-hit threshold;
  Charge Attack uses the plan's opening/later distances. Mounted mastery, capacity, ASPD penalty and Medium-size
  spear adjustment follow reference values.
- Two-Hand Quicken now joins gear and passive ASPD rates before clamping, using the largest quicken-family
  value. Auto Counter intercepts normal attacks before hit/critical rolls, consumes itself, and returns the
  reference guaranteed critical with BF_NORMAL card conditions. No facing coordinates were invented.
- 21 Knight tests pin per-skill numbers, size/hit counts, levels, mounted effects and counter behavior. Missing
  module failure was observed before implementation. Full typecheck exit 0; **1,316 tests / 138 files, six todo**,
  62.11 seconds. Swordman coverage stays pending until its other jobs and first-job leftovers are complete.
- New shared merge surfaces: derive/{derived,passives}.ts, status ASPD/normal-attack hooks, SkillUse.normal,
  physical mounted-size rules and skills/all.ts. Existing first-job handler retention tests now allow later
  registered skills. Lord Knight, Crusader and Paladin remain in S5.
### S5 checkpoint: Lord Knight

- Implemented all eight Lord Knight skills in skills/second/lord-knight.ts and statuses/jobs/lord-knight.ts.
  Spiral Pierce reads equipped weight through an optional pure FightWorld accessor, applies weight-only ratio,
  STR-square and size order, excludes mastery/Aura Blade, and uses imported IgnoreDefense. Head Crush respects
  boss/Demon/Undead restrictions; Joint Beat uses deterministic six-bit selection, stacking, neck doubling and
  Bleeding, soft DEF/ATK/ASPD changes, and delayed approach for movement impairments.
- Aura Blade adds its flat amount after DEF/mastery, Concentration starts/ends Endure, Parrying has reference
  probability and Cart Termination exception. Berserk applies +200% HP after gear rates with reference integer
  rounding, fills HP/empties SP, removes defenses, changes flee/ASPD/ratio, drains HP and ends into the reference
  regeneration lock. Item consumption and ordinary healing obey its state. Tension Relax adds the documented
  builder rest-rate translation (+800 basis points) while active.
- Added noncombat party-status scheduling so periodic drains and status end hooks execute while travelling,
  resting or idle, in the same global event order. Frozen input and uneven-step tests give identical state and
  events. This also fixes existing ailments/buffs being lazily expired between fights. Unpartied characters
  retain the existing lazy status treatment; no independent roster scheduler was introduced.
- 17 Lord Knight regressions plus a noncombat scheduling regression pass. Initial full run exposed a 3.012x
  status benchmark regression: cached immutable per-status attack/ratio sums and filtered normal-attack hooks
  removed the extra per-blow traversal. Isolated benchmark 319.1/613.6 ms (1.92x); final full suite benchmark
  761.6/1520.1 ms (2.00x), below the unchanged 3x gate.
- Final typecheck exit 0 across six projects; full tests **1,334 passed / 140 files, six todo**, 45.92 seconds.
  New merge risks are engine/advance.ts noncombat scheduling, optional FightWorld.weaponWeight, max-pool status
  rate ordering, lifecycle started hooks and registry priority/cache behavior. New job/status/scheduling modules
  are isolated. Knight commit was 243f70e; Crusader/Paladin and first-job leftovers remain in S5.
### S5 checkpoint: Crusader

- Added the 12 Crusader-specific kept skills (shared Riding/masteries remain in Knight) in second/crusader.ts
  and statuses/jobs/crusader.ts. Faith adds flat HP before rates and Holy resistance into the same tables as gear;
  Providence adds Holy/Demon resistance there too. Generic passive/status bonus hooks now support this without
  multiplying reductions at the wrong damage stage.
- Shield Boomerang uses base ATK + shield weight/10 + refine*4, applies DEF before ratio and skips weapon refine /
  mastery. Holy Cross respects the negative two-hit display count. Grand Cross combines defended ATK and MATK,
  then ratio, magic cards and two Holy element passes against enemies; self damage has one pass and is halved.
  Its three 300ms ticks, 950ms lifetime and caster damage are pinned against fixed reference numbers.
- Auto Guard, Defender, Reflect Shield, Spear Quicken, Shrink and Devotion use reference probabilities and
  reductions. Reflection and Devotion use direct already-calculated damage, preventing recursion and double
  defenses. Devotion enforces level/job/source/slot restrictions and propagates/ends inherited protections.
  Safety Wall/Pneuma now precede status defenses, matching reference protection order.
- Devotion and Providence require valid ally targets. The local stage-3 rule vocabulary still only selects
  self/enemy; their real handlers are tested with explicit allies, and the pipeline rejects self casts instead
  of paying for no effect. Claude's stage-4 ally target selection must be composed at integration.
- Fourteen reference-valued Crusader tests pass; fixed-stat fixtures now learn skills before deriving their
  fighter, ensuring passive bonuses are tested. Typecheck exit 0; full suite **1,348 / 141 files, six todo**,
  57.10 seconds. Added merge risks: equipment bonus collection, optional FightWorld.shield accessor, shield /
  hybrid combat seams, protection ordering and status inheritance. Existing save output remains v2.
- Lord Knight commit was 0e8d887. Paladin and the two Swordman leftovers remain before S5 coverage can pass.
### S5 checkpoint: Swordman carry-over and inherited Cure

- Fatal Blow now enables Bash's reference stun chance above level 5. At base level 70 against an equal-level
  zero-resistance target, Bash 10 attempts 3,500/10,000; a lower-level monster additionally changes resistance
  through the existing level-difference formula. Auto Berserk toggles an infinite status and checks the exact
  one-quarter-HP threshold every 100ms, adding/removing only its own marked Provoke 10.
- Fixed the existing Provoke player soft-DEF seam needed by Auto Berserk: players lose soft DEF; the existing
  monster handler still handles both monster defenses. Cure was pulled forward from S8 because Crusader inherits
  it: Silence, Blind, Confusion and Bitescar end, respecting the target's status immunity.
- Ruling: coverage excludes imported WE_* wedding/family skills, which are outside the measured six job lines
  and the no-baby contract. WE_CALLBABY appeared in every inherited tree; it remains unregistered and unlearnable,
  and the approved canonical skip-list file was not changed. Swordman coverage still waits for Paladin.
- Three carry-over regressions were observed failing before implementation and pass now. Workspace typecheck
  exit 0; full suite **1,351 / 142 files, six todo**, 56.60 seconds; benchmark **1.98x**. Shared merge surface is
  existing first-job Swordman/Acolyte modules, Provoke soft DEF and the coverage tree filter. No pushes.
### S5 complete: Paladin and Swordman coverage

- Implemented the four Paladin skills in second/paladin.ts and statuses/jobs/paladin.ts. Pressure uses fixed
  reference damage, bypasses cell/status protections and drains current SP. Sacrifice replaces exactly five
  attacks, retains perfect dodge, uses 9% max HP with its own ratio, excludes mastery/refine/status ratio changes,
  and pays HP even on a dodge or a lethal self cost. A regression caught the world attack loop re-adding a dead
  caster's next action; it now stops after self-death.
- Gospel implements all 13 friendly and ten hostile reference outcomes, reference upkeep, caster exclusion,
  status/zone cleanup, status immunity, pool/stat/resistance/element buffs and enemy slows. Each outcome has a
  deterministic reference-valued regression. Shared effects stay in registry hooks rather than item scripts.
- Ruling: Gospel's cleanse follows status_change_clear_buffs and actual database flags. Poison and Blind lack
  Debuff/RemoveOnRefresh in this reference snapshot, so they remain; Joint Beat is explicitly Debuff and clears.
  The draft's broad 'all negative statuses' comment did not override executable reference behavior. No guessed
  flags or importer changes were added. The 100% Scresist bonus is applied after natural resistance caps.
- Thirty Paladin tests pass; Swordman line coverage is now enabled and passes for all four jobs with the two
  approved exclusions. The other five line checks remain explicit todo. Full typecheck exit 0; full suite
  **1,382 / 143 files, five todo**, 46.18 seconds; benchmark **2.17x**, below 3x.
- Shared merge risks: source attack replacement hooks, Pressure bypass, post-self-damage scheduling, resistance
  and stat ordering; new Paladin modules are isolated. S5 now covers all 35 kept second/trans skills plus both
  Swordman leftovers, with inherited Cure pulled forward from S8. First-job carry-over commit was 71160d1.
### S6 checkpoint: Mage first-job carry-over

- Implemented Sight, Safety Wall, Frost Diver, Stone Curse, Fire Wall and Energy Coat in the Mage module and
  statuses/jobs/mage.ts. Sight uses 20ms reveal checks; Safety Wall defaults to the caster and has level+1 hits;
  Frost Diver uses its reference ratio/chance cap; Stone Curse splits its twenty-second total into five waiting
  seconds and fifteen petrified seconds. Failed level-6+ Stone Curse refunds its paid Red Gemstone through a
  pure cast-context/world callback while retaining SP cost.
- Fire Wall has 4+level shared charges at its imported 20ms interval, affects approaching melee targets, and
  uses 50% MATK plus two-cell walk delay. Undead/knockback-immune targets consume its remaining hits immediately
  without movement delay. Energy Coat uses exact SP tiers, integer costs and reductions, weapon-only behavior
  and its unaffordable-final-hit rule.
- Thunderstorm now uses the scheduled ground family. Short ground bursts tick at their lifetime when that is
  shorter than the interval, retaining the imported per-pulse hit count; Thunderstorm 10 is one 100ms pulse with
  ten hits, not ten repeated full-count pulses. Existing helper tests still pass.
- Thirteen focused tests, including the real paid-cast refund path, pass. The full suite initially found a UI
  fixture still asserting Stone Curse was unavailable; it now checks approved excluded Ice Wall on a Wizard.
  No UI behavior changed. Final typecheck exit 0; full tests **1,395 / 144 files, five todo**, 49.02 seconds;
  status benchmark **2.10x**. Shared risks: optional giveCarried/refund callback, friendly ground default targeting,
  ground pulse count/timing and that app test fixture. Paladin commit was 58314a4; Wizard is next in S6.

### S6 checkpoint: Wizard

- Added all twelve kept Wizard skills in second/wizard.ts and statuses/jobs/wizard.ts, including delayed
  Jupitel Thunder, layout-count Water Ball, armed Fire Pillar with its additive constant and walk delay,
  Meteor/Vermilion waves, Frost Nova, ten-pulse Storm Gust, Quagmire and reactive Sight Blaster.
- Storm Gust's counter persists on the target across casts; frozen targets are skipped, and NoOverlap units
  share a per-skill target interval across owners. Both optional fields round-trip at written save v2 and reject
  malformed values. Land Protector treats only database unit skills as terrain zones, so it does not erase a
  pending direct Jupitel hit that reuses the deterministic timer scheduler.
- Nineteen reference-valued Wizard tests and eight additional save cases pass. Full typecheck exit 0;
  full suite **1,422 / 145 files, five todo**, 50.59 seconds. High Wizard is next; Mage line remains partial.
- Merge risks: optional combatant counters, their save validation, magic flat-base addition, shared unit hit
  windows, and the terrain/direct timer distinction. These need composing with parallel-claude's save migration
  and stage-4 world loop; the Wizard job files are isolated.
- Reference inspection found that skill_get_lv extrapolates numeric metadata beyond the player cap using
  thirteen stored levels, while the current importer emits only maxLevel entries. A later foundation correction
  must preserve actual monster levels and source metadata rather than silently clamping or guessing elements;
  importer changes remain Claude-owned, so this boundary needs coordination before changing that tool.
- Coordinator approved S6a: Claude's importer work concerns cards, not skills.ts; claim the narrow skill import,
  generated skill shape and pure getter correction before continuing High Wizard. Data-import and game-data
  types are now explicit merge risks against parallel-claude; no card importer changes are included.

### S6a complete: above-cap server skill metadata

- Skill import now fills thirteen numeric storage levels with the reference's periodic-difference detection,
  descending floor and final-value fallback; element lists preserve unlisted Neutral slots. JSON field names,
  zero-based indexing and player maxLevel stay stable. Generated game-data was regenerated successfully and
  remains ignored by the repository. New docs/formulas section cites parseNode and skill_get_lv source lines.
- One pure core getter reproduces the source's separate signed integer halves past thirteen, including its
  half-step offset, for metadata and elements. All existing level-dependent skill metadata reads now use it;
  paid requirements retain the separate level-thirteen cap. The real level still reaches damage formulas.
- Nine new tests include real Fire Bolt 20, Jupitel Thunder 20 and Storm Gust 20, plus periodic/nonlinear imports,
  negative/floored values, sparse element lists and integer rounding. Full typecheck exit 0 and full suite
  **1,431 / 147 files, five todo**, 56.28 seconds. No save schema/version change; High Wizard is next.
- Merge risks vs parallel-claude: skill importer, game-data skill type documentation, shared core metadata-read
  call sites, and the requirement cap. Claude's card importer was not changed; regenerate data after integration.

### Ownership update: 2026-11-24

- Coordinator transferred S7/S9/S10 (all Archer, Merchant and Thief jobs/carry-over) to the Opus worker in
  opus-skills, based on 8a7955c. Codex releases these jobs; its remaining job claim is High Wizard, Sage,
  Professor, Priest, Monk, High Priest and Champion. Hub edits stay minimal for the later merge.
- Opus starts before a5fa8ac; integrate its metadata reads with skills/level.ts and regenerate game-data after
  merging. Shared helpers/hooks and coverage/all.ts are expected merge surfaces. No Opus files are edited here.

### S6 checkpoint: High Wizard

- Implemented all six High Wizard skills in second/high-wizard.ts and statuses/jobs/high-wizard.ts. Soul Drain
  adds its reference max-SP rate and restores SP only on targeted magic kills (including targeted splash kills).
  Stave Crasher rolls MATK through weapon size/DEF/refine and weapon then Neutral element tables. Napalm Vulcan
  divides MATK by target count before its 125% ratio and hit multiplication, then applies its Curse chance.
- Magic Power preserves ready/activated states: the next offensive magic cast activates its MATK bonus, and the
  following offensive magic cast ends it. Ground pulses retain the active bonus until another cast. Imported
  optional CastTimeFlags keep Mystical Amplification's 700ms independent of DEX/general item bonuses while
  retaining per-skill bonuses; generated data was regenerated.
- Ganbantein uses its 80% success rate, refunds failed gemstone consumption, and removes the oldest terrain zone
  owned by an enemy. Gravitation uses fixed damage and the reference ASPD slow, excludes normal attacks during
  its channel and bypasses final protections. Actual HP loss, including fixed redirected damage, ends its zone;
  blocked hits preserve the channel. The new HP-loss hook is filtered in the existing derived status cache.
- Eighteen reference-valued regressions pass, including one observed red/green fixed-damage channel case.
  Full typecheck exit 0; full suite **1,449 / 148 files, five todo**, 66.46 seconds. Save version remains v2.
  Sage and Professor remain in the Mage line.
- Merge risks: cast-start/actual-HP-loss status hooks, passive skill-kill hooks, optional cast flags/context
  autocast marker, MATK-based weapon base, Gravitation bypass/channel restriction, and the released Opus claims.
  Hub imports/coverage changes are one line each; no released job implementation files were changed.

### S6 checkpoint: Sage

- Implemented all nineteen kept Sage skills in second/sage.ts and statuses/jobs/sage.ts: book/Dragonology
  passives, endows and their failed-weapon unequip, four armor-element changes, three element fields,
  Land Protector, Magic Rod, Spell Breaker, Auto Spell, Free Cast and Dispell. Imported immunity is checked
  before paying an element-change cast, including status-immune monsters classified Normal.
- Free Cast uses independent cast completion and attack events, with the reference absolute ASPD formula
  before final limits. Uneven chunks replay identically, interruption/completion restores normal speed, and a
  proc's skill-only delay cannot cancel the pending spell. Optional timer/selection/delay fields round-trip
  without changing written save v2; malformed timer/selection fields are rejected.
- Ruling: rules may supply selectedSkillId for Auto Spell. If omitted, use the first learned/unlocked spell in
  the reference menu order (clif.cpp:8428-8437); no additional UI slice is claimed. Auto Spell uses exact unlocks,
  spell-level rolls, two-thirds SP cost and proc chance. A failed triggered spell trips the existing breaker
  once and stops charging subsequent attempts. The optional usableOn arguments carry level/choice/data.
- Element fields apply reference armor-dependent secondary stats and the separate attacking-element bonus
  before the element table. One field per party replaces the previous field; same-owner replacement refunds
  the Yellow Gemstone. Dispell follows NoDispell and song/monster exceptions, including no Berserk HP penalty.
- Thirty-five Sage tests plus five save cases pass. Full typecheck exit 0; full suite
  **1,489 / 149 files, five todo**, 233.43 seconds with maxWorkers=2. The first unrestricted run failed only its
  100,000-attack speed check at 1,022 ms against 1,000; the full retry passed it at 410 ms without changing the
  threshold. Status benchmark **1.85x**, below 3x. Professor remains before Mage coverage is enabled.
- Merge risks: Free Cast scheduling/derive and break-cast restoration, optional rule/cast fields, skill-only
  delay, world unequip callback, source element-table bonuses, triggered-skill helper and extended usability
  arguments. Opus owns its job files; those are unchanged here. Professor integration must also finish the
  conditional NoConsumeItem handling for the Gravitation channel (metadata uses NoConsumeItemCond).

### S6 complete: Professor and Mage coverage

- Added all seven kept Professor skills in second/professor.ts and statuses/jobs/professor.ts: Health Conversion,
  Soul Change, Mind Breaker, Memorize, Fog Wall, Spider Web and Double Casting. Monster Soul Change is a persisted
  one-use marker; player exchange uses raw SP and pool caps. Memorize holds five charges without expiry.
- Fog Wall applies its separate skill/ranged-normal reductions, normal hit penalty, targeted cast failure before
  costs, enemy Blind and reference Deluge lifetime/Blind linger. Spider Web preserves three independent PvM unit
  timers (8/16/8 seconds), half Flee and Fire consumption. Double Casting uses its source chance, free delayed
  repeat and recursion marker, including same-time repeats for zero-motion casters.
- Review reproduced and fixed NPC Auto Spell's distinct reference choices above player caps. It also caught
  multiple Fire passes (weapon plus Magnum after-effect): damage math now tracks consumed Webs in local shadow
  state, returning effect metadata without mutating its inputs; the resolved-hit path removes those units.
  Counterattacks use the same metadata. Filtered pre-hit callbacks preserve the status benchmark budget.
- Added conditional status restrictions and completed Gravitation's owner-only item block. The Mage coverage
  assertion now passes for all four jobs against the six approved exclusions; four other line checks remain todo
  (three belong to Opus and the Acolyte line is next). Written save remains v2 and its separate helper is unchanged.
- Final gates: typecheck exit 0; **1,513 tests / 150 files, four todo**, 230.81 seconds with maxWorkers=2.
  Status benchmark **2.00x**, 100,000 normal attacks **513ms**. Twenty Professor tests, two new NPC Auto Spell
  cases and the save marker regression pass; five review cases were observed red before their corrections.
- Merge risks vs parallel-claude/Opus: optional soulChanged marker and validation, conditional/pre-hit/resolved
  status hooks, damage-element/Web effect metadata, Fog hit/cast checks, and one-line hub/coverage changes.
  Pure numeric damage APIs remain compatible; fields added to result types are optional. Sage commit: b66de77.

### Final scope ruling and asset follow-up claim

- Coordinator confirmed Opus already built the entire Acolyte line and its carry-over. Codex releases S8 without
  implementing it; its stage-5 claim is complete at d3578f0 (Swordman/Mage plus foundations). The remaining four
  coverage assertions belong to Opus. No merge is authorized here; coordinator merges after Opus monster skills.
- Now claim the four deferred asset nits in one small local commit: `tools/asset-extract/src/{palettes,run,write-sprite}.ts`,
  `grf/grf-set.ts`, `sprite/sheet.ts`, viewer scripts, README and adjacent regressions. Prove malformed palette gaps,
  reuse opened archives/remove dead switch path, refresh/cache head dyes without true-color canvas readback drift,
  and replace embedded palette arrays with shared content-addressed raw palette files. Run full gates, report and stop.

### Asset follow-up complete

- Added the malformed-size extraction regression: a 1,023-byte palette becomes a report gap and is not written;
  the valid neighboring palette retains its exact bytes. Palette-only extraction skips client name tables.
- Reused the existing GRF set, inserting optional palette archives ahead of Trinity only for the final palette
  section. Removed the dead switch arm; tests prove priority, single close ownership and partial-open cleanup.
- Viewer caches dye results per sprite/selection/palette/mask and reapplies the selected head's dye correctly.
  Indexed colors render as an overlay; original true-color pixels avoid canvas readback and rewrite.
- Sheets now reference shared `palettes/base-<sha256>.pal` files relative to the extraction root instead of
  repeating 1,024 numeric bytes. Two real Novice/head sheets shared the same exact 1,024-byte file. The viewer
  accepts both old sheet metadata and selected shared base files; regenerate extracted sheets at integration.
- Gates before commit: `pnpm typecheck` exit 0; `pnpm test --maxWorkers=2` exit 0, **1,518 tests / 152 files,
  four todo**, **221.59 seconds**. The four coverage todos belong to Opus. No thresholds changed.
- Orca browser QA with fresh real-client output showed joined Novice/head, clothes dye 12 and hair dye 2;
  load errors and console entries were empty. Screenshot: `assets-out/stage6/nit-smoke/viewer-qa.png` (ignored).
- Codex-owned stage 5 and the four requested asset nits are complete. No Acolyte implementation, Opus merge,
  save-version change or push was performed. Coordinator integrates Opus after its monster skill batch.
- Merge risks vs parallel-claude/Opus remain the documented shared game-core hubs/status/cast/save surfaces,
  skill importer and game-data types; this follow-up adds the generated sheet palette-reference format.
  Workboard plans were updated locally; installed Agent Ops rejects `.tasks` and provides no task-sync.mjs,
  so no successful Workboard refresh is claimed.
