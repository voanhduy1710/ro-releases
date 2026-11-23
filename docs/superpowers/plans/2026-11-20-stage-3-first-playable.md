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

## Checked against stage 2 on 2026-11-21

Checked against the code in `packages/game-core` (664 tests), `packages/game-data`, `tools/sim`, the generated data
and `assets-out`. Each line is one correction made in this file.

1. **Owner gate removed for this run** (owner's instruction 2026-11-21): mockups are still made and saved, but the
   screens are built from the plan's default look without waiting and marked "for owner's review" (Tasks 4, 8).
2. "Needs the owner" now says which tasks need nothing from the owner and what blocks the rest.
3. Every task heading carries a recommended model; "Order and parallel work" corrected (Task 5 does not need
   Task 3; all game-core work is one agent at a time; the game-data split comes first).
4. `advance(state, data, dtMs, watch?, { collectEvents })`: `watch` filters events by party, a fraction of `dtMs`
   is dropped (the loop keeps the remainder), catch-up slices pass `collectEvents: false` (Task 5).
5. Event list fixed: stage 2 has `attack`, `death`, `encounterStart`, `encounterEnd`, `exp`, `expLoss`, `levelUp`,
   `drop`. `expLoss` exists (the plan's new `expLost` is dropped); `attack` / `death` carry `partyId`; `death`
   names a combatant `id`; `exp` names the character, not the monster (Tasks 6, 8a).
6. An `attack` event is the moment the blow lands, and a swing lasts `attackMotionMs` (half of `attackDelayMs`;
   `Job.baseAttackDelay` is that swing time). Animation lengths in Tasks 3 and 8a changed from "attack delay".
7. HP and SP during a fight live only in the `Encounter`, which screens may not read: the new events must carry
   the resulting HP / SP (Task 6), and the bars are drawn from events (Task 8a).
8. Stand-in `restoreAfterFight` (full heal after every fight, `engine/advance.ts`) is replaced in Task 6; its
   death half in Task 7. Exp to the first fighter only and first-living targeting stay until stage 4 Task 2
   (harmless with one character).
9. Statuses: `Combatant.statuses` is `Record<name, CombatantStatus>` with `endsAtMs` (not a list with
   `untilMs`); fighters are rebuilt for every fight, so buffs that outlast a fight need `Character.statuses`
   (Task 6).
10. `SkillRule` keeps stage 2's `id`; `chooseAction` takes the `Character` (a `Combatant` has no skills, rules
    or carried items) (Task 6).
11. Passive skills go through `passiveAdjustments` (`derive/passives.ts`) and the two mastery extension points
    in `combat/physical.ts`; they are not new files (Task 6).
12. Weight and death penalty already exist (`Derived.weightLimit` / `weightCarried`, `deathPenalty`): Task 6
    uses them; `items/weight.ts` and `fight/death.ts` are dropped from its file list.
13. First Aid is a quest skill that `learnSkill` refuses; Basic Skill must be learnable and at level 9 before
    the 1st-job tree opens (`effectiveTree`). Both decided in Tasks 6 and 9.
14. **Arrows:** decided in Task 6 — `Character.ammo` (an item id) and a new `equipAmmo` command; `createNewGame`
    starts with `unlockedArrows: [1750]` (stage 2 starts it empty and ammunition could not be worn at all).
15. Save: stage 3 changes the shape of `GameState`, so `CURRENT_SAVE_VERSION` (in `save/migrate.ts`) goes to 2
    with a migration and `save/validate.ts` learns the new fields (Tasks 6, 7, 9, 10).
16. `advance` only knows fights and `nextEncounterAtMs`: every new activity (resting, travelling, restocking)
    must carry its own due time in the state and be added to `dueAtOf` (Tasks 6, 7).
17. `startEncounter(players, monsters, nowMs, data)`; the approach time is added to the monster's entry in
    `Encounter.next` (Task 6). `Encounter.nowMs` is the time of the last action.
18. File lists of Tasks 6 and 7 now name the stage 2 files they change.
19. Crowding: `effectiveCount`, `crowding`, `searchMs`, `pickMonster`, `hasMonsters` exist in
    `world/crowding.ts`; `pickMonster` may return `undefined`; `pickEncounter(map, rng, data)` returns a list.
20. `setPartyMap { partyId, map }` replaces `setTargetMap { characterId, map }`; the callers to change are
    listed (benchmark, simulator, three test files) (Task 7).
21. **Towns:** 17 town maps hold a Wild Rose (id 1261) and stage 2 accepts them as farming maps. Decided in
    Task 7: `setPartyMap` refuses a town; farmable maps are 326, not 343 (Tasks 7, 8c).
22. `GameData` has `shopsOn(map)` and no way to list all maps or shops: Task 7 adds `maps()` and `shops()`.
    Shop prices are `ShopItem.price` (equal to `Item.buy` in all 186 shops today).
23. `setRates` accepts 0 to 100,000; refusing 0 is the app field's own rule (Task 8c). No command turns
    `settings.debug` on: Task 7 adds `setDebug`.
24. `@ro-idle/game-data`'s index re-exports the Node loaders (`node:fs`, `import.meta.url`) and game-core
    imports values from it, so Metro cannot bundle game-core as it stands: Task 2 moves the loaders to
    `@ro-idle/game-data/node` first.
25. `GameDataFiles` has 20 files including `statuses.json`; the manifest's real shape and the gender mapping
    (`'Male'` → `m`) are written into Task 2.
26. `createCharacter` exists as a command and makes the one-member party itself (Task 9).
27. `parseSave`: a paste cut at a length that is not a multiple of 4 comes back as `notBase64`, which the plan
    mapped to "not a save"; `importSave` now decides by the `H4sI` start (Task 10).
28. Hermes: determinism and speed self-test added to Task 5, save round trip to Task 10, both repeated on the
    phone in Task 12 (stage 2 ran only on Node).
29. Time between fights (1.4 s on `pay_dun00`): looked at in Task 7's simulator step and Task 12's playtest;
    the formula is not changed, only the tunables may be.
30. pnpm 11 keeps settings in `pnpm-workspace.yaml` (there is no `.npmrc`); test count is 664 (Task 1).
31. "Needs from earlier stages" 1–7: each is now "exists as …" or a named step.

**Still open** (could not be settled from the code):

- 60 of the 326 farmable maps have no warp route from Prontera. Most are quest, PvP and training maps, but
  some are real (`moscovia`, `ayo_dun01`, `alde_dun04`, `gld_dun01`–`04`); Kafra and NPC travel come in stage 4
  Task 10. Until then they show as not reachable.
- Whether `npc` warps that ask for zeny, items or quest progress should count as free connections (`Warp.via`
  does not say what the NPC asks).
- Whether Metro resolves the workspace packages as they are (`exports` pointing at `.ts` sources, imports with
  the `.ts` extension, `fflate`). Proved or fixed in Task 2's first run on the emulator.
- Whether game-core gives identical results on Hermes (it uses `Math.sqrt`, `Object.hasOwn`, typed arrays,
  `String.fromCharCode.apply`). Task 5's self-test answers it.
- How buffs change a fighter's numbers in the middle of a fight (`Combatant` values are final for the fight);
  Task 6 names a default, the implementer may find a better seam.
- Owner's review, after the build: the look of the screens, First Aid given at creation, plain Arrow unlocked
  from the start, towns refused as farming maps.

## Needs the owner

**Owner's instruction for this run (2026-11-21): owner decisions do not block.** Where a step waited for an
approval, the plan's default is built and marked for review afterwards.

| Tasks | Needs from the owner |
|---|---|
| 2, 3, 4, 5, 6, 7, 8, 9, 10 | **Nothing — can start now.** |
| 1 | Nothing for the tools, the app skeleton, the key and the installer check on the emulator. The phone half of the installer check waits for step 4 and may be done as late as Task 12. |
| 11 | Code and unit tests: nothing. The first step (real download) and the emulator check wait for steps 2 and 3. |
| 12 | Steps 2, 3 and 4. |

1. **Review the mockups and the built screens** (Tasks 4, 8) — afterwards, not before. Changes asked for become
   follow-up points in `Task list.md`.
2. **Create a read-only GitHub token** for the update check: fine-grained personal access token, repository
   `voanhduy1710/ro-mobile-game` only, permission *Contents: read*, longest expiry offered. Save it as
   `C:\rAthena\secrets\update-token.txt` (one line). When it expires the popup stops working until a build with a
   new token is installed by hand.
3. **Put the push token back** (`C:\rAthena\PAT`, design open point 4; missing since 2026-11-20) — `gh release
   create` needs it or a `gh auth login`.
4. **Phone steps:** enable developer options + USB debugging once; plug the phone in for Task 1 and Task 12; on the
   first in-app update, allow "Install unknown apps" for RO Idle when Android asks.
5. **Back up the signing key** made in Task 1 (`secrets/android-release.keystore` + `secrets/android-signing.env`)
   somewhere outside this PC. If it is lost, no later APK can update the installed one.
6. The installs on this PC go ahead without asking (JDK 17, Android SDK command-line tools, an emulator image,
   about 6 GB); `docs/dev-setup.md` lists them so the owner can remove them.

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

- **First, alone (minutes):** Task 2's first step, the game-data loader split. It touches import lines in
  game-core's test loader and in the tools, so it is done before anything else starts.
- **Then three tracks at once:**
  - **Track A (app):** 1 → 2 → (3 and 5 in parallel; both need only 2) → 8 → 9 (app half) → 12.
  - **Track B (rules, game-core, one agent at a time because the tasks change the same files —
    `engine/advance.ts`, `state/types.ts`, `engine/command-types.ts`, `save/migrate.ts`):** 6 → 7 → 9 (game-core
    half: `changeJob`). Needs only stage 2; runs beside Track A tasks 1–5.
  - **Track C (look):** 4. Extraction and mockups start at once (they need `assets-out` and the RO client
    folder); the UI kit half needs Task 1.
- Task 8 needs 3, 4, 5, 6, 7 (mockups made, not approved). Tasks 8a / 8b / 8c can be built by three agents at
  once.
- Tasks 10 and 11 can run in parallel with 8 and 9 once Task 5 is done. Task 10's old-save test needs the save
  shape of Tasks 6, 7 and 9 to be final. Task 11's code needs nothing from the owner; its live checks do.
- Task 12 is last and needs the owner's token, push token and phone.

## Global Constraints

- Contract Part A applies in full. game-core stays pure: no clock, no `Math.random()`, no React, integer maths where
  the reference uses it. Every new tunable goes into `packages/game-core/src/tuning.ts` with "owner's rule" or
  "builder's call" in its comment.
- Tunables are written in CAPITALS in this plan so they stand out; in code they are camelCase fields of stage 2's
  `tuning` object (`SEARCH_PATH_FACTOR` → `tuning.searchPathFactor`).
- Screens contain no game rules and never look inside an `Encounter`; they draw from `GameEvent`s and `GameState`.
- Every change to the shape of `GameState` (Tasks 6, 7, 9) goes into the one migration from save version 1 to 2 in
  `save/migrate.ts` and into `save/validate.ts`. After 0.1.0 is released, each change is a new version.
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

### Task 1: Android tools, app skeleton, signed APK, installer check — difficulty 6/10 (Fable)

**Files:** `pnpm-workspace.yaml`, `.gitignore`, `secrets/` (git-ignored), `apps/mobile/{package.json,app.json,app.config.js,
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
- [ ] Set `nodeLinker: hoisted` in `pnpm-workspace.yaml` (builder's call: the layout React Native's Gradle and
  Metro expect; pnpm 11 keeps its settings there, this repo has no `.npmrc`, and native packages that run install
  scripts must be added to `allowBuilds`). `pnpm config get node-linker` says `hoisted`;
  `pnpm install && pnpm test && pnpm typecheck` still pass (664 tests after stage 2).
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
  The emulator half closes this task; the phone half needs the owner's phone and may wait until Task 12 (mark it
  ⚠️ in `Task list.md` until done).
- [ ] Commit.

### Task 2: Data and art into the app — difficulty 5/10 (Sonnet)

**Files:** `apps/mobile/scripts/copy-game-assets.mjs`, `apps/mobile/assets/game/` (generated),
`apps/mobile/src/data/{game-data.ts,asset-index.ts,map-names.ts}`, tests beside;
`tools/asset-extract/src/tables.ts` (+ `cli.ts`), `packages/game-data/{package.json,src/index.ts,src/bundle.ts}`,
and the import lines of the Node loaders' users (`packages/game-core/src/data/test-data.ts`, `tools/sim`,
`tools/asset-extract`, `tools/data-import`).

**Interfaces:**
- Consumes: `createGameData(files: GameDataFiles): GameData` (exists, `game-core/src/data/game-data.ts`).
  `GameDataFiles` (`game-data/src/files.ts`) has 20 keys, `statuses.json` among them; `createGameData` reads 17
  of them (all but `pets.json`, `homunculus.json` and `mercenaries.json`, which the bundle may leave as empty
  values until stage 6 to save size — builder's call). `assets-out/manifest.json`, real shape:
  `monsters[AegisName] = { id, sprite, resolvedBy, json, image }` (939 names over 570 sheets),
  `items[itemId] = { aegisName, resolvedBy, image }`, `players.bodies['<Job>_<m|f>'] = { job, gender, json,
  image }` (84), `players.heads['<style>_<m|f>'] = { style, gender, json, image }` (62: styles 1–31).
- Produces:
  - **The loader split (first step, before any other task):** `packages/game-data/src/index.ts` no longer
    re-exports `load.ts`; `package.json` gets `"exports": { ".": "./src/index.ts", "./node": "./src/load.ts",
    "./bundle": "./src/bundle.ts" }`. Why: `load.ts` imports `node:fs` and uses `import.meta.url`, and game-core
    imports values (`STATS`, `BONUS_SHAPES`) from the index, so today every bundle of game-core drags the Node
    loaders in.
  - `pnpm assets:extract tables` → `assets-out/tables/map-names.json` (`{ [mapName]: displayName }`, read from the
    client's `data\mapnametable.txt`). Why: `maps.json` has only internal names (`prt_fild08`).
  - `packages/game-data/src/bundle.ts`: `export const gameDataFiles: GameDataFiles` built from static JSON imports
    (no `fs`), for Metro and the web build; reached only as `@ro-idle/game-data/bundle`, never from the index (Node
    tools must not load 8.9 MB of JSON by accident). The Node loaders keep their code and move to `/node`.
  - `copy-game-assets.mjs`: copies sheets, sprite JSON, icons and tables into `apps/mobile/assets/game/` and writes
    `asset-index.generated.ts` with one static `require` per file. Runs before `mobile:start` and `mobile:apk`.
  - `getGameData(): GameData` (built once, memoised).
  - `assetIndex`: `monsterSheet(aegisName): SheetRef | null`, `bodySheet(job, gender): SheetRef | null`,
    `headSheet(style, gender): SheetRef | null`, `itemIcon(itemId): number | null`, where
    `SheetRef = { image: number; json: SheetJson }` (`number` = Metro asset id) and `SheetJson` is the type from
    `tools/asset-extract/src/sprite/sheet.ts`, moved to `packages/game-data/src/types/sheet.ts` so the app can
    import it. `gender` here is the state's `Character['gender']` (`'Male' | 'Female'`); the index maps it to the
    files' `m` / `f`. `job` is the job name as in `jobs.json` (`Swordman`).
  - `mapDisplayName(map: string): string` (falls back to the internal name).

- [ ] **First step, alone:** the loader split. `pnpm test && pnpm typecheck` pass (664 tests) and
  `pnpm sim --job Swordman --level 30 --stats str=35,agi=20,dex=20 --weapon Blade_ --map pay_dun00 --hours 1`
  still runs.
- [ ] Tests (node, against the real generated files): `gameDataFiles['mobs.json'].length === 1004`;
  `gameDataFiles['statuses.json'].length` is above 0 and `createGameData(gameDataFiles).status('Blessing')` is set
  (take the name from the file if the spelling differs);
  `assetIndex.monsterSheet('ANUBIS')` has 33 sprites and an `idle` action of 7 frames at 62.5 ms;
  `monsterSheet('EMPELIUM')` is `null`; `itemIcon(501)` is set; `bodySheet('Swordman','Male')` is set and its
  first idle frame has anchor `[1, -56]`; `headSheet(31,'Female')` is set and `headSheet(32,'Female')` is `null`;
  `mapDisplayName('prt_fild08')` is not `'prt_fild08'`.
- [ ] Implement; run the copy script; the app starts on the emulator and logs `1004 monsters, 570 monster sheets`
  and `createNewGame(1).version` — the first time game-core runs under Metro and Hermes. If Metro cannot resolve
  the workspace packages (`exports` pointing at `.ts` sources, `.ts` import endings, `fflate`), fix it in
  `metro.config.js` and write the fix into `docs/dev-setup.md`; game-core's sources are not changed for it.
- [ ] **Measure (risks 3 and 6):** release APK size, cold `mobile:apk` time, launch-to-first-screen on the phone.
  Write the three numbers into `docs/dev-setup.md`. If the APK is over 200 MB or start is over 3 s: stop and apply
  the fallback — sheets for monsters that appear in no `spawns.json` entry are left out (they cannot be met), and
  the game JSON is loaded lazily per file. Re-measure.
- [ ] Commit.

### Task 3: Sprite renderer — difficulty 7/10 (Fable)

**Files:** `apps/mobile/src/render/{sheet-math.ts,action-map.ts,sprite-cache.ts,SpriteView.tsx,DamageNumber.tsx,
Placeholder.tsx}`, `apps/mobile/app/debug/sprites.tsx`, tests beside the `.ts` files.

**Interfaces:**
- Consumes: `SheetRef`, `SheetJson` (Task 2). Sheet format: `tools/asset-extract/README.md`, "Sheet format".
- Produces:
  - `pickAction(sheet: SheetJson, group: string, facing: number): SheetAction | null`
  - `frameIndexAt(action: SheetAction, elapsedMs: number, mode: 'loop' | 'once', durationMs?: number): number` —
    `durationMs` stretches the whole action (attacks play in the attacker's real swing time, `attackMotionMs`,
    which is half of the time between two attacks: a character's from `computeDerived(...).attackMotionMs`, a
    monster's from `data.mob(mobId).attackMotion`).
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
  view); idle and sit show frame 0 only (the other frames are head turns). Stage 2's `attack` event is the moment
  the blow lands (the swing began `attackMotionMs` earlier, and nothing announces a swing): the app starts the
  attack animation when the event arrives and shows the number at `hitFrameMs`, so pictures trail the engine by
  less than one swing and the engine needs no extra event.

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

### Task 4: UI kit from RO's window art; mockups — difficulty 5/10 (Sonnet)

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

- [ ] Extract the UI art; open each mockup in a browser; save a screenshot of each to
  `docs/mockups/stage-3/<screen>.png` (git-ignored, they contain art) and send them to the owner.
- [ ] **No gate in this run** (owner's instruction 2026-11-21): the mockups as made are the default look, and
  Task 8 builds from them without waiting. Add one line to `Task list.md`: "⚠️ Mockups and screens of stage 3 built
  on the plan's default — for owner's review". Changes the owner asks for later are made in the mockup first, then
  in the screen.
- [ ] Component tests (vitest + happy-dom + react-native-web): `RoBar` at 50 / 200 has a fill of 25% width;
  `RoButton` calls `onPress` once and not when `disabled`; `RoItemIcon` with no art shows the item's name;
  `RoList` with 50,000 rows mounts fewer than 40 row components.
- [ ] Emulator, screen **Debug → UI kit**: every component visible once, text readable at the phone's default
  font size, buttons at least 44 dp high.
- [ ] Commit.

### Task 5: Store and game loop; background and foreground — difficulty 5/10 (Fable)

**Files:** `apps/mobile/src/store/{game-store.ts,game-loop.ts,feed.ts,elapsed.ts}`, tests beside;
`apps/mobile/app/_layout.tsx`, `apps/mobile/app/debug/self-test.tsx`,
`packages/game-core/src/engine/self-test.ts` (+ test).

**Interfaces:**
- Consumes (all exist in stage 2):
  `advance(state, data, dtMs, watch?: readonly PartyId[], options?: { collectEvents?: boolean })` — only parties
  in `watch` report events; `dtMs` is cut to whole milliseconds; the state returned shares every part that did not
  change, so selectors stay cheap. `applyCommand(state, data, command): { state, error }` — a refused command
  returns the very state it was given. `createNewGame(seed)` — the app picks the seed (wall clock) once per new
  game. `runBenchmark(data, nowMs)`.
- Produces:
  - `useGame` (zustand): `{ state: GameState; data: GameData; feed: FeedEntry[]; watchPartyId: PartyId;
    dispatch(command: Command): CommandError | null; step(realDtMs: number): void;
    replaceState(state: GameState): void }`.
    `step` calls `advance(state, data, whole, [watchPartyId])`, where `whole` is the whole milliseconds of
    `realDtMs` plus the fraction kept from the frame before (frame times are fractions; `advance` would drop them
    and the game would run slow).
  - `FeedEntry = { atMs: number; event: GameEvent }`; the feed keeps the newest 200.
  - `elapsedSince(lastWallMs: number, nowWallMs: number): number` — never negative.
  - `planFrame(dtMs: number): { kind: 'frame'; dtMs: number } | { kind: 'catchUp'; gapMs: number }` — a gap above
    `FRAME_DT_MAX_MS = 250` is a catch-up.
  - `runCatchUp(gapMs: number, onProgress: (doneMs: number) => void): Promise<{ coveredMs: number }>` — stage 3
    stand-in for `catchUp`: `advance` with `{ collectEvents: false }` in slices of 60 s of game time, yielding to
    the UI every 50 ms of work,
    stopping after `CATCHUP_REAL_BUDGET_MS = 8_000` of real work (builder's call). What was not covered is dropped
    and the dialog says so ("away 9 h 10 min, calculated 6 h 02 min — full offline progress comes in 0.2.0").
  - Loop: `requestAnimationFrame`; stops when `AppState` is not `active`; on return calls `planFrame` with the
    wall-clock gap.
  - `selfTest(data): string` in game-core (pure): a new game with seed 1, a fixed list of commands (create a
    character, debug level 30 Swordman, a Blade, `pay_dun00`), one game hour of `advance` in a single call, then
    `serializeSave` of the result. A Node test pins the text's length and a checksum of it, and proves that 3,600
    calls of 1,000 ms give the same text.

- [ ] Tests: `elapsedSince(1000, 400)` is 0 (Review Focus 2); `planFrame(16)` is a frame, `planFrame(251)` a
  catch-up; three `step(16.4)` calls hand `advance` 16, 16 and 17; `dispatch` of a refused command leaves `state`
  identical (same reference) and returns the error;
  after 250 events the feed has 200 and the oldest is event 51; with a fake clock, `runCatchUp(3_600_000)` calls
  `advance` 60 times with 60,000 and reports `coveredMs` 3,600,000; with a fake clock that burns the budget it
  stops early and reports less.
- [ ] Implement. Emulator: a debug line shows game clock and frames per second; put the app in the background for
  2 minutes, return: the clock jumped by about 120,000 ms and a "while you were away" dialog appeared.
- [ ] **Hermes proof (stage 2 ran only on Node; contract A2 promises the same result on phone, exe and PC):**
  emulator, release build, **Debug → Self-test**: the text of `selfTest` has the length and checksum the Node test
  pinned, and `runBenchmark(data, Date.now)` shows its fights and milliseconds (Node on this PC: 8 game hours in
  about a quarter of a second). Write both into `docs/dev-setup.md`. A difference is a blocker: find the
  operation that differs and fix it in game-core with a test. If 8 game hours take more than 2 s on the phone,
  lower the catch-up promise in the away dialog, not the rules.
- [ ] Commit.

### Task 6: Rules — skills, rule list, consumables, weight, sit and regen, death — difficulty 8/10 (Fable)

**Files (game-core), new:** `src/skills/{pipeline.ts,novice.ts,swordman.ts,mage.ts,archer.ts,acolyte.ts,
merchant.ts,thief.ts}`, `src/statuses/{registry.ts,buffs.ts}`, `src/rules/{skill-rules.ts,rest.ts}`,
`src/items/consumables.ts`, `src/fight/approach.ts`, tests beside.
**Changed (exist from stage 2):** `src/fight/{step.ts,hooks.ts,encounter.ts,targeting.ts,events.ts}`,
`src/engine/{advance.ts,commands.ts,command-types.ts,new-game.ts,fighter.ts}`,
`src/derive/{passives.ts,derived.ts,weight.ts}`, `src/combat/{physical.ts,combatant.ts}`,
`src/equipment/worn.ts`, `src/state/types.ts`, `src/save/{migrate.ts,validate.ts}`, `src/tuning.ts`,
`src/index.ts`; `tools/sim/src/{build-character.ts,options.ts,report.ts}`.

**What stage 2 already has, and where this task plugs in:**
- A player's turn is `takeNextAction` in `fight/step.ts`: today always a normal attack, then
  `enc.next[id] = followingActionAt(...)`. This task puts `chooseAction` there; a cast is one more entry in
  `Encounter.next` (the skill lands at cast end, the next action comes after the after-cast delay or the attack
  delay, whichever is later).
- `tickStatuses(enc, nowMs)` in `fight/hooks.ts` is empty and is called before every action: this task fills it.
- `SkillContext` is fixed by contract A9: `{ enc, data, rng, caster, target, skill, level, nowMs, emit }`. Damage
  comes from stage 2's `physicalDamage(..., options)` with a `SkillUse` (`combat/skill-use.ts`) and
  `magicalDamage`.
- Passive skills: `passiveAdjustments()` in `derive/passives.ts` returns nothing yet and `computeDerived` already
  folds its fields in. Give it the character and the weapon held; add a field for what it lacks (attack range for
  Vulture's Eye). Sword and Two-Handed Sword Mastery, Demon Bane and Divine Protection go in at the "EXTENSION
  POINT (stage 3)" comments of `combat/physical.ts`. No new file for passives. `playerFighter`
  (`engine/fighter.ts`) remembers fighters by job, levels, `skills` and gear: anything new that changes a
  fighter's numbers (ammunition, statuses) must join that check.
- `restoreAfterFight` in `engine/advance.ts` (full heal after every fight) is stage 2's stand-in. Replace it:
  after a won or timed-out fight the HP and SP the fighters have left in the encounter are written back to the
  characters. After a lost fight the full heal stays, marked "until Task 7", which replaces it with the trip to
  town.
- `advance` knows only two due times (`dueAtOf`: the next action of a fight, or `nextEncounterAtMs`). Sitting
  must be a point in game time in the state too, or the result depends on how time is sliced: this task adds
  `PartyActivity` `{ kind: 'resting'; sinceMs: number; nextTickAtMs: number }` and its branch in `dueAtOf`.
- Exp still goes to the first fighter and targets are still the first living one (stage 4 Task 2 owns both).

**Interfaces — produces (stage 5 extends these, it does not replace them):**
- `SkillHandler = { use(ctx: SkillContext): void }`, `registerSkill(skillId: number, handler: SkillHandler)`,
  `hasSkillHandler(skillId: number): boolean`.
- `castTimeMs(skill: Skill, level: number, dex: number): number` = `castTime × (150 − DEX) / 150`, floor, 0 from
  DEX 150 (Pre-Renewal). After-cast delay and SP cost come straight from `skills.json`
  (`Skill.castTime[level − 1]`, `Skill.afterCastDelay[level − 1]`, `Skill.requires.spCost[level − 1]`,
  `Skill.requires.zenyCost[level − 1]`).
- `StatusHandler` + `registerStatus(name: string, handler: StatusHandler)`. Stage 2's shape stays:
  `Combatant.statuses: Record<string, CombatantStatus>`, keyed by status name; this task fixes
  `CombatantStatus = { endsAtMs: number; level: number }`. Stage 3 registers only plain timed buffs.
  Fighters are rebuilt from the character for every fight, so a buff would end with the fight: add
  `Character.statuses: Record<string, CombatantStatus>` (contract A9 allows the field, with a migration), copied
  into the fighter when a fight begins and written back when it ends; statuses past `endsAtMs` are dropped then.
  A buff changes the fighter's numbers by rebuilding it from `computeDerived` plus the status handlers' changes,
  keeping HP, SP and schedule, the way `putChangedCharacter` (`engine/command-kit.ts`) already does for gear
  (builder's call; the implementer may choose a better seam, the tests below decide).
- `SkillRule = { id: string; when: RuleCondition; then: RuleAction }` (stage 2's type has only `id`, "fields fixed
  in stage 3"; `id` stays so the editor can reorder and delete) with
  `RuleCondition = { kind: 'always' } | { kind: 'selfHpBelow'; percent: number } | { kind: 'selfSpBelow'; percent:
  number } | { kind: 'selfSpAtLeast'; percent: number } | { kind: 'monstersAtLeast'; count: number } |
  { kind: 'selfLacksStatus'; status: string }` and
  `RuleAction = { kind: 'skill'; skillId: number; level: number } | { kind: 'item'; itemId: number } |
  { kind: 'sit' } | { kind: 'attack' }`.
- `chooseAction(character: Character, actor: Combatant, encounter: Encounter | null, data: GameData): RuleAction`
  — reads `character.skillRules`, `character.skills` and `character.carried` (a `Combatant` has none of them) and
  the fighter's HP, SP and statuses. First rule whose condition holds and whose action is possible (enough SP,
  item carried, skill learned, not in after-cast delay); `sit` is only possible between fights; nothing matches →
  `{ kind: 'attack' }`.
- Weight exists: `Derived.weightLimit` and `Derived.weightCarried` (`derive/weight.ts`), both in the tenths
  `Item.weight` uses; worn pieces count. New here only: `weightState(derived): 'ok' | 'over50' | 'over90'`.
- `approachMs(mob: Mob, targetRangeCells: number): number` =
  `max(0, min(targetRangeCells, ENGAGE_MAX_CELLS) − mob.attackRange) × mob.walkSpeed`; a monster with
  `mob.behavior.canMove: false` never arrives (it attacks only a target already inside its range).
  `targetRangeCells` is the fighter's `attackRangeCells` (exists) or the skill's range. Applied in
  `startEncounter(players, monsters, nowMs, data)`: the monster's first entry in `Encounter.next` is that much
  later (no entry at all for one that never arrives).
- New events: `skillUsed`, `itemUsed`, `sat`, `stood`, `regen`. Stage 2 already has `attack`, `death`,
  `encounterStart`, `encounterEnd`, `exp`, `expLoss`, `levelUp`, `drop` — the exp lost by dying is `expLoss`, no
  second event. Each new event carries `atMs`, `partyId`, the combatant or character id and the HP and SP left
  (`hp`, `sp`), because the screens may not read the encounter and stage 2's `attack` only tells `targetHp`.
  New commands: `setSkillRules { characterId, rules }`, `resetStats { characterId }`,
  `resetSkills { characterId }` (free and unlimited, design 6.1), `equipAmmo { characterId, itemId | null }`.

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
- **Basic Skill and First Aid (builder's call, for owner's review):** Basic Skill is registered as a passive so
  it can be learned; stage 2's `learnSkill` opens the 1st-job tree only after its 9 points are spent, as RO does.
  First Aid is a quest skill (`flags: ['IsQuest']`) and `learnSkill` refuses it (`not-learnable`): every new
  character gets it at level 1 from `createCharacter` (the migration gives it to existing ones).
- **Arrows (decided here, builder's call, for owner's review).** Stage 2 cannot wear ammunition through commands:
  `equip` takes a piece, and ammunition is stored as a stack. The design makes an unlocked arrow type unlimited
  and weightless, so an arrow is not a piece at all: new field `Character.ammo: number | null` (an item id) and
  command `equipAmmo { characterId, itemId | null }`, refused unless the item is in `account.unlockedArrows` and
  `canWear` accepts it for the weapon held (errors `rule: notUnlocked`, `rule: wrongAmmo`). `wornPieces`
  (`equipment/worn.ts`) builds the `ammo` entry from `Character.ammo` instead of `equipment.ammo`; `toCombatant`
  sets `outOfAmmo` when `ammo` is null; `weightCarried` leaves ammunition out; nothing is consumed.
  `createNewGame` starts `unlockedArrows` as `[1750]` (Arrow; stage 2 starts it empty); the migration adds 1750
  and turns a worn `equipment.ammo` piece into `ammo`. Taking the bow off clears `ammo`. The simulator's
  workaround (`tools/sim/src/build-character.ts` builds an arrow piece by hand) is replaced by the command.
  Arrows that drop still go to the stacks and can be sold. Stage 5 brings the craft-once unlock for the other
  types.
- **Sit and regen (owner's rule):** no regeneration standing or fighting. `SIT_REGEN_DELAY_MS = 10_000`, then every
  1,000 ms `SIT_REGEN_PERCENT_PER_SEC = 4` percent of max HP and of max SP (at least 1 point). The character stands
  when both are full. Increase HP Recovery and Increase SP Recovery each add
  `RECOVERY_SKILL_BONUS_BP_PER_LEVEL = 20` (0.2 percentage points per level → 6% per second at level 10)
  (builder's call).
- **Weight (builder's call, after RO):** at 50% or more of the limit sitting gives no regeneration; at 90% or more
  the character cannot attack or use skills. Arrows weigh nothing.
- **Death (single character in this stage):** the penalty exists — `deathPenalty` in `rewards/exp.ts`, applied
  by `advance` after a lost fight, reported as `expLoss`: 1% of the exp needed for the current base level and job
  level, never below 0, nothing for Novices, nothing at the highest level. Do not rebuild it; the tests below run
  it through `advance` as a regression. New here: the party is then in town at once, as with RO's save point;
  Task 7 heals it and sends it back.
- **Ranged free time (design 6.2):** a fight starts at the character's attack or skill range; the monster needs
  `approachMs` before its first attack.

- [ ] Tests, real values: Bash level 10 costs 15 SP and level 5 costs 8 (from `skills.json`); Fire Bolt level 5
  costs 20 SP, has cast time 3,500 ms and after-cast delay 1,800 ms, and with DEX 30 `castTimeMs` is 2,800; First
  Aid costs 3 SP and heals 5; Mammonite level 10 takes 1,000 zeny and is refused with 999; Heal level 10 on a
  level 50 character with INT 30 heals `floor((50 + 30) / 8) × (4 + 8 × 10)` = 840.
- [ ] Tests, stage 2 seams: after a won fight the character's `hp` in the state is what the fighter had left
  (not the maximum); a new character knows First Aid; a Swordman with 8 points in Basic Skill is refused Bash
  (`not-on-tree`) and with 9 learns it; Owl's Eye 10 adds 10 DEX in `computeDerived` and changes the remembered
  fighter; Blessing cast in one fight is still on the character in the next and gone after its `endsAtMs`;
  `equipAmmo` of 1750 with a bow clears `outOfAmmo`, is refused with a sword and for an item not unlocked;
  one hour of `advance` with a rule list, potions and sitting gives the same state in 1 call and in 3,600.
- [ ] Tests, save: `CURRENT_SAVE_VERSION` is 2; a version 1 save made by stage 2 (keep one as a fixture text)
  loads, has `ammo: null`, `statuses: {}`, First Aid and `unlockedArrows` with 1750; `shapeProblem` names a
  character without `ammo`.
- [ ] Tests, rule list: rules `[selfHpBelow 30 → item 501, always → skill Bash 10]` with HP 20% and one Red Potion
  → the potion; with no potion → Bash; with 5 SP → attack; a `sit` rule is ignored during a fight.
- [ ] Tests, rest: a character at 1 HP and 0 SP that sits at t = 0 has the same HP at t = 10,000, and is full and
  standing at t = 35,000; with Increase HP Recovery 10 HP is full at t = 27,000 (17 ticks of 6%); at 50% weight
  nothing regenerates.
- [ ] Tests, death (through `advance`; the values were checked against `exp.json`): at base level 98 with
  50,000,000 exp (needs 99,999,998) death leaves 49,000,001; a Swordman at job level 9 (needs 336) loses 3 job
  exp; with 2 exp left the result is 0; a Novice loses nothing; one `expLoss` event carries both amounts.
- [ ] Tests, approach: Poring (range 1, walk speed 400) against a bow of range 5 → 1,600 ms; against a sword → 0;
  a monster with `canMove: false` against range 5 never attacks.
- [ ] Implement; `pnpm sim --job Archer --level 20 --stats agi=20,dex=30 --weapon Bow --armor Arrow --map
  prt_fild08 --hours 2` (the simulator's `--armor Arrow` now goes through `equipAmmo`) shows kills per hour above
  the same character with the approach time switched off in the test — proves the free hits are counted. The
  simulator's report gains "time resting" beside "fighting" and "searching".
- [ ] Commit.

**As built (2026-11-21) — where the code differs from the text above, and what Task 7 plugs into:**
- Files: also `skills/{registry.ts,ids.ts,all.ts}` (the registry is not in `pipeline.ts`, so that job files and
  the pipeline do not import each other), `fight/{world.ts,damage.ts,status-changes.ts}`,
  `engine/{command-rules.ts,fight-world.ts}`, `save/migrate-v1.ts`.
- 36 skills have a handler: the 35 listed plus Basic Skill. Holy Light is registered but is a quest skill, so no
  character has it until something grants it.
- `SkillContext` gained `step`; `tickStatuses` takes it as a third argument (contract A9 updated).
  `CombatantStatus` gained an optional `hitsLeft` (Endure). `RuleAction` `skill` gained an optional
  `target: 'self' | 'enemy'` (Heal against Undead). `chooseAction` takes a fifth, optional argument (zeny, and
  whether items are still allowed this turn). `approachMs` gives `Infinity` for a monster that never arrives.
- More events than listed: `castStart`, `castCancel`, `skillDamage`, `heal`, `statusStart`, `statusEnd`.
  More commands: `carryItem { characterId, itemId, amount }` (storage ⇄ carried, with the weight check; restock
  can call its helper `changeStack` in `engine/draft.ts`), `debugSetSkill`, `debugUnlockArrow`.
- Being hit breaks a cast (the reference's rule); a caster that is being hit only finishes casts shorter than the
  monster's attack delay. Items take no time: up to `tuning.itemUsesPerTurn` (3) per turn.
- Distance: `Encounter.engageCells` and `fight/approach.ts`. A melee action waits until the monster has walked
  into reach; against a monster that will not come closer the character walks in (`closeIn`).
- Between fights only `sit` is acted on; item and skill rules wait for the next fight.
- **Seams for Task 7**, all in `engine/advance.ts`: `dueAtOf` (one line per activity), `doNext` (dispatch by
  `party.activity.kind`), `lookForNextFight` (the one place a party goes back to searching), `beginRest` /
  `restTick`, and `restoreAfterLoss` (marked UNTIL TASK 7: full heal at once after a lost fight - replace it with
  the trip to town). `save/validate.ts` has the table `ACTIVITIES` (kind → required fields); `save/migrate-v1.ts`
  is the one 1 → 2 step to extend. `buyPrice` / `sellPrice` (Discount, Overcharge) are in `skills/merchant.ts`.
  `takeZeny` and `changeStack` are in `engine/draft.ts`. Nothing sends a party to town when potions run out yet.
- Stage 2 expectations changed: a new character has `skills: { 142: 1 }` (First Aid); `createNewGame` is
  version 2 with `unlockedArrows: [1750]`; the "full HP after each fight" test became "HP is what the fighter had
  left"; the sample-migration tests carry an identity step for 1 → 2.

### Task 7: Rules — map loop, travel, town, shops, restock — difficulty 7/10 (Fable)

**Files (game-core), new:** `src/world/{map-graph.ts,town.ts}`, `src/party/{travel.ts,restock.ts,activity.ts}`,
`src/shop/shop.ts`, tests beside. **Changed (exist from stage 2):** `src/engine/{advance.ts,commands.ts,
command-types.ts,benchmark.ts}`, `src/data/game-data.ts`, `src/state/types.ts`, `src/fight/events.ts`,
`src/save/{migrate.ts,validate.ts}`, `src/tuning.ts`, `src/index.ts`; the tests that send `setTargetMap`
(`engine/advance.test.ts`, `engine/commands.test.ts`, `save/serialize.test.ts`); `tools/sim/src/build-character.ts`.
`src/world/crowding.ts` exists and is not changed.

**Interfaces — produces:**
- `GameData` gains `maps(): readonly GameMap[]` and `shops(): readonly Shop[]` (stage 2 has only `map(name)`,
  `spawnsOn(map)`, `warpsFrom(map)` and `shopsOn(map)`; the map picker, `townOf` and `buy` need the whole lists).
- `shortestRoute(data: GameData, from: string, to: string): string[] | null` — breadth-first over `warps.json`
  (`portal` and `npc` edges); the list excludes `from` and ends with `to`.
- `travelMs(route: string[]): number` = `route.length × TRAVEL_MS_PER_MAP` (`120_000`, owner's rule).
- `effectiveCount(spawn: Spawn): number` = `count` when `respawnMs` is 0, else
  `count × RESPAWN_REFERENCE_MS / (RESPAWN_REFERENCE_MS + respawnMs)` with `RESPAWN_REFERENCE_MS = 60_000`. Spawns
  with `boss: true` are left out (stage 6 owns them).
- `crowding(data, map): number` = sum of effective counts ÷ `walkableCells` (monsters per cell).
- `effectiveCount`, `crowding`, `searchMs`, `pickMonster` and `hasMonsters` exist in stage 2's
  `world/crowding.ts` with exactly the definitions above and below (checked 2026-11-21); this task uses them and
  does not redefine them. Stage 2 added two cases: a map of unknown size takes `tuning.searchUnknownMs` (10 s; no
  map with monsters is of unknown size today) and one with no monsters `searchMaxMs`.
  `searchMs(data, map): number`:
  **The crowding formula (builder's call):** the mean distance to the nearest
  monster at that density is `0.5 / √crowding` cells; a player walks a cell in 150 ms; real paths are not straight:
  `round(0.5 / √crowding × SEARCH_WALK_MS_PER_CELL × SEARCH_PATH_FACTOR)`, clamped to `SEARCH_MIN_MS = 500` …
  `SEARCH_MAX_MS = 30_000`. Tunables: `SEARCH_WALK_MS_PER_CELL = 150`, `SEARCH_PATH_FACTOR = 2`.
- `pickMonster(data, map, rng): number | undefined` — a monster id, weighted by effective count; `undefined` when
  the map has nothing to meet. Stage 2's `pickEncounter(map, rng, data): number[]` (`engine/spawn.ts`) calls it.
- `townOf(data, map): string | null` — the map with flag `town` that is fewest maps away (ties: alphabetical).
- `townShops(data, town): Shop[]` — shops on the town map and on maps within `TOWN_SHOP_HOPS = 1` warp of it that
  have no spawns (the Tool Dealers stand in indoor maps such as `prt_in`). A shop's price is `ShopItem.price`.
- `RestockRule = { itemId: number; amount: number }` (exists). `PartyActivity` in stage 2 is
  `{ kind: 'idle' } | { kind: 'fighting'; nextEncounterAtMs: number | null }`, and Task 6 added `resting`; from
  now on:
  `{ kind: 'idle' } | { kind: 'travelling'; route: string[]; arriveAtMs: number; to: 'map' | 'town' } |
  { kind: 'fighting'; nextEncounterAtMs: number | null } |
  { kind: 'resting'; sinceMs: number; nextTickAtMs: number } |
  { kind: 'restocking'; doneAtMs: number } | { kind: 'held'; reason: 'wipes' | 'restockFailed' }`.
  Every kind that ends by itself carries its time as a point in game time, and `dueAtOf` in `engine/advance.ts`
  gets a branch for each, so `advance` gives the same state however the time is sliced.
- New field `Party.location: string` — the map the party is on now (stage 2 has only `targetMap` and `town`);
  it starts as the party's town and the migration sets it to `targetMap ?? town`.
- Commands: `setPartyMap { partyId, map: string | null }` replaces stage 2's
  `setTargetMap { characterId, map }`, which had no travel and started the search at once; `null` sends the party
  home to its town. Remove `setTargetMap` and change its callers (the files listed above; the benchmark and the
  simulator send `setPartyMap` and step over the trip before they measure). Errors: stage 2's `unknownMap` and
  `noMonsters`, new `unknownParty`, `isTown`, `noRoute`.
  `setRestock { characterId, rules }`, `buy { itemId, amount }`, `sell { itemId, amount } | sell { pieceId }`,
  `setDebug { on: boolean }` (nothing in stage 2 turns `settings.debug` on; the app's Debug switch needs it).
  The rate setting keeps stage 2's `setRates { expRate, dropRate }` (whole numbers, 0 to 100,000).
- Events: `travelStarted`, `arrived`, `restocked { bought, zenySpent }`, `restockFailed { missing }`.

**Decisions (builder's call unless marked):**
- A party is at its town or at its map; `setPartyMap` at any time starts travel from where it is (design 6.5: no
  unlocks). The town is recomputed from the new map.
- **Towns are not farming maps (decided here).** 17 of the 22 town maps hold one Wild Rose (id 1261; `einbech`
  also 5 of monster 1175), so stage 2's `setTargetMap` accepts `prontera`. `setPartyMap` refuses every map with
  the `town` flag (`isTown`), and the map lists leave towns out: 326 farmable maps, not 343. A party is in a town
  only to be served. `hasMonsters` is not changed.
- A trip to town starts when a carried item with a restock rule reaches 0, or after a death (this replaces what
  is left of stage 2's `restoreAfterFight`: nothing heals a party but potions, skills, sitting and the town). In
  town: `TOWN_SERVICE_MS = 10_000`, full HP and SP, then restock: take from shared storage first, buy the rest at
  the shop's `ShopItem.price` from the town's shops, never past `RESTOCK_MAX_WEIGHT_PERCENT = 49` of
  `Derived.weightLimit`.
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
- [ ] Tests, towns and commands: `setPartyMap` to `prontera` is refused with `isTown`, to `nowhere` with
  `unknownMap`, to a map with no route from where the party is with `noRoute`; `data.maps().length` is 1,265 and
  `data.shops().length` is 186; nothing in the repo sends `setTargetMap` any more.
- [ ] Test, coverage: 343 maps have spawns and 17 of them are towns; for every one of the other 326, `townOf` is
  not null and that town sells Red Potion; maps that fail are printed, and the test pins their exact list so a
  change is noticed. (`morocc` has no `town` flag in this reference — `moc_ruins` has — so expect the Morroc
  side to need a look. 60 of the 326 have no warp route from Prontera — see "Still open" — and the test pins that
  list too.)
- [ ] Tests, loop: a character with rule `{ 501 × 50 }`, 10,000 zeny and 0 potions at `prt_fild08` goes
  travelling (120,000 ms) → restocking (10,000 ms) → travelling → fighting, ends with 50 potions and 7,500 zeny;
  with 1,000 zeny it buys 20; with 0 zeny and 0 potions it is `held: restockFailed`; with 30 potions already in
  storage it buys only 20; a death leads to the same trip with full HP on return; the whole loop gives the same
  state in one `advance` call and in calls of 1,000 ms.
- [ ] Tests, save: a version 1 save whose party was fighting on `prt_fild08` loads with `location: 'prt_fild08'`;
  one that was farming `prontera` loads idle in town; `shapeProblem` names a party without `location`.
- [ ] Implement. `pnpm sim` over 2 hours on `prt_fild08` prints the trips to town.
- [ ] **Time between fights (found by stage 2's simulator: 1.4 s on `pay_dun00`, 24% of the time searching, and
  exp per hour above what a person makes):** rerun stage 2's three runs
  (`docs/superpowers/plans/2026-11-20-stage-2-results.md`) now that resting, potions and trips to town exist, and
  add the new numbers to that file. The formula stays. If the pace is still too good, the knobs are
  `tuning.searchPathFactor`, `searchWalkMsPerCell`, `searchMinMs`: write a proposed value and its effect into the
  results file for the owner; do not change the value here (two tests pin 3,820 and 1,446 ms).
- [ ] Commit.

**As built (2026-11-21) — where the code differs from the text above, and what the screens plug into:**
- Files: also `engine/{command-party.ts,command-shop.ts,trips.ts,party-run.ts}`; `advance.ts` only dispatches.
  `character/job-change.ts` (the game-core half of Task 9) is in too.
- Commands as built: `setPartyMap { partyId, map }`, `setRestock { characterId, rules }`, `buy { itemId,
  amount }`, `sell { itemId, amount }` or `sell { pieceId }`, `changeJob { characterId, job }`, `setDebug
  { on }`, and `debugGiveZeny { amount }` (not in the text above). New refusals: `unknownParty`, `isTown`,
  `noRoute`, `notSold`, `notEnoughZeny`, `pieceWorn`, `rule: cannotSell`, `rule: notYet`.
- Events as built: `travelStarted { from, route, to, arriveAtMs, reason: 'restock' | 'death' | 'toMap' }`,
  `arrived { map, at }`, `restocked { town, bought: [{ characterId, itemId, fromStorage, fromShop }], zenySpent }`,
  `restockFailed { missing }`. The heal in town is a `regen` event per member. A trip started by `setPartyMap`
  raises no `travelStarted` (commands return no events); read `party.activity`.
- For the Map picker: `farmableMaps(data)`, `shortestRoute(data, placeOf(party, clockMs), map)` (null = grey
  it out), `travelMs(route)`, `townOf(data, map)`. For the Storage screen: `itemsOnSale(data)`,
  `priceToBuy(state, data, itemId)`, `priceToSell(state, data, itemId)`. For job change:
  `jobChangeOptions(character, data)`.
- A party given a map while it stands in a town is served first (`restocking`, 10 s), then walks. The check
  "out of a restock item" is made each time the party would look for its next fight, so a party that arrives
  with nothing goes back at once.
- Expectations above that the data did not bear out: farmable maps are **324** (`morocc` and `moscovia` are
  towns by the correction table), **59** have no route from Prontera; `townOf('prt_fild08')` is **`izlude`**
  (as close as Prontera, first in the alphabet); a town only counts when it has a Tool Dealer
  (`tuning.townStapleItemId`), so `pay_dun00` belongs to `payon`; the loop test is written with Izlude; the
  test "fights on when the character keeps dying" became "goes to town and comes back"; a bare-handed level 1
  Novice no longer levels on `prt_fild08` (it loses and walks), the test gives it a Knife.
- The 3-wipes hold and `wipeStreak` are untouched (stage 4 Task 4); `held` has the reason `wipes` in its type
  only. Results and the list of unreachable maps: `2026-11-20-stage-3-rules-results.md`.

### Task 8: Screens — difficulty 6/10 each (Sonnet)

Built from Task 4's mockups (the plan's default look; not waiting for the owner, see Task 4) with Task 4's kit.
Each screen built this way is marked "for owner's review" in `Task list.md`. Split in three because the parts
share nothing but the store and can be reviewed separately.

**8a Fight** — `apps/mobile/app/(tabs)/fight.tsx`, `src/screens/fight/{FightScene.tsx,StatusRow.tsx,FeedLog.tsx,
ActivityBanner.tsx,feed-text.ts,scene-model.ts}`.
- `sceneModel(feed: FeedEntry[], state: GameState, nowMs: number): Scene` — pure: which monsters and which
  character are on screen, each one's animation (`group`, `startedAtMs`, `durationMs`) and the live damage numbers.
  What the events give (stage 2, `fight/events.ts`): `encounterStart { partyId, map, monsters: { id, mobId }[] }`
  puts the monsters on screen; `attack { partyId, sourceId, targetId, outcome: 'hit' | 'critical' | 'miss' |
  'perfectDodge', damage, hits, leftHandDamage, targetHp, killed }`; `death { partyId, id }`;
  `encounterEnd { partyId, result }`. Ids are combatant ids (`c1`, or `m1`, `m2` … unique only inside one fight).
  HP bars come from `attack.targetHp` and the HP / SP on Task 6's events, with `Character.hp` / `sp` between
  fights; a monster's full HP is `data.mob(mobId).hp`.
- `feedText(event: GameEvent, data: GameData, monsters: Record<string, number>): string | null` — "Poring died",
  "Base exp +2, job exp +1", "Got Jellopy ×1", "Travelling to Prontera Field 08 (1:58)". `death` and `exp` are two
  events and `exp` does not name the monster; `monsters` (combatant id → monster id, from the last
  `encounterStart`) turns `m1` into a name. A reader ignores event kinds it does not know.
- Background: a plain colour by map type (field green, dungeon grey, town sand), contract A7.
- [ ] Tests: an `attack` event from the character puts it in an attack group for its swing time
  (`attackMotionMs`); a `perfectDodge` shows as a miss; a `death` event for a monster gives `die` then removes it
  after the animation; `feedText` for exp, `expLoss`, drop, level up, travel, death.
- [ ] Emulator, **Fight**: monster at the top and the character below, numbers rising, HP and SP bars moving, the
  log filling, the banner showing "Travelling 1:58" during a trip and "Resting" while sitting.

**8b Character** — `app/(tabs)/character.tsx`, `src/screens/character/{StatusTab.tsx,EquipmentTab.tsx,
SkillsTab.tsx,RulesTab.tsx,equip-options.ts,rule-text.ts}`.
- `equipOptions(character, slot, state, data): { piece | itemId, allowed: boolean, reason?: string }[]` — built on
  stage 2's `canWear(character, item, slot, state, data)`, whose refusal carries the reason; `slot` is a
  `WornSlot` (the two accessory places are apart). Pieces go on with `equip { characterId, pieceId, slot? }`, the
  ammunition place lists `account.unlockedArrows` and uses Task 6's `equipAmmo`.
  `ruleText(rule: SkillRule, data): string` ("When own HP is under 30%: use Red Potion").
- [ ] Tests: `StatusTab` shows the values of `computeDerived` (`aspd` is the status window's number;
  `critical` and `perfectDodge` are times 10; weights are tenths) and the "+" on a stat is disabled when
  `statPoints` is below `statRaiseCost`; `equipOptions` refuses a two-handed sword for a Mage with the reason
  shown (`wrongJob`); an Archer's ammunition place offers Arrow;
  a skill without a handler renders "not in this version" and has no "+"; adding, deleting and reordering rules
  sends one `setSkillRules` each; restock amounts send `setRestock`.
- [ ] Emulator, **Character**: all four tabs; raise STR and see ATK change; wear a Knife and see it in the slot;
  learn Bash; add a potion rule.

**8c Storage, Map picker, More** — `app/(tabs)/storage.tsx`, `app/(tabs)/party.tsx` (in this stage: the map
picker), `app/(tabs)/more.tsx`, `src/screens/{storage,map,more}/…`.
- `mapRows(state, data): { map, name, monsters: { name, level, element }[], travelMs, reachable }[]` — from Task
  7's `data.maps()`, `hasMonsters` and `shortestRoute` from `Party.location`; towns are left out.
- Storage (simple): stacks and pieces with icon, name, amount; sell; a Shop tab with buy. Search and filters are
  stage 4.
- More: save now, export, import (Task 10), rate setting (exp and drop percent), version, check for updates
  (Task 11), Debug (a switch that sends Task 7's `setDebug`; it opens Debug → Sprites, UI kit and Self-test).
- [ ] Tests: `mapRows` lists 326 maps and no town, `prt_fild08` shows Poring level 1 and "2 min" from Prontera; a
  map with no route (`moscovia`) is `reachable: false` and its Go button is disabled; selling 10 Jellopy sends one
  `sell`; the rate field refuses 0 and text (the field's own rule: the engine's `setRates` takes 0 to 100,000).
- [ ] Emulator, **Storage**, **Party (map picker)**, **More**: each visible, a trip started from the picker shows
  on the Fight banner.
- [ ] Commit after each of 8a, 8b, 8c.

### Task 9: Character creation; stand-in job change — difficulty 4/10 (Sonnet)

**Files:** `apps/mobile/app/create.tsx`, `src/screens/create/CreateCharacter.tsx`; game-core
`src/character/job-change.ts`, tests beside.

**Produces:** command `changeJob { characterId, job }`; `jobChangeOptions(character, data): string[]`.

- Stand-in (design 10): a Novice at job level 10 with Basic Skill at level 9 may become Swordman, Mage, Archer,
  Acolyte, Merchant or Thief at once (the jobs whose `Job.previousJob` is `Novice`). Basic Skill 9 is RO's own
  condition, and stage 2's `learnSkill` keeps a 1st job on the Novice tree until those 9 points are spent, so
  without it the new job could learn nothing. Job level goes to 1, job exp to 0, skill points are kept as RO
  keeps them, HP and SP are refilled, worn pieces the new job may not wear come off (`canWear`). Any other change
  is refused with `notYet` until stage 5. This is the game-core half; it runs in Track B after Task 7.
- Creation: stage 2's command exists — `createCharacter { name, gender: 'Male' | 'Female', hair: { style,
  color } }` makes a level 1 Novice with full HP and SP and its own one-member party (`p1` for the first), whose
  town is `tuning.startingTown` (`prontera`), with no map yet (`idle`). It trims the name and refuses an empty
  one or more than 23 characters (`invalidInput`, field `name`); it takes any hair style from 0 to 999, so the
  screen offers only 1–31 (the heads that were extracted). Hair colour is fixed at 0 until dyes arrive in stage 6.
  The first start of the app opens this screen.

- [ ] Tests: a Novice at job level 9 is refused, and one at 10 with Basic Skill 8; at 10 with Basic Skill 9 the
  six jobs are offered and `changeJob` to `Swordman` gives job level 1 and lets Bash be learned; a Swordman is
  offered nothing; an empty name and a 24-character name are refused by the command; the preview uses
  `bodySheet('Novice', gender)` and `headSheet(style, gender)`.
- [ ] Emulator, **Create character**: change gender and hair and see the sprite change; after "Create" the Fight
  screen opens.
- [ ] Commit.

### Task 10: Local save — difficulty 5/10 (Fable)

**Files:** `apps/mobile/src/save/{save-storage.ts,save-storage.native.ts,save-storage.web.ts,save-file.ts,
autosave.ts,export-import.ts}`, tests beside.

**Interfaces:**
- Consumes: `serializeSave(state): string` and `parseSave(text): { state } | { error: SaveError; detail: string }`
  (exist; `parseSave` never throws, ignores white space and the invisible characters chat apps add, and migrates
  old versions). `SaveError` is `'notBase64' | 'notGzip' | 'notJson' | 'newerVersion' | 'invalid'`.
  `CURRENT_SAVE_VERSION` is exported from game-core and lives in `save/migrate.ts` (2 after Tasks 6, 7 and 9).
  `importSave`: `newerVersion` stays; for the rest the error name alone is not enough — a paste cut at a length
  that is not a multiple of 4 comes back as `notBase64`, the same as plain wrong text. Every real save starts
  with `H4sI` (gzip's first bytes in base64): a text that starts so and fails is `damaged`, any other failing
  text is `notASave`. `detail` goes into the log line, not onto the screen.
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
  a real export cut at half, and cut again one character shorter, are both `damaged`, a save with `version`
  above `CURRENT_SAVE_VERSION` is `newerVersion`, and in all of them the store's state is the same reference as
  before; a version 1 save made by stage 2 (the fixture of Task 6) imports and plays on; a state with 50,000
  equipment pieces serialises to under 2 MB.
- [ ] **Hermes proof of the save (stage 2 ran it on Node only):** add to **Debug → Self-test** (Task 5), on the
  emulator's release build: a state with a character named `Tên có dấu ✓`, 5,000 pieces and a fight in progress
  is serialised, parsed back and compared field by field; its text equals the text Node made of the same state
  (pinned by a Node test as length and checksum); a text cut at half is refused as `damaged`; the time each
  step took is shown. Limit: under 500 ms for the 5,000 pieces, or the autosave moves off the frame.
- [ ] Emulator, **More**: "Save now" updates the "last saved" time; kill the app, reopen: the same character at
  the same place plus the away dialog; Export copies text; Import of that text into a fresh install restores it.
- [ ] Commit.

### Task 11: Updater, release script, key handling — difficulty 7/10 (Fable)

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

- [ ] **First (risk 2) — needs the owner's token and a way to publish (owner steps 2 and 3). Without them, write
  the code and the unit tests below first, build both download paths, and mark this step and the emulator step
  ⚠️ "waits for token" in `Task list.md`:** on the emulator, download any asset of a throw-away release of the
  private repo with the token. Expected: the bytes arrive. If the answer is HTTP 400 from the storage host, fetch the asset URL without
  following redirects, read `Location`, and download that URL with no `Authorization` header.
- [ ] Tests: `isNewer('0.2.0','0.1.9')`, `isNewer('0.10.0','0.9.0')` true; `isNewer('0.1.0','0.1.0')`,
  `isNewer('0.2.0-beta','0.1.0')` false; with recorded API answers — newest release has no APK → the one before it
  is offered; all drafts → `current`; Review Focus 4 — HTTP 401, a network error and a timeout each give outcome
  `failed`, no popup, and a status text ("update check failed: token rejected"); a dismissed 0.2.0 is not offered,
  0.2.1 is; a download whose size differs is deleted and reported.
- [ ] Emulator, **Update popup**: with 0.0.x installed and a newer release published, the popup shows version,
  size and notes; "Update" shows progress, then Android's installer; after it the app reports the new version.
- [ ] Commit.

### Task 12: Release 0.1.0 and install on the phone — difficulty 3/10 (Fable — integration; the main agent)

Needs the owner: update token, push token or `gh auth login`, the phone (owner steps 2, 3, 4).

- [ ] `pnpm install && pnpm typecheck && pnpm test && pnpm data:import && pnpm assets:extract all` from a clean
  state; all pass.
- [ ] Open steps of earlier tasks that waited for the owner: the phone half of Task 1's installer check, Task 11's
  real download and emulator popup.
- [ ] Delete the throw-away releases. `node tools/release/release-android.mjs 0.1.0`.
- [ ] Install on the owner's phone by cable. On the phone: create a character, kill Porings on `prt_fild08`, spend
  9 points on Basic Skill, reach job level 10 (raise the exp rate in More to do it in minutes), change to
  Swordman, learn Bash, sell loot, buy and equip a Knife, set a Red Potion rule and restock amount, watch one trip
  to town, close and reopen the app. Make a second character an Archer and check that Arrow can be worn.
- [ ] On the phone, **Debug → Self-test** (Tasks 5 and 10): same text as on Node, save round trip passes; note
  the benchmark time.
- [ ] **Time between fights:** with a stopwatch, from one monster's death to the next monster's arrival on
  `prt_fild08` (engine: 3.8 s) and on `pay_dun00` (engine: 1.4 s), and how it feels beside resting and the trips
  to town. Write the owner's verdict into `Task list.md`. Too short or too long is a change of
  `tuning.searchPathFactor` (or `searchMinMs`) in 0.1.1, with the two pinned tests; the formula stays.
- [ ] Owner's review of everything built on defaults (the "for owner's review" lines in `Task list.md`): the
  screens' look, First Aid at creation, Arrow unlocked from the start, towns not farmable.
- [ ] Publish 0.1.1 with one visible change. The phone must offer it and install it over 0.1.0 with the save
  intact. This is the stage's exit test.
- [ ] Update `Task list.md` and the roadmap table (stage 3 → built); note in the roadmap what stage 4 must know.

---

## As built in the stage 3 continuation (2026-11-23)

- Tasks 8b/8c: Character Status/Equipment/Skills/Rules, carried items and restock; Storage/Shop, Map picker and
  More are implemented. Owner selected Look A for Fight and Look B for lists/rules/More; HP uses green art.
  Map labels include readable names and codes, with a hand-written fallback pending client name-table extraction.
  The actual map count is 324, as recorded under Task 7. Inherited storage search/filter/sort is retained;
  positive rate steppers replace free text. Character creation opens Fight, as Task 9 specifies.
- Task 9: new characters receive and wear Knife 1201 and Cotton Shirt 2301, from
  `reference/conf/char_athena.conf:start_items_pre`. This is a builder default for owner review, not an owner rule.
  Piece IDs in tests and future stages must be selected by item ID instead of assuming the first piece is
  newly granted debug gear. The six-job popup uses the existing `changeJob` command; hair dye stays in stage 6.
- Task 10: `device-storage.ts` / `.web.ts` provide platform storage; `save-file.ts` manages verified writes,
  previous/temp recovery and three backups. Export remains the core gzip/base64 blob; local envelopes add a
  checksum and timestamps. Startup gates play until load finishes. `oweGameTime` hands the loaded gap to the
  stage 3 capped catch-up loop. Import and undo preserve replaced games and refuse swaps during catch-up.
  Save version remains 2. Debug → Self-test includes a Unicode/5,000-piece/live-fight save proof.
- Task 11: the checker has a source, injected clock/timers/storage, an eight-second timeout and persistent
  dismissal; startup always checks and foreground checks after six hours. Native APK download has an authenticated
  API path and a signed-URL fallback without bearer headers, validates byte count, and saves before installation.
  Every native adapter has a web twin. Release tools support dry runs and separate preparation from publication;
  publishing explicitly requires `--publish --notes-file`, a clean tree and an existing verified tag. No script
  pushes. Web wrappers strip the private updater token. See `docs/dev-setup.md`.
- Windows Metro cache reads/writes are bounded (32 per store), with two transform workers, after reproducing
  EMFILE while loading the full sprite manifest. The cache remains enabled. Queue and failure recovery have tests.
- Task 12's Android/phone/release steps are skipped by the owner's instruction. No SDK install, key generation,
  APK build, private release download, Hermes proof, phone install or 0.1.0 → 0.1.1 update was performed. Stage 3
  is not a verified APK release; device gates remain open for the owner. No publish, push or merge was performed.

## Design sections covered

| Design section | Task |
|---|---|
| 6.2 Fights: one monster after another, time between fights from crowding, real timing, ranged free time, rule list in small form, rate setting | 6, 7, 8c |
| 6.3 Rest and regeneration | 6 |
| 6.4 Death: 1% loss, back to town, healed, travels back (single character) | 6, 7 |
| 6.5 Travel: any map, 2 minutes per map, closest town | 7 |
| 6.6 Loot to shared storage (stage 2), weight limits, restock, NPC prices, selling | 6, 7, 8c |
| 6.9 / 10 Stand-in instant job change | 9 |
| 7 Screens: Fight, Character, Storage, More; tab bar; mockups (reviewed by the owner afterwards in this run) | 4, 8 |
| 8 Save: local, autosave, button, export / import | 10 |
| 9 Updates on the phone; one signing key kept out of git | 1, 11, 12 |
| 5 Assets bundled at build time, placeholder for missing art | 2, 3 |

Not in this stage: extra monsters, parties, wipes hold (stage 4); ailments, the other skills, real arrows and
catalysts (stage 5); fight backgrounds, dyes (stage 6).

## Needs from earlier stages

Checked against stage 2's code on 2026-11-21. Each need is now a fact or a step:

1. Exists: `advance` returns a state that shares every part that did not change (a character or party that did
   nothing is the very same object); a refused command returns the very state given.
2. Exists: `Combatant` carries `attackRangeCells`, `attackDelayMs` and `attackMotionMs`; `Derived` carries
   `weightLimit`, `weightCarried`, `maxHp`, `maxSp`, `aspd`.
3. Exists: the `createCharacter` command makes the character and its one-member party (`town` =
   `tuning.startingTown`, `prontera`; `targetMap` null; `idle`). Stage 3 plays with that one party.
4. Exists as `{ kind: 'idle' } | { kind: 'fighting'; nextEncounterAtMs }`; Task 6 adds `resting`, Task 7 the rest
   and `Party.location`.
5. Exists: `skill(id)`, `skillByName`, `item(id)`, `itemByName`, `mob(id)`, `job(name)`, `skillTree(job)`,
   `spawnsOn(map)`, `warpsFrom(map)`, `map(name)`, `status(name)`, `shopsOn(map)`. Missing: lists of all maps and
   all shops — Task 7 adds `maps()` and `shops()`.
6. Exists: `attack.outcome` is `'hit' | 'critical' | 'miss' | 'perfectDodge'`; monsters are `m1`, `m2` … inside a
   fight, and `attack` / `death` carry `partyId` to tell fights apart.
7. Exists: weapons and armour become an `EquipmentPiece` in `account.storage.pieces` (the `drop` event carries
   `pieceId`); everything else, ammunition and cards included, goes to `stacks`.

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
