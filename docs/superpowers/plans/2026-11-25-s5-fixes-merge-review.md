# s5-fixes-merge whole-branch review — 2026-11-25

Reviewer: Opus 5.5 (Opus 5.5 subagents for the formula, merge, drift and screens checks; Sonnet 5.5 for the
contract audit; no Fable).
Scope: `s5-fixes-merge` at `88249a7` against `integration-s5` `78fc86b`:
- `a1287db` merge of codex-fixes (fixes for `2026-11-24-codex-stage5-review.md`, 11 conflicts)
- `383e467` merge of integration-s5 `608a5f1` (offline catch-up drift fix; main model change `e76a841` is already
  in 78fc86b)
- `37b1131` merge of stage5-screens `13c12da`, fix `88249a7`

Reference: `C:\rAthena\reference` (`RO_REFERENCE_DIR=C:/rAthena/reference`), pre-renewal, default `conf/battle`.

## Verdict: NEEDS FIXES (small)

All 7 high and 9 medium stage 5 findings are fixed exactly once in the merged tree. Each is tested with
reference-derived numbers, and the 11 conflict resolutions in `a1287db` lose nothing and double-apply nothing. The
drift fix is a real model correction. Game-core stays pure, the save stays v4, and the screens follow the owner's
decisions.

Three things should be fixed before this goes on:
- **R1**, in the new rule code: an "All of these" group aims at the wrong ally.
- **R2**, in `88249a7`: the field-by-field copy lets unvalidated data into the save.
- **R3**: H4 was applied to only one of the ground skills that pulse on a timer.

None needs a save bump or a checksum re-pin.

## Gates

| Gate | Result |
|---|---|
| `pnpm typecheck` | exit 0, all projects |
| `pnpm test` (RO_REFERENCE_DIR set) | 273 files passed / 1 skipped; **2,857 tests passed, 9 skipped, 0 failed**; 228.9 s |
| `pnpm bench` (serial, after the suite) | 11 files, **155 passed, 4 skipped, 0 failed**; 146.8 s |
| Web dev server | skill tree, skill rules, job change, Rebirth card checked with a real Knight 60 + Swordman 40/40; **0 console errors** |

- **Exit codes:** both `pnpm test` and `pnpm bench` exited 1. Each run printed exactly one vitest
  `[vitest-worker]: Timeout calling "onTaskUpdate"` unhandled error. This is the known load-only RPC timeout (other
  workers had ~40 node processes running), with no failing test behind it.
- **Bench timings:** all wall-clock budgets passed this time. bench-catchup 8 h passed; catch-up 30 days median
  1,573 ms against a 2,000 ms budget; mercenaries 1.08×.
- **Drift 8 h L30 pay_dun00, 100 seeds:** blow exp 37,408 / kills 961; rates exp 32,767 / kills 861. That is exp
  −12.4% and kills −10.4% against the 15% limit. Passes (see R4).
- **Stderr in the suite:** "`<button>` cannot be a descendant of `<button>`" in `storage.render.test.tsx`. That
  screen is not touched by this branch, so the issue predates it (L11).
- **Web check:**
  - Imported a save built with `tools/sim` `buildParty`.
  - Skill tree: Novice / Swordman / Knight tabs; skill detail pop-up; learned Sword Mastery 1.
  - Knight skills are locked until the Swordman points are spent. This is the reference's `skillup_limit`
    behaviour, but the message does not say why (L10).
  - Rules: turned a rule off with its switch; copy dialog offers only the Swordman, "replaces their 3 rules"; built
    and saved "When any of: the target is a boss · 3 or more monsters → Bowling Bash Lv 5".
  - Status tab: Rebirth card (Knight) and Knight / Crusader job change cards (Swordman), with missing items listed
    and Start disabled.
  - Console: only the 2 known require-cycle warnings (targeting↔hiding↔status-changes, monster-ai↔damage).
  - Dev server stopped afterwards.

## Part 1 — stage 5 review findings (H1–H7, M1–M9)

Every cited reference line was opened, and the expected test values were recomputed by hand.

