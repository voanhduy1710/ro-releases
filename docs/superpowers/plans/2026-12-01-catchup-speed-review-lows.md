# Catch-up speed investigation and remaining review lows — 2026-12-01

Branch: `cntt-atino/fix-catchup-speed-regression`, starting main `49c0532` (v0.2.1). Local commits only; no push or merge.

## Part 1: not reproduced; no speed change

The coordinator confirmed that the earlier 1633/1694 ms and ~3.2 s failures were measured while builds or other workers loaded the PC. The owner-approved budget remains 1200 ms. No rate, rule, tuning, measurement cap, benchmark budget or checksum pin was changed.

Setup: `pnpm install`; existing generated data and art linked from `C:/rAthena`. Node 22.23.2, pnpm 11.19.0, Vitest 3.2.7. Measurements below used this same checkout and generated data, with one warm-up followed by three runs. No other task worker was started.

| Revision | Timed 8 h runs (ms) | Median (ms) | Standalone runs / median (ms) |
|---|---|---|---|
| `50fcd54`, last passing budget commit | 1103, 1046, 954 | 1046 | 955, 879, 888 / 888 |
| `f97b1cf`, first bisect point (online-save merge) | 1113, 1034, 1302 | 1113 | 1005, 1005, 1021 / 1005 |
| `fb76b8a`, second bisect point (database prefix) | 1026, 1090, 1034 | 1034 | 1005, 961, 964 / 964 |
| `49c0532`, main isolated case | 1207, 1168, 1105 | 1168 | 954, 916, 907 / 916 |
| `49c0532`, full `pnpm bench` | 1297, 1135, 1090 | **1135** | — |

The full main run passed: **11 files, 161 passed / 4 skipped, exit 0**, 161.40 s. The 8 h median has only **65 ms (5.4%) headroom**, and one of its three runs exceeded the budget at **1297 ms**. The budget is sensitive to machine load; this does not prove comfortable performance on a busy PC.

Started `git bisect start 49c0532 50fcd54`; both intermediate points passed. Main itself passed isolated and in the full suite, so there is no valid reproducible bad endpoint. Reset the bisect rather than label a passing commit bad. **No culprit commit or new code regression was established.** The coordinator explicitly requested no speculative speed-up work.

All four revisions' standalone catch-up states were byte-identical JSON: **66,197 bytes**, SHA-256 `c1f41afdb8e2ebdf5c58d20b682cb43aa8cf806dc5fef8ebf1292179963ac9b2`, **15 measurements**. The benchmark fixture and catch-up outcomes did not change across the investigated revisions.

### CPU profile

Command: `node --cpu-prof --cpu-prof-dir=C:/rAthena/assets-out --cpu-prof-name=codex-catchup-before.cpuprofile --import tsx tools/sim/scripts/codex-catchup.mts` (temporary harness: load data, construct the existing `catchupBenchState`, warm once, run `benchCatchup` three times, hash `JSON.stringify(state)`). Profiled runs: 1002, 944, 953 ms; median 953 ms.

Of 4116 ms sampled beneath the four `benchCatchup` calls:

| Function | Inclusive sampled time | Share |
|---|---|---|
| `measureAt` (`background/measure.ts`) | 3891 ms | 94.5% |
| `doNext` (`engine/party-step.ts`) | 3288 ms | 79.9% |
| `takeNextAction` (`fight/step.ts`) | 2658 ms | 64.6% |
| `replayRunOut` (`background/measure.ts`) | 2022 ms | 49.1% |
| `normalAttack` (`fight/step.ts`) | 1499 ms | 36.4% |
| `structuredClone` (self time) | 188 ms | 4.6% |

Inclusive rows overlap. Real fight simulation and run-out replays dominate; this is a cost breakdown, not evidence that a particular new commit caused the reported slowdown. Art/data loading and fixture construction were excluded from the profile summary by restricting samples to `benchCatchup` ancestors.

Raw evidence: `C:/rAthena/assets-out/codex-catchup-main-bench.txt`, `codex-catchup-before.cpuprofile`, `catchup-before.json`. The temporary harness is preserved as `assets-out/codex-catchup-harness.mts` (copy back into `tools/sim/scripts/` to reproduce its relative imports); temporary scripts were removed from the checkout after use.

## Part 2: current-code check of each requested low

