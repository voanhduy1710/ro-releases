# Stage 3 (first playable) — review, 2026-11-23

Reviewed: `stage-2-rules-core..stage-3-first-playable` (19 commits, head `8db4c41`), against the roadmap contract
(Part A), the stage 3 plan and the continuation results. Reviewer changed no code.

## Verdict: needs fixes

The software builds, passes its checks and runs in a browser, and the rules match the reference where checked. Two
things stop it being a usable first playable: a new character cannot survive with its default settings (H1), and a
map change in the middle of a fight heals the character for free (H2). The rest is plan drift and smaller points.
Android, Hermes, the real update download and the phone are still unverified, as the results file already says.

## Findings

### High

**H1. A new character dies in nearly every second fight, because nothing makes it rest.**
`packages/game-core/src/character/create.ts:43` starts every character with `skillRules: []`. The owner's rest rule
gives no regeneration unless a rule says `sit`, so a default character fights until it dies, then walks to town and
back (2 min each way).
Measured with the engine (seed 7, default Novice with the starter kit, `prt_fild08`, 2,000 s of game time): 11
fights, 7 deaths, 15 trips, still base level 1. Seen in the browser too: first Poring killed at 2:47, character dead
at 2:51.
Fix wanted: new characters start with a default rule list that makes them sit (for example "own HP below 50% →
sit"), the value in `tuning.ts` marked builder's call for the owner's review, with a test that a default Novice on
`prt_fild08` gains levels over an hour. If the owner prefers another default (potions, a different threshold), that
is the owner's call, but an empty list is not playable.

**H2. `setPartyMap` during a fight throws the fight away and gives the HP back.**
`packages/game-core/src/engine/command-party.ts:72` sets `encounter: null` without writing the fighters' HP, SP and
statuses back to the characters (the character's own `hp` is only updated when a fight ends). Verified: fighter at
31 HP, character still stored at 40, `setPartyMap` to another map → no error, encounter gone, HP 40, no death
penalty. Any losing fight can be escaped at full pre-fight HP by picking another map.
Fix wanted: before dropping the encounter, write HP, SP and statuses of its players back to the characters (what
`writeBack` in `engine/advance.ts` does), or refuse the command until the fight is over. Add a test either way.

### Medium

**M1. Release tools do not do what plan Task 1 says.** `tools/release/build-android.mjs:17` runs `expo prebuild`
without `--clean`, does not limit the build to `arm64-v8a`, does not check the APK with `apksigner verify
--print-certs` against a stored certificate fingerprint, and prints no size. `tools/release/make-keystore.mjs` writes
no fingerprint file. None of it has ever run (no SDK). Fix wanted: build as planned, or write the deviation and its
reason into the plan. The fingerprint check is the one that protects "every APK is signed with the one release key".

**M2. The release script cannot run in this checkout, and the logs are one `git add -A` from being committed.**
`tools/release/release-android.mjs:18` refuses a tree with untracked files; 15 `.superpowers-stage3-*.log` files,
`Z_prompt_typer.md` and `example save file.txt` are untracked and `.gitignore` covers none of them. Fix wanted: add
`.superpowers-*.log` to `.gitignore` (the two owner files: ask the owner whether to ignore or move them).

**M3. No screen or component is rendered by any test.** The plan asks for component tests in Tasks 3, 4 and 8 (gauge
at 25% width, button calls `onPress` once and not when disabled, item icon placeholder shows the name, a 50,000-row
list mounts fewer than 40 rows, `SpriteView` with no sheet shows the placeholder, the "+" on a stat is disabled,
rule edits send one `setSkillRules`, selling sends one `sell`, the rate field). As built, only the pure model
functions behind the screens are tested; `vitest.config.ts:9` keeps React Native out of the tests. So the wiring
from a button to `dispatch` is covered by nothing but a manual look. Fix wanted: add the render tests the plan
names (react-native-web under happy-dom), or record in the plan that they were dropped and why.

**M4. The APK download fallback probably cannot work on the phone.** `apps/mobile/src/app-update/
apk-download.android.ts:19` reads the redirect target with `fetch(url, { redirect: 'manual' })`. React Native's
`fetch` has not honoured `redirect: 'manual'` in the past (it follows redirects itself), in which case the fallback
always ends as "Download redirect was unavailable". Unverified here: no device. The unit tests inject the
`redirect` function, so they do not exercise this line. Fix wanted: run plan Task 11's first step on a device before
relying on it; if `manual` is ignored, get the signed URL another way (for example the download task's own redirect
handling).

**M5. Character tab: Status, Equipment and Skills are drawn in Look A.**
`apps/mobile/src/screens/character/CharacterScreen.tsx:47` uses Look B for the Rules tab only. The owner's decision
is "Look A for Fight, Look B for list screens". Skills and Equipment are lists. Fix wanted: ask the owner, or switch
those tabs to the `lists` surface.

### Low

- **L1.** `packages/game-core/src/engine/command-rules.ts:81` keeps its own `MAX_CARRIED = 30_000` beside
  `tuning.maxItemAmount` (same value). Contract A2.7: use the tuning value. Same for the `1_000_000_000` cap of
  `debugGiveZeny` in `engine/command-shop.ts`.
- **L2.** `packages/game-core/src/rules/skill-rules.ts:87`: an item rule is "possible" even at full HP and SP, so
  "always → Red Potion" drinks three potions every turn. Fix wanted: an item is possible only when it would restore
  something.
- **L3.** `packages/game-core/src/save/validate.ts` (table `ACTIVITIES`) checks `travelling.to` and `held.reason`
  only as text and `route` only as a list; a hand-edited save can put a non-text map into `Party.location`. Check the
  allowed values and that route entries are text.
- **L4.** `packages/game-core/src/save/migrate-v1.ts:76`: a version 1 party farming a map that now counts as a town
  (`morocc`, `moscovia`) and is not its own town keeps fighting there. Send such a party home too.
- **L5.** `packages/game-core/src/skills/pipeline.ts:209`: when a cast ends, the check picks the target again
  instead of using the cast's own target. No effect with one monster; wrong once fights have several (stage 4).
- **L6.** Web storage keeps up to seven copies of the save in `localStorage` (about 5 MB in all); a large save will
  fail to write in the browser. Matters for stage 7.
- **L7.** `.tasks/ro-idle-stage-3-codex.md` is committed and names the coding agent. It is not a commit message, so
  the no-attribution rule is not broken; the coordinator should decide whether it stays in the repository.
- **L8.** Runtime warning in the browser: require cycle `equipment/amounts.ts` ↔ `equipment/conditions.ts` (stage 2
  code). Harmless today.
- **L9.** The map picker offers quest rooms as farming maps (`job_sword1` "Swordman Test Room", `jawaii_in`),
  because `npc` warps count as free connections. Already an open point in the plan; the owner will see it.
- **L10.** Choosing `prt_fild08` while standing in Prontera changes the home town to Izlude (alphabetical tie).
  Documented in the plan; listed here because it is visible on the first screen the owner uses.

## Plan tasks

| Task | State | Missing or off-plan |
|---|---|---|
| 1 Android tools, skeleton, APK | partly | SDK, APK, keystore, installer check skipped by instruction. Build script off-plan (M1). |
| 2 Data and art | partly | `pnpm assets:extract tables` (client map names) not built; a 167-line hand-written table stands in. APK size, build time and start time not measured. |
| 3 Sprite renderer | built | Emulator look and memory check open. Placeholder tested as a pure function only (M3). |
| 4 UI kit, mockups | built | Component names differ from the plan (`Window`, `Button`, `Gauge` …), which is fine. Component tests missing (M3). Mockups are git-ignored and were not looked at. |
| 5 Store, loop | built | Hermes self-test open. |
| 6 Rules: skills, rules, items, rest, arrows | built as planned | No default rule list (H1). |
| 7 Rules: travel, town, shops, restock | built as planned | Deviations (324 maps, 59 unreachable, Izlude) are written into the plan. Mid-fight map change (H2). |
| 8a/8b/8c Screens | built | Render tests missing (M3); Character tab look (M5); no emulator check. |
| 9 Creation, job change | built | Starter kit (Knife, Cotton Shirt) is an addition to the plan, marked for the owner. |
| 10 Local save | built | Hermes round trip open. File names differ from the plan (`device-storage` for `save-storage.native`). |
| 11 Updater, release | code built | Real download, installer and popup on a device open; M1, M4. |
| 12 Release 0.1.0 | not done | Skipped by instruction. |

## Contract (Part A)

- **Pure and deterministic:** holds. No clock, timer, `Math.random`, file access or React in `packages/game-core/src`
  outside tests (own search, and `engine/purity.test.ts`). Module-level caches (`engine/fighter.ts`, map graph, town
  lookup, skill and status registries) hold nothing that belongs in the state.
- **Integer maths in the reference's order:** holds where checked (next section).
- **State is plain JSON:** holds. `Infinity` is used for "never" inside calculations (`approachMs`, `dueAtOf`) and is
  kept out of the stored schedule.
- **Tunables in `tuning.ts`:** holds, except L1.

## Hard parts

Compared line by line with `reference/src/map`, all matching: Demon Bane and the sword masteries
(`battle.cpp:2291-2294`, `2336-2346`), Divine Protection (`battle.cpp:4816-4818`), the hit chance change of skills and
Double Attack (`battle.cpp:3293-3298`), the double attack chance including the "higher one, not added" rule
(`battle.cpp:4311-4326`), Envenom's flat part and second element pass (`battle.cpp:3718-3724`), Magnum Break's fire
bonus (`battle.cpp:3753-3764`), potion healing (`pc.cpp:10695-10745`), cast time (`skill.cpp:10122-10150`).

Read for sense but not compared with the reference line by line: the buff numbers taken from `status.cpp`
(Blessing, Increase AGI, Angelus, Improve Concentration, Provoke, Endure), the delays after a skill taken from
`unit.cpp`, the skill ratios in `skills/*.ts`.

- **Skills, SP, buffs:** cost is checked at cast start and again at cast end, paid at the end; a hit breaks a cast;
  buffs live on the character between fights and are dropped at the next fight or rest tick after they run out.
- **Potions:** up to three per turn; see L2.
- **Rest:** 10 s delay, then 4% per second by running totals, so 25 ticks always fill the pool; no regeneration at
  50% weight. Correct, but nothing starts it by default (H1).
- **Arrows:** `Character.ammo`, unlocked types only, weightless; the migration turns a worn arrow piece into it.
- **Fight engine:** distance and approach time, `closeIn` for monsters that do not move, statuses ended at the first
  action after their end time. One call and many small calls go through the same due times.
- **Save and migration:** one step 1 → 2 with a fixture test; `shapeProblem` covers the new fields; see L3, L4. The
  app's file handling (temporary file, read-back, previous, three backups, set-aside, before-import) covers Review
  Focus 1 and 3.
- **Time away:** a clock set back counts as 0; a gap over 250 ms goes to catch-up; from 30 s on there are no events
  and a notice; catch-up stops after 8 s of real work and says what was dropped; no save is written while the game
  is behind the clock; an import grants no time. A clock set forward grants free progress (single player, accepted).

## Owner decisions

| Decision | State |
|---|---|
| Look A for Fight | yes (`app/(tabs)/fight.tsx`, seen in the browser) |
| Look B for list screens | Storage, Party (map picker), More, Rules: yes. Character Status, Equipment, Skills: Look A (M5). |
| Map name with code | yes: "Prontera Field 08 (prt_fild08)" in the header, banner, log, picker and details |
| Green HP gauge | yes (recoloured fill made by the copy script, seen in the browser) |
| Dye deferred to stage 6 | yes: hair colour fixed at 0, the creation screen says so |

## Tests

- `pnpm typecheck`: passed, exit 0.
- `pnpm test`: 111 files, 1,152 tests passed, 39.98 s.
- Weak tests: no mocked module (`vi.mock` is not used), no test without an assertion, no `skip` or `only`. The gap
  is what is not tested at all: rendered screens and components (M3), the mid-fight command (H2), a default
  character's play loop (H1).

## Runtime smoke (web)

`pnpm mobile:web` with `CI=1`, opened in Chrome at 412 × 900.

- Starts: yes. Metro bundled in 192 s (9,557 modules), no EMFILE.
- Character creation renders; "Create character" opens the Fight tab.
- Party tab lists maps with names and codes; "Go here" on Prontera Field 08 (prt_fild08) started the trip: served in
  Prontera for 10 s, travelled 2:00, arrived.
- **Fight screen renders:** Skia scene with the Poring and the Novice, monster HP bar, green HP and blue SP gauges,
  Look A windows, log lines for kill, exp, drop, death and the trip to town.
- Console: 0 errors, 1 warning (L8).
- Not tried: the static web export (`pnpm mobile:export:web`), which Codex stopped twice without a bundle. The
  development bundle alone takes over three minutes, so the export may only be slow; that is a guess, not a result.
  Character, Storage and More tabs were not opened in this run.

## Committed content

Nothing that must stay out is tracked: no `assets-out/`, client files, sprites or other images, no `*.log`, not
`Z_prompt_typer.md` or `example save file.txt`, no keys or tokens (searched the whole diff for token and key
patterns). All 19 commit messages are plain, by the owner's git user, with no AI attribution. See M2 and L7.

## Not reviewed in depth

`apps/mobile/src/render/` (sprite drawing), the inside of the UI kit, the TSX of the Storage and Map screens,
`tools/asset-extract` UI extraction, the simulator changes. The earlier Claude commits were read for their rules
(Tasks 6 and 7) and otherwise only through the test run and the smoke.

## Round 1 re-review (fix commits `5306bcb`..`f0d98ce`, after `2210f5e`)

Reviewer changed no code. Read the full game-core diff, the tool and app diffs, and each new test.

### Verdict: ready (no round 2 needed for the findings; small nits and owner decisions listed below)

### Per finding

| Finding | State | Evidence |
|---|---|---|
| H1 | **fixed**, with the accepted caveat | `character/create.ts:44-48`: three default rules (Red Potion below 30% HP, sit below 90% HP, sit below 20% SP), values in `tuning.ts:50-55` marked builder's default. `engine/fresh-novice.test.ts` checks a default Novice sits, gains a level in an hour and never starts a fight while sitting. It does not check survival of the all-ones Novice (accepted, owner decision). Existing saves with `skillRules: []` get no defaults (new characters only; fine for a first playable). The potion rule does nothing until a potion is carried (no free potions, as chosen). |
| H2 | **fixed** | `engine/write-back.ts` is shared by `endFight` (`advance.ts:178`) and `setPartyMap` (`command-party.ts:56-57`); `someoneDead` now reads the written-back draft. `engine/retreat.test.ts` checks HP 17, SP 1 and statuses survive for a map and for `null`, and that the input state is not mutated (deepFreeze). Note: leaving a fight is still free of a death penalty if the character is alive; HP is no longer restored, which was the finding. |
| M1 | **fixed in code, never run** | `build-android.mjs:19-28`: `--clean`, `-PreactNativeArchitectures=arm64-v8a`, apksigner `verify --print-certs` checked against `secrets/android-signing.sha256`, size printed. `make-keystore.mjs` writes the fingerprint. `fingerprint.mjs` accepts only a full 64-digit digest and exactly one signer; tested. Only dry runs are tested (no SDK), so the apksigner output format and `run(..., {stdio:'pipe'})` return value are unproven until a real build. |
| M2 | **fixed** | `.gitignore` has `.superpowers-*.log`. The two owner files are still untracked and so still block `release-android.mjs` (`tools/release/release-android.mjs:18`); owner must decide ignore or move. Not a code defect. |
| M3 | **fixed** | `ui/components.render.test.tsx`: 11 tests under happy-dom with react-native-web, real zustand store. They assert on the real outcome (command list and resulting state), not on a mock: button once / disabled, 25% gauge geometry, placeholders, 50,000 pieces mount under 40 rows, disabled "+" then one `raiseStat`, rules add/up/delete, restock, one `sell`, rate stepper, Look B. Only the store hooks, safe area, asset index, canvas and box size are mocked. The Gauge got `aria-value*` props so the test can read it; harmless. |
| M4 | **fixed in code, unverified on a device** | `apk-download.android.ts:20` uses `expo/fetch`; `NativeRequest.kt:44-45` in the installed Expo does turn off OkHttp redirects for non-follow modes (read myself). The test mocks `expo/fetch`, so it proves the adapter's flow (400, redirect lookup, retry without bearer), not that the phone returns the 302. Real check stays with the owner. |
| M5 | **fixed** | `CharacterScreen.tsx:47-49` always uses `lists`; a render test asserts no Look A art. |
| L1 | **fixed** | `command-rules.ts:93` uses `tuning.maxItemAmount`; `command-shop.ts:110` uses new `tuning.maxDebugZenyGrant`. |
| L2 | **fixed** | `rules/skill-rules.ts:93-96`: an item rule is possible only if a deficient pool exists and the item restores it. `rules/item-choice.test.ts` covers it. Preview RNG (`HEAL_PREVIEW`, `skill-rules.ts:18`) is a fixed stub, so no fight RNG is consumed; contract holds. Side effect: a usable non-healing item is never chosen by a rule (fine today). |
| L3 | **fixed** | `save/validate.ts:143-150`: `to` is `map`/`town`, route entries are text, `held.reason` is `wipes`/`restockFailed`. Test added in `migrate-v1.test.ts`. `Party.location` was already checked as text. |
| L4 | **fixed** | `save/migrate-v1.ts:77` uses `TOWNS_WITHOUT_FLAG`; test for `morocc` and `moscovia`. |
| L5 | **fixed** | `skills/pipeline.ts:114,139,210`: `skillProblem` takes the cast's own target; `skills/cast-target.test.ts` uses a two-monster fight and checks both alive and dead original targets. |
| L6 | **deferred** | Stage 7 storage work; reason given is fair. |
| L7 | **deferred** | Kept because the shared task rules require it; coordinator/owner call. |
| L8 | **fixed** | `evalCondition` now lives in `equipment/amounts.ts`; `conditions.ts` re-exports it. No cycle remains in the two files. |
| L9 | **deferred** | Needs the owner's NPC-warp policy. |
| L10 | **deferred** | Documented tie rule; owner decision. |

### Contract check

- Pure, deterministic, integer maths: holds. No clock, timer, `Math.random`, file access or React added to `packages/game-core/src`. The new `write-back.ts` only edits the draft. `SELF_TEST_EXPECTED` was changed (`engine/self-test.ts:18`, new length and checksum) because new characters now carry rules; that is the intended reason, and the Hermes self-test still has to be rerun on a device with these new values.
- Tunables in `tuning.ts`: holds (L1 closed).
- Not committed: nothing that must stay out; no attribution in the fix commit messages.

### Remaining nits (none block)

- `engine/advance.ts:188-191`: the doc comment "The HP, SP and statuses the fighters have…" is left orphaned above the next function's comment after `writeBack` moved out. Move it onto `write-back.ts` or delete it.
- `equipment/conditions.ts:1`: file now starts with a UTF-8 BOM.
- `package.json` (root): `engines` reformatted for no reason; `happy-dom` is listed in both the root and `apps/mobile` `package.json`.
- Still unverified and not code-fixable here: Android build and signing run, APK download on a phone, Hermes determinism with the new self-test numbers.
- Still open for the owner: a fresh Novice with all stats at 1 and 48 unspent points dies often (starting-build question, accepted); the two owner files; L9, L10.

### Tests

- `pnpm typecheck`: exit 0, all six workspace projects.
- `pnpm test`: 118 files, 1,178 tests passed, 34.16 s (was 111 files, 1,152 tests at `2210f5e`; includes the 11 render tests). No `skip`, `only` or assertion-free tests found in the new files.
