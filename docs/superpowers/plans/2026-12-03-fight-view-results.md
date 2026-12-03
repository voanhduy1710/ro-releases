# Fight view results — 2026-12-03

Implemented on `cntt-atino/livelier-fight-view`, from main `9d84c6e`. Local commits only; Claude review remains.

## Changes and commits

| Part | Commit | Result |
| --- | --- | --- |
| Moving and hitting | `c74cc9e` | Melee approach, swing and return; continuous retargeting from the interrupted position; shorter walks for busy attackers and timing bounded by the equipped attack interval. Ranged weapons and skills act in place. Monsters enter from the right. |
| Overhead bars | `31bc754` | Small HP/SP bars above every party member, including missing-art placeholders. HP changes green/yellow/red; SP is blue. Existing monster HP remains visible. Resources come from scene events with character-state fallback and existing derived maxima. |
| Travel and minimap | `6aa0c08` | Ground scroll, walking party, arrival ground, client minimap and a party marker; tap hides/shows the map. Added the Korean minimap extractor and bundling with a drawn fallback. |
| Hit effects | `a3bd498` | Short target flash, seven-pixel heavy/critical knockback, and drawn cast rings. Reduce animations removes movement, scrolling and effects and freezes current poses. |
| Follow-up | `544f4b8`, `3984ee7` | Extractor documentation, minimap image sizing/tap handling, shared sprite clock, background pause, mirrored ground edges, old-sheet facing fallback, and native-size crowds even against two monster rows. |
| Damage numbers | `12879de` | Counterattack numbers start above the melee member's actual position when hit; regression test covers an empty home slot. |
| Frame loops | `d441ab5` | Index loops avoid new iterator allocations in the canvas hot loops. |
| Event-only rebuilds | `98c089d` | Clock-only encounter updates retain the same sprite plans and bars; character changes still refresh displayed resources. Regression test verifies retained array identity. |
| Extractor boundary | `1076843` | Only plain map basenames are written; nested paths and traversal names are excluded. |

The scene still follows the event feed. No engine scheduling, combat outcomes, catch-up, save fields, checksum pins, dependency pins or release tools changed. The ground and sprite animations use the same `performance.now()` display clock, independent of game speed. Ground scrolling stops on background/inactive AppState; the existing game-loop pause and hidden ticker are unchanged. Draw-frame additions use scalar math and paints/rectangles prepared on scene changes, with no new per-frame arrays or objects in the drawing loops.

Approaches are at most 160 ms, normal return steps at most 180 ms, and visual swings at most 600 ms; fast attack intervals shorten those phases. Hits still update the displayed HP immediately from their event. Effects use a 110 ms flash and a 240 ms knockback pulse; critical hits or hits of at least 20% maximum HP trigger knockback. These are display choices, not new combat rules.

## Client art

- `assets-out` is a git-ignored junction to `C:/rAthena/assets-out`. No client images or generated bundles were committed.
- Client archives were read from `F:/TrinityRO`; the environment's `F:/ro-client` default does not exist here.
- Player sheets were re-extracted with directions 2/6 for left/right movement: 269/291 entries, 22 reported gaps. Older extracted sheets still use their available diagonal/front walk actions rather than disappearing.
- New command: `RO_CLIENT_DIR=F:/TrinityRO pnpm assets:extract minimaps`. Source: `data\texture\유저인터페이스\map\*.bmp`, through the existing Korean-aware GRF reader. Extracted 749/751 maps. `xmas_caspen` and `lunar` failed archive decompression; missing/failed images use the drawn map box.
- The marker identifies the party on its current map. The game has map-level locations, so it does not invent tile coordinates.
- Existing client bodies, heads, monsters, dyes and ground JPEGs are used. Flash and cast rings are drawn; no extracted effect-art section was available. Travel mirrors the middle of three ground tiles to join the edges without an abrupt seam.

## Checks

