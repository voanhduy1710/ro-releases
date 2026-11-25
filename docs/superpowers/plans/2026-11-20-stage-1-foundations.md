# Stage 1 — Foundations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A workspace where one command turns the rAthena reference into typed game data and another turns the RO
client archives into sprite sheets, both proven by tests.

**Architecture:** A pnpm workspace. `tools/data-import` reads `reference/` and writes JSON into
`packages/game-data/data/`. `tools/asset-extract` reads the GRF archives and writes PNG sheets plus JSON into
`assets-out/`. `packages/game-core` gets only its skeleton (seeded random source) so stage 2 has a place to start.

**Tech Stack:** Node 22, pnpm 11, TypeScript (strict, ESM), vitest, tsx. `yaml` for rAthena YAML, `pngjs` for PNG
output, `iconv-lite` for code page 949 names. No other runtime dependencies without a reason written in the commit.

**Spec:** `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md` (sections 3, 5, 12).

**Execution:** owner's instruction — the main agent plus two Fable subagents. Task 1 is done by the main agent first.
Tasks 2–5 (data) go to subagent A, tasks 6–8 (assets) to subagent B, in parallel. Task 9 is the main agent's.

## Global Constraints

- TypeScript everywhere. Pre-Renewal only: read `db/pre-re/`, `npc/pre-re/` and the shared `db/`, `npc/` files;
  never `db/re/` or `npc/re/`.
- `reference/` and `F:\ro-client` are read-only. Never write into either.
- Generated output is never committed: `packages/game-data/data/`, `assets-out/` are git-ignored. No art in git.
- Game rules never parse rAthena script text: the importer translates it and reports what it could not translate.
- `data.grf` is larger than 2 GB: every GRF offset is unsigned 32-bit. File names inside are code page 949.
- A missing sprite is reported, never fatal.
- Subagents do not run `git add` / `git commit` (two agents share one working tree). The main agent commits.
- Commits carry no Claude / AI attribution.

## Review Focus

1. A reference file that fails to parse (bad YAML, unknown column count): the importer names the file and line and
   exits non-zero; it does not write partial output that looks complete. → Task 2 test.
2. An item / card script with a statement the translator does not know: the item is still imported, the raw script is
   kept, and the statement appears in `import-report.json`. → Task 3 test.
3. A map with spawns but no entry in the map cache (or the reverse): imported with `walkableCells: null`, listed in
   the report. → Task 4 test.
4. A GRF entry stored past the 2 GB mark (`data\prontera.gat`, offset 2,596,646,474 in `data.grf`): extracted
   byte-exact. → Task 6 test.
5. A sprite name with Korean path parts, or one that exists in both archives: found, and `rdata.grf` wins over
   `data.grf`. → Task 6 test.

---

### Task 1: Workspace skeleton (main agent)

