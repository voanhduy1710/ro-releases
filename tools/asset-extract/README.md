# asset-extract

Turns the RO client's archives into PNG sprite sheets and JSON for the game. Reads `RO_CLIENT_DIR`
(default `F:/ro-client`), writes `assets-out/` (git-ignored). Nothing here may ever be committed as art.

## Commands

```
pnpm assets:extract all                         monsters, items, players, ui and palettes
pnpm assets:extract minimaps                    minimaps/<map>.png from the Korean user-interface map folder; missing/corrupt art is reported and the app draws a map box
pnpm assets:extract monsters [--names A,B]      monsters/<AegisName>.png + .json
pnpm assets:extract items [--names 501,Name]    items/<id>.png (24×24 inventory icon)
pnpm assets:extract players                     players/<Job>_<m|f>.png + .json, players/head_<style>_<m|f>.png + .json
pnpm assets:extract palettes                    palettes/<body|head>_<sheet-name>_<color>.pal, with exact source provenance in manifest.json
pnpm assets:extract ui                          ui/<name>.png window art (frames, title bars, buttons, tabs, scroll bars, gauges, equipment / status / skill / inventory pieces); see ui/ section of manifest.json for sizes and how pieces tile
pnpm assets:extract tables                      tables/skill-descriptions.json: the client's English skill descriptions (plain Lua skilldescript in Trinity.grf; kRO's compiled Korean one is passed over), by AegisName, for the skills in a job tree
pnpm assets:extract music [--kbps 32]          music/<track>.ogg: the client's BGM mp3s (RO_BGM_DIR, default <RO_CLIENT_DIR>/BGM) of the maps the game has (data\mp3NameTable.txt; login track bgm\01.mp3 as named in the client exe), re-encoded to Opus in Ogg with ffmpeg (FFMPEG_PATH or the PATH). Without ffmpeg or the folder: warnings, no music, exit 0
   --out <folder>      write somewhere else
   --directions all    keep all eight facings (default: only the ones the fight screen draws)
   --fallback none     disable optional Trinity.grf fallback; default searches it after rdata.grf and data.grf
   --palette-archives none   omit optional pal.grf and hair-dyes.grf; default reads them only for palettes, after standard archives and before Trinity
```

Without `--names`, the monster and item lists come from `packages/game-data/data/mobs.json` and `items.json`
(`pnpm data:import`), or, when those do not exist yet, straight from the reference's Pre-Renewal YAML files.

Every run also updates `manifest.json` (what exists and where, per monster name / item id / job) and
`gap-report.json` (wanted, found, coverage, each missing thing with the reason, format versions met). Each command
rewrites only its own section. Missing art never fails the run.

To check sprites by eye, open `viewer/index.html` in a browser and pick the `.json` and `.png` files.
For hair/clothes dyes also pick the matching player's `*.indices.png` and `.pal` files. For example,
`Novice_m.{json,png,indices.png}`, `head_1_m.{json,png,indices.png}`, `body_Novice_m_12.pal` and
`head_head_1_m_2.pal` enable the two dye selectors after choosing that head. Only compatible loaded palettes
are offered. The default SPR colors remain available, and files never leave the browser.

## Sheet format (`format: 1`)

One PNG per sprite plus a JSON beside it (TypeScript types: `SheetJson` in `src/sprite/sheet.ts`).

- `sprites`: rectangles in the PNG, `[x, y, width, height]`. Frames are stored whole, never trimmed, with one
  transparent pixel around each.
- `actions`: `{ group, directions, delayMs, frames }`. One entry per distinct animation; facings that play the same
  frames are listed together in `directions`. Facing 0 looks toward the viewer (south), then clockwise seen from
  above: 1 south-west, 2 west, 3 north-west, 4 north (back view), 5 north-east, 6 east, 7 south-east.
- Groups — monsters: `idle`, `walk`, `attack`, `hurt`, `die`, then `extra1…` (pets and some bosses have more).
  Players and heads: `idle`, `walk`, `sit`, `pickup`, `ready`, `attack1`, `hurt`, `freeze1`, `die`, `freeze2`,
  `attack2`, `attack3`, `cast`.
- A frame is `{ layers, sound?, anchors? }`. Draw the layers in order.
- A layer is `[sprite, x, y, mirror, scaleX, scaleY, rotation, tint]`; values left off the end are `0, 1, 1, 0,
  "ffffffff"`. Put the centre of the image at `(x, y)` from the sprite's origin (its feet), flip around that centre
  when `mirror` is 1, rotate clockwise by `rotation` degrees, multiply colour and alpha by `tint` (`rrggbbaa`).
  Many monsters use extra layers with scale and alpha for glows and after-images, so the renderer needs all of it.