| Low | Status | Existing fix / current evidence |
|---|---|---|
| L3 rule target / selectedSkillId | Already fixed | `e4867a1`; `rule-draft.ts` retains the item target and the chosen skill, restoring them only while their original item/skill remains selected. `rules.test.ts` covers both round trips. |
| L6 editor reset / JobChangeCard | Already fixed | `8a39994`; `RulesTab` and `SkillsTab` reset on character ID changes; `CharacterScreen` also keys the body by ID. `JobChangeCard` passes typed `JobChangeView` with account and characters; no partial-state cast. |
| L10 skillup_limit copy | Already fixed | `c122148`; `skill-points.ts` says which earlier job needs points and how many; existing test checks the refusal. |
| L11 nested button | Already fixed | `6b1e1c5`; `ListRow.rightIsAction` makes the row and right control siblings; affected screens use it. |
| L13 running skill per caster | Fixed: `50a8550` | The reference asks `battle_getcurrentskill(src)` (`C:/rAthena/reference/src/map/status.cpp:9638`). Running context is now per caster within a `FightStep`, including same-caster nesting and cleanup after throws. Every player, monster, passive, triggered and zone handler passes its caster. Encounter-wide failure disable/warning behavior is preserved. |
| L14 gemstone suggestion | Already fixed | `15b918f`, test `ade8933`; `ruleSupplies` reads worn gear through `collectBonuses` using the passed state and shared `gemstoneNeed`; the stock UI passes state. Into the Abyss is a transient fight status and cannot be assumed outside a fight. |
| L7 bag redraw / wipe-cut bags | Already fixed | `f6eed35`, watched-refill fix `c01ff08`; bag scale retained across invalidation and cleared on refill/trip/wipe; censored bags retained as `cutBagMs` for the existing Kaplan–Meier draw. Existing held-out drift evidence is in the 2026-11-25 Task list entry. No rates-model edit or extra R4 drift run made here. |
| L2 / R4 | Left as requested | Owner choice / follow-up run; no changes. |

L13 regression proof: a monster's magic skill remains current while a different caster runs a nested physical handler; an immune target must reject the magic-source status. Before the fix, this test failed (`expected false`, `received true`). Also checked that another caster's magic context cannot block a source with no current skill, same-caster nested restoration, and cleanup after a nested failure. Focused tests: **14 passed**.

The caster map belongs only to the current action, never the saved state. Save remains v4; no new saved fields, migrations or changed pins.

## Final validation

- `pnpm typecheck`: exit 0. Initial run needed the ignored generated asset index; app asset setup produced it before the successful retry.
- `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4`: **304 files passed / 4 skipped; 3273 tests passed / 40 skipped; exit 0**, 349.19 s. Includes save/migration, self-test, save-proof, determinism and purity checks. No assertion failure or RPC timeout.
- After L13, the 8 h catch-up state is **byte-identical** to main: 66,197 bytes, the same SHA-256 above; direct exact text comparison also returned true. Post-L13 standalone runs 910/838/850 ms, median 850 ms. This is validation of the low fix, not a speed-up claim.
- Web check via `pnpm mobile:web -- --port 8107`, at **430 × 900**, with an isolated test fixture (Knight + Sage, no online account). Viewed character skill/rule screens, edited and saved the Sage's Hindsight rule, switched characters, checked Spear Mastery refusal text, viewed storage/auto-sell, and found **zero nested buttons**. Console: no errors; three existing require-cycle warnings and the expected server rates message. Orca browser tab creation timed out twice; the check used connected Chrome. Screenshots visually inspected: `C:/rAthena/assets-out/codex-lows-rules.png`, `codex-lows-rule-editor.png`, `codex-lows-skill-limit.png`. Browser test tab closed; server process stopped; port 8107 no longer listens. No UI code changed.
- Final serial `pnpm bench`: **11 files passed; 161 tests passed / 4 skipped; exit 0**, 150.49 s, with tests/typecheck/web server stopped. The 8 h runs were **1000/1016/1016 ms, median 1016 ms**, against the unchanged 1200 ms budget; 15 measurements. Main's earlier full-run median was 1135 ms; no speed change was made, so this variation is not attributed to an optimization. The standard 100-seed 8 h drift case also passed (blow exp 37,408 / kills 961; rates exp 33,508 / kills 878), with unchanged limits.
- Commits: `5217502` task record; **`50a8550` L13 fix**; final evidence and Task list in the accompanying documentation commit. No push or merge.

## Execution log limitation

Shared plan: `C:/rAthena/.tasks/ro-idle-catchup-speed.md`, updated in the main checkout as instructed. The installed task-plan skill defines no `task-sync.mjs`, and the configured `AGENT_OPS_REPORT` executable does not exist (`CommandNotFoundException`); no successful Workboard refresh or execution publication is claimed.