**Files:** `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `vitest.workspace.ts`, `.gitignore`,
`packages/game-core/{package.json,tsconfig.json,src/index.ts,src/rng.ts,src/rng.test.ts}`,
`packages/game-data/{package.json,tsconfig.json,src/index.ts}`,
`tools/data-import/{package.json,tsconfig.json}`, `tools/asset-extract/{package.json,tsconfig.json}`.

**Produces:**
- Package names `@ro-idle/game-core`, `@ro-idle/game-data`, `@ro-idle/data-import`, `@ro-idle/asset-extract`.
- Root scripts: `pnpm test` (all), `pnpm typecheck` (all), `pnpm data:import`, `pnpm assets:extract`.
- `createRng(seed: number): Rng` with `next(): number` (0 ≤ x < 1), `int(min: number, max: number): number`
  (inclusive), `chance(perTenThousand: number): boolean`, `state(): number`; same seed → same sequence.
- Environment overrides: `RO_REFERENCE_DIR` (default `<repo>/reference`), `RO_CLIENT_DIR` (default `F:/ro-client`).

- [ ] Write `rng.test.ts`: same seed gives the same 1,000 numbers; `int(1,3)` only yields 1, 2, 3; `chance(10000)`
  always true, `chance(0)` always false; restoring `state()` continues the sequence.
- [ ] Implement, run `pnpm test` and `pnpm typecheck`: both pass.
- [ ] Commit.

### Task 2: Importer core and monsters (subagent A)

**Files:** `tools/data-import/src/{cli.ts,reference.ts,yaml-db.ts,report.ts,mobs.ts}`, tests beside each;
`packages/game-data/src/types/mob.ts`.

**Produces:** `loadYamlDb(relPath)` that follows rAthena's `Footer: Imports` and applies `db/import-tmpl` rules only if
present in the reference; `Report` collecting warnings into `packages/game-data/data/import-report.json`;
`mobs.json`, `mob-skills.json`; `meta.json` with the reference commit hash and import time.

- [ ] Tests (run against the real reference): 1,004 monsters; Anubis is id 1098, level 75, HP 38,000, base exp
  28,000, job exp 22,000, size Large, race Demihuman, element Undead level 2, attack 530–1,697, 8 drops with
  `Anubis_Card` at rate 1 and `Sacred_Masque` at rate 4365; Anubis has 20 skill lines including Heal level 5 when
  own HP is under 20%.
- [ ] Review Focus 1: a broken YAML fixture → error names file and line, exit code non-zero, no data files written.
- [ ] Implement. Mob skill conditions and targets become typed fields, not strings.

### Task 3: Items, cards, equipment and their scripts (subagent A)

**Files:** `tools/data-import/src/{items.ts,item-script.ts,combos.ts,refine.ts}`,
`packages/game-data/src/types/{item.ts,effect.ts}`.

**Produces:** `items.json` (all three Pre-Renewal item files merged), `item-combos.json`, `refine.json`. Each item
keeps `script` (raw text) and gets `effects: Effect[]` for every statement the translator understands.

- [ ] Tests: 6,169 items in total (2,017 + 1,905 + 2,247); 538 cards; Anubis Card goes in the left hand and has one
  effect: 30% less damage from race Angel; an item with an `if` / skill-level condition keeps the condition in its
  effect; coverage figure (items fully translated ÷ items with a script) is printed and written to the report.
- [ ] Review Focus 2 test.
- [ ] Implement the translator for `bonus`, `bonus2`…`bonus5`, `skill`, `autobonus`, `itemheal`, `percentheal`,
  `sc_start` and simple `if` conditions on base level, job, refine and stats. Everything else goes to the report.
  Target: at least 80% of scripted Pre-Renewal items fully translated; report the real figure either way.

### Task 4: World — maps, warps, spawns, shops (subagent A)

**Files:** `tools/data-import/src/{maps.ts,map-cache.ts,npc-script.ts,warps.ts,spawns.ts,shops.ts}`,
`packages/game-data/src/types/world.ts`.

**Produces:** `maps.json` (name, size, `walkableCells`), `warps.json` (from-map → to-map edges), `spawns.json`
(map, monster id, count, respawn delays, boss flag), `shops.json`. Only script files listed (and not commented out)
in the Pre-Renewal `npc/scripts_*.conf` chain are read.

- [ ] Tests: `in_sphinx4` spawns 15 Anubis and `in_sphinx5` spawns 10; `prontera` has walkable cells > 0; a route
  from `prontera` to `in_sphinx4` exists in the warp graph (breadth-first search in the test); every spawn's map and
  monster id exist in `maps.json` / `mobs.json` or are listed in the report.
- [ ] Review Focus 3 test.
- [ ] Implement. Map cache format is described in `reference/doc/map_cache.txt`.

### Task 5: Characters — jobs, stats, exp, skills, tables (subagent A)

**Files:** `tools/data-import/src/{jobs.ts,skills.ts,tables.ts,companions.ts}`,
`packages/game-data/src/types/{job.ts,skill.ts,tables.ts}`, `packages/game-data/src/index.ts` (typed loaders).

**Produces:** `jobs.json` (HP / SP tables, weight, ASPD per weapon, job-level stat bonuses), `exp.json`,
`statpoints.json`, `skills.json`, `skill-trees.json`, `element-table.json`, `size-table.json`, `pets.json`,
`homunculus.json`, `mercenaries.json`. `packages/game-data` exports one typed loader per file.

- [ ] Tests: Swordman, Knight, Lord Knight, Crusader, Paladin, Monk and Champion all present with skill trees; base
  level cap 99; element table is 4 levels × 10 × 10 and Fire attacking Undead level 2 matches the reference file;
  `skills.json` has 1,228 entries; Bash is `SM_BASH`, max level 10; exp needed for base level 98 → 99 as a normal job
  matches the reference file.
- [ ] Implement. `pnpm data:import` runs everything and prints a one-screen summary with counts and warnings.

### Task 6: GRF reader (subagent B)

**Files:** `tools/asset-extract/src/grf/{grf-archive.ts,grf-set.ts}`, tests beside.

**Produces:** `GrfArchive.open(path)` with `list(): string[]`, `has(name)`, `read(name): Buffer`; `GrfSet` over
several archives in priority order (`rdata.grf` over `data.grf`), names matched case-insensitively with `/` and `\`
treated alike. Reads the file table once; never loads a whole archive into memory.

- [ ] Tests (real archives; skipped with a clear message when `RO_CLIENT_DIR` is missing): `data.grf` lists 97,395
  files; Review Focus 4 (`data\prontera.gat` is 2,446,094 bytes) and 5.
- [ ] Implement. Header and table layout: `tools/asset-extract/README.md` records what was verified on 2026-11-20
  (version 0x200, 46-byte header, zlib table, entry flag 1 = plain file).

### Task 7: SPR and ACT decoders, sheet packer (subagent B)

**Files:** `tools/asset-extract/src/sprite/{spr.ts,act.ts,pack.ts,types.ts}`, tests beside.

**Produces:** `decodeSpr(buf): SprFrames` (indexed frames with palette and true-colour frames, as RGBA; palette index
0 transparent); `decodeAct(buf): ActData` (actions → frames → layers with sprite index, offset, mirror, scale,
rotation, colour; per-action delay; anchor points; sound events); `packSheet(frames): { png: Buffer; rects: Rect[] }`.

- [ ] Tests: Anubis `.spr` decodes with frame count > 0 and every frame's pixel count = width × height; Anubis `.act`
  has the standard monster action groups (idle, walk, attack, hurt, die × 8 directions) with delays > 0; packing then
  cutting a frame back out returns identical pixels; all SPR / ACT versions found among the Pre-Renewal monster
  sprites decode (the test sweeps them and lists failures).
- [ ] Implement.

### Task 8: Extraction commands and viewer (subagent B)

**Files:** `tools/asset-extract/src/{cli.ts,names.ts,monsters.ts,items.ts,players.ts,manifest.ts}`,
`tools/asset-extract/viewer/index.html`.

**Produces:** `pnpm assets:extract monsters|items|players|all` writing to `assets-out/`:
`monsters/<aegisName>.png` + `.json`, `items/<id>.png`, `players/<job>_<gender>.png` + `.json` and head sprites, plus
`manifest.json` and `gap-report.json`. `names.ts` resolves ids to sprite files using the client's own tables where
readable and the reference's internal names otherwise. Monster and item lists come from
`packages/game-data/data/mobs.json` / `items.json` when present, or `--names a,b,c`.

- [ ] Tests: extracting `--names ANUBIS,PORING` writes both sheets, and the JSON refers only to rectangles inside the
  PNG; an unknown name ends up in `gap-report.json` with exit code 0.
- [ ] Implement. `viewer/index.html` plays any extracted sprite's actions in a browser, for checking by eye.
- [ ] Run for all Pre-Renewal monsters; write coverage (found ÷ wanted) into the report.

### Task 9: Integration (main agent)

- [ ] `pnpm install && pnpm typecheck && pnpm test && pnpm data:import && pnpm assets:extract all` from a clean
  state; all pass.
- [ ] Review both subagents' work against this plan and the Review Focus list; fix or send back.
- [ ] Look at Anubis and Poring in the viewer; confirm they animate correctly.
- [ ] Commit per task area; update `Task list.md`.