| | Verdict | Current code | Test | Reference |
|---|---|---|---|---|
| H1 | OK | `skills/pipeline.ts:192-197` (abs, cap 14 before Vulture) | `pipeline.test.ts:156` | `skill.cpp:330-337`; `monster_eye_range_bonus` 0 (`battle.cpp:8763`) |
| H2 | OK | `second/paladin.ts:23-33`, `combat/physical.ts:149-150` | `paladin.test.ts:96` (1,200..1,630) | `battle.cpp:4496-4507`, `:5468` |
| H3 | OK | `skills/pipeline.ts:109-123` | `pipeline.test.ts:194,207` | `skill.cpp:10385-10397`, `:10493` |
| H4 | OK for LoV; **incomplete elsewhere (R3)** | `skills/generic.ts:61-73` | `wizard.test.ts:55` (100/1350/2600/3850) | `skill.cpp:6766-6771`, `:12218` |
| H5 | OK | `fight/step.ts:344`, `statuses/jobs/sage.ts:41-53` | `sage.test.ts:148` | `battle.cpp:7489` |
| H6 | OK | `second/sage.ts:79` | `sage.test.ts:94` | `dispell.cpp:20-33`, `status.cpp:9285-9300` |
| H7 | OK | `skills/pipeline.ts:163-171` (one `itemNeed`, used at check `:219,:272` and pay `:420`) | `pipeline.test.ts:108,121` | `skill.cpp:9936-9946` |
| M1 | OK | `skills/zones.ts:42-76` | `zones.test.ts:52` | `skill.cpp:11217-11233`, `:5830`, `:3369`, `:6381` |
| M2 | OK | `skills/zones.ts:77-80` | `zones.test.ts:102` | `skill.cpp:3369-3377` |
| M3 | OK | `combat/hit.ts:64-80`, `skills/generic.ts:141` | `hit.test.ts:85`, `generic.test.ts:68` | `battle.cpp:3250`, `:6602` |
| M4 | OK | `statuses/engine.ts:32-50`, `statuses/resistance.ts:12-15` | `engine.test.ts:16` | `status.cpp:9636-9647`; `items.conf:76` |
| M5 | OK | `second/lord-knight.ts:40`, `combat/physical.ts:145-147` | `lord-knight.test.ts:89` (500%) | `battle.cpp:4429-4431`, `vitalstrike.cpp:14-18` |
| M6 | OK, thin test (L5) | `second/paladin.ts:33` → `combat/hit.ts:41` | `paladin.test.ts:110` | `battle.cpp:3314-3315` |
| M7 | OK | `second/sage.ts:80-81` | `sage.test.ts:109` | `dispell.cpp:56-61`, `skill.conf:422` |
| M8 | OK | `second/professor.ts:26-27` | `professor.test.ts:42` | `battle.cpp:7780-7782`, `battle.conf:72` |
| M9 | OK | `combat/physical.ts:486`, `combat/magic-cardfix.ts:101` | `physical.test.ts:393` | `skill.cpp:161-173` |

- **M5 arithmetic:** the review's "(200+50)" breakdown was wrong, but the 500% total is right:
  100 + 10·10 − 50 = 150, plus Berserk 100 = 250, ×2 = 500.
- **Low fixes:** all checked and match the reference:
  - 12aa536: cast order (`skill.cpp:10135-10226`)
  - 4fe75ec: monster shield ATK2
  - 767cb42: monster Spiral Pierce counts as misc
  - 2a7632d: Siegfried
  - 791d925: ensemble partner check
  - 9a09bc1, 909ba7e, dc01efe, 6a6eff8, cf38c8a
  - 67aad2a: Meteor 700 + 1000(i−1)
  - b8766a7: Reflect Shield cap
- **Replay tests:** the per-job uneven-slice replay file is present.

**`a1287db` conflict resolutions:** every one is correct.

| File | Resolution |
|---|---|
| `combat/hit.ts` | Weaponry Research and `always` from integration, `afterCap` and `cannotDodge` from codex |
| `combat/physical.ts` | Poison React stays inside the ratio; `ratioTimes` applied once; `constantAddition` takes a number (Asura) or a roll (Shield Chain) |
| `combat/skill-use.ts`, `fight/world.ts` | Union of both sides |
| `fight/step.ts` | Auto Blitz (`runNormalHitEffects`) and Auto Spell (`visitAfterNormalAttack`) both kept; Auto Spell left `onAttackLanded`, so it cannot fire twice |
| `skills/mage.ts` | `itemRequirements` is now a wrapper of `itemNeed`, so the two cannot disagree |
| `skills/pipeline.ts` | Codex's cast order, with integration's own-skill rule after the truncate (`unit.cpp:2469`); integration's `delayMs` hook between the negative-delay step and the flags (`skill.cpp:10397-10420`); spheres, ammo, hit count and Cloaking end kept |
| `second/professor.ts` | Element-only check plus integration's `monsterCastBroken` |
| `second/wizard.ts` | `tuning.trapArmMs` plus integration's rule that monsters cast Sight Thrasher without Sight |
| `statuses/resistance.ts` | One Gospel-else-Siegfried expression, so the bonus is not added twice |

