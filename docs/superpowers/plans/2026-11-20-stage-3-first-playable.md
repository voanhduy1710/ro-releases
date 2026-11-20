# Stage 3 — First Playable APK Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed APK on the owner's phone: one character, Novice and 1st jobs, fighting on a chosen map with gear,
potions, travel, local save and an in-app update popup.

**Architecture:** `apps/mobile` is an Expo / React Native app (expo-router, zustand, Skia). It holds no game rules:
screens read `GameState` from one store and send `Command`s; a frame loop hands elapsed real time to
`advance()`. The rules this stage adds (skills, rule list, consumables, travel, restock) go into
`packages/game-core`. Art and data are copied into the app at build time from `assets-out/` and
`packages/game-data/data/`.

**Tech Stack:** Expo SDK 58 / React Native 0.88 / React 19 (the versions Orca's `mobile/package.json` pins; use the
newest stable SDK if a newer one exists on the build day and let `npx expo install` pick matching library versions),
expo-router, zustand, `@shopify/react-native-skia`, expo-file-system, expo-intent-launcher, expo-clipboard,
expo-document-picker, react-native-web (for component tests and the stage 7 exe), vitest + happy-dom +
`@testing-library/react`. JDK 17, Android SDK (platform + build-tools + NDK the RN version asks for), an x86_64
emulator image.

**Spec:** `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md` (sections 6.2–6.6, 7, 8, 9, 10).
**Contract:** `docs/superpowers/plans/2026-11-20-roadmap-and-contract.md` Part A. Stage 2's plan is the source for
anything game-core already has; see "Needs from earlier stages" at the end.

## Needs the owner

1. **Approve the mockups** of the six stage 3 screens (Task 4). No screen is built before that.
2. **Create a read-only GitHub token** for the update check: fine-grained personal access token, repository
   `voanhduy1710/ro-mobile-game` only, permission *Contents: read*, longest expiry offered. Save it as
   `C:\rAthena\secrets\update-token.txt` (one line). When it expires the popup stops working until a build with a
   new token is installed by hand.
3. **Put the push token back** (`C:\rAthena\PAT`, design open point 4) — `gh release create` needs it or a `gh auth
   login`.
4. **Phone steps:** enable developer options + USB debugging once; plug the phone in for Task 1 and Task 12; on the
   first in-app update, allow "Install unknown apps" for RO Idle when Android asks.
5. **Back up the signing key** made in Task 1 (`secrets/android-release.keystore` + `secrets/android-signing.env`)
   somewhere outside this PC. If it is lost, no later APK can update the installed one.
6. Accept the installs on this PC: JDK 17, Android SDK command-line tools, an emulator image (about 6 GB).

## Risks, and the cheapest early test for each

| Risk | Early test | Where |
|---|---|---|
| Installing an APK from inside the app is refused or needs settings on recent Android (unknown-sources permission per app, content URI instead of file path, Play Protect prompt, same key required). | Build two throw-away APKs (0.0.1 / 0.0.2), install the first by cable, let a debug button install the second from the phone's storage. | Task 1 |
| Private-repo download: GitHub's asset URL answers with a redirect to a signed link, and a client that forwards the `Authorization` header to it gets HTTP 400. | Download a real release asset from the private repo with the token on the emulator. | Task 11, first step |
| 120 MB of art (76 monsters, 17 items, 26 players) makes a ~150 MB APK, re-downloaded on every update; ~7,000 static `require` lines may slow Metro. | Record APK size and cold build time as soon as art is bundled. Limit: 200 MB. Fallback written in Task 2. | Task 2 |
| A decoded sheet is large (ANUBIS.png is 491 KB on disk, tens of MB decoded). | Memory reading with 8 sheets loaded on the emulator. | Task 3 |
| Skia on react-native-web is needed by stage 7 and is the least proven part of the whole design. | Run the sprite test screen once in a desktop browser now, five months before the exe. | Task 3 |
| 8.9 MB of game JSON inside the JS bundle slows start. | Measure time from launch to first screen on the phone. Limit: 3 s. | Task 2 |
| pnpm workspaces with React Native on Windows (symlinks, 260-character paths). | Task 1 ends only when a release APK builds from a clean checkout. | Task 1 |

## Order and parallel work

- **Track A (app, sequential):** 1 → 2 → 3 → 5 → 8 → 9 → 10 → 11 → 12.
- **Track B (rules, game-core only):** 6 → 7. Runs in parallel with Track A tasks 1–5; needs only stage 2.
- **Track C (look):** 4. Mockups start at once (they need only `assets-out`); the UI kit half needs Task 1.
- Task 8 needs 3, 4 (approved), 5, 6, 7. Tasks 8a / 8b / 8c can be built by three agents at once.
- Tasks 10 and 11 can run in parallel with 8 and 9 once Task 5 is done.

## Global Constraints

- Contract Part A applies in full. game-core stays pure: no clock, no `Math.random()`, no React, integer maths where
  the reference uses it. Every new tunable goes into `packages/game-core/src/tuning.ts` with "owner's rule" or
  "builder's call" in its comment.
- Tunables are written in CAPITALS in this plan so they stand out; in code they are camelCase fields of stage 2's
  `tuning` object (`SEARCH_PATH_FACTOR` → `tuning.searchPathFactor`).
