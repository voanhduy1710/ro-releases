# Background music per map: results (2026-12-03)

Owner decision 2026-12-02: "Yes, add music". Branch `cntt-atino/ro-music` from main 9ab28f4. Not merged or pushed.

## Source and map table

- Music: the owner's client folder `F:/TrinityRO/BGM`, 184 mp3 files, 349,631,554 bytes. The music stays outside git. The
  extractor reads `RO_BGM_DIR` (default `<RO_CLIENT_DIR>/BGM`). It writes to the git-ignored `assets-out/music/`.
- Map to track: `data\mp3NameTable.txt` in `F:/TrinityRO/rdata.grf`. This copy wins over data.grf (30,678 bytes, one line
  different) and Trinity.grf (30,438 bytes). The format is one line per map, for example `prontera.rsw#bgm\\08.mp3#`.
  Lines that start with `//` are comments, such as the Christmas event block. The table has 1,016 maps.
- Line numbers below are `rdata.grf:data\mp3NameTable.txt:<line>`, counted from 1:
  - towns: `prt_church` :5, `izlude` :6, `prontera` :8, `geffen` :10, `morocc` :1045, `payon` :1048;
  - training grounds: `new_1-1` :939, `new_1-2` :944, `new_1-3` :949, `new_1-4` :954;
  - fields and dungeons: `prt_fild08` :890, `moc_fild01` :908, `pay_dun00` :988.
- Login track: the client exe names it itself. `bgm\01.mp3` is the only track string in Ragexe.exe, RagexeRE.exe and
  Trinity2.0.exe.

## Extract (`pnpm assets:extract music`)

- Which maps count: every map with spawns, every town (the `town` flag plus morocc and moscovia) and the training grounds
  `new_1-1` to `new_1-4`. That is 351 maps. 350 of them have a table line. The one without a line is `job_sword1`
  (Swordman Test Room), which keeps the track already playing.
- Tracks kept: **109 of 184** (the login track included). Their size is 193.5 MB as mp3.
- The tracks are re-encoded with ffmpeg 9.1 (`FFMPEG_PATH` or the PATH) to Opus in Ogg, stereo, constrained VBR.
  - At 40 kbps they come to 82.5 MB.
  - **At 32 kbps (the default) they come to 66.4 MB.**
  - `--kbps <n>` changes the bit rate.
- Plain VBR at the same rate came out about 25% larger, so constrained VBR is used.
- An unchanged track is not encoded again.
- Without ffmpeg, the folder or the table, the run gives warnings and no music, and the exit code is still 0.
- Sample tracks: `new_1-*` 30, `prt_fild08` 12, `moc_fild01` 24, `izlude` 26, `prontera` 08, `pay_dun00` 20, `payon` 14,
  `geffen` 13, `morocc` 11.

## App

- `copy-game-assets.mjs` copies `music/*.ogg` and writes `music: { login, maps, tracks }` into the generated index.
  - A map is listed only when its track file was copied.
  - `ROIDLE_NO_MUSIC=1` leaves all music out of a build.
  - Metro gets `ogg` added to `assetExts`.
- `src/audio/`:
  - `music-director.ts` plays one looping track. On a track change it crossfades over 1.2 s. At most two voices exist at
    once, and the old one is released when the fade ends. Volume 0 or app in the background means paused. A voice that
    is missing or throws means silence.
  - `use-music.ts`, run from the root layout:
    - On the title and creation screens it plays the login track.
    - Otherwise it plays the watched party's location track, then its target map's, then its town's. If none of them
      has a track, the current track keeps playing.
    - It follows `AppState` to pause and resume.
  - `music-voice.ts` (phone): uses expo-audio ~58.0.12 (the version Expo SDK 58 pins), with mixWithOthers and no
    background play.
  - `music-voice.web.ts` (web and exe): an `<audio>` element fed from a blob, so the exe's app:// protocol needs no
    range requests. When the browser blocks play before the first tap, the voice waits quietly and the first
    pointerdown, keydown or touchend starts it. Dev builds also expose `__roIdleMusic()` for checks.
  - `audio-settings.ts` and `audio-preferences.ts`: device storage key `audio-preferences`, holding
    `{ sound, music, musicVolume }`. The default is `{ true, true, 0.5 }`. This is not part of the save or online sync.
- More → Settings → Sound window has two switches, Sound and Music, and a Music volume slider (`ui/Slider.tsx`, drawn with
  views, adjustable for screen readers).
- game-core is untouched, save v4 is untouched and no pins changed.

## Checks

- `pnpm typecheck`: all 7 projects pass.
- `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4`: **312 files / 3,331 passed / 40 skipped, exit 0**
  (`C:/rAthena/assets-out/music-tests-final.txt`).
- New tests:
  - `tools/asset-extract/src/music.test.ts` (4);
  - `apps/mobile/src/audio/music-director.test.ts` (9);
  - `audio-settings.test.ts` (5);
  - `music-voice.web.test.ts` (2).
- `pnpm mobile:export:web` and `check:web-export` pass. dist has 109 `.ogg` files, 66.4 MB.
- Web check: screenshots `C:/rAthena/assets-out/music-1..7-*.png`, with notes in `music-web-check-notes.txt`. The server
  was stopped.

## Size impact (estimated, not built)

A local APK or exe build was not run. `C:\rob` holds another worker's live release workspace, with a `serve-web` process
running, so the machine was not idle.

Opus is already compressed, so the APK and the installer grow by about the size of the music folder:

| Build | v0.2.2 | Estimate with music |
|---|---|---|
| APK | 115.1 MB | about **181 MB** (+66.4 MB) |
| Windows installer | 236.4 MB | about **303 MB** (+66.4 MB) |

The installed exe also grows by about 66 MB.

## Release scripts

No change in `tools/release/*`. `build-android.mjs` already runs `assets:copy`, and `build-desktop.mjs` runs
`export:web`, which runs `assets:copy`. So music is in every build once `assets-out/music` exists, which it now does in
`C:/rAthena/assets-out`.

## Needs the owner's OK

1. The client's music goes into the public APK and exe. This is the same question as O1 (client art in public builds).
2. The size: about +66 MB at 32 kbps. Other choices are 40 kbps (+83 MB), 24 kbps (about 50 MB), or a build with
   `ROIDLE_NO_MUSIC=1`.
3. The builder's defaults:
   - music on at 50% volume;
   - a 1.2 s crossfade;
   - pause on minimise in the exe (the game itself keeps playing);
   - the login track on the creation screen only;
   - a map without a track keeps the last track playing.
4. A bug found on the web that this branch did not cause and did not fix: on Party → Map → a map → Go here during a fight,
   the "Lose the fight?" confirm opens *behind* the map detail popup. Its Send button cannot be clicked until the
   popup is closed.
