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
- With optional lowest-priority Trinity: monsters 946/1,004 (58 gaps); items 5,868/6,169 (301 gaps).
  Seven recovered monster entries alias two guardian sprite pairs. Player discovery grows to 269/291:
  additional custom head styles expose 22 holes in numbering; no standard sprite is displaced.
- Added `--fallback none` for repeatable baseline comparisons, and archive provenance to item/monster manifests.
  Optional absent archives are ignored, required archives remain required, already-opened handles close on failure.
- Tests prove standard precedence and reading an actual Trinity-only recovered guardian SPR. One unrelated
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
