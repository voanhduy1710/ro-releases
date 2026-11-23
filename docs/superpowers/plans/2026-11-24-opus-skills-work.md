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