- Screens contain no game rules and never look inside an `Encounter`; they draw from `GameEvent`s and `GameState`.
- Portrait only. Android only. Package id `com.voanhduy.roidle`, app name `RO Idle` (builder's call).
- No art, no generated data, no key, no token in git: `apps/mobile/assets/game/`, `secrets/`, `apps/mobile/android/`
  are git-ignored.
- Every APK is signed with the one release key; a build without the key fails instead of using the debug key.
- Pre-Renewal only; `reference/` is read-only.
- Commits carry no Claude / AI attribution. Subagents do not run git; the main agent commits.
- UI checks named "emulator" mean: run on the AVD `roidle` (Pixel 6, API 35, x86_64), look at the named screen, and
  save a screenshot to `docs/mockups/stage-3/built/<screen>.png` (git-ignored, they contain art).

## Review Focus

1. **Import of a broken save** (cut-off paste, wrong text, a save from a newer app version): the current game is
   untouched, the screen says which of the three it was. → Task 10 test.
2. **The phone's clock moved backwards**, or a frame arrives after a long freeze: elapsed time is never negative and
   a big gap goes through the catch-up path, not one giant frame. → Task 5 test.
3. **The app is killed in the middle of writing the save:** the previous save still loads. → Task 10 test.
4. **No network, expired token, or a release with no APK attached** during an update check: no crash, no popup, one
   line of status in More. → Task 11 test.
5. **A monster or item with no art** (65 monsters, 356 icons): a visible placeholder with the name, never a blank or
   a crash. → Task 3 test.

---

### Task 1: Android tools, app skeleton, signed APK, installer check — difficulty 6/10

**Files:** `.npmrc`, `.gitignore`, `secrets/` (git-ignored), `apps/mobile/{package.json,app.json,app.config.js,
index.js,metro.config.js,tsconfig.json,vitest.config.ts}`, `apps/mobile/app/{_layout.tsx,index.tsx}`,
`apps/mobile/plugins/android-release-signing.js`, `apps/mobile/src/app-update/apk-install.android.ts`,
`tools/release/{make-keystore.mjs,build-android.mjs}`, `docs/dev-setup.md`.

**Produces:**
- `docs/dev-setup.md`: the exact install commands used (JDK 17, SDK packages, AVD `roidle`), `JAVA_HOME` /
  `ANDROID_HOME`, and how to run the app on the emulator and the phone.
- Package `@ro-idle/mobile`. Root scripts `pnpm mobile:start`, `pnpm mobile:android`, `pnpm mobile:apk`.
- `app.json`: `orientation: "portrait"`, `newArchEnabled: true`, `android.package: "com.voanhduy.roidle"`,
  `android.versionCode`, permission `REQUEST_INSTALL_PACKAGES`, `allowBackup: false`.
- `plugins/android-release-signing.js`: Orca's approach — a config plugin that adds a `release` signing config read
  from `ROIDLE_ANDROID_KEYSTORE_PATH`, `ROIDLE_ANDROID_KEYSTORE_PASSWORD`, `ROIDLE_ANDROID_KEY_ALIAS`,
  `ROIDLE_ANDROID_KEY_PASSWORD`; with `ROIDLE_ANDROID_REQUIRE_RELEASE_SIGNING=true` a missing value fails the build;
  the plugin throws if Expo's `build.gradle` template no longer matches.
- `tools/release/build-android.mjs`: loads `secrets/android-signing.env`, runs `expo prebuild --platform android
  --clean` and `gradlew assembleRelease` for `arm64-v8a` only (builder's call: halves the APK), checks the result
  with `apksigner verify --print-certs` against `secrets/android-cert-sha256.txt`, prints path and size.
- `installApk(fileUri: string): Promise<void>` — turns the file into a content URI
  (`FileSystem.getContentUriAsync`) and starts `android.intent.action.VIEW` with type
  `application/vnd.android.package-archive` and the read-permission flag.

- [ ] Install the tools; write `docs/dev-setup.md` while doing it. `java -version` shows 17; `adb devices` lists the
  emulator.
- [ ] Set `node-linker=hoisted` in `.npmrc` (builder's call: the layout React Native's Gradle and Metro expect).
  `pnpm install && pnpm test && pnpm typecheck` still pass (104 tests of stage 1 plus stage 2's).
- [ ] Unit test `android-release-signing.test.ts`: the patch function applied to Expo's current `build.gradle`
  template adds the release config once (applying twice changes nothing) and throws on a template without the
  `signingConfigs.debug` line.
- [ ] Skeleton app: one screen with the text "RO Idle 0.0.1" and a debug button "Install /sdcard/Download/next.apk".
  Emulator: the screen shows and does not rotate when the device is turned.
- [ ] `make-keystore.mjs` creates the key (RSA 2048, validity 10,000 days), writes the env file and the certificate
  fingerprint. Refuses to run when a keystore already exists.
- [ ] **Installer check (risk 1):** build 0.0.1 (versionCode 1) and 0.0.2 (versionCode 2). Install 0.0.1 by `adb
  install`; `adb push` 0.0.2 to Download; tap the button. Expected on the emulator *and* on the owner's phone:
  Android asks once for the unknown-apps permission, then installs, and the app reopens as 0.0.2. Then build 0.0.3
  with the debug key: Android must refuse it. Write what each Android version asked for into `docs/dev-setup.md`.
- [ ] Commit.

### Task 2: Data and art into the app — difficulty 5/10

**Files:** `apps/mobile/scripts/copy-game-assets.mjs`, `apps/mobile/assets/game/` (generated),
`apps/mobile/src/data/{game-data.ts,asset-index.ts,map-names.ts}`, tests beside;
`tools/asset-extract/src/tables.ts` (+ `cli.ts`), `packages/game-data/src/bundle.ts`.

**Interfaces:**
- Consumes: `createGameData(files: GameDataFiles): GameData` (contract A4); `assets-out/manifest.json`.
- Produces:
  - `pnpm assets:extract tables` → `assets-out/tables/map-names.json` (`{ [mapName]: displayName }`, read from the
    client's `data\mapnametable.txt`). Why: `maps.json` has only internal names (`prt_fild08`).
  - `packages/game-data/src/bundle.ts`: `export const gameDataFiles: GameDataFiles` built from static JSON imports
    (no `fs`), for Metro and the web build. The Node loaders stay as they are.
  - `copy-game-assets.mjs`: copies sheets, sprite JSON, icons and tables into `apps/mobile/assets/game/` and writes
    `asset-index.generated.ts` with one static `require` per file. Runs before `mobile:start` and `mobile:apk`.
  - `getGameData(): GameData` (built once, memoised).
  - `assetIndex`: `monsterSheet(aegisName): SheetRef | null`, `bodySheet(job, gender): SheetRef | null`,
    `headSheet(style, gender): SheetRef | null`, `itemIcon(itemId): number | null`, where
    `SheetRef = { image: number; json: SheetJson }` (`number` = Metro asset id) and `SheetJson` is the type from
    `tools/asset-extract/src/sprite/sheet.ts`, moved to `packages/game-data/src/types/sheet.ts` so the app can
    import it.
  - `mapDisplayName(map: string): string` (falls back to the internal name).

- [ ] Tests (node, against the real generated files): `gameDataFiles['mobs.json'].length === 1004`;
  `assetIndex.monsterSheet('ANUBIS')` has 33 sprites and an `idle` action of 7 frames at 62.5 ms;
  `monsterSheet('EMPELIUM')` is `null`; `itemIcon(501)` is set; `bodySheet('Swordman','m')` is set and its first
  idle frame has anchor `[1, -56]`; `mapDisplayName('prt_fild08')` is not `'prt_fild08'`.
- [ ] Implement; run the copy script; the app starts on the emulator and logs `1004 monsters, 570 monster sheets`.
- [ ] **Measure (risks 3 and 6):** release APK size, cold `mobile:apk` time, launch-to-first-screen on the phone.
  Write the three numbers into `docs/dev-setup.md`. If the APK is over 200 MB or start is over 3 s: stop and apply
  the fallback — sheets for monsters that appear in no `spawns.json` entry are left out (they cannot be met), and
  the game JSON is loaded lazily per file. Re-measure.
- [ ] Commit.

### Task 3: Sprite renderer — difficulty 7/10

**Files:** `apps/mobile/src/render/{sheet-math.ts,action-map.ts,sprite-cache.ts,SpriteView.tsx,DamageNumber.tsx,
Placeholder.tsx}`, `apps/mobile/app/debug/sprites.tsx`, tests beside the `.ts` files.

**Interfaces:**
- Consumes: `SheetRef`, `SheetJson` (Task 2). Sheet format: `tools/asset-extract/README.md`, "Sheet format".
- Produces:
  - `pickAction(sheet: SheetJson, group: string, facing: number): SheetAction | null`
  - `frameIndexAt(action: SheetAction, elapsedMs: number, mode: 'loop' | 'once', durationMs?: number): number` —
    `durationMs` stretches the whole action (attacks play in the attacker's real attack delay).
  - `hitFrameMs(action: SheetAction, durationMs?: number): number` — time of the frame whose sound is `atk`; the
    middle of the action when there is none.
  - `layerMatrix(layer: SheetLayer): { x: number; y: number; mirror: boolean; scaleX: number; scaleY: number;
    rotationDeg: number; tint: [number, number, number, number] }` with the README's defaults.
  - `headOffset(bodyFrame: SheetFrame, headFrame: SheetFrame): { x: number; y: number }` = body anchor − head anchor.
  - `actionForWeapon(weaponType: WeaponType): 'attack1' | 'attack2' | 'attack3'` (table in `action-map.ts`).
  - `<SpriteView sheet head? group facing startedAtMs durationMs? scale />`, `<DamageNumber value kind />`
    (`kind: 'normal' | 'critical' | 'miss' | 'heal' | 'taken'`), `<Placeholder label />`.
  - `spriteCache.get(ref: SheetRef): SkImage | null` — least-recently-used, at most `SPRITE_CACHE_MAX = 24` sheets.
- Decisions (builder's call): monsters are drawn with facing 0 (towards the viewer), players with facing 4 (back
  view); idle and sit show frame 0 only (the other frames are head turns); the app starts an attack animation when
  the `attack` event arrives and shows the number at `hitFrameMs`, so pictures trail the numbers by less than one
  attack motion and the engine needs no extra event.

- [ ] Tests on real JSON: ANUBIS `attack` facing 0 has 12 frames; `frameIndexAt(idle, 62.5 * 7 + 10, 'loop')` is 0;
  `frameIndexAt(die, 99999, 'once')` is 22; with `durationMs: 600` an attack of 12 frames shows frame 6 at 300 ms;
  a layer `[0, -1, -24]` gives mirror false, scale 1, rotation 0, tint opaque white; Swordman body idle frame 0
  with a head whose anchor is `[0, -60]` gives offset `{ x: 1, y: 4 }`; `pickAction(sheet, 'extra9', 0)` is `null`.
- [ ] Review Focus 5 test: `<SpriteView sheet={null} label="Emperium" />` renders the placeholder with that text.
- [ ] Implement with Skia (one `drawImageRect` per layer under a saved matrix; tint through a colour filter).
- [ ] Emulator, screen **Debug → Sprites**: a picker of any monster and any job / gender / head. Must be visible:
  Anubis attacking with its glow layers, Poring bouncing, a male Swordman with head 1 sitting, attacking and dying
  with the head staying on the neck, a damage number rising and fading, the placeholder for `EMPELIUM`.
- [ ] **Memory (risk 4):** with 8 sheets on screen note the app's memory in Android Studio's profiler or `adb shell
  dumpsys meminfo`. Over 400 MB: lower `SPRITE_CACHE_MAX` and downscale sheets wider than 2,048 px at copy time.
- [ ] **Web smoke test (risk 5):** `npx expo start --web`, open Debug → Sprites in Chrome with Skia's web loader
  (`LoadSkiaWeb`, `canvaskit.wasm` served). Anubis and the Swordman must animate the same as on the emulator. If
  not, write what failed into the stage 7 plan's risk table now; do not fix it in this stage.
- [ ] Commit.

### Task 4: UI kit from RO's window art; mockups — difficulty 5/10

**Files:** `tools/asset-extract/src/ui.ts` (+ `cli.ts`, manifest section `ui`), `docs/mockups/stage-3/*.html`,
`apps/mobile/src/ui/{RoWindow.tsx,RoButton.tsx,RoBar.tsx,RoTabs.tsx,RoList.tsx,RoItemIcon.tsx,RoText.tsx,
RoDialog.tsx,theme.ts}`, tests beside.

**Produces:**
- `pnpm assets:extract ui` → `assets-out/ui/<name>.png` for a fixed list in `ui.ts`: window frame pieces, title
  bar, buttons (normal / pressed), HP and SP bar pieces, tab pieces, equipment window background, scroll bar,
  check box — from `data\texture\유저인터페이스\` (BMP, magenta = transparent). Missing names go to the gap report.
- Components: `RoWindow` (9-slice frame with title), `RoButton`, `RoBar` (`value`, `max`, `kind: 'hp' | 'sp' |
  'exp'`), `RoTabs`, `RoList` (virtualised), `RoItemIcon` (icon, amount, placeholder), `RoText`, `RoDialog`.
- Mockups, one HTML file per screen at 360 × 800 using the extracted art: `fight`, `character-status`,
  `character-equipment`, `character-skills`, `character-rules`, `storage`, `map-picker`, `more`,
  `character-creation`, `update-popup`.

- [ ] Extract the UI art; open each mockup in a browser; send screenshots to the owner.
- [ ] **Gate:** the owner's answer is recorded in `Task list.md`. Changes asked for are made in the mockups first.
- [ ] Component tests (vitest + happy-dom + react-native-web): `RoBar` at 50 / 200 has a fill of 25% width;
  `RoButton` calls `onPress` once and not when `disabled`; `RoItemIcon` with no art shows the item's name;
  `RoList` with 50,000 rows mounts fewer than 40 row components.
- [ ] Emulator, screen **Debug → UI kit**: every component visible once, text readable at the phone's default
  font size, buttons at least 44 dp high.
- [ ] Commit.

### Task 5: Store and game loop; background and foreground — difficulty 5/10

**Files:** `apps/mobile/src/store/{game-store.ts,game-loop.ts,feed.ts,elapsed.ts}`, tests beside;
`apps/mobile/app/_layout.tsx`.

**Interfaces:**
- Consumes: `advance`, `applyCommand`, `createNewGame` (contract A4).
- Produces:
  - `useGame` (zustand): `{ state: GameState; data: GameData; feed: FeedEntry[]; watchPartyId: PartyId;
    dispatch(command: Command): CommandError | null; step(realDtMs: number): void;
    replaceState(state: GameState): void }`.
  - `FeedEntry = { atMs: number; event: GameEvent }`; the feed keeps the newest 200.
  - `elapsedSince(lastWallMs: number, nowWallMs: number): number` — never negative.
  - `planFrame(dtMs: number): { kind: 'frame'; dtMs: number } | { kind: 'catchUp'; gapMs: number }` — a gap above
    `FRAME_DT_MAX_MS = 250` is a catch-up.
  - `runCatchUp(gapMs: number, onProgress: (doneMs: number) => void): Promise<{ coveredMs: number }>` — stage 3
    stand-in for `catchUp`: `advance` in slices of 60 s of game time, yielding to the UI every 50 ms of work,
    stopping after `CATCHUP_REAL_BUDGET_MS = 8_000` of real work (builder's call). What was not covered is dropped
    and the dialog says so ("away 9 h 10 min, calculated 6 h 02 min — full offline progress comes in 0.2.0").
  - Loop: `requestAnimationFrame`; stops when `AppState` is not `active`; on return calls `planFrame` with the
    wall-clock gap.

- [ ] Tests: `elapsedSince(1000, 400)` is 0 (Review Focus 2); `planFrame(16)` is a frame, `planFrame(251)` a
  catch-up; `dispatch` of a refused command leaves `state` identical (same reference) and returns the error;
  after 250 events the feed has 200 and the oldest is event 51; with a fake clock, `runCatchUp(3_600_000)` calls
  `advance` 60 times with 60,000 and reports `coveredMs` 3,600,000; with a fake clock that burns the budget it
  stops early and reports less.
- [ ] Implement. Emulator: a debug line shows game clock and frames per second; put the app in the background for
  2 minutes, return: the clock jumped by about 120,000 ms and a "while you were away" dialog appeared.
- [ ] Commit.

### Task 6: Rules — skills, rule list, consumables, weight, sit and regen, death — difficulty 8/10

**Files (game-core):** `src/skills/{pipeline.ts,novice.ts,swordman.ts,mage.ts,archer.ts,acolyte.ts,merchant.ts,
thief.ts}`, `src/statuses/{registry.ts,buffs.ts}`, `src/rules/{skill-rules.ts,rest.ts}`,
`src/items/{consumables.ts,weight.ts}`, `src/fight/{approach.ts,death.ts}`, `src/tuning.ts`, tests beside.

**Interfaces — produces (stage 5 extends these, it does not replace them):**
- `SkillHandler = { use(ctx: SkillContext): void }`, `registerSkill(skillId: number, handler: SkillHandler)`,
  `hasSkillHandler(skillId: number): boolean`.
- `castTimeMs(skill: Skill, level: number, dex: number): number` = `castTime × (150 − DEX) / 150`, floor, 0 from
  DEX 150 (Pre-Renewal). After-cast delay and SP cost come straight from `skills.json`.
- `StatusHandler` + `registerStatus(name: string, handler: StatusHandler)`; a combatant's `statuses` hold
  `{ name: string; level: number; untilMs: number }`. Stage 3 registers only plain timed buffs.
- `SkillRule = { when: RuleCondition; then: RuleAction }` with
  `RuleCondition = { kind: 'always' } | { kind: 'selfHpBelow'; percent: number } | { kind: 'selfSpBelow'; percent:
  number } | { kind: 'selfSpAtLeast'; percent: number } | { kind: 'monstersAtLeast'; count: number } |
  { kind: 'selfLacksStatus'; status: string }` and
  `RuleAction = { kind: 'skill'; skillId: number; level: number } | { kind: 'item'; itemId: number } |
  { kind: 'sit' } | { kind: 'attack' }`.
- `chooseAction(actor: Combatant, encounter: Encounter | null, rules: SkillRule[], data: GameData): RuleAction` —
  first rule whose condition holds and whose action is possible (enough SP, item carried, skill learned, not in
  after-cast delay); `sit` is only possible between fights; nothing matches → `{ kind: 'attack' }`.
- `carriedWeight(character, state, data): number`, `weightLimit` from `computeDerived`;
  `weightState(...)`: `'ok' | 'over50' | 'over90'`.
- `approachMs(mob: Mob, targetRangeCells: number): number` =
  `max(0, min(targetRangeCells, ENGAGE_MAX_CELLS) − mob.attackRange) × mob.walkSpeed`; a monster with
  `canMove: false` never arrives (it attacks only a target already inside its range).
- New events: `skillUsed`, `itemUsed`, `sat`, `stood`, `regen`, `expLost` (stage 2 already has `attack`, `death`,
  `exp`, `drop`, `levelUp`, `encounterStart`, `encounterEnd`). New commands:
  `setSkillRules { characterId, rules }`, `resetStats { characterId }`, `resetSkills { characterId }` (free and
  unlimited, design 6.1).

**Decisions:**
- **Skills in this version (builder's call)** — everything a 1st job needs that works without ailments or ground
  effects: First Aid; Sword Mastery, Two-Handed Sword Mastery, Increase HP Recovery, Bash, Provoke, Magnum Break,
  Endure; Increase SP Recovery, Napalm Beat, Soul Strike, Cold Bolt, Fire Bolt, Lightning Bolt, Fire Ball,
  Thunderstorm; Owl's Eye, Vulture's Eye, Improve Concentration, Double Strafe, Arrow Shower; Divine Protection,
  Demon Bane, Heal (on self; damages Undead), Increase AGI, Blessing, Angelus, Holy Light; Enlarge Weight Limit,
  Discount, Overcharge, Mammonite; Double Attack, Improve Dodge, Envenom (damage only). The rest (Frost Diver,
  Stone Curse, Fire Wall, Safety Wall, Pneuma, Hiding, Steal, Cure, Detoxify, Sight, Ruwach, Teleport, Warp
  Portal, Vending, Pushcart, Item Appraisal, Trick Dead, Decrease AGI, Signum Crucis, Aqua Benedicta) have no
  handler and show as "not in this version" until stage 5.
- **Arrows (stand-in, builder's call):** `account.unlockedArrows` starts as `[1750]` (Arrow), so an Archer can
  fight; nothing is consumed. Stage 5 brings the craft-once unlock for the other types.
- **Sit and regen (owner's rule):** no regeneration standing or fighting. `SIT_REGEN_DELAY_MS = 10_000`, then every
  1,000 ms `SIT_REGEN_PERCENT_PER_SEC = 4` percent of max HP and of max SP (at least 1 point). The character stands
  when both are full. Increase HP Recovery and Increase SP Recovery each add
  `RECOVERY_SKILL_BONUS_BP_PER_LEVEL = 20` (0.2 percentage points per level → 6% per second at level 10)
  (builder's call).
- **Weight (builder's call, after RO):** at 50% or more of the limit sitting gives no regeneration; at 90% or more
  the character cannot attack or use skills. Arrows weigh nothing.
- **Death (single character in this stage; stage 2 has the basic penalty, this pins the details):** lose 1% of the exp needed for the current base level and job level
  (`death_penalty_type: 1`, `DEATH_PENALTY_BP = 100`), never below 0; Novices lose nothing (as `pc_dead` does). The
  party is then in town at once, as with RO's save point; Task 7 heals it and sends it back.
- **Ranged free time (design 6.2):** a fight starts at the character's attack or skill range; the monster needs
  `approachMs` before its first attack.

- [ ] Tests, real values: Bash level 10 costs 15 SP and level 5 costs 8 (from `skills.json`); Fire Bolt level 5
  costs 20 SP, has cast time 3,500 ms and after-cast delay 1,800 ms, and with DEX 30 `castTimeMs` is 2,800; First
  Aid costs 3 SP and heals 5; Mammonite level 10 takes 1,000 zeny and is refused with 999; Heal level 10 on a
  level 50 character with INT 30 heals `floor((50 + 30) / 8) × (4 + 8 × 10)` = 840.
- [ ] Tests, rule list: rules `[selfHpBelow 30 → item 501, always → skill Bash 10]` with HP 20% and one Red Potion
  → the potion; with no potion → Bash; with 5 SP → attack; a `sit` rule is ignored during a fight.
- [ ] Tests, rest: a character at 1 HP and 0 SP that sits at t = 0 has the same HP at t = 10,000, and is full and
  standing at t = 35,000; with Increase HP Recovery 10 HP is full at t = 27,000 (17 ticks of 6%); at 50% weight
  nothing regenerates.
- [ ] Tests, death: at base level 98 with 50,000,000 exp (needs 99,999,998) death leaves 49,000,001; a Swordman
  at job level 9 (needs 336) loses 3 job exp; with 2 exp left the result is 0; a Novice loses nothing.
- [ ] Tests, approach: Poring (range 1, walk speed 400) against a bow of range 5 → 1,600 ms; against a sword → 0;
  a monster with `canMove: false` against range 5 never attacks.
- [ ] Implement; `pnpm sim` (stage 2) with an Archer on `prt_fild08` shows kills per hour above the same character
  with the approach time switched off in the test — proves the free hits are counted.
- [ ] Commit.

### Task 7: Rules — map loop, travel, town, shops, restock — difficulty 7/10

**Files (game-core):** `src/world/{map-graph.ts,crowding.ts,town.ts}`, `src/party/{travel.ts,restock.ts,
activity.ts}`, `src/shop/{shop.ts}`, `src/tuning.ts`, tests beside.

**Interfaces — produces:**
- `shortestRoute(data: GameData, from: string, to: string): string[] | null` — breadth-first over `warps.json`
  (`portal` and `npc` edges); the list excludes `from` and ends with `to`.
- `travelMs(route: string[]): number` = `route.length × TRAVEL_MS_PER_MAP` (`120_000`, owner's rule).
- `effectiveCount(spawn: Spawn): number` = `count` when `respawnMs` is 0, else
  `count × RESPAWN_REFERENCE_MS / (RESPAWN_REFERENCE_MS + respawnMs)` with `RESPAWN_REFERENCE_MS = 60_000`. Spawns
  with `boss: true` are left out (stage 6 owns them).
- `crowding(data, map): number` = sum of effective counts ÷ `walkableCells` (monsters per cell).
- `effectiveCount`, `crowding`, `searchMs` and `pickMonster` already exist from stage 2 Task 10 with exactly the
  definitions below (resolved in the consistency review, 2026-11-20); this task uses them and does not redefine
  them. `searchMs(data, map): number`:
  **The crowding formula (builder's call):** the mean distance to the nearest
  monster at that density is `0.5 / √crowding` cells; a player walks a cell in 150 ms; real paths are not straight:
  `round(0.5 / √crowding × SEARCH_WALK_MS_PER_CELL × SEARCH_PATH_FACTOR)`, clamped to `SEARCH_MIN_MS = 500` …
  `SEARCH_MAX_MS = 30_000`. Tunables: `SEARCH_WALK_MS_PER_CELL = 150`, `SEARCH_PATH_FACTOR = 2`.
- `pickMonster(data, map, rng): number` — a monster id, weighted by effective count; stage 2's `pickEncounter`
  calls it.
- `townOf(data, map): string | null` — the map with flag `town` that is fewest maps away (ties: alphabetical).
- `townShops(data, town): Shop[]` — shops on the town map and on maps within `TOWN_SHOP_HOPS = 1` warp of it that
  have no spawns (the Tool Dealers stand in indoor maps such as `prt_in`).
- `RestockRule = { itemId: number; amount: number }`. `PartyActivity` variants used from now on:
  `{ kind: 'idle' } | { kind: 'travelling'; route: string[]; arriveAtMs: number; to: 'map' | 'town' } |
  { kind: 'fighting'; nextEncounterAtMs: number | null } | { kind: 'resting' } |
  { kind: 'restocking'; doneAtMs: number } | { kind: 'held'; reason: 'wipes' | 'restockFailed' }`.
- Commands: `setPartyMap { partyId, map }` (replaces stage 2's `setTargetMap`, which had no travel),
  `setRestock { characterId, rules }`, `buy { itemId, amount }`, `sell { itemId, amount } | sell { pieceId }`.
  The rate setting keeps stage 2's `setRates`.
- Events: `travelStarted`, `arrived`, `restocked { bought, zenySpent }`, `restockFailed { missing }`.

**Decisions (builder's call unless marked):**
- A party is at its town or at its map; `setPartyMap` at any time starts travel from where it is (design 6.5: no
  unlocks). The town is recomputed from the new map.
- A trip to town starts when a carried item with a restock rule reaches 0, or after a death. In town:
  `TOWN_SERVICE_MS = 10_000`, full HP and SP, then restock: take from shared storage first, buy the rest at
  `Item.buy` from the town's shops, never past `RESTOCK_MAX_WEIGHT_PERCENT = 49` of the weight limit.
- Not enough zeny for everything: buy what the zeny allows in rule order; if any ruled item is still at 0 the party
  is `held` with reason `restockFailed` and the event is raised. A later `setRestock`, `buy` or `setPartyMap`
  releases it.
- `buy` works from the Storage screen at any time for any item that some imported shop sells, and puts it into
  shared storage (anti-goal "no chores"). `sell` pays `Item.sell`. Discount and Overcharge use the highest level
  any character of the account has.

- [ ] Tests, real data: `shortestRoute('prontera','prt_fild08')` has length 1 → 120,000 ms;
  `'prontera' → 'in_sphinx4'` has length 9 → 1,080,000 ms; `'payon' → 'pay_dun00'` length 2;
  `crowding('prt_fild08')` = 140 / 90,798 and `searchMs` = 3,820; `pay_dun00` has effective count 89.18 (± 0.01)
  and `searchMs` 1,446; `pickMonster` on `prt_fild08` over 14,000 seeded rolls gives Poring 7,000 ± 300;
  `townOf('prt_fild08')` is `prontera`; `townShops(prontera)` has a shop selling item 501 at 50 zeny while
  the `prontera` map alone has none.
- [ ] Test, coverage: for every one of the 343 maps with spawns, `townOf` is not null and that town sells Red
  Potion; maps that fail are printed, and the test pins their exact list so a change is noticed. (`morocc` has no
  `town` flag in this reference — `moc_ruins` has — so expect the Morroc side to need a look.)
- [ ] Tests, loop: a character with rule `{ 501 × 50 }`, 10,000 zeny and 0 potions at `prt_fild08` goes
  travelling (120,000 ms) → restocking (10,000 ms) → travelling → fighting, ends with 50 potions and 7,500 zeny;
  with 1,000 zeny it buys 20; with 0 zeny and 0 potions it is `held: restockFailed`; with 30 potions already in
  storage it buys only 20; a death leads to the same trip with full HP on return.
- [ ] Implement. `pnpm sim` over 2 hours on `prt_fild08` prints the trips to town.
- [ ] Commit.

### Task 8: Screens — difficulty 6/10 each

Built from the approved mockups with Task 4's kit. Split in three because the parts share nothing but the store
and can be reviewed separately.

**8a Fight** — `apps/mobile/app/(tabs)/fight.tsx`, `src/screens/fight/{FightScene.tsx,StatusRow.tsx,FeedLog.tsx,
ActivityBanner.tsx,feed-text.ts,scene-model.ts}`.
- `sceneModel(feed: FeedEntry[], state: GameState, nowMs: number): Scene` — pure: which monsters and which
  character are on screen, each one's animation (`group`, `startedAtMs`, `durationMs`) and the live damage numbers.
- `feedText(event: GameEvent, data: GameData): string | null` — "Poring died. Base exp +2, job exp +1",
  "Got Jellopy ×1", "Travelling to Prontera Field 08 (1:58)".
- Background: a plain colour by map type (field green, dungeon grey, town sand), contract A7.
- [ ] Tests: an `attack` event from the character puts it in an attack group for its attack delay; a `death` event
  for a monster gives `die` then removes it after the animation; `feedText` for exp, drop, level up, travel, death.
- [ ] Emulator, **Fight**: monster at the top and the character below, numbers rising, HP and SP bars moving, the
  log filling, the banner showing "Travelling 1:58" during a trip and "Resting" while sitting.

**8b Character** — `app/(tabs)/character.tsx`, `src/screens/character/{StatusTab.tsx,EquipmentTab.tsx,
SkillsTab.tsx,RulesTab.tsx,equip-options.ts,rule-text.ts}`.
- `equipOptions(character, slot, state, data): { piece | itemId, allowed: boolean, reason?: string }[]`;
  `ruleText(rule: SkillRule, data): string` ("When own HP is under 30%: use Red Potion").
- [ ] Tests: `StatusTab` shows the values of `computeDerived` and the "+" on a stat is disabled when
  `statPoints` is below the cost; `equipOptions` refuses a two-handed sword for a Mage with the reason shown;
  a skill without a handler renders "not in this version" and has no "+"; adding, deleting and reordering rules
  sends one `setSkillRules` each; restock amounts send `setRestock`.
- [ ] Emulator, **Character**: all four tabs; raise STR and see ATK change; wear a Knife and see it in the slot;
  learn Bash; add a potion rule.

**8c Storage, Map picker, More** — `app/(tabs)/storage.tsx`, `app/(tabs)/party.tsx` (in this stage: the map
picker), `app/(tabs)/more.tsx`, `src/screens/{storage,map,more}/…`.
- `mapRows(state, data): { map, name, monsters: { name, level, element }[], travelMs, reachable }[]`.
- Storage (simple): stacks and pieces with icon, name, amount; sell; a Shop tab with buy. Search and filters are
  stage 4.
- More: save now, export, import (Task 10), rate setting (exp and drop percent), version, check for updates
  (Task 11), Debug.
- [ ] Tests: `mapRows` lists 343 maps, `prt_fild08` shows Poring level 1 and "2 min" from Prontera; a map with no
  route is `reachable: false` and its Go button is disabled; selling 10 Jellopy sends one `sell`; the rate field
  refuses 0 and text.
- [ ] Emulator, **Storage**, **Party (map picker)**, **More**: each visible, a trip started from the picker shows
  on the Fight banner.
- [ ] Commit after each of 8a, 8b, 8c.

### Task 9: Character creation; stand-in job change — difficulty 4/10

**Files:** `apps/mobile/app/create.tsx`, `src/screens/create/CreateCharacter.tsx`; game-core
`src/character/job-change.ts`, tests beside.

**Produces:** command `changeJob { characterId, job }`; `jobChangeOptions(character, data): string[]`.

- Stand-in (design 10): a Novice at job level 10 may become Swordman, Mage, Archer, Acolyte, Merchant or Thief at
  once. Job level goes to 1, job exp to 0, skill points are kept as RO keeps them, HP and SP are refilled. Any
  other change is refused with `notYet` until stage 5.
- Creation: name of 1 to 23 characters (RO's limit), gender, hair style 1–31 (the heads that were extracted). Hair
  colour is fixed at 0 until dyes arrive in stage 6. The first start of the app opens this screen; the character
  joins party `p1`, which starts in Prontera.

- [ ] Tests: a Novice at job level 9 is refused; at 10 the six jobs are offered and `changeJob` to `Swordman`
  gives job level 1 and the Swordman skill tree; a Swordman is offered nothing; an empty name and a 24-character
  name are refused; the preview uses `bodySheet('Novice', gender)` and `headSheet(style, gender)`.
- [ ] Emulator, **Create character**: change gender and hair and see the sprite change; after "Create" the Fight
  screen opens.
- [ ] Commit.

### Task 10: Local save — difficulty 5/10

**Files:** `apps/mobile/src/save/{save-storage.ts,save-storage.native.ts,save-storage.web.ts,save-file.ts,
autosave.ts,export-import.ts}`, tests beside.

**Interfaces:**
- Consumes: `serializeSave`, `parseSave` (contract A4; stage 2's `parseSave` returns `{ state }` or
  `{ error }` instead of throwing). `importSave` maps `notBase64` → `notASave`; `notGzip`, `notJson`, `invalid` →
  `damaged`; `newerVersion` stays.
- Produces:
  - `SaveStorage = { read(name: string): Promise<string | null>; write(name: string, text: string):
    Promise<void>; remove(name: string): Promise<void> }` — native: expo-file-system under
    `documentDirectory/save/`, written to `<name>.tmp` then moved. Web: `localStorage` (stage 7 replaces it in the
    exe).
  - `SaveEnvelope = { format: 1; savedAtWallMs: number; appVersion: string; save: string }` — the file `current`.
    The export text is `save` alone: one blob, as the design asks.
  - `saveNow(): Promise<void>`; `loadOnStart(): Promise<{ state: GameState; gapMs: number } | null>`.
  - `importSave(text: string): { ok: true; state: GameState } | { ok: false; reason: 'notASave' | 'damaged' |
    'newerVersion' }`.
  - Autosave every `AUTOSAVE_INTERVAL_MS = 60_000` and when `AppState` leaves `active` (contract A7). Every tenth
    autosave first copies `current` to `backup-1` (older ones shift to `backup-2`, `backup-3`) (builder's call).
- Import never grants offline time: the gap after an import is 0 (builder's call).

- [ ] Tests with an in-memory `SaveStorage`: save then load returns an equal state and a gap equal to the time
  between; Review Focus 3 — a `write` that fails after the temp file leaves `current` loading the old state; a
  damaged `current` falls back to `backup-1` and says so; Review Focus 1 — `importSave('hello')` is `notASave`,
  half of a real export is `damaged`, a save with `version` above the app's is `newerVersion`, and in all three the
  store's state is the same reference as before; a state with 50,000 equipment pieces serialises to under 2 MB.
- [ ] Emulator, **More**: "Save now" updates the "last saved" time; kill the app, reopen: the same character at
  the same place plus the away dialog; Export copies text; Import of that text into a fresh install restores it.
- [ ] Commit.

### Task 11: Updater, release script, key handling — difficulty 7/10

**Files:** `apps/mobile/src/app-update/{compare-versions.ts,update-source.ts,github-release-source.ts,
update-checker.ts,apk-download.android.ts,use-app-update.ts,UpdatePopup.tsx}`, tests beside;
`apps/mobile/app.config.js`; `tools/release/release-android.mjs`.

**Interfaces — produces (Orca's layout: a source, a checker with injected clock and storage, a thin runtime):**
- `isNewer(candidate: string, installed: string): boolean` — plain `x.y.z` only; anything else is never newer.
- `UpdateSource = { check(installed: string, signal: AbortSignal): Promise<UpdateCheck> }`,
  `UpdateCheck = { kind: 'current' } | { kind: 'available'; version: string; assetId: number; sizeBytes: number;
  notes: string }`.
- `createGithubReleaseSource(fetchImpl, { owner, repo, token })` — `GET /repos/{owner}/{repo}/releases?per_page=10`
  with `Authorization: Bearer`; the newest non-draft release whose tag is `v<version>`, is newer than the
  installed one and has an asset ending in `.apk`.
- `createUpdateChecker(deps)` → `{ start(), checkNow(), dismiss(version), getSnapshot(), subscribe() }`; checks on
  start, on return to the foreground when the last check is older than `UPDATE_CHECK_INTERVAL_MS = 6 h`, and on
  the button; 8 s timeout; a dismissed version is not offered again until a newer one exists.
- `downloadApk(update, token, onProgress): Promise<string>` — `GET /releases/assets/{assetId}` with
  `Accept: application/octet-stream`, saved to the cache folder; the file's size must equal `sizeBytes`.
- Then `installApk` from Task 1. The game is saved before the installer opens.
- `app.config.js` reads `secrets/update-token.txt` into `extra.updateToken`; `ROIDLE_REQUIRE_RELEASE=true` fails
  the build when the file is missing.
- `release-android.mjs <version>`: refuses a dirty tree; sets `version` and `versionCode` (+1) in `app.json`; runs
  tests and typecheck; builds through `build-android.mjs`; `gh release create v<version> <apk> --notes-file …`.

**Where this differs from Orca, and why:** Orca's phone app opens the release page in the browser and lets the
user download there. That cannot work here — a private repository's page needs a login — so the app downloads
with its token and opens Android's installer itself. The design's sentence "downloads the APK and hands it to
Android's installer" describes this plan, not what Orca does today.

- [ ] **First (risk 2):** on the emulator, download any asset of a throw-away release of the private repo with the
  token. Expected: the bytes arrive. If the answer is HTTP 400 from the storage host, fetch the asset URL without
  following redirects, read `Location`, and download that URL with no `Authorization` header.
- [ ] Tests: `isNewer('0.2.0','0.1.9')`, `isNewer('0.10.0','0.9.0')` true; `isNewer('0.1.0','0.1.0')`,
  `isNewer('0.2.0-beta','0.1.0')` false; with recorded API answers — newest release has no APK → the one before it
  is offered; all drafts → `current`; Review Focus 4 — HTTP 401, a network error and a timeout each give outcome
  `failed`, no popup, and a status text ("update check failed: token rejected"); a dismissed 0.2.0 is not offered,
  0.2.1 is; a download whose size differs is deleted and reported.
- [ ] Emulator, **Update popup**: with 0.0.x installed and a newer release published, the popup shows version,
  size and notes; "Update" shows progress, then Android's installer; after it the app reports the new version.
- [ ] Commit.

### Task 12: Release 0.1.0 and install on the phone — difficulty 3/10

- [ ] `pnpm install && pnpm typecheck && pnpm test && pnpm data:import && pnpm assets:extract all` from a clean
  state; all pass.
- [ ] Delete the throw-away releases. `node tools/release/release-android.mjs 0.1.0`.
- [ ] Install on the owner's phone by cable. On the phone: create a character, kill Porings on `prt_fild08`, reach
  job level 10 (raise the exp rate in More to do it in minutes), change to Swordman, learn Bash, buy and equip a
  Knife, set a Red Potion rule and restock amount, watch one trip to town, close and reopen the app.
- [ ] Publish 0.1.1 with one visible change. The phone must offer it and install it over 0.1.0 with the save
  intact. This is the stage's exit test.
- [ ] Update `Task list.md` and the roadmap table (stage 3 → built); note in the roadmap what stage 4 must know.

---

## Design sections covered

| Design section | Task |
|---|---|
| 6.2 Fights: one monster after another, time between fights from crowding, real timing, ranged free time, rule list in small form, rate setting | 6, 7, 8c |
| 6.3 Rest and regeneration | 6 |
| 6.4 Death: 1% loss, back to town, healed, travels back (single character) | 6, 7 |
| 6.5 Travel: any map, 2 minutes per map, closest town | 7 |
| 6.6 Loot to shared storage (stage 2), weight limits, restock, NPC prices, selling | 6, 7, 8c |
| 6.9 / 10 Stand-in instant job change | 9 |
| 7 Screens: Fight, Character, Storage, More; tab bar; mockups approved first | 4, 8 |
| 8 Save: local, autosave, button, export / import | 10 |
| 9 Updates on the phone; one signing key kept out of git | 1, 11, 12 |
| 5 Assets bundled at build time, placeholder for missing art | 2, 3 |

Not in this stage: extra monsters, parties, wipes hold (stage 4); ailments, the other skills, real arrows and
catalysts (stage 5); fight backgrounds, dyes (stage 6).

## Needs from earlier stages

Checked against the stage 2 plan as it stood when this plan was finished. What stage 2 does not name, and this
plan assumes:

1. `advance` shares unchanged parts of the state between its input and output (no deep copy per frame), so store
   selectors stay cheap at 60 frames per second.
2. `Combatant` carries `attackRangeCells` and `attackDelayMs`; `Derived` carries `weightLimit`, `maxHp`, `maxSp`.
3. `createCharacter` puts the new character into a one-member party (stage 2's `setTargetMap` speaks of "the
   character's one-member party"); that party's `town` starts as `prontera`. Stage 3 plays with that one party.
4. `PartyActivity` is a discriminated union on `kind`; Task 7 defines its full list of variants.
5. `GameData` gives `skill(id)`, `item(id)`, `mob(id)`, `job(name)`, `spawnsOn(map)`, `warpsFrom(map)`,
   `shops()`, `map(name)` or equivalents.
6. `attack` events carry `outcome` values that tell a miss, a critical and a normal hit apart, and monsters'
   combatant ids are unique inside an encounter.
7. Drops of equipment become an `EquipmentPiece` in `account.storage.pieces`; plain items go to `stacks`.

## Conflicts with other plans, for the consistency review

1. **Time between fights.** Stage 2 Task 10 uses `walkableCells ÷ spawn count × 40 ms`, clamped to 2–60 s: 25.9 s
   between monsters on `prt_fild08`. Task 7 here uses the distance to the nearest monster: 3.8 s on the same map.
   One must go; this plan's is the one with a reason behind the number. Stage 4's joiner formula builds on it.
2. **Cast time, after-cast delay, SP cost and timed buffs** are listed under stage 5 in the roadmap, but a Mage or
   an Acolyte cannot be played in stage 3 without them. Task 6 builds the small form (`skills/pipeline.ts`,
   `statuses/registry.ts`); stage 5 must extend those files, not start new ones.
3. **Contract A4 says `parseSave(text): GameState`;** stage 2 returns a result object. This plan follows stage 2.
4. **Design 9 calls the in-app APK download "Orca's method";** Orca opens the release page in a browser. See
   Task 11.


## Resolved in the consistency review (2026-11-20)

Conflicts 1–4 above are settled: stage 2 now defines the crowding functions with this plan's formula; the roadmap
says stage 3 builds the small skill pipeline and stage 5 extends it; contract A4's `parseSave` returns a result
object; contract A7 records that the app downloads the APK itself. "Needs from earlier stages" items 1–7 are now
written into the stage 2 plan (Tasks 5, 9, 10, 12).