- `pnpm install` completed using cached packages. Generated game data was missing in the fresh checkout; it was regenerated from `C:/rAthena/reference` before the successful checks. Nothing was read from or written to the owner's exe save.
- Full reference suite: `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test --maxWorkers=2`: **326 files passed, 4 skipped; 3,400 tests passed, 40 skipped**, 698.34 seconds. pnpm 11 forwards the worker flag correctly without the extra literal `--`; the observed Vitest invocation was `vitest run --maxWorkers=2`.
- Scene/model/layout/bars/travel/minimap/extractor checks: **67 passed**. Later focused checks passed: **6** for damage numbers/background, **4** scene-render checks including clock-only reuse, and **2** extractor checks including output-path containment.
- Final typecheck: all seven workspace projects passed, exit **0**.
- Pins remain self-test `960 / 2444163362` and save proof `36864 / 1260513644`; their sources are unchanged and the full-suite pin checks passed.
- Tests ran at BelowNormal priority and with at most two workers per invocation. No development server other than port 8143 was started; it has been stopped and the port has no listener. The dedicated headless browser is closed.

## Browser evidence

Final checks used exact 360 px and 450 px CSS viewports. A real melee/archer/caster fight was exercised; short actions were then captured with a repeatable event-feed fixture and simulation steps paused. The fixture affected only the disposable browser session. Music/sound were disabled in that session, and dedicated Chrome was launched with `--mute-audio`; players' default audio settings are unchanged.

Final artifacts in `C:/rAthena/assets-out/`:

- `fightview-fight-360.png`, `fightview-fight-450.png`
- `fightview-minimap-off-360.png` — actual mouse press/release toggled `aria-expanded` false, then true
- `fightview-reduced-360.png`, `fightview-reduced-450.png`
- `fightview-travel-360.png`, `fightview-travel-next-360.png`, `fightview-arrival-360.png`
- `fightview-frame-strip.png`, `fightview-motion.gif`, and `fightview-frame-00.png` through `fightview-frame-17.png`; timestamps in `fightview-frame-times.json`
- `fightview-perf-baseline.json`, `fightview-perf-after.json`

The minimap size and tap handling were corrected after browser testing found that RN Web otherwise gave the image its intrinsic 512 px dimensions. Final captures show the complete map fitted into the panel. Sprites and bars remain crisp, and the melee return and stationary archer/caster can be seen in the frame strip/GIF.

## Render timing

An inactive Orca tab throttled animation to approximately 1 fps, so those samples were discarded. The comparison used a dedicated visible headless Chrome page, background throttling disabled, one Fight screen at 360 px, three party members and three monsters, and the same repeating feed fixture. The simulation step was paused to isolate display work. Baseline scene/canvas/background code was temporarily loaded from `9d84c6e`; final code was then loaded. Each measurement and the final capture used a fresh page load to avoid retained hot-reload clock origins. Both timing records assert `/fight` and a 360 × 296 main canvas. Temporary picture-recorder instrumentation was removed afterward.

| Measurement | Baseline | Changed view |
| --- | ---: | ---: |
| Display frames sampled | 300 | 300 |
| Mean display rate | 56.4 fps | 58.8 fps |
| Median frame interval | 16.7 ms | 16.7 ms |
| 95th percentile interval | 16.8 ms | 16.8 ms |
| Worst interval | 66.7 ms | 33.4 ms |
| Mean main-canvas picture recording | 0.241 ms | 0.221 ms |
| 95th percentile picture recording | 0.4 ms | 0.4 ms |

Picture recording stayed around 0.2 ms per frame. These short development-build samples include machine variance; the higher sampled frame rate is not a claimed speedup. The changed view approached the 60 fps target, with occasional long frames. Packaged exe, physical-phone frame timing and final owner visual acceptance were not measured.

## Handoff

No additional rule/balance approval is needed for this display work. Claude should review the local branch before any merge or push.

Shared plan: `C:/rAthena/.tasks/fight-view.md`, Agent/Executor Codex. The installed task-plan skill has no `task-sync.mjs` protocol and no Agent Ops report command was configured, so no successful Workboard refresh is claimed.

Automatic approval review rejected deletion of the disposable `C:/rAthena/assets-out/fightview-browser-profile` directory with “blocked by policy.” The directory remains git-ignored; its browser has stopped.
