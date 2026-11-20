# asset-extract

Turns the RO client's archives into PNG sprite sheets and JSON for the game. Reads `RO_CLIENT_DIR`
(default `F:/TrinityRO`), writes `assets-out/` (git-ignored). Nothing here may ever be committed as art.

## What was verified about the archives on 2026-11-20

| Archive | Size | Files | Notes |
|---|---|---|---|
| `data.grf` | 2,615,452,833 bytes | 97,395 | kRO base, January 2020 |
| `rdata.grf` | 1,192,609,840 bytes | 50,734 | newer additions; wins over `data.grf` |
| `Trinity.grf` | 1,199,452,912 bytes | 45,751 | private server extras; not used |
| `pal.grf`, `hair-dyes.grf` | ~80 MB | ~175,000 | palettes |

- Header is 46 bytes: 15-byte signature `Master of Magic`, 15-byte key, then four little-endian uint32: file table
  offset, seed, file count, version. Real file count = count − seed − 7. Version is `0x200` in all of them.
- The file table sits at `46 + offset`: uint32 compressed size, uint32 real size, then zlib data.
- Each table entry: zero-terminated name (code page 949), uint32 compressed size, uint32 aligned compressed size,
  uint32 real size, 1 flag byte, uint32 data offset (relative to byte 46). Flag 1 = plain file, zlib-compressed.
  All entries in `data.grf` and `rdata.grf` have flag 1 (no encryption).
- Offsets must be read unsigned: `data\prontera.gat` (2,446,094 bytes) sits at offset 2,596,646,474.
- Folder names are Korean: monsters `data\sprite\몬스터\`, player bodies and heads `data\sprite\인간족\`, items
  `data\sprite\아이템\`, headgear `data\sprite\악세사리\`, shields `data\sprite\방패\`, UI art
  `data\texture\유저인터페이스\`.
- `data\sprite\몬스터\anubis.spr` is 10,764 bytes and starts with `SP 01 02`; `anubis.act` is 56,508 bytes and
  starts with `AC 05 02`.