## Part 2 — drift fix (608a5f1)

The fix is sound. It corrects the model; it does not tune the test.
- **Model:** a per-bag scale is drawn from whole measured bags. A wipe in a replayed bag's last part now counts only
  as a run-out, not also as a plain wipe. Plain-wipe totals still come out exact, because the risk applies over the
  whole bag.
- **Infinity end:** replay from a moment with no fight open now ends at −Infinity (the replay is not counted)
  instead of `0 + measureMaxSimMs`.
- **No test tuning:** tolerances, maps, levels and the 2 h seed count are unchanged. The only test change is the
  8 h case, which runs in serial `pnpm bench` at 100 seeds.
- **Determinism:** the bag scale is seeded from `backgroundSeed(seed, id, startMs, SEED_PURPOSE.bag)`, and
  `background/` has no `Math.random` or `Date.now`.
- **Catch-up still equals step-by-step:** the slicing tests are unchanged and exercise the bag scale
  (`apply.test.ts:319,336`, `catch-up.test.ts:61,69`). Codex-fixes touches nothing in `background/` or `tools/sim`,
  so `383e467` drops nothing.

The weaknesses are R4 and L7–L8 below.

## Part 3 — stage 5 screens

| Owner decision | State |
|---|---|
| Skill tree as a list per job tier with tabs, detail pop-up | Done: `skill-tiers.ts:6`, `SkillsTab.tsx:45`, `SkillDetailPopup.tsx` |
| Rules: drag, switch, All / Any groups | Done: `RuleDragHandle.tsx:20`, `rule-list.ts:94`, `RulesTab.tsx:80,168`, `RuleEditor.tsx:65-69` |
| Job change and Rebirth as a card on the Status tab | Done: `JobChangeCard.tsx`, `StatusTab.tsx:40`; the old popup is deleted |
| Copy rules within the same job line; missing skills arrive switched off | Done: `rule-copy.ts:5-21`; picks re-filtered at Copy (`RulesTab.tsx:202`) |
| Look B on lists | Done: `variant="b"`; these screens show no map names |

- **Not built, as already listed in `Task list.md`:**
  - Tank / Front row / Back row aims (an open question).
  - The editor makes one top-level group only. Nested groups run in game-core and survive editing.
  - Skill descriptions are absent from the data.
- **Switched-off rules** are skipped everywhere:
  - action choice: `skill-rules.ts:78`
  - start distance: `skill-rules.ts:275`
  - `usesSkills`: `skill-rules.ts:287`
  - supplies: `rule-supplies.ts:13`
  - between-fight buffs: `buffs.ts:69`
  - casting check: `status-changes.ts:77`
- **Conditions:** `conditions.ts` is pure and does not mutate its input. An unknown condition kind evaluates to
  false (`skill-rules.ts:223`), and field lookup uses `Object.hasOwn` (`conditions.ts:118`).
- **Save:** `CURRENT_SAVE_VERSION` is 4 (`save/migrate.ts:9`). A rule without `enabled` loads as switched on. An
  unknown kind or mode, an empty group, or nesting deeper than 3 makes `parseSave` return `'invalid'`; nothing
  throws.

## Part 4 — contract Part A

| Rule | Result |
|---|---|
| A2.1 pure / deterministic | PASS |
| A2.2 integer ms | PASS |
| A2.3 integer maths (`Math.trunc` where C truncates, float steps truncated at the end) | PASS |
| A2.4 data through `GameData` (only an optional `castDelayFlags` added, filled in by the importer) | PASS |
| A2.5 plain-JSON state | PASS |
| A2.6 no script text at run time | PASS |
| A2.7 tunables in `tuning.ts` | Minor gap (L9) |
| A9 extra fields optional | PASS |
| Save v4, checksums | PASS: no `save/` change; `SELF_TEST_EXPECTED` / `SAVE_PROOF_EXPECTED` untouched; the self-test and save-proof tests pass in the suite |
| Generated or reference data committed | None |

## Findings

### Fix before merge

**R1 (medium). An "All of these" group aims at an ally that fails the group's other ally conditions.**
- **Where:** `packages/game-core/src/rules/skill-rules.ts:120-136`, `allyFound`.
- **Problem:** in an `all` group, each inner ally condition picks its own ally, and the first one found is aimed at.
- **Scenario:** "All: ally HP < 50%, ally lacks Blessing" picks the lowest-HP ally, who may already have Blessing.
  The group still holds because another ally lacks it, so Blessing is cast on the ally who already has it.