- `sound` indexes `sounds`. The name `atk` is not a sound: it marks the frame on which the hit lands.
- `anchors` join sprites: draw a head at `body anchor − head anchor`, using the same group, facing and frame
  number. Bodies and heads are separate sheets; the viewer's "Head" box shows the join.
- `delayMs` is the file's own speed. The client replaces it for attacks (by attack speed) and walking.
- In `idle` and `sit`, player bodies and heads have three frames that are head turns, not
  an animation: show frame 0.

Default facings: monsters 0 and 7 (monster files hold only a front and a back view plus mirrors: facing 0 = 1,
6 = 7), players and heads 0, 3, 4, 5. Images used only by other facings are left out of the PNG.

Pixels initially use the palette stored in each sprite file. Player/head sheets additionally include
`indexed: { image, palette }` metadata and an `*.indices.png` mask with the same atlas rectangles: red is the
original palette slot and alpha 255 marks indexed pixels; alpha zero marks true-color pixels and padding.
The offline viewer replaces colors by slot, retaining index-zero transparency and true-color pixels.
`indexed.palette` names a raw 1,024-byte `palettes/base-<sha256>.pal` file relative to the extraction root.
Sheets with identical base palettes share that file instead of embedding repeated arrays in their JSON.
Regenerate older sheets to obtain these references; the viewer also accepts older indexed metadata.
The viewer caches unchanged dyes and composites indexed replacements over the original bitmap, keeping
true-color pixels out of the canvas readback/unpremultiply path. Shared base files can be selected alongside
sprite files; defaults already appear in the original PNG.
Native game appearance commands and palette loading are a separate integration task.

## What was verified about the archives on 2026-11-20

| Archive | Size | Files | Notes |
|---|---|---|---|
| `data.grf` | 2,615,452,833 bytes | 97,395 | kRO base, January 2020 |
| `rdata.grf` | 1,192,609,840 bytes | 50,734 | newer additions; wins over `data.grf` |
| `Trinity.grf` | 3,960,982,509 bytes | 45,751 | optional, lowest-priority missing-file fallback |
| `pal.grf`, `hair-dyes.grf` | ~80 MB | ~175,000 | palettes |

- Header is 46 bytes: 15-byte signature `Master of Magic`, 15-byte key, then four little-endian uint32: file table
  offset, seed, file count, version. Real file count = count − seed − 7. Version is `0x200` in all of them.
- The file table sits at `46 + offset`: uint32 compressed size, uint32 real size, then zlib data.
- Each table entry: zero-terminated name (code page 949), uint32 compressed size, uint32 aligned compressed size,
  uint32 real size, 1 flag byte, uint32 data offset (relative to byte 46). Flag 1 = plain file, zlib-compressed.
  All entries in `data.grf` and `rdata.grf` have flag 1 (no encryption).
- Offsets must be read unsigned: `data\prontera.gat` (2,446,094 bytes) sits at offset 2,596,646,474.
- Folder names are Korean: monsters `data\sprite\몬스터\`, player bodies `data\sprite\인간족\몸통\<남|여>\` and heads
  `data\sprite\인간족\머리통\<남|여>\` (남 = male, 여 = female), items `data\sprite\아이템\`, headgear
  `data\sprite\악세사리\`, shields `data\sprite\방패\`, UI art `data\texture\유저인터페이스\`, item icons
  `data\texture\유저인터페이스\item\*.bmp` (magenta = transparent).
- `data\sprite\몬스터\anubis.spr` is 469,445 bytes and starts with `SP 01 02` (version 2.1); `anubis.act` is
  56,508 bytes and starts with `AC 05 02` (version 2.5).
- Every monster, body and head sprite is SPR 2.1 (packed runs of index 0; palette in the last 1,024 bytes). ACT
  versions met: 2.1, 2.3, 2.4, 2.5 across the whole monster folder; 2.3–2.5 among Pre-Renewal monsters.
- Id → file name tables are compiled Lua 5.1 in `data\luafiles514\lua files\datainfo\`: `npcidentity.lub`
  (`jobtbl`: `JT_PORING = 1002`), `jobname.lub` (`JobNameTable[id] = sprite name`), `iteminfo.lub`
  (`tbl[id].identifiedResourceName` = icon name). `src/lua/lub.ts` runs their table constructors; no decompiler is
  needed. `data\idnum2itemresnametable.txt` is the older item table and is used for ids `iteminfo` lacks.
- Guardians, the Emperium and treasure chests are 3D models (`.gr2`) in the client, not sprites.
- Trinity's `.gr2.spr` guardian files are Poring proxies, so a `.gr2` client table entry remains a model gap
  even when those dummy files exist. They must not inflate usable sprite coverage.
- Some item icons the kRO archives lack are present in `Trinity.grf` (for example Assassin Mask, id 5054).