- **Fix wanted:** for `all`, pick an ally that meets every ally condition in the group (filter the players by all
  of them, then apply the first condition's ordering).
- **Test:** add a two-ally test.

**R2 (medium). `setSkillRules` copies unvalidated fields into the save.**
- **Where:** `packages/game-core/src/engine/command-rules.ts:31-42`.
- **Problem:** `copyCondition` copies any of `race, element, size, status, count, skillId, percent` that is present,
  whatever the condition kind. `conditionProblem` validates only the fields that belong to each kind, and
  `then: { ...rule.then }` copies anything in the action.
- **Scenario:** `{kind:'always', percent:'x'}`, or `{kind:'selfHpBelow', percent:30, status:<cyclic object>}`,
  passes validation and is stored. The cyclic one makes the next save fail, which undoes what `88249a7` was for.
- **Fix wanted:** copy only the fields of each kind, driven by the same per-kind table that `conditionProblem`
  checks, and copy the action's fields per action kind.
- **Test:** a stray field on a plain kind and on an action must not reach the state.

**R3 (medium). H4's first-pulse rule was applied only to `groundDamageSkill`; zone end is inclusive.**
- **Where:** first pulse at `now + interval` in:
  - Storm Gust: `skills/second/wizard.ts:72`
  - Gravitation: `skills/second/high-wizard.ts:43`
  - Grand Cross: `skills/second/crusader.ts:66`
  - Gospel: `skills/second/paladin.ts:83`
  - Venom Dust: `skills/second/assassin.ts:70`
- **Reference:** the unit's hit list starts at the placement tick (`skill.cpp:6766-6771`), so the first 100 ms
  unit-timer pass hits.
- **Scenario:** Storm Gust's first hit lands at 450 ms instead of ~100 ms, so the third-hit freeze comes at
  1,350 ms instead of ~1,000 ms. Gospel's first effect comes after 10 s instead of at once. Hit counts match today
  only because of the second bug: `skills/zones.ts:140` ticks while `nextTickAtMs <= endsAtMs`, while the reference
  expires the unit when `diff >= limit` (`skill.cpp:12218`). Moving the first pulse alone would give Storm Gust 11
  hits and Gravitation 6–10.
- **Fix wanted:**
  - Use the 100 ms first pass for these zones.
  - Make the end exclusive (`<`) for interval zones, keeping the single-burst 100 ms units hitting once.
  - Extend `generic.test.ts:48` to step to the zone end.
  - Re-pin Storm Gust 10, Gravitation 5–9, and the timing of Grand Cross, Gospel and Venom Dust.
- **Related:** `assassin.ts:70` reads `ctx.skill.duration1[ctx.level-1]` directly. Use `skillLevel` (the M9 class
  of bug).

### Follow-up (does not block)

**R4 (medium, evidence). The 8 h drift gate is narrow and partly fitted to its own seeds.**
- **Margin:** the final model gives exp −12.4% / kills −10.4% on seeds 1–100, against a 15% limit and a ~10%
  standard error.
- **Bad earlier evidence:** the earlier "−5.7% at 8 h" came from the model before the Infinity-end fix.
- **Fitted settings:** `runOutBranchShare` 0.2 and `measureFirstRunOuts` 6 were chosen on the same seeds the tests
  assert (`tuning.ts`).
- **No CI:** the case runs only when someone runs `pnpm bench` by hand.
- **Fix wanted:**
  - Re-run 8 h on held-out seeds (101–300) and record the result.
  - Do a sensitivity check of 0.1 / 0.3 and 4 / 8 bags on unused seeds.
  - Say in the test which bench failures may not be put down to "load".

**Low:**
- **L1.** "Any of these" can aim through a branch that does not hold (`skill-rules.ts:131`): an inner `all`
  returns its ally even when its other condition failed. Take an ally only from a branch that holds.
- **L2.** An older stage 4 build reports a v4 save with `all`/`any`/`target*` conditions as `'invalid'`, not
  "update the app" (no version bump, as the owner chose). Accept this knowingly or map it to `newerVersion`.
- **L3.** `mobile .../rule-draft.ts:90-137` drops an item rule's `target` and a skill rule's `selectedSkillId` on
  edit. This predates the branch. Carry both through the draft.
- **L4.** A rule with a Plagiarism-copied skill shows "not learned yet" (`rule-text.ts:143-145`,
  `RulesTab.tsx:149`). Use the larger of the learned and copied levels, as `skill-rules.ts:280` does.
- **L5.** The M6 test (`paladin.test.ts:110`) only unit-tests `hitChance`. Removing `hitAfterCap:20` from
  `paladin.ts:33` keeps the suite green. Add a cast test against high Flee.
- **L6.** Rules and skills editor state is not reset when the character changes (`RulesTab.tsx:28-34`,
  `SkillsTab.tsx:25-26`). Reset on `character.id`, as `JobChangeCard.tsx:32` does.
  - `JobChangeCard.tsx:33` also passes `{account, characters} as GameState`; pass the full state.
- **L7.** Bag-scale redraw mid-bag after a command (`rates.ts:93`, `apply.ts:199`) slightly over-uses items for
  parties changed often. Bags cut short by a plain wipe never enter the bag-length list (`measure.ts:205-217`).
  Document this or keep the scale through `withoutRates`.
- **L8.** No unit tests for these new paths:
  - `drawBagScale`: under two bags, zero sum, u near 1
  - the scale cleared on a trip or a wipe
  - replay with no fight open, including the Infinity end
  - a last-part wipe counted as a run-out
- **L9.** A2.7: `SKILL_UNIT_TIMER_MS=100` (`generic.ts:61`) and `MIN_SKILL_DELAY_MS = 100` are reference constants
  (unit timer, `min_skill_delay_limit`); give them `ref:` comments. The Ankle Snare `?? 1000` fallback in
  `skills/second/*` should use the imported duration or a tuning key.
- **L10.** The skill detail says "Spear Mastery is not available to Knight yet" when the real reason is the
  `skillup_limit` rule (spend the Swordman points first). Say that.
- **L11.** A nested `<button>` warning in `storage.render.test.tsx` (stage 4 screen; predates the branch).
- **L12.** Spirit sphere cost is not capped at level 13 (`skills/pipeline.ts:175`, `spiritSphereCost[level-1]`).
  Clamp it like `skillCost` (`skill.cpp:9757`).
- **L13.** `skills/failure.ts` tracks the running skill per step, not per caster, unlike the reference
  (`status.cpp:9638`). No current path is affected.
- **L14.** `rules/rule-supplies.ts:19` suggests restocking gemstones for a Mistress card or Into the Abyss user.

## Fix list (in order)

1. R2: per-kind field copy in `setSkillRules`, plus a test.
2. R1: an "all" group aims at an ally meeting every ally condition; also L1 for "any". Two-ally tests.
3. R3: 100 ms first pass for Storm Gust, Gravitation, Grand Cross, Gospel and Venom Dust; exclusive zone end;
   re-pin counts and timing; `assassin.ts:70` through `skillLevel`.
4. Re-run typecheck, `pnpm test` and `pnpm bench`. No save bump or checksum re-pin is expected; re-pin only if
   self-test numbers move, and give the reason.
5. Later: R4 held-out drift seeds, then L3–L8 and L10.

## Round 1 re-review — 2026-11-25 (head 5ba9690)

Commits checked:
- R2: 50b65c1
- R1 + L1: 748137e
- R3: 1b4cf26
- L12: 5ff30ce
- L9: 6533dd1
- L5: 5290572
- L4: 0322962
- Task list: 50511c8, 5ba9690

### Verdict: READY

R1–R3 are fixed and tested against the reference. One low gap is left from R1, in the between-fight buff path
(N1 below); it does not block.

### Gates

- `pnpm typecheck`: exit 0.
- `pnpm test` (`RO_REFERENCE_DIR` set): 274 files passed, 1 skipped; **2,879 tests passed, 9 skipped, 0 failed**;
  174.5 s.
  - Exit code 1 comes from one vitest `Timeout calling "onTaskUpdate"` unhandled error under load, the same as in
    round 0. No test failed.
- `pnpm bench` was not re-run, since nothing in `background/` or the benches changed.

### Fixes

| | Verdict | Notes |
|---|---|---|
| R2 | OK | See below |
| R1 + L1 | OK in the fight; one low gap (N1) | See below |
| R3 | OK | See below |
| L12 | OK | `pipeline.ts`: `spiritSphereCost[Math.min(level,13)-1]` (`skill.cpp:9757`) |
| L9 | OK | Spiral Pierce Ankle uses the imported `duration2` with no 1000 ms guess. `MIN_SKILL_DELAY_MS` and `SKILL_UNIT_TIMER_MS` already carry reference comments (`skill.conf:25`, `skill.cpp:55`) |
| L5 | OK | A cast test against Flee 500: a roll of 24 lands and 25 misses, so the +20 after the 5% floor is exercised through the cast. Removing `hitAfterCap` now fails a test |
| L4 | OK | The rule row uses the larger of the learned level and `copiedLevel`, matching what the engine reads; `copiedLevel` is exported from `@ro-idle/game-core` |

**R2 (50b65c1).**
- `copySkillRule` (`rules/skill-rules.ts`) rebuilds the action per kind:
  - skill: `skillId`, `level`, optional `target` and `selectedSkillId`
  - item: `itemId`, optional `target`
  - anything else: the kind alone
- `copyCondition` (`rules/conditions.ts`) keeps the one field each kind owns, taken from the same `STATUS`,
  `PERCENT`, `COUNT`, `SKILL` and `CHOICES` tables `conditionProblem` checks. Groups are copied recursively.
- Tests:
  - stray fields, a cyclic value and action extras are dropped;
  - the state survives a save round trip;
  - an older save whose rules carry stray fields still loads.

**R1 + L1 (748137e).**
- `allyFound` now filters players by `allyMeets` over every ally condition of a plain condition or an "all" group,
  then orders by the first ally condition (lowest HP share for `allyHpBelow`, otherwise party order).
- "Any" takes its ally only from a branch that `holds` for the actor. A holding branch about something else is
  passed over.
- `chooseTurn` gets `null` when no single ally meets everything and skips the rule. `holds` still judges each ally
  condition on its own, so the group can hold while `allyFound` returns null, and that case is handled.
- Three tests cover the all-group, the any-group branch, and passing over a holding non-ally branch.

**R3 (1b4cf26).**
- `firstUnitPassAt` sets the first pulse 100 ms after placement (`skill.cpp:55`, `:6766-6771`), kept 1 ms inside a
  100 ms unit. It now applies to Storm Gust, Gravitation, Grand Cross, Gospel, Venom Dust, Sanctuary, Magnus
  Exorcismus, interval dances and `groundDamageSkill`.
- `tickZonesAt` no longer lands a timed pulse due on the zone end (`skill.cpp:12217-12218`). One-off bursts and
  count-limited zones still may, which keeps Meteor's "deal damage before expiration" case (`skill.cpp:12362-12364`).
- Counts are unchanged: Storm Gust 10 (100 + 450k, nothing at 4,600; `unit-timer.test.ts:68`) and Grand Cross 3
  (100/400/700). Gravitation, Gospel, Sanctuary and Magnus keep their counts on the shifted grid.
- Venom Dust reads its duration through `skillLevel`.
- The Bard/Dancer "joke" units (`tickMs:null`, `hitsLeft:1`) still fire once at their end.
- Sanctuary and Magnus moved from a pulse at placement to placement + 100. That is consistent with the same
  reference rule.

### New finding

**N1 (low). The between-fight buff path still falls back to the default ally when no single ally meets an "all"
rule.**
- **Where:** `party/buffs.ts:87`, `allyFound(...) ?? undefined`. This turns the new `null` ("no ally meets every
  condition") into `undefined`, and `allyFor` then picks the lowest-HP living ally.
- **Scenario:** "All: ally lacks Blessing, ally lacks Increase AGI → Blessing". Ally A lacks only Blessing; ally B
  lacks only Increase AGI. The rule holds, and Blessing goes to whichever ally has the lowest HP share, although
  neither meets the rule.
- **Why low:** the held-status check right after (`buffs.ts:92`) still stops a recast on an ally who already has
  the buff.
- **Fix wanted:** `const found = allyFound(...); if (found === null) return false`, with a two-ally test.

### Deferrals

All are acceptable as follow-ups:

| Item | Assessment |
|---|---|
| R4 | Needs a held-out seed run, not a code change. Run it before the next offline-model change, and before stage 5 is called done. |
| L2 | Owner's choice (no save bump). |
| L3 | Rule edit drops `target` / `selectedSkillId`. This predates the branch, but it is silent data loss on a normal edit, so it should be first in the next mobile UI batch. |
| L6 | Editor state on character switch, and JobChangeCard partial state. Not reachable while the tab is keyed by the screen. |
| L7, L8 | Rates design and its tests. Belong with R4. |
| L10 | UI copy. |
| L11 | Stage 4 screen. |
| L13 | No current code path. |
| L14 | Restock suggestion only. |
