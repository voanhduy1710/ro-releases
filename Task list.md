# Task list

## 2026-12-26 — Repairs after 0.3.0, part D: a rest that never ends, and a game that says when saving does not work (Claude worker, branch after-030-saving)

- ✅ 1. A party earns nothing while away when it rests with a member under Fury, Berserk or another state that stops recovery as the game goes off the screen; as the watched rest does, over all states and pools; other parties do not change bit by bit. Such a rest is worked out by the code of the watched one: same moment, same HP and SP, for Fury, Asura Strike, Berserk, what follows Berserk, and each pool alone. 15 other games, watched and 8 hours away in two cuts: the same as on main
- ✅ 2. Phone and PC drift apart: compare with the online save again when the app or window comes back to the front and after a failed start check; only the revision, not too often; same window when another device has uploaded, also when an automatic upload is refused for it; nothing loaded, overwritten or uploaded without the player's choice; never in the middle of another question, never twice for one revision. One small request (the revision) when the app or window comes back, one a minute at the most, none while nothing happens; the start asks without the whole save too. ⚠️ Not covered: the PC window left open in front, awake, while the phone is used; there the window comes with the next automatic upload (20 minutes)
- ✅ 3. Online saving stops and nobody is told: signing out on one device does not sign out the others; one clear message, once, and a mark on the More tab until it works again, also after a restart; the tests' stand-in server gets the real rule for signing out. ⚠️ A device that still has 0.3.0 signs out all others when it signs out: only updating it helps
- ✅ 4. Saving on the device stops: the same mark, one line on the Fight page ("Not saved since 14:05") that leads to Save in More; Export works in that state if it can be done safely. It can: it writes nothing and hands out only what an import would take: the running game, or, when that would not load again, the last good save, and it says which
- ✅ 5. Tried in the app with a made-up server on this PC (two devices, one account), 320 px and normal width, before and after; requests an hour before and after; changelog, docs/online-save.md, handover; one complete run of typecheck and tests on the last commit (its numbers are in part-d.md); report part-d.md; push the branch only. ⚠️ Only in the web build: not on a phone or in the Windows app, where a real sleep of the PC and a minimised window are covered by unit tests alone. ⚠️ Seen, not repaired: under More the green "Saved online." of the last press stays beside a later message that online saving has stopped; so it was before
- ✅ 6. The review's finding 1: another device has saved online, the player replaces that save and the answer is lost. The app then recognised its own upload and took away the mark, but automatic online saving stayed paused until a restart. One line and a test

Open points, paused by the owner on 26 December 2026:

- An import while an automatic upload is running (the same before part D): the answer of the upload gives the imported game the online revision, and the next automatic upload replaces the online save without a question; the old one stays in the history. Repair: write the link in `succeeded` only while the fingerprint that was sent is still the unanswered one
- While the online save is from a newer version of the game, each return to the app downloads the whole save, once a minute at the most. Repair: `lookAtRevision` answers at once when it knows that revision and its version is newer than the app's
- Fury or Asura Strike together with Spiritual Cadence (the same before part D): the rest while away can last up to 177 s where the watched one lasts 53 s; it always ends. Repair: use `finishBlockedRest` there too while SP is not full
- The comment in `online/front-look.ts` "One request a minute at the most" holds only after an answer; without network each return asks once. `docs/online-save.md` has it right

## 2026-12-26 — Repairs after the review of part C (Claude worker, branch after-030-cards)

- ✅ 1. Resistance against petrifying is never read; every status that gear resists is really kept off in a fight; look for other names that never meet; changelog. Knight with a shield, 40 minutes: turned to stone 4 and 2 times on two maps, with Medusa Card never. All races, elements, sizes, classes, groups, monsters, places, items and skills in the gear data were compared with what the rules ask for: Stone was the only one
- ✅ 2. A condition that asks for a skill that is not in this version counts as missing (Veteran Axe)
- ✅ 3. "No HP recovery" from -100 % on, for SP too
- ✅ 4. A loss when the item is taken off is left out of the note and of the count (findings 4 and 5): 242 cards work in full, 72 in part, 122 not at all
- ✅ 5. The plan: all seven corrections, the counts again, the missing question with a recommended answer, at most six questions. ⚠️ Found on the way, not repaired because it was not asked: a party that rests with a member under Fury when the game goes off the screen earns nothing for almost 28 hours of time away (tried with a Champion; by the code also under Berserk; `background/apply.ts` `finishRest`; also in 0.3.0). One condition repairs it
- ✅ 6. 0.3.1 is not published: its changelog entry moves into "Next version", app.json, handover and this list; delete the branch fix-0.3.1. The last release is 0.3.0. app.json says 0.3.1 and can stay so: the release script sets the number. The branch is deleted here and on origin, its commit 6c58f3a is in main
- ✅ 7. One complete run of typecheck and tests; push the branch only. Typecheck exit 0; 398 test files, 4,408 passed, 40 skipped, 0 failed, exit 0. Looked at in the web build at 320 px and normal width. ⚠️ Not tried on a phone or in the Windows app; not merged, waits for its review

## 2026-12-26 — Repairs after 0.3.0, part C: cards and gear whose effect is not in the game (Claude worker, branch after-030-cards)

- ✅ 1. Part B (reviewed: merge): the changelog line on thief bags says what really happens; merge into main, push, delete the branch. Merge commit 68fc8c0
- ✅ 2. The mark "effect not in this version" comes from the one place that knows it; the item window, card picker, gear list, shop and the question before a card goes in say it in plain words; changelog. To be had in the game: of 436 cards 122 do nothing and 72 lack a part, of 723 pieces of gear 36 and 109 (counted again after the review), of 34 kinds of ammunition 6 and 4. ⚠️ Sets and pets with such a part are not marked in the app
- ✅ 3. Weapons and armour that lie as a stack in the storage become real pieces when the game is opened, if it stays small. Rebirth and deletion now make pieces themselves. Save version stays 5; a save written by the real code of 0.3.1 (never published) loads here, and it reads what is saved then
- ✅ 4. The plan for the effects themselves, no code: docs/superpowers/plans/2026-12-26-card-effects.md
- ✅ 5. Looked at before and after at 320 px and normal width; one complete run of typecheck and tests; report. Typecheck clean; 398 test files, 4,390 passed, 40 skipped, 0 failed, exit 0. ⚠️ Not tried on a phone or in the Windows app, only in the browser; the branch waits for its review, not merged

## 2026-12-26 — Repairs after 0.3.0, part B: four faults in the rules (Claude worker, branch after-030-rules)

- ✅ 1. 55 finished skills can never be learned: a required skill that is not in this version counts as met; one helper for rules and app; the skill page says so; try the skills that open, repair the small ones, name the others. All 27 jobs can now learn every finished skill they have, by the "+" alone (19 jobs could not). ⚠️ Open but not good yet, named in the report: Encore, Magnus Exorcismus on weak maps, songs keep the singer from attacking, Aid Potion level 5 gives SP only
- ✅ 2. Buff rules that never end: status names for "self" compared as for the target; test over all skills that give a status. 13 skills never ended (the fight writes "Maximizepower", the rule asked for "MaximizePower"); found on the way and repaired: "Ally lacks Marionette" took the buff back with every second cast. 83 buff skills are cast in a real fight by the test; either spelling in an old save works
- ✅ 3. The thief's bag: stolen items and Mug zeny come like every drop, watched and away; a bag filled by an old version gets free when the save is loaded. Usable items, ammunition, the restock list and what the character's rules, skills and companions need stay in the bag; the rest goes into the storage, nothing is sold or lost (six bags filled by the old version for 8 hours, 150 made-up saves). A Rogue with such a bag on Payon Cave made 46 kills an hour, now 1,373. Save version stays 5: 0.3.0 (and 0.3.1, never published) open the new saves and the other way round
- ✅ 4. Aimed monster skills go at the monster's own target, as its blows do. The rules took the first living member of the list. Same party, Orc Dungeon, four runs of an hour: Wizard first against Knight first was 360,731 against 439,374 exp, now 420,591 against 405,153
- ✅ 5. The pinned self-test and save-proof numbers did not change: their parties hold no caster, thief or buff rule, so there was nothing to renew. Normal parties and timings before and after are in the report
- ✅ 6. Changelog, handover; looked at the app (Bard, Alchemist, Priest, a called homunculus, stolen items, a full bag from an old version) at 320 px and normal width. Typecheck clean; complete tests: 394 files, 4,219 passed, 40 skipped, 0 failed, exit 0. ⚠️ Not tried on a phone or in the Windows app, only in the browser
- ✅ Added on 2026-12-26: a change of a party that fights with Mammonite off the screen stopped all saving (0.2.0 to 0.3.0; no file was damaged). First commit of this branch. It was also prepared alone as 0.3.1; the owner decided on 2026-12-26 not to publish that, so it comes with the next version. Branch fix-0.3.1 is in main and deleted
- ✅ Added on 2026-12-26 (review of the unpublished 0.3.1, Low 1): zeny a party pays because a member comes back from a job change, a pet becomes loyal or a mercenary leaves during time away is in "Zeny spent" of Welcome back. Low 2 (a debt above the purse is forgiven) is a game rule: no change

## 2026-12-25 — Repairs after 0.3.0, part A: the safety net and one display fault (Claude worker, branch after-030-safety)

- ✅ 1a. Save guard M1: freezing right after publishing keeps the tests green while app.json still holds that version. v0.3.0 is frozen; the copy holds rule numbers, field names and error texts only, nothing private and nothing from the RO client
- ✅ 1b. Save guard M2: all nine cases of the review are found, and 64 of 64 more limits and words made stricter one by one. The comment in migrate.ts says what the guard does. ⚠️ Not found: how deep condition groups nest, a new form of a record's keys, a change that needs two values changed together; whether an old release misreads a save it accepts stays a judgement
- ✅ 2. Full test runs end red although every test passes: the long loops pause once per round (test bodies and checks unchanged), `pnpm test --maxWorkers=4` now reaches vitest in both release scripts (with `--` before it the limit was dropped), advice removed from the handover. Three runs of the background tests: 163 passed each, exit 0, no onTaskUpdate error
- ✅ 3. A member who is down lies there with an empty bar and "Defeated", after time away, for another party, when the app opens and in every later fight; one rule from the game's state for picture, bar and text. Looked at in the app before and after, 320, 360 and 1280 wide, two and twelve members, reduce animations. ⚠️ Corrected after the review: this first version changed the town service after a watched wipe (the party stood there with empty bars and lay down once healed); repaired below. A party on its way to town is shown on its feet, as before
- ✅ 4. The release script (and the older Android one) refuses before it writes, builds or publishes while the changelog's first heading is not the released version with a date; a dry run says so
- ✅ 5. Measured, alternating, four runs each, medians (0.3.0 | main): 30 days 1,962 | 1,555 ms, one day forecast 1,229 | 934 ms in the bench tests; built into one file as in the app 1,336 | 1,261 ms and 876 | 634 ms. main is not slower than 0.3.0; targets 2,000 and 1,000 ms. No change made
- ✅ 6. %TEMP%\r307m deleted, its three links first; packages (499 files) and game data (24 files) have the same count and size as before
- ✅ Typecheck; complete tests with four workers: 386 files, 4,028 passed, 40 skipped, 0 failed, exit 0 and no runner error. ⚠️ Not tried on a phone or in the Windows app, only in the browser

## 2026-12-26 — Repairs after the review of part A (Claude worker, branch after-030-safety)

- ✅ 1. After a watched wipe the party lies in town with empty bars and "Defeated" until it is healed, and sets out on its feet at once: the 1.8 s of lying there with full bars is gone too (on main it was there). A test plays the whole run on the real game. Looked at frame by frame: the wipe, a trip to town with a member already down, after time away. A member who was already down walks to town, lies there during the 10 s of service, then stands up healed
- ✅ 2. Save guard: also finds kinds that are only the names of an object's fields. The three cases of the review are tests; no false alarm on this build
- ✅ 3. Low findings: the shortest text (and list) is compared as well; the handover says to freeze the save check right after publishing; a changelog date that does not exist is refused
- ✅ 4. The line above about the town service is corrected
- ✅ 5. Typecheck exit 0; complete tests: 387 files, 4,041 passed, 40 skipped, 0 failed, exit 0, no runner error. ⚠️ Not tried on a phone or in the Windows app

## 2026-12-25 — Merge the away fix for the version after 0.3.0 (Claude worker, item 307; owner: "Yes, in the next version after 0.3.0")

- ✅ 0.3.0 published on 25 December 2026 (tag v0.3.0 at ac81602)
- ✅ Merge away-equals-watched (reviewed three times: ready). Its changelog line stands above 0.3.0 under "Next version · not released yet"; the 0.3.0 section is unchanged
- ✅ Saves of the merged code are accepted by the real code of v0.3.0 and the other way round: 834 of 834, homunculi and mercenaries among them; nothing changes in reading. The save version stays 5
- ✅ Merged diff read against 0.3.0: nothing touches the save version 5 step, and no rule of the saved sets clashes. ⚠️ Found, not changed: a member can now be down when the player comes back, and the Fight page then draws it standing with an empty HP bar (the text says Defeated)
- ✅ Typecheck; complete tests: 389 files, 4,000 passed, 40 skipped, 0 failed (⚠️ the known vitest `onTaskUpdate` runner error came with the background tests, also when they were run again in parts; no test failed). Bench tests of the away fix pass; Knight 60 held in town 0 of 12
- ✅ No version bump, tag, release or build. ⚠️ The frozen save check still holds 0.2.2; it is renewed in the next job, with the repair of that guard

## 2026-12-25 — Two repairs before the 0.3.0 build (Claude worker, branch repairs-0.3.0, reviewed twice: ready, merged on 2026-12-25; owner said yes)

- ✅ Map picker: the list of maps has a limited height again and draws only the rows near the window (level 45: 24 rows instead of 209). What stands above the maps scrolls with them. ⚠️ Not tried on a phone
- ✅ (Found by the separate review) Map picker: switching Suited off drew all 324 maps. Every filter, search, area and the roam editor now keep it to the rows near the window, at any order; the search box keeps focus and text
- ✅ "Equip" on a saved set: a piece refined or carded since is put on as it is now, and the game asks before it replaces skill rules that differ (use the saved ones, keep, cancel); one question for a whole saved party

## 2026-12-25 — Save version 5, before 0.3.0 is built (Claude worker, branch save-version-5, reviewed: ready, merged on 2026-12-25; found by the review of 0.3.0)

- ✅ Save version 5 with a step 4 to 5 that changes nothing in the game; every place that assumed version 4 looked at. Online database: 5 is taken and a 4 over a 5 refused, tried with both SQL files on a local test database. ⚠️ The live database was not touched or looked at
- ✅ The real 0.2.2 code says "update" for a version 5 save in the file, in an import and online; nothing is overwritten and its automatic upload pauses. Saves of version 1 to 4 load and lose nothing. ⚠️ Tried with the 0.2.2 source code, not with the installed program or a phone
- ✅ A test fails when the save changes in a way the last release refuses and the number stays the same. ⚠️ It must be renewed after every release (one command, docs/dev-setup.md)
- ✅ One line in the 0.3.0 changelog and in the release notes: update every device

## 2026-12-25 — Side-by-side fight into 0.3.0, build again, not published (Claude worker; owner: "Put it in, but ask me again before publishing")

- ✅ Merge fight-side-by-side (reviewed twice: ready), one line in the 0.3.0 changelog and in the release notes, changelog date set to the day of the build. away-equals-watched stays out, it is for the next version
- Typecheck and complete test run, 0.3.0 built again without publishing, with the save version 5 and the two repairs in it (this and the next points happen after this commit, so that the release commit stays the last one; results in the worker's report)
- Check the built files and the Windows test twin again: Storage rounds, 0.2.2 save, page list
- (Added) In the twin too: the map picker after every filter, and "Equip" on a saved set with all three answers about the rules
- New in the twin: Fight with 1, 4 and 12 members and a boss, minimised right after the start, wide and narrow window
- (Added) A save of 0.2.2 opens in the twin, plays on, is written as version 5, and its backups stay readable
- ✅ (Added) The steps around a test get the same time limit as the tests, so that a busy PC does not fail them

## 2026-12-24 — Fight side by side: findings of the separate review (Claude worker, branch fight-side-by-side, merged on 2026-12-24)

- ✅ Sprite clock ran 80 to 180 ms ahead, walks started with a jump: takes the time of the frame itself now, within 1.5 ms. ⚠️ The way for a phone with another clock is only tested with made-up frames
- ✅ Large parties walked all the time: 12 members 1.1 walks per member and minute (before 18.8), 8 members 1.1 (before 14.1). Everybody keeps a seat, the next monster steps in
- ✅ Tests measure real pixels; no blow from further than 60 px at a usual monster (before 9 to 20% with four and more members)
- ✅ The fight stays around the middle from 320 to 480 px
- ✅ Width 0 does not fail; the last blow of a fight is finished before the party goes home
- ✅ Second review: a canvas first drawn after its page was hidden for over a minute is on time at once (it was late for minutes)
- ⚠️ 12 members stand all around the monster, so left and right are not apart there

## 2026-12-24 — Fight side by side: party left, monsters right (Claude worker, branch fight-side-by-side, merged on 2026-12-24; owner: "update gameplay to instead of front and back chars vs mobs Make ie left and right it feels better")

- ✅ Places and directions: party left, monsters right, facing each other; a melee fighter stands next to its target, archers and casters keep their place. Homunculi and mercenaries are not drawn in the scene today, none added
- ✅ A melee fighter without a living target goes to the first living monster (first part of A1 only)
- ✅ Monsters walk in from the right and stop beside the member they attack; ranged ones keep their distance
- ✅ Fit: tall monsters and bosses are drawn whole, smaller when needed; small map moved to the top left. ⚠️ Very wide boss helpers cover the members at the left
- ✅ (Added) Monsters that join a running fight are drawn; a fight the party was called away from leaves no monster standing in town; a walk is drawn to its end
- ✅ Looked at in the running game at 320, 360 and 450 px: 1, 4 and 12 members, bosses, a loss, town, party switch, reduce animations. ⚠️ With 12 members around one small monster it is hard to see
- ✅ Speed with the large test save: 59.8 pictures a second, today's build 59.9. ⚠️ Not tried on a phone or in the Windows program

## 2026-12-24 — Item 307, fixes after the second review (Claude worker, branch away-equals-watched, merged on 2026-12-25)

- ✅ Finding 1: parties that wear out about once an hour are held in town while away, never watched. Now 0 held at level 60, 65, 70 and 85; exp within about 3% of watched
- ⚠️ Finding 2: a full roster without sit rules takes 2 to 3.5 s for 8 hours; no safe speed-up found, nothing changed, the owner decides
- ✅ Finding 3: cap the average of a life, upper limit on the end of a stretch
- ✅ Finding 4: stretch.ts valid UTF-8
- ✅ Finding 5: measurement cap by whether a party is measured in stretches, not by map
- ✅ Changelog line

## 2026-12-24 — Item 307, fixes after the review (Claude worker, branch away-equals-watched, merged on 2026-12-25)

- ✅ Finding 1: old samples no longer count, also when the save was made while the party was watched, or an old version shares the save
- ✅ Finding 2: parties without a sit rule that use HP and SP slowly: 8 hours away now within about 5% of watched (was +35% to +53%). ⚠️ A party of 12 of this kind costs about 1.3 s for 8 hours, five of them 3 to 4 s; the benchmark stays under its 1,200 ms limit
- ✅ Finding 5: tests for the 90% rule, the 1 hour limit, the shortcut and a save with no rates
- ✅ Finding 4: cause found, nothing to change: the test characters start with an empty exp bar, so an early death costs them almost nothing
- ✅ Changelog line and contract text

## 2026-12-24 — Storage page fix into 0.3.0, build again, not published (Claude worker; owner: "Fix and test, but ask me before publishing")

- ✅ Merge storage-page-copies (reviewed separately: ready, no blocker), one line in the 0.3.0 changelog and in the release notes
- ✅ Typecheck and complete test run (3,907 passed, 40 skipped, 0 failed), 0.3.0 built again without publishing
- ✅ Check the built files and the Windows test twin again: rounds and closing time, 0.2.2 save, page list (all 73 pages opened)

## 2026-12-24 — Storage page stacks copies of the tabs (Claude worker, branch storage-page-copies; merged on 2026-12-24)

- ✅ Test first with the real router: failed on the old code, passes after the fix
- ✅ Every way to a tab page checked; stacked copies: Carried > Storage, Welcome back over another page, a new character, Save / Settings from character creation, Back links of the developer pages. All fixed the same way
- ✅ Back button and browser back checked in the Windows twin. ⚠️ Android back key not tried on a phone
- ✅ Measured before and after, large and small save: after 6 rounds 7 sets of tabs and 4 pictures a second before, 1 set and 60 after
- ⚠️ v0.2.2 has the same code; not measured, its files were not at hand
- ✅ Typecheck and all app tests (150 files, 1,205 passed); the full suite is still to be run after a merge

## 2026-12-23 — Merge refine-blank-page, test, build 0.3.0, not published (Claude worker; owner: "Yes, merge, test and publish 0.3.0")

- ✅ Merge refine-blank-page with a merge commit; install, Expo patch applied
- ✅ (Added) Changelog entry for 0.3.0 in the app, before the tests and the build
- ✅ Typecheck and full suite in 3 parts: 375 files, 3,900 passed / 40 skipped, 0 failed, each part one complete run. ⚠️ the core part ended with the known Vitest `onTaskUpdate` runner error only; main pushed, merged branch deleted
- Build 0.3.0 with the release script, without publishing; push the "Release 0.3.0" commit, no tag (this and the next points happen after this commit; results in the worker's report)
- Check the built files: version, version code, signer, latest.yml, sizes, no secrets inside
- Windows test twin: start, fight, restart, 0.2.2 save, every page at 320, 360 and 450 px
- ✅ Release notes for players written, not published

## 2026-12-23 — Refine page can open empty (Claude worker, branch refine-blank-page)

- ✅ Reproduced in fresh loads with a 12-character save: Refine empty in 4 of 5, also without device emulation; a new one-character save never showed it
- ✅ v0.2.2 checked with its public files: affected, only on a slower PC (1 of 5 at half CPU speed, 4 of 5 at a third)
- ✅ Windows app checked in a test twin with its own data folder: affected (3 of 5)
- ✅ Cause: on the web each page was a separate, later-loaded file; React's low-priority retry for it was restarted by every frame of the game loop. Not the export patch, not the merge
- ✅ Every page opened from a tab checked: all were slow or empty from the same cause on a slower PC
- ✅ Fix: the web build holds every page from the start (one setting), with a test that failed before; then 0 empty in the export and the twin at 320, 360 and 450 px
- ⚠️ Checks: typecheck clean; full suite in 3 parts, 8 files hit time limits on a PC at 100% load, none gave a wrong result; reruns passed except one slow engine test, whose printed result is within its limits but which was cut off before it was marked passed. The branch changes nothing in `packages`
- ⚠️ Not on a phone: Android never had the setting (checked in the build settings only)

## 2026-12-23 — Merge online-save-limits and build-and-minimaps, test, build locally (Claude worker; owner: "Only merge and test, do not publish yet")

- ✅ Merge both branches with merge commits; only this file conflicted, both sections kept in full; install, Expo patch applied
- ✅ Typecheck and full suite in 3 parts: 374 files, 3,898 passed / 40 skipped, 0 failed. ⚠️ core part run twice: the first run had 5 tests over the 120 s limit on a loaded PC, all passed in the second; the known vitest `onTaskUpdate` runner timeout came in both
- ✅ A new and a rich save made with the code of v0.2.2 load through the real load path with nothing lost; time away made up once
- Exe from merged main, started only as a test twin with its own data folder (done after this commit; result in the worker's report)
- Online save section at 320 px and normal width, fake backend (after this commit; same report)
- Android APK built locally, signature compared with 0.2.2 (after this commit; same report)
- Nothing published: no release, tag, upload or version change

## 2026-12-23 — Upload pause, corrections after the review (Claude worker, branch online-save-limits)

- ✅ M1: after a Replace whose reply was lost, a second press within the minute no longer leaves automatic online save off; the same fault fixed after a "too large" and a "no room" pause; a pause that is still true stays
- ✅ L1: a start try refused as too soon sets one more timer from the time the server names; two requests at most
- ✅ L3: tests for the unguarded checks, each seen failing without its check. ⚠️ the third check (no retry while paused) was part of the M1 fault and is gone; its case has a test
- ✅ L2, L4: docs on changing device within the minute and on the 2 free places; measured size of 10 full accounts (9 minutes)
- ✅ Checks: typecheck, online, save, More screens and desktop tests 476 passed / 4 skipped (need the live project). ⚠️ full suite not repeated (only `online/` changed), not looked at in the running app

## 2026-12-23 — One upload a minute per account (Claude worker, branch online-save-limits)

- ✅ Database: an overwrite within 60 s of the last accepted upload is refused (`upload_too_soon`), the seconds beside the cap; first upload never waits, a refused try writes nothing, conflict and older format win; undo script updated — 97 checks on a local Postgres 17
- ✅ Other ways to write the rows as a signed-in player: none found that gets around the pause (all direct writes and deletes refused)
- ✅ App: not a failure and no pause; one more try after the wait, else at the next start; plain message for Save online; each flow tested
- ✅ Docs: the pause, how to change it, what it does not stop, what the published app shows
- ✅ Flood with the pause: 1 account 65 s = 2 uploads, +6 MB; 10 accounts = 20 uploads, +63 MB
- ✅ Seen in the running app (fake backend, headless Chrome) at 320 and 412 px, with the automatic second try
- ✅ Checks: typecheck, desktop build, full suite 371 files, 3,857 passed / 40 skipped, 0 failed; one of 4 parts ended with the known Vitest `onTaskUpdate` timeout only. ⚠️ live project, tools/online-test (changed, not run) and Supabase CLI not tried; web export not tried (known EMFILE)

## 2026-12-22 — Online save limits, corrections after the review (Claude worker, branch online-save-limits)

- ✅ M1: migration comment and docs say what the limits do (bound stored saves) and do not do (stop one account uploading again and again on purpose); no rate limit built, owner is being asked
- ✅ M2: at most 10 online saves instead of 20, in migration, docs and tests, with the measured sizes
- ✅ L1: docs give the release order (app first, database second) and the undo (`supabase/undo/`)
- ✅ L2: `lock_timeout` of 5 s in the migration
- ✅ L4: docs say that old copies stay when only a save is deleted; "at the very most" corrected
- ✅ Checks: migration, undo and migration again on a local Postgres 17 (60 checks), typecheck, online and More screen tests 117 passed / 4 skipped (need the live project). ⚠️ full suite not repeated; live project and Supabase CLI not tried

## 2026-12-22 — Online save limits, stage 1 safety (Claude worker, branch online-save-limits)

- ✅ App, N1: check that the game loads again before every upload (automatic, manual, overwrite); if not, send nothing, keep the online save, pause automatic upload, say why; failing test first
- ✅ App, N5: own message for "too large" and "no room for another online save", pause automatic upload, manual try stays possible
- ✅ Database, one new migration: 2,000,000 bytes (octet_length) in table check and function; at most 20 online saves, first uploads only; stops and changes nothing if a stored save or old copy is over; 10 old copies, rights, locks, search_path unchanged — run on a throwaway local Postgres 17 (42 checks), not on the live project. (20 became 10 after the review, above)
- ✅ docs/online-save.md: limits, how to change the number, read-only size query, warning about `supabase config push`
- ✅ Checks: typecheck, full suite in 3 parts, desktop typecheck and build — 371 files, 3,844 passed / 40 skipped, 0 failed. ⚠️ not seen in a running app; web export not tried (known EMFILE); tools/online-test (live project) not run
- ✅ Push the branch only; no pull request, no merge

## 2026-12-22 — Web and exe builds finish again, smaller minimaps (Claude worker, branch build-and-minimaps)

- ✅ "Too many open files": confirm, fix at the root in small groups, survives a fresh install, fails loudly on a later Expo, test — 8,528 real files: EMFILE and 630 empty before; 8,528 and 20,000 complete after; pinned pnpm patch, 32 writes at a time; a CLI version change stops `pnpm install`
- ✅ Export check refuses empty or half-written files, test first — each asset against the hash in its name, scripts parsed, missing files reported
- ✅ Minimaps 256 px on copy, never enlarged, fewer colours, originals untouched, unchanged ones not redone — 167 MB → 13 MB, second run makes 0
- ✅ Leave out only maps that can never be shown; tests for every listed map and for a missing one — 81 left out, 668 kept
- ✅ No new dependency — pngjs and Node only
- ✅ Compare before/after on the fight screen and map details at 1x, 3x, 4x — 7 maps, no visible difference
- ✅ Prove the web build in one headless browser, 360x800 and 320x640
- ⚠️ Exe build finishes, unsigned, not published — the built exe was not started: it always opens the owner's save folder; its packed code and files were run with an own empty folder instead
- ✅ Sizes: web 8,555 files 392.8 MB → 8,474 files 238.7 MB; exe installer 459.6 MB → 307.7 MB
- ✅ Typecheck and full test suite, in parts — typecheck clean; 374 files, 3,866 passed / 40 skipped; one vitest worker RPC timeout in the core part (load, no failing test)
- ✅ Extra: release builds left out minimaps and sounds (folder list in `cache-files.mjs`), own commit

## 2026-12-11 — Rebase rule-fixes (PR #2) and mercenary-rates (PR #3) onto main after UX PR #1 (Claude worker)

- ✅ Rebase PR #2 onto main per PR #1 merge note; keep both sides in game-store.ts hunks — 6 hunks + replaceState: fellBackFrom/watchingNone and every `live: null` kept; step resets `live` when watchBack changes the watched party
- ✅ Fix JobChangeCard.tsx for new Fight/Job UI; keep PR #1 Farm confirm — confirm text uses partyId/partyName; Farm button still goes through goHere
- ✅ Rebase PR #3 onto new PR #2 head — clean, no conflicts
- ✅ Typecheck + full suite on each branch — PR #2: 370 files, 3,822 passed / 40 skipped; PR #3: 371 files, 3,836 passed / 40 skipped; typecheck clean; one vitest worker RPC timeout each (load, no failing test)
- ✅ Web build 360 px, silent, fresh profile: job change + party return, Welcome back catch-up progress — headless Chrome, muted, new profile, clock shifted; Novice→Swordman confirm renders ("rejoins Tester"), party back after the 1 h wait; Welcome back 3 h / 7 d / 30 d, progress 3 min → 6 d → 15 d → 27 d → done, never backwards. ⚠️ solo party only (no 2-member check); test Swordman (130 points unspent) wipes on prt_fild07 live and offline alike
- ✅ Push with PAT only (force-with-lease to own two branches), report; no merge
- ✅ Never git worktree remove --force on a worktree with node_modules junctions — no worktree removed

## 2026-12-11 — Resume after PC restart: rule-fixes follow-up (Claude worker, PR #2)

- ✅ Homunculus offline drift (Lif pay_dun00 29.6%, limit 25%): find root cause, within limit, un-skip both tests; check other homunculus/mercenary jobs; offline = online rewards — 30-seed check was noise (SE 34%); 300 seeds 1 h: 8.6%, lives 3.81/3.76 min; first death 100 seeds 3.7/4.8 min; no skips. Fixed Amistr over-death (HP wear on followed homunculus): 34→1 down of 100 (live 2). ⚠️ all kinds ~5% less offline when never killed (rates lag level-ups, left); mercenaries never die offline → own PR (coordinator: option b)
- ✅ New characters sit below 70% HP: update pins, design doc, tuning, contract in same commit; re-run fresh Novice first hour (wipes, level) — pins 964/3242226069, 36988/1650120439; allocated Novice 0 deaths. ⚠️ owner: Knife Novice seed 4 still 3 wipes, held, level 2; cause First Aid spam in that seed, sit threshold no effect; 8 seeds: ~3 wipes each, level 4.6 with First Aid / 3.8 without
- ✅ Update PR #2 body; own PR until ready; worker_done with link — body updated (70% rule, homunculus checks, known mercenary gap, Novice numbers); Sonnet review fixes in the follow; typecheck 0, 327 files / 3,439 passed / 40 skipped; no CI, no review comments
- ✅ Mercenary death model by rates (death draw, leave, loyalty −1, re-hire fee with autoRenew) on new branch from rule-fixes, own PR depending on PR #2 — branch cntt-atino/mercenary-rates; zeny/h Swordman 87,500 live vs 83,067 rates, Archer 168,233 vs 173,600; loyalty equal; exp without autoRenew +3.6/+4.7%; followed once (8 h catch-up 0.5 s); full suite 3,454 passed / 40 skipped

## 2026-12-11 — Three owner-approved rule changes (Claude worker, branch rule-fixes)

- ✅ Offline catch-up never drops time: finish all owed time in chunks, yield between chunks, progress state for Welcome back; same results for time that fit the old budget; remove "dropped" text — 7198e0c; 8 s cut-off removed, same 1-min slices and 50 ms yields, progress via existing away notice; tests: 20 min B1 repro, 30 days, slice list
- ✅ Job change keeps the party: keep slot, rejoin same party/map when wait ends; handle disbanded/moved, full, fighting (not a loss), catch-up crossing wait end — b433ee7, e45c949; rejoins its party wherever it is, a solo party is re-created on its map (same id); gone/full → stays out with event; joining a fighting party loses nothing; catch-up across the wait end = sliced advance (tests)
- ✅ New-character rules: rest below 50% HP (was 90%), First Aid rule at 60% HP for characters with the skill (rAthena id/name) — a3f60a4, c23a9f9; rules: potion <30%, First Aid (NV_FIRSTAID 142) <60%, sit <50% HP, sit <20% SP; First Aid heals in a real fight step (test); pins changed 960/2444163362→968/3270425389 and 36864/1260513644→36988/3140519365 (new rules only). ⚠️ owner: fresh Novice+Knife now wipes 3×/h, level 2 after 1 h (was >5); by-rates drift 65% for a default-rules Knight+Lif (test fixture keeps old rules, it.skip shows the gap)
- ✅ Record each change in design doc / tuning / contract with the code
- ✅ Typecheck + tests incl. new tests per change — typecheck 0; full suite 327 files / 3,439 passed / 42 skipped (2 new skips show the homunculus drift); Opus whole-branch review → fixes 75c0884 (long catch-up kept its summary), 17492cf (two waiting members), 15ce4e6, 91ef52f (hidden-tab double play, watch after reload); re-reviews clean
- ✅ Silent web check with fresh character; one dev server, stopped after; say what was not tested — headless Chrome --mute-audio, fresh profile, 360 px, port 8151, stopped after. Seen: 4 new rules; 3 d away fully calculated (Lv 6→49, no "dropped" text); Swordman change: confirm text, solo party gone during wait, back after (idle in Izlude as before), watched again after reload. Not tested in browser: First Aid cast in a live fight (test only), rejoin of a multi-member / full / fighting party (tests only), phone/exe builds
- ✅ One PR, own it until ready; no push to main / merge / publish — see PR link in worker report

## 2026-12-11 — RO Idle UX overhaul, subagent-driven (Claude coordinator)

- ✅ Write task-by-task plan for phases 0-6 and 8 in docs/superpowers/plans/ — 2026-12-11-ux-overhaul.md (4409905)
- ✅ Phase 0: Town button / no dead ends, warning before leaving Novice training ground, Farm shortcut asks fight-loss confirm, stat buttons 44 dp — 47c9ada..b260874; Opus review fixes 9be6b6b (stale fight check after warning, log clock, Town at training home); browser 360/450 checks pass (Town confirm from a field not waited for)
- ✅ Phase 1: theme.ts tokens + Sheet, SegmentedTabs, Chip, Badge, Strip, Toast, EmptyState, shown in kit gallery first — 24c6f2c..df67454; one flat Button/Popup/TabBar, colour guard test, toasts show above sheets; Opus fixes (Escape stacking, focus ring, primary button); browser 360/450 pass, shots assets-out/ux-p1-*
- ✅ Phase 2: Fight home (switcher, place line, goal strip, earnings line, action row Map · Town · Rules · Bosses, held strip, monster names) — df67454..08ecd79; Opus fixes 040c194 + perf round 08ecd79 (live earnings O(1), goal cache, one Town subscription); browser 360/450 pass, shots assets-out/ux-p2-*
- ✅ Phase 3: Map sheet + Party tab cleanup — bacd663..568e893, 084a2e0; Opus fixes 7e2ed2f (Roam asks before leaving training ground), 139babf/4026df5 (web sprites as cached images — browser had lost them to the WebGL limit)
- ✅ Phase 4: Character (switcher with roster, attention card, Spend sheet, job card, build plan link) — 0416219, fdbc05a, ef3d736/571537d, 74c89d3/1b9b06f; Opus fix 180257e (job card no per-tick hints)
- ✅ Phase 5: Storage (one-row nav, Recent, Sell loot, selection bar) — d144fa3..17bf19e; Opus fixes ef07a73..3122ed9 (Sell loot keeps supplies + summed job items, Sell many warns, bar throttled); browser 360/450 pass, shots assets-out/ux-p345-*
- ✅ Phase 6: Welcome back sheet + loading screen — c1db444, 7fd8aa3/45204a5; Opus fixes c14afb7/50c940c/4b2419d (progress never backwards, Needs-you row wraps, Sheet closable); browser 360/450 pass, shots assets-out/ux-p68-*
- ✅ Phase 8: Feel: toasts, motion off under Reduce animations, sound cues (level up, card drop, wipe, job done) following Sound switch — 9ca6e7b..26997ec, e565f48/2f4439b, 02417f2, 6b907f8; canvaskit crash fix 441e2f3; level-up cue on/off checked in browser. Toast-over-sheet not reachable in a real flow (kit gallery only)
- ✅ One draft PR after phase 0, keep pushing; checks green — PR https://github.com/voanhduy1710/ro-releases/pull/1, ready for review after final Opus review (fixes 048bca2); repo has no CI checks
- ✅ Each phase: typecheck + test, web play at 360x800 and 450 px, screenshots, report to coordinator — final 3785 passed / 40 skipped; not tested: Android phone, exe, 12-member party live
- ✅ (Added 2026-12-11) Unspent-points badge + Build plan link — badge 0416219, plan link in Spend card fdbc05a, plan editable from Roster sheet 74c89d3
- ✅ (Added) Monster names and exp numbers on Fight — 5472fb2 (names over monsters, exp bar numbers)
- ✅ (Added) Readable minimap/place name — bd3ead3 (place names, larger minimap label)
- ✅ (Added) Map list nearest-first, all drops + chances, exp at current rate — bacd663..e0b8127 (nearest first, Suited chip), a14501e (all drops with engine chances, exp at rate, labelled 'alone')
- ⚠️ (Added) Small text bugs from review-fable-5.2.md — done in phase 0: log clock, job countdown, rule popup error, roster tile; minimap name/focus ring/away text come in phases 1, 2, 6
- ✅ (Added) Dev web start runs data import (pnpm mobile:web works on clean checkout) — scripts/ensure-data.mjs (7e04c05)
- (Added) Do not touch catch-up.ts / away.ts / job-change keep-party / rest % (rule-fixes worker); keep edits there minimal
- ✅ (Added 2026-12-11) Fight view: remove the jump-to-hit; melee stands next to its monster and attacks in place; ranged/casters keep range, no jump; display only, keep zoom; 360x800 screenshot of melee adjacent — aacb7a9 + review fix 0157f80 (casters follow game back-line rule; first swing/number wait for walker), shots assets-out/ux-fight-melee-*

## 2026-12-03 — Opus review of livelier-fight-view, then merge to main (Claude worker)

- ✅ Display only: no game-core/results/catch-up/save change; pins unchanged; scene follows event feed only — branch touches no packages/, save, store or sim files; scene still built from feed events (motion/effects are display timings on the sprite clock)
- ✅ No client art committed (minimaps in assets-out only, .gitignore); fallback when art missing — no png/bmp/jpg in the diff; 749 minimaps in assets-out + bundled copy, both git-ignored; new_1-3/new_1-1 (no client art) show drawn map box and drawn ground in browser
- ✅ Asset extractor: Korean paths, safe writes, tests — Korean folder via existing GRF reader; only plain basenames written (traversal/nested names skipped, tested); corrupt bmp reported as gap (tested); writes same as other sections
- ⚠️ Animation: walk/attack/step back, ranged+casters stay, bursts no pile-up/teleport, dead, party 12, reduce animations — fixed 92032b7: melee kept the side walk facing for the rest of the fight after its first swing, and walked facing right even when the target was to the left. Ranged/casters stay, bursts restart from the current spot, reduce animations clears walks/knockback/flash (tests). Left as is: the hit flash and damage number start at the event, up to 160 ms before the walker arrives; a member killed during its walk snaps home. No 12-member party in browser (needs level 30)
- ✅ Performance: no hot-loop allocs, timers/RAF cleanup on unmount/background, no memory growth, 4x throttle usable — draw loop index-based with pre-built paints/rects; ground RAF cancelled on unmount and AppState background; 1x 56.7 fps (median 16.7 ms); heap 90-126 MB sawtooth over 2 min, no climb. 4x throttle dev build: median frame 16.7 ms but ~1 s stalls; trace shows dev React rendering the whole screen (TitleBar, FeedLog, createTask/logComponentRender), Fight view components ≈0.7% of samples, so not from this branch; release build not measured
- ✅ UI: bars + minimap readable at 360 px and exe width, nothing covered; minimap tap toggle — 360 px checked live (bars crisp, minimap in corner clear of party; tap → aria-expanded false, panel 76×15); exe width from Codex's 450 px shots
- ✅ Typecheck + tests (--maxWorkers=2); one web check 360 px, review-fightview-*.png; server stopped — typecheck 0; 326 files / 3,403 passed / 40 skipped (pins in suite); 6 screenshots incl. melee and travel frame strips; sound off in the test browser only; server 8144 stopped
- ✅ If READY: merge to main, push; no tag/release — READY after 92032b7

## 2026-12-03 — Livelier Fight view (Codex worker)

- ✅ Moving and hitting: melee walk/attack/return, ranged/casters in place, monster entry — c74cc9e; timing/continuity tests.
- ✅ HP/SP bars over every party member; keep monster HP bars — 31bc754; event/state resources, 4 px tracks.
- ✅ Travel ground scroll, arrival map, toggle minimap; extract client minimaps with fallback — 6aa0c08; 749/751 minimaps, two decode gaps.
- ✅ Hit flash, heavy/critical knockback, cast circle; respect reduce animations — a3bd498; scene render tests and browser proof.
- ✅ Typecheck exit 0; reference suite 3,400 passed / 40 skipped, final focused checks green; pins unchanged. Silent web 360/450 px, screenshots + GIF/frame strip in C:/rAthena/assets-out/fightview-*; fresh-load sample 56.4 → 58.8 fps, main-canvas recording 0.241 → 0.221 ms; server 8143/browser stopped. Local commits only; report docs/superpowers/plans/2026-12-03-fight-view-results.md; Claude review next.

## 2026-12-03 — Opus review of norvane-followup-fight-zoom, then merge to main (Claude worker)

- ✅ Nothing left of power/bank; old saves with those fields load (test) — grep clean (only Maximize/Magic Power skills); retired-fields.test covers object, string and null bank values
- ✅ Welcome-back summary kept; no offline-only reward cut left — bank 70% payout hooks (giveZeny, auto-sell) gone; normal catch-up pays 100%
- ✅ Boss wait deterministic, slicing-reproducible, Stop ends at once, no hot spin — fixed: queue started mid-trip cancelled the trip (party fought the target map from where it stood); Stop / same-map order left the party idle until the old respawn time. 8 h test now asserts several kills and an open wait (6 kills); 40-day wait catch-up 0-2 ms
- ✅ Pins unchanged (960/2444163362, 36864/1260513644) — pin sources untouched by the branch; pin tests pass in the full suite
- ✅ Fight zoom: crisp, readable at 360 px and exe width, nothing clipped — fixed: crowd factors 0.8 / 0.5 shrank sprites below native size (12-member party ~42 px, pixel rows dropped); every crowd now at 1× native. 12-member party checked at 360 and 450 px (exe default)
- ✅ Typecheck + tests; bench same-minute vs main; web check 360 px, review-followup-*.png — typecheck 0; 322 files / 3,388 passed / 40 skipped; bench main 09:12 failed only the load-sensitive 8 h advanceByRates gate (1,082 / 1,284 / 1,817 ms), branch 09:17 all 11 files green (1,168 / 1,138 / 1,105 ms); 6 screenshots (12-member fight 360 + 450 px, boss waiting 1 h 31 min, Stop → fighting at once, roam editor 5 min / list 275 px); music off in test browser only; server 8142 stopped
- ✅ If READY: merge to main, push; no tag/release — READY after fixes 031ddf6, 67ac959

## 2026-12-03 — Norvane follow-up (Codex worker)

- ✅ Remove power functions, tuning, UI, tests and docs; old saves stay v4.
- ✅ Remove offline time bank; keep welcome-back summary; audit offline = online rewards.
- ✅ Roam defaults to every 5 minutes; kills remains selectable.
- ✅ Boss queue waits deterministically for the first available boss; Stop ends immediately.
- ✅ Proper area names with sources; map list stays usable at 360 px with roam editor open.
- ✅ Zoom out Fight with crisp art; before/after screenshots.
- ✅ Typecheck; 322 files / 3,386 reference tests passed, 40 skipped; bench 161 passed / 4 skipped; pins unchanged; 15 inspected web screenshots; server 8141 stopped; results in docs/superpowers/plans/2026-12-03-norvane-followup-results.md. Same-minute 8 h benchmark: main 1,656 ms (timing fail), branch 1,122 ms (pass). Local commits only; Claude review next.

## 2026-12-03 — Opus review of norvane-idle-research-features, then merge to main (Claude worker)

- ✅ Determinism / purity: no random/clock/IO; deterministic roam/queue switches; slicing reproducible; pins unchanged — switches only at encounter boundaries at event time; 8 h one call = 7/32/61/480 slices for roam (kills, minutes), queue, stopped roam, 6 roaming parties; pins pass in full suite
- ✅ Save v4: new fields optional, old saves load, round-trip tests — validators per feature, old-save and bad-cursor tests
- ✅ Rules unchanged: boss cooldowns/fees/loss, equip rules, MoveConfirm, wipe streak (45e9f79 vs owner rule) — automation goes through huntBoss/setPartyMap (dead member → town first, fees charged), never leaves a fight; 45e9f79 only keeps the streak (automatic travel is not a player intervention, no fight lost), matches owner rule
- ✅ Performance: 8 h catch-up with roaming/queueing party; normal fast path unchanged — fixed: a stopped/finished queue or roam kept the party on exact events forever (664 ms vs 53 ms per 8 h); now back to rates (1977c5d). Roam 8 h: 1 party 0.8-1.0 s, 6-member party 0.9 s, 6 roaming parties 2.6 s on PC; app slices 1 min with 8 s budget, no freeze. Also fixed summary fee double count (df96163, e48bf5b)
- ✅ Require cycles: none can call undefined at startup — all 267 game-core modules import cleanly as standalone entry points; web app loads with no errors
- ✅ UI: 360 px, RO look, no overflow; power hint only — fixed Stop queue with empty name and Load→Run label (5d1849e). ⚠️ minor: some area labels are raw codes (alde, arug); MVP recommended power ~127k vs party 4.5k (HP weight) for owner tuning
- ✅ Typecheck + tests; bench same-minute vs main; web check 360 px, review-ideas-*.png — 322 files / 3,386 passed / 40 skipped; bench 8 h advanceByRates main 1,100 ms vs branch 1,049 / 1,015 ms (05:18); 11 screenshots; server stopped
- ✅ If READY: merge to main, push; no tag/release — READY; merge a175cd3 pushed to origin/main as voanhduy1710, switched back to cntt-atino

## 2026-12-02 — Norvane ideas (Codex worker)

- ✅ Power number: character / party / maps / bosses, hint only; typecheck + 9 focused tests including unchanged save proof; web party 360 px.
- ✅ Boss queue and saved lists; 9 focused queue/boss UI tests plus 21 existing hunt tests; 360 px saved list and running queue verified.
- ✅ Saved character loadouts and parties with existing MoveConfirm warnings; 14 focused tests pass, full typecheck clean; save/equip/apply seen at 360 px.
- ✅ Area map picker and deterministic roam; 8 focused tests, large/sliced catch-up and RNG equality; typecheck; grouped maps/drops and two-map roam seen at 360 px.
- ✅ Offline bank behind disabled tuning flag; PROPOSED 6 h / 200% credit / 70% payout not approved; welcome-back per-party summary and all-items details built. Focused bank/away tests pass; 360 px bank-off and 1 h welcome-back checked.
- ✅ Typecheck; reference tests 313 files / 3,331 passed / 40 skipped; v4 and checksum pins unchanged; all five features checked at 360 px, server 8123 stopped; results in docs/superpowers/plans/2026-12-02-norvane-ideas-results.md. ⚠ Bench: 160 passed / 1 timing failure (1,249 ms vs 1,200); alternating same-minute main / branch both 1,426 ms under load, budget unchanged. Local commits only; Claude review next.

## 2026-12-03 — Opus review of speed-up-release-publish, then merge to main (Claude worker)

- ✅ Safety: secrets only in ignored C:/rob/secrets, never printed, removed after APK (also on failure/Ctrl+C, and at next run start); .release-cache/ ignored; no RO files written into git
- ✅ Same outputs and checks: artifact/fingerprint/latest.yml checks unchanged, web check now also rejects a stale embedded version, APK version/icon check added; version/tag logic and voanhduy1710/ro-releases publish unchanged
- ✅ Test reuse only on exact clean SHA on main with a passed full-suite record, never for a version bump; failures never recorded
- ✅ C:/rob stale state — fixed: Gradle's JS bundle task ignores game-core/game-data, art, music and app.json, so it is now always re-run (fcdc604); every rm stays inside C:/rob, its lock or the temp folder
- ✅ Music — fixed: the cache mirror skipped assets-out/music, so a cached release would have shipped without music (aaed1cc)
- ✅ Typecheck + full tests on the merged branch; dry-run plan checked (no build, tag or publish)
- ✅ Merge to main and push; no tag, no release — merge cf8b1a9 pushed to origin/main; tests 3,361 passed / 40 skipped

## 2026-12-02 — Faster release preparation (Codex worker)

- ✅ Persistent owned short-path build cache; signing inputs removed immediately after APK — e9a5c83; dependency/Metro/Gradle outputs retained; failure/ownership/dirty-folder tests.
- ✅ Diagnose Metro cost and preserve unchanged assets without changing shipped contents — 5,808 sibling item icons caused repeated directory-map construction; 200 real PNG metadata samples 19.642s -> 0.334s, all fields/hashes equal. All 8,352 generated files match old bytes/timestamps; copy 56.242s -> 23.857s (51a312a).
- ✅ Evaluate APK/exe parallelism and exact-commit green test proof; typecheck always runs — sequential on this 8-core/16-GB PC with only 1–3 GB available; opt-in SHA/full-suite/main proof, safe defaults and regression tests.
- ✅ Retain existing arm64-v8a ABI — no new ABI dropped; x86/x86_64/armeabi-v7a already absent. Final Gradle 560.941s cold / 339.501s warm; no ABI approval needed.
- ✅ Per-step start/duration, typecheck and full reference checks — final code 00336bc: both runs pass all 7 typecheck projects and 3333 reference tests / 40 skipped; 70 focused tests green. No timing budgets changed.
- ✅ Final local preparation measured after publication gate — cold 19m55s / warm 18m21s, plus about 50s artifact audits per run; no suite bypass. Fixed stale Expo public config, normalized native EOL inputs, explicitly passed Expo `--no-clean`, and verified robust Windows cleanup. Both artifact/secret/art/payload checks pass; web version 0.2.1, Debug hidden, slime icons retained. No publish/tag/push/merge. Report: [release speed results](docs/superpowers/plans/2026-12-02-release-speed-results.md); Claude review remains.


## 2026-12-03 — Review of cntt-atino/fix-lose-fight-confirm (popup stacking), then merge to main (Claude reviewer)

- ✅ Root cause right; native path unchanged; no popup loses state; close order and Escape work — confirmed in RN Web 0.21.4 source; no code fix needed
- ✅ Tests real — both fail on main's Popup.tsx; one fails with only the early return removed
- ✅ Typecheck and reference tests after merging main — 317 files, 3,363 passed, 40 skipped
- ✅ Web check at 360 px, map and nested roster case, server stopped — review-popup-*.png in C:/rAthena/assets-out

## 2026-12-03 — Nested popup confirmation stacking (Codex worker)

- ✅ Find Popup/Modal root cause on web/native; fix shared stacking without game-core or tools/release changes — 005d66c; hidden RN Web portals retained mount order at equal z-index; shared Popup mounts on opening, activates keyboard immediately; native Modal props preserved.
- ✅ Check map fight warning, roster move, storage confirms and delete; 360 px screenshots popup-*.png; stop server — 5 screenshots in C:/rAthena/assets-out; cancel/reopen/confirm and top-button hit tests passed; Escape keeps opener; port 8137 stopped. Phone/packaged exe not run (native source checked; Electron uses web).
- ✅ Add stacking regression, pass typecheck and reference tests; small local commits, no merge/push — 2 real portal regressions; typecheck exit 0; final reference suite 313 files / 3,333 passed / 40 skipped, exit 0. Report docs/superpowers/plans/2026-12-03-popup-stacking-results.md; Claude review next.

## 2026-12-03 — Review of cntt-atino/ro-music (background music), then merge to main (Claude reviewer)

- ✅ No client files committed (no mp3/ogg in git; output only to git-ignored assets-out) — no audio file in the tree; assets-out/ and apps/mobile/assets/game/ ignored
- ✅ Extractor: map → track spot-check 10 maps; ffmpeg use safe; tests meaningful — 13 maps match rdata.grf mp3NameTable (prontera 08, payon 14, geffen 13, izlude 26, morocc 11, alberta 15, prt_fild08 12, moc_fild01 24, pay_dun00 20, gef_dun01 21, prt_sewb1 19, mjolnir_02 33, new_1-3 30); job_sword1 has no line → keeps last track; spawnSync with arg array, no shell
- ✅ App: map track, crossfade, login track, background pause, no leaks, silent without music, web autoplay, prefs on device, save v4 + game-core untouched — read through; web: real autoplay block waited for first tap, then 01 → 30 on Create with old voice released
- ⚠️ Electron exe: music path resolves in the packaged app — by reading only (no build): extraResources copies mobile/dist incl. .ogg, app:// serves .ogg as audio/ogg, voice reads it whole as a blob
- ✅ tools/release/* unchanged; size estimated only (~+66 MB, not built)
- ✅ Fix real problems in small commits; typecheck + tests; web check 360 px, screenshots review-music-*.png — no fixes needed; typecheck clean; 312 files / 3,331 passed / 40 skipped, exit 0; screenshots C:/rAthena/assets-out/review-music-1..4-*.png; 0 console errors; server stopped
- ✅ If READY: merge to main, push, no tag/release — READY; merged --no-ff into main and pushed

## 2026-12-02 — RO background music per map (Claude worker; owner: "Yes, add music")

- ✅ Extract: asset-extract step reads mp3nametable, keeps tracks of the game's maps, re-encodes; report count and size — `pnpm assets:extract music`: rdata.grf data\mp3NameTable.txt, 351 wanted maps (350 listed; job_sword1 not), 109 of 184 tracks, 193.5 MB mp3 → 66.4 MB Opus 32 kbps CVBR (ffmpeg); login track bgm\01.mp3 (named in Ragexe.exe)
- ✅ Play: watched party's map track, looping, crossfade; login track on title/creation; pause in background; one track — 1.2 s crossfade, ≤2 voices then 1; web: 01 on /create, 30 on new_1-3, 12 → 24 → 26 on prt_fild08 → moc_fild01 → izlude; hidden → paused, visible → resumes; no audio in game-core
- ✅ Settings (More): music volume slider, sound/mute toggle, "Music off" per device; default on, moderate volume; web first tap — Sound window: Sound, Music, Music volume (default on, 50%), device key audio-preferences; blocked play waits quietly for the first tap (stubbed block + real click in web, unit test)
- ✅ Missing music fallback: no folder / no track → silent, no errors — ROIDLE_NO_MUSIC=1 build: no voices, 0 console errors; extractor without ffmpeg/folder exits 0 with warnings
- ⚠️ Rules: game-core pure, save v4 untouched; typecheck + tests; web check screenshots music-*.png; size impact — typecheck clean; tests 312 files / 3,331 passed / 40 skipped, exit 0; screenshots C:/rAthena/assets-out/music-1..7 + notes; server stopped. Size not built (C:\rob busy with another worker's release): estimated APK +66 MB (~181 MB), exe installer +66 MB (~303 MB). Owner OK needed: client music in public builds (as O1), size. Report docs/superpowers/plans/2026-12-03-music-results.md

## 2026-12-02 — exact RO header stripes (Codex worker)

- ✅ Replace shared window/section header fill with the 16 exact 1 dp stripes; dark centred title and reference border.
- ✅ Every app header uses the shared component; remove old fill.
- ✅ Typecheck, reference tests, stripe render tests, 360 px / DPR 2–3 screenshots and zoomed proof; stop server — 308 files / 3,311 passed / 40 skipped; 7 header render tests; screenshots and pixel checks in C:/rAthena/assets-out/header-*; port 8087 no longer listening. Bar: 16 dp plus 1 dp black border, bold 12 dp title / 16 dp line; popup positions snapped to whole pixels.


## 2026-12-02 — build and publish RO Idle v0.2.2 (Claude worker; owner: "release please")

- ✅ release.mjs 0.2.2 --dry-run; fix real problems at the root — dry run clean; real problems were local setup only: generated art index missing (pnpm assets:copy) and the copied secrets/android-signing.env pointing at an old workspace keystore path (changed in the local, git-ignored copy to secrets/ro-idle-release.keystore); script cleanup of C:
o again failed at "worktree remove" (long paths) and needed a manual robocopy-mirror removal
- ✅ Real run without --publish: version bump 0.2.2 (versionCode 3 -> 4), changelog entry in apps/mobile/src/screens/more/release-notes.ts, typecheck + tests, signed APK, exe — tests 307 files / 3,304 passed / 40 skipped; APK RO-Idle-0.2.2.apk 115,097,379 B; RO-Idle-Setup-0.2.2.exe 236,368,497 B; blockmap 245,502 B; latest.yml 343 B
- ✅ Checks: fingerprint, secret scan, Debug hidden, slime icon, exe smoke, update over v0.2.1 — APK signer SHA-256 e306a212…805f6f = secrets file; scan of APK, win-unpacked, 7z-extracted installer app: no update-token / ghp_ / github_pat_ / sbp_ / sb_secret_ / service_role / keystore password / JWT, only the sb_publishable_ key + project URL; exe web bundle has isDevBuild() = false and More shows no Debug; slime on APK adaptive icon, exe, setup, window, Start-menu shortcut; installer run silently over installed 0.2.1 (exit 0, now 0.2.2); exe smoke: new game "Smoke", fight Lv 1 -> 5 in ~1.5 min, More: version 0.2.2, Changelog lists 0.2.2, LogOn opens (closed with exit, not signed in), Storage tabs, Hard reset popup (Reset disabled until RESET) and Cancel, quit, relaunch, save loaded; owner save moved aside during the smoke and restored byte-identical (91 files, SHA-256)
- ⚠️ pnpm bench: 158 passed / 3 failed, timing only — 8 h catch-up advanceByRates 3,055-3,631 ms (budget 1200 unchanged), plus 30-day catch-up 7,966 ms (limit 5,000) and predictAlerts; PC busy (another app ~30 % CPU); alternating re-runs of the one file: main 1.5-3.4 s, branch 2.4-5.1 s, same code in game-core. ⚠️ APK not installed on a device (no phone)
- ✅ Publish: merge into C:/rAthena main, push, tag v0.2.2, GitHub release with APK, exe, latest.yml, blockmap, tester notes — main 6c6e932 pushed as voanhduy1710, tag v0.2.2 on it, https://github.com/voanhduy1710/ro-releases/releases/tag/v0.2.2 (public, latest, 4 assets); switched back to cntt-atino
- Clean up apps/desktop/release, release-out, APK output, C:
o

## 2026-12-02 — Opus review of fix-deleted-character-party, then merge to main (Claude worker)

- ✅ Empty parties removed on delete / move out / job change; pending drops and zeny paid as normal; pointers and lists consistent — settlePartyRewards reuses closeChunk/rollKills at paidToMs before loseFightOnChange (rates kept, so the in-fight check is unchanged; no double pay); only characters reference party ids; watched pointer falls back to a populated party; web: 2 deletions via Roster left only Keep
- ✅ Old saves with empty parties normalised on load, v4, migration test, nothing dropped, pins — all 4 app parseSave callers pass GameData; core refuses rather than drops without it; web import of ExeTester/test ghosts paid 200 Poring + 50 Wolf kills into storage; pins unchanged
- ✅ Hard reset in More: RESET, Cancel default, verified backup + Load Backup, first-launch state, online save and settings kept, all platforms — web: Cancel focused, Reset disabled until RESET, /create with x5 rates kept, after reload Load Backup restored identical storage; `before-reset` fits the exe bridge name rule; not behind Debug. ⚠️ owner: Load Backup keeps preferring the pre-reset copy until the next Hard reset (Undo import still recovers); a user-created party left empty is hidden and removed on next load
- ✅ game-core pure, tests real, no secrets or client art — no clock/random in settlement; regressions assert removal and exact account equality with normal exit
- ✅ Typecheck + full tests; web check at 360 px; screenshots review-party-*.png — typecheck exit 0; 307 files / 3,304 passed / 40 skipped, exit 0; 7 screenshots in C:/rAthena/assets-out; no console errors; server stopped
- ✅ Merge to main and push; no tag, no release — merge 32a22c5 pushed to origin/main

## 2026-12-02 — Hard reset in More (Codex worker, coordinator follow-up)

- ✅ Add a release-visible danger RO button at the bottom of More; requested confirmation and exact RESET; Cancel receives focus — bfbcc38; web confirmation screenshots verified.
- ✅ Back up the current save before resetting to first launch; Load Backup restores it; preserve rates and device display settings — 125d126; verified read-back, failure tests, exact browser backup and recovery.
- ✅ Keep the session and online save intact; use existing web/phone/exe storage paths; never touch the owner's real exe save — serialized online queue, detached ancestry and auto-upload pause; fake server and restart tests.
- ✅ Test first-launch state, exact backup, failed writes and fake online server safety — 59 focused tests plus 8 creation/reset UI tests; full reference suite 307 files / 3,304 passed / 40 skipped, exit 0; typecheck all 7 projects green. Screenshots C:/rAthena/assets-out/fix-hard-reset-*.png; backupExact and displayAndSessionUnchanged true; recovery restored storage/zeny/settings. Server stopped; no merge/push.

## 2026-12-02 — Remove empty parties after character deletion (Codex worker)

- ✅ Find and reproduce empty party retention after deletion — putPartyWithout explicitly stored members: []; Fight listed every party key; two-character regression failed before the fix.
- ✅ Remove parties emptied by deletion, moving the last member or job-change leave; preserve fight-loss rules and choose a remaining party — 7f34628, 49b8ec6; existing live/rate fight-loss tests pass.
- ✅ Normalize old v4 saves after settling pending drops and zeny — coordinator approved settlement after the value gate; same closeChunk/rollKills path, idempotence, signed carry and dangling-reference tests; save stays v4 (7f34628, dd43e30).
- ✅ Hide empty parties from Fight/header/Party/Roster/boss pickers; show a character creation empty state — 49b8ec6, 22b7b8f; actual Roster deletions and old-save import verified in web.
- ✅ Verify typecheck, reference tests and web — final typecheck exit 0, RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4: 307 files / 3,304 passed / 40 skipped, exit 0 (329.54 s). Screenshots C:/rAthena/assets-out/fix-delete-party-*.png; server 8117 stopped. Save v4 and pins unchanged; local commits only. Report docs/superpowers/plans/2026-12-02-delete-empty-party-and-hard-reset-results.md; no live exe/Android smoke, owner's exe save untouched.

## 2026-12-02 — Opus review of RO Settings/LogOn/Storage/Items branch, then merge to main (Claude worker)

- ✅ More: Debug dev-only (release gate), Bosses and gear gone, boss hunt in Fight, refine+cards in Storage, Settings contents — MoreScreen, DebugSection, debug/_layout and /kit all gate on `isDevBuild()` (`__DEV__` inlined false by Metro in release/web export); GameSection deleted; Fight has "MVP boss hunts"; Storage/Items have Refine and Cards. ⚠️ owner: Settings also keeps the read-only Rates panel (not on the owner's list); no music/volume (app has no audio)
- ✅ One RO button component replaces pills; touch targets >= 44 dp — Button drawn bevel, minHeight 44; character chips now Button; no pill radii left. ⚠️ owner asked for a smaller search bar: it is 32 px high (below 44)
- ✅ LogOn window; keep tick; no plain-text secrets; online conflict safety — keep off removes the stored session and blocks refresh writes (unit-tested against the real Supabase backend); web: no password/email in localStorage; conflict code untouched
- ✅ RO title-bar fill on headers — drawn TitleBar in both looks, no client art
- ✅ Storage tabs + item_db mapping, no shop Cards, compact search, select-all/quantities/one confirm, equipped/refined safety — citations spot-checked (Arrow/Venom Knife/Bullet/Shuriken = Ammo, Petegg/Petarmor, Cash, Card). Fixed 2a9bd2e: with the refined/carded tick on, a tap on plain copies also picked refined/carded copies of the same item; Qty no longer shown on unsellable rows; shop honours Weapon/Armor subfilter (test fails without the fix)
- ✅ Items tabs, multi-select, tighter layout — Usable/Weapon/Armor/Card/Premium/Misc checked in web. ⚠️ owner: Items is a second view of shared storage (Codex note)
- ✅ game-core pure, save v4, pins, tests real, 360 px, no client art/secrets — carryMany pure and atomic; no save/pin files changed; no .spr/.act/.bmp/.grf/png, no sbp_/sb_secret_/service_role in the diff; 360 px page scrollWidth 360
- ✅ Fix real problems in small commits — 1 commit (2a9bd2e)
- ✅ Typecheck, tests, bench, web check — typecheck 7 projects clean; tests 305 files / 3285 passed / 40 skipped, exit 0; bench 160 passed / 1 failed (advanceByRates 8 h 1579 ms, budget 1200 unchanged); same-minute single-file runs: main 1226 ms fail / pass, branch 1202 / 1221 ms — load, not this branch. Screenshots C:/rAthena/assets-out/review-ui-*.png; server stopped
- ✅ Merge to main and push if READY — merged c0c6741 (main had not moved; tree equals the tested branch), pushed as voanhduy1710, switched back to cntt-atino; no tag, no release

## 2026-12-02 — RO Settings, LogOn, Storage and Items (Codex worker)

- ✅ More: dev-only Debug and guarded routes; Boss hunts in Fight, Refine/Cards in Storage; local save/load/backup, read-only rates, draft legal pages, changelog and working device display settings.
- ✅ Shared drawn RO bevel buttons (44 dp touch targets) and blue-grey window headers; character pills replaced; no client art committed.
- ✅ LogOn email/password, square keep tick, login/exit/create/sign out; unchecked keep never stores refreshed sessions; existing Supabase conflict safety retained.
- ✅ Storage compact tabs Usable/Equipment/Ammo/Pets/Misc/Premium, Weapon/Armor subfilters, no shop Cards; quantities and multi-select; plain gear copies grouped before pagination, worn/special sale safety retained; atomic stack moves.
- ✅ Items dedicated shared-inventory view with Usable/Weapon/Armor/Card/Premium/Misc; all 5,808 items map to exactly one tab per view; select all 100 identical pieces, partial quantities and several stacks with one confirmation.
- ✅ Verification: typecheck all seven projects green; reference suite 305 files / 3,284 passed / 40 skipped; bench 11 files / 161 passed / 4 skipped, exit 0 (8 h medians 1,074 and 1,164 ms, budget 1,200 unchanged). Web at 360 px covers More/LogOn/Fight/Storage/Items, quantities, refine/cards and Character; release `__DEV__ === false` hides Debug and redirects `/debug/loop` and `/kit` to More. Screenshots `C:/rAthena/assets-out/ui-*.png`, report `docs/superpowers/plans/2026-12-02-ro-ui-results.md`; both browser tabs closed and server stopped. Save v4 and pins unchanged; no merge/push.
- Needs the owner's OK: legal/terms/privacy drafts and deletion contact; client BGM playback/rights (184 local files, no app audio, no dead sliders); Items follows the existing shared inventory rather than inventing a personal gear bag; device-local display preferences. Premium farming stays for later.


## 2026-12-01 — review of the catch-up speed / review lows branch, then merge to main (Claude worker)

- ✅ L13 fix: nested handlers restore the outer caster's running skill, matches rAthena per unit — correct (reference battle.cpp:58-70 returns `unit_data.skill_id` of the asked unit; status.cpp:9638 asks the source); all runSkillHandler calls pass their caster. Not part of L13, unchanged: the port has no `status_db.getSkill(type)` fallback (status.cpp:9640-9641)
- ✅ game-core pure and deterministic, save v4 untouched, pins unchanged — the map is only on the per-action FightStep, never iterated or saved; no state types, tuning or pin files in the diff
- ✅ Tests fail without the fix — pre-fix main sources with an equivalent test: `expected true to be false`; mutant "one global current skill" and mutant "delete instead of restore" each fail one test
- ✅ Claims "already fixed": opened e4867a1, 8a39994, c122148, 6b1e1c5, 15b918f, ade8933, f6eed35, c01ff08 — all in main and in the current code
- ✅ Docs state measured facts — bench / test / drift numbers match the logs in C:/rAthena/assets-out; profile table recomputed from the cpuprofile; catch-up state rerun: 66,197 bytes, SHA-256 c1f41afd…3ac9b2, median 879 ms. The bisect-step timing rows have no saved log, not re-run
- ✅ Checks — typecheck clean (7 projects); `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4`: 304 files passed / 4 skipped, 3273 tests passed / 40 skipped, exit 0, 175.77 s; `pnpm bench` not re-run by this review
- ✅ Merged into C:/rAthena main (main had not moved, merge tree equals the tested branch) and pushed as voanhduy1710, then back to cntt-atino; no tag, no release

## 2026-12-01 — catch-up speed regression and leftover review lows (Codex worker)

- ⚠️ Bisect 8 h catch-up from last passing commit to main, three timings per step; CPU profile — cannot reproduce bad endpoint: 50fcd54 median 1046 ms, f97b1cf 1113, fb76b8a 1034, main isolated 1168; full main pnpm bench 161 pass / 4 skip, exit 0, 8h median 1135 (1297/1135/1090). Standalone outputs identical across all four revisions (66197 JSON bytes, SHA256 c1f41afd…3ac9b2, 15 measures). Bisect reset; no culprit claimed. Profile: measureAt 94.5%, replayRunOut 49.1% inclusive, structuredClone 4.6% self. Evidence assets-out/codex-catchup-{main-bench.txt,before.cpuprofile}; coordinator confirmed earlier failures ran under build/worker load and accepted not reproduced. Thin headroom: 65 ms (5.4%), one run 1297 ms.
- ✅ No speed-up per coordinator follow-up; budget 1200 ms, rateReuseGrowth, MAX_MEASURES, rules, save v4 and pins unchanged. No regression commit invented.
- ✅ Check L3 target/selectedSkillId, L6 editor reset/JobChangeCard, L10 skillup_limit text, L11 nested button — already fixed in main (e4867a1, 8a39994, c122148, 6b1e1c5), current code verified; no duplicate fix.
- ✅ Check L13 per-caster failures, L14 gemstone suggestion; L7 bag-scale/wipe-cut — L13 fixed 50a8550: action-local current skill per caster, all handler paths pass caster; source-based immunity and failure cleanup tests (14 focused pass; regression failed before fix). Reference status.cpp:9638. L14 already fixed 15b918f/ade8933 (gear bonuses read outside fight; Into the Abyss remains transient), L7 already fixed f6eed35/c01ff08 with drift evidence in 2026-11-25 record. L2/R4 skipped as requested.
- ✅ Typecheck and reference tests (4 workers) passed: 304 files / 3273 tests pass, 40 skipped, exit 0; final pnpm bench 11 files / 161 pass / 4 skip, exit 0 (150.49 s), 8h median 1016 ms (1000/1016/1016), budget unchanged. Catch-up state byte-identical before/after L13 (66197 bytes, same SHA256; exact comparison true). Initial missing ignored generated art index resolved by assets:copy. Web 430×900: rules/editor/save/character switch, correct Swordman-points message, zero nested buttons, no console errors; screenshots C:/rAthena/assets-out/codex-lows-{rules,rule-editor,skill-limit}.png; browser tab closed, server 8107 stopped. Report docs/superpowers/plans/2026-12-01-catchup-speed-review-lows.md. No merge/push.


## 2026-12-01 — finish and publish RO Idle v0.2.1 (Claude worker, taking over from Codex)

- ✅ Merge main 0a4a564 (online save live, rates 5x/5x), keep both sides of Task list.md; pnpm install — 7aa527f; only Task list.md conflicted; lockfile unchanged
- ✅ Dry run release.mjs 0.2.1; fix real problems at the root, small commits — clean; versions already 0.2.1 / versionCode 3 (Codex d122ec5); Codex fixes kept (junction copy, rebuild of a committed version, NSIS long paths); nothing new to fix; stale pre-merge Codex outputs deleted
- ✅ Real run without --publish: typecheck + tests, signed APK (short path C:\ro), exe NSIS installer + latest.yml + blockmap — typecheck clean; tests 304 files / 3271 passed / 40 skipped (4 forks); APK 115,059,587 B, setup 236,362,556 B, blockmap 245,417 B, latest.yml; C:\ro removed by the script (git worktree remove hit long paths, its rmSync step finished it)
- ⚠️ Checks: APK fingerprint; secret scan APK + exe (only supabaseUrl + sb_publishable_ key); slime icon everywhere; exe smoke incl. online sign-in + rates x5, owner save restored byte-identical; NSIS long-path fix in build; pnpm bench; no phone — fingerprint E306A2…5F6F = secrets file; scan of unzipped APK, 7z-extracted setup, win-unpacked, latest.yml, blockmap: no tokens / passwords / sb_secret_ / JWT, only the project URL + sb_publishable_ key (one "sbp_" hit is the ICU locale sbp_TZ in Chromium's icudtl.dat); slime on APK launcher (adaptive, bg #FCE4EC), setup exe, RO Idle.exe, window class icon (title bar / taskbar), Start-menu shortcut (exe,0); exe smoke: installed over the Codex 0.2.1 install (exit 0), new game "hehe" (made by someone at the PC in my test window), ~1 min fight in new_1-3 (died to Chonchon at Lv 1, walked back), More shows Signed out + Sign in + Create an account and Rates 500 % ×5 "set by the game owner"; Save now, close, relaunch: save loaded, travel timer moved on; no online account made; owner save restored byte-identical (82 files, SHA-256); installer.nsh compiled in (builder-debug.yml). ⚠️ pnpm bench 160 passed / 1 failed: 8 h catch-up median 1633 ms, re-run at ~22 % CPU 1694 ms (budget 1200, unchanged). ⚠️ APK not installed on a device (no phone)
- ✅ Publish: merge into C:/rAthena main, push, tag v0.2.1, GitHub release on voanhduy1710/ro-releases with APK, exe, latest.yml, blockmap, tester notes — main 6182dfe pushed as voanhduy1710, tag v0.2.1 on it, https://github.com/voanhduy1710/ro-releases/releases/tag/v0.2.1 (public, latest, 4 assets uploaded); switched back to cntt-atino
- ✅ Clean up: apps/desktop/release, APK output, C:\ro — apps/desktop/release, release-out and extracted copies deleted; C:\ro gone; the workspace's git-ignored secrets/ copy (made by Codex) left in place

## 2026-12-01 — build and publish RO Idle v0.2.1 (Codex worker, stopped; taken over above)

- ✅ Dry run release.mjs 0.2.1; fix real problems at the root — clean tree, versionCode 2 -> 3, public feed needs no token
- Build without --publish: typecheck + tests, signed APK in C:\ro, exe + update files; fingerprint and secret checks
- Exe smoke: new game, fight ~1 min, quit/relaunch, save loads; restore owner save byte-identical; no device APK install
- Commit bump, fast-forward main, push main and tag v0.2.1; publish APK/exe/latest.yml/blockmap with tester notes
- Delete large outputs and C:\ro; report evidence and untested items

## 2026-12-01 — online save live in the owner's Supabase project curriculum-vitae, ragnarok_ prefix (worker "online-save")

- ✅ Merge main, pnpm install — origin/main 417add3 merged cleanly
- ✅ Prefix everything with ragnarok_ (tables, sequence, indexes, policies, triggers, RPCs, private helpers); edit migrations in place; client, fake, tests, docs — both migrations renamed and edited in place; client, fake, rls.test, docs
- ✅ Dry run against sudfxyhjksqjmarwcevp, only ragnarok_* objects; check shared migration history; then push — the CV project had 5 history rows, so the first dry run refused; coordinator chose comment-only placeholder files for those 5 versions (no `migration repair`); dry run then listed only the 2 ragnarok_ files; pushed; CV rows untouched
- ✅ Rates row 100/100 — owner changed it to 500/500 (×5): set; nothing clamps 500 (only each drop line caps at 100%, real RO); the same fight gives exactly 5× base and job exp (31→155, 17→85, 8 kills)
- ✅ Audit CV tables' RLS/grants for authenticated exposure; enable sign-ups + autoconfirm only if none — no exposure (admin policies need app_metadata.role; only own-row cv_preferences); coordinator said yes; disable_signup false, autoconfirm true. ⚠️ owner: anon/authenticated hold TRUNCATE on topcv/gift_* (pre-existing, not changed)
- ✅ URL + anon key into app.json — publishable key (sb_publishable_), checked against REST. ⚠️ a filter bug briefly put all keys into a local commit; undone and garbage-collected before any push, reported to the coordinator for the owner (rotation)
- ✅ Project .mcp.json with ${RO_SUPABASE_ACCESS_TOKEN}; owner setx line — in docs/online-save.md
- ✅ Live round trip: ONLINE_TEST rls tests with throwaway users, web check sign up/save/load/rates, screenshots live-*.png, remove test users, stop server — rls 5/5 live; web: sign up, synced, save, load, rates ×5; live-1..4-*.png; test users removed (the 2 CV users left, 0 ragnarok rows); server stopped; key file deleted
- ✅ Typecheck + tests green — 304 files / 3269 passed / 40 skipped. ⚠️ pnpm bench 8 h catch-up over its 1200 ms budget on this busy PC at rates 100 and 500 alike (~3.1-3.3 s both), so not rate-related
- ✅ Small commits; merge into C:/rAthena main, push as voanhduy1710, switch back; no tag/release

## 2026-12-01 — Opus review of the owner-answers branch, then merge to main (worker)

- ✅ Each of the 8 owner points done as said — all 8 match; citations checked against the reference (char.cpp:1437-1460,2811; pc.cpp:8803; player.conf:114; novice.txt:4278-4281,4298; mob_db.yml:161,2943,8632,8642). Islands 0 zeny as the coordinator confirmed
- ✅ Fix: a hand allocation could get stuck at 1 point left (e.g. STR 12 + VIT 10 + AGI 4) with Create disabled and every + off; a remainder no raise can use now stays as unspent stat points, and only the six stats are stored — 0452fab, c02eaa2 (design)
- ✅ Fix: "collect before leaving" training-ground hint showed after the party had left for good; now only while in new_1-x — 2e9961b
- ✅ Save v4, pins, online files — no new saved fields; save-proof/self-test pins unchanged (tests pass); under apps/mobile/src/online only the approved sync-decision.test.ts fixture; merge with main's online/More/storage work intact
- ✅ Checks — typecheck clean; `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4`: 304 files / 3269 passed / 40 skipped, exit 0. ⚠️ `pnpm bench`: 159 passed, 2 timing failures on a 96%-loaded PC (8 h catch-up, predictAlerts 1 day); same-minute A/B on those two files, main then branch twice: 8 h 2914/1620 ms on main vs 1362/1427 ms on the branch, predictAlerts 2450/1755 vs 1736/1886 — main fails the same way, no regression; budgets unchanged
- ✅ Web check at 360 px (port 8099, stopped): hand stats with a 1-point remainder → Create on; training ground: Warp and + New locked with reasons, job choice "Finish the fight first" mid-fight and enabled between fights; chose Swordman → Izlude, checklist without the training hint; Louyang 1 map / 2 min, travelling; level-30 save → + New open; no About in More — C:/rAthena/assets-out/review-rules-*.png (6). Note: Orca's mobile touch emulation does not deliver taps to the app's buttons; taps were sent with the desktop pointer at the same 360 px width
- ✅ Merge into main and push (voanhduy1710, then back to cntt-atino); no tag, no release

- ✅ Choosing a job or a city mid-fight → in city: town only; Novice first-job choice also in the training ground, between fights; disabled elsewhere with a short reason; no lose-fight path. Engine + rendered UI tests.
- ✅ Swordman, Acolyte, Priest and Assassin → 20 each of 2–3 novice-playground drops: Swordman Jellopy/Clover, Acolyte Clover/Fluff, Priest all three, Assassin Jellopy/Fluff. Actual new_1-3 Poring/Lunatic/FABRE_ sources: novice.txt:4278-4281,4298 and db/pre-re/mob_db.yml:161,2943,8632,8642; checklist + training/field farm hints.
- ✅ After a job change → leave as now: character leaves its party; no rule change, regression test.
- ✅ The 5 island towns → warp directly: Ayothaya, Brasilis, Gonryun, Louyang, Moscovia; one city-list map / 2 min / unpriced edge (0 zeny), no ship fee or Alberta detour (coordinator confirmed). Tests outbound/return, usual Kafra rules elsewhere.
- ✅ Starting stats → by hand: spend all 48 starting points on STR..LUK, hexagon/table and plus/minus; modern char.cpp:1459-1460,2811 grant, normal stat costs/cap, minimum 1; invalid creation disabled, engine + UI tests.
- ✅ Owner follow-up: remove Build plan from Make Your Character; new app characters have an empty plan. Existing later editor stays at Party → Roster → character → Build plan; old saved plans and optional explicit command plan remain compatible.
- ✅ Owner follow-up: triangular STR/AGI/VIT/INT/DEX/LUK labels raise the stat on tap, minus refunds, Reset returns all 48 points, all touch areas ≥44 dp; actual component interaction test passes; web screenshot codex-rules-create-manual.png (all six stats 5, 0 points left, Create enabled, no picker).
- ✅ Remove About from More and its dead code; no dedicated About tests existed. Online save, login, Rates and storage implementation untouched; coordinator authorized only the sync-decision.test.ts roster fixture adjustment for the level-30 gate.
- ✅ Lowest char level needs to be 30 to create a new character → first always allowed, later requires any existing base level ≥30; engine + UI + tests, old rosters kept. Save proof stays 36,864 chars / checksum 1260513644; no pin change.
- ⚠️ Checks: main f97b1cf merged in 60e5d91, preserving online save / read-only Rates / storage selling (only Task list conflicted; both records kept). Latest typecheck clean; final explicit `RO_REFERENCE_DIR=C:/rAthena/reference pnpm exec vitest run --maxWorkers=4` after 53e4988: 304 files / 3268 passed / 40 skipped, no assertion failures, exit 1 solely from 3 known onTaskUpdate RPC timeouts on the loaded PC (earlier merged full suite exited 0). Save v4 and pins unchanged. Bench 160 passed / 1 timing failure: 8 h median 1269 ms > unchanged 1200 ms, isolated retry 2762 ms while release worker builds; final same-minute A/B after preserving the legacy constructor on identical fixtures (13:50:59–13:51:10, same compiler/process, alternating order): main f97b1cf 973 ms vs branch 53e4988 898 ms (−7.7%). Coordinator approved recording the loaded-host timing failure and proceeding when no slower than main; no budget change. Web: fresh manual creation, then fixtures through More → Import for field/town/level-30 checks; 8 screenshots C:/rAthena/assets-out/codex-rules-{create-manual,level30-locked,level30-unlocked,job-town-only,swordman-checklist,islands-top,islands-bottom,island-warp}.png. Server 8097 stopped and browser tab closed; local commits only, no push. Report: C:/rAthena/assets-out/codex-rules-report.txt; no owner-rule decisions remain, but a quiet-host rerun is needed for a clean four-worker CLI exit.

## 2026-12-01 — online save with accounts, rates in the database, easier storage selling (worker "online-save")

- ⚠️ Online save real with Supabase (More says "not set up in this build" today) — client + both migrations ready and tested against the fake server and a local Postgres (PGlite with Supabase role stand-ins); the message stays until the owner creates the project and its URL + publishable key go into app.json (docs/online-save.md steps 1-8). No project created (as told); Docker not running here, so no `supabase start` / `db lint`
- ✅ Login in More: sign up (email + password), sign in, sign out, save/load online; each user only their own save (RLS); clear states (signed out, signing in, synced at, conflict: ask which to keep) — "Create an account" (password twice, 6+ chars; a new account uploads this device's game at once), state line on top (Signed out / Signing in… / Synced at 14:02 / Conflict … Choose which to keep / Not synced yet), conflict panel Keep online / Keep this device's (each asks first; auto upload never overwrites); config.toml sign-ups on, confirmation off; email-confirmation projects handled too
- ✅ Rates in the database (game_settings, read by all, written by nobody from the app); app reads at start/online, keeps last value, 100/100 default; More Rates read-only (no +/-, no "100% is the real game" line); offline catch-up uses the save's rates; tests — migration 20261201090000_game_settings.sql (one row, 1-100,000, anon+authenticated SELECT only, updated_at trigger); online/rates-sync.ts reads at start and on return to front, applies only once time away is made up; game-core setRates gains optional `from` → settings.ratesFrom (save v4 optional); a game that never got server rates goes to 100/100 (⚠️ owner: rates picked in older builds are reset)
- ✅ Storage selling easier: bulk select/sell, sell all of an item, sell by filter, one confirm with zeny total; never equipped, refined/carded only with extra tick; tests + web check — Storage → "Sell many": tap rows or "Select all" of the filter/search, "Up to … z each", "Refined / carded too" tick, one confirm with total, one game-core `sellMany` (all or nothing, refuses worn, refined/carded without the flag); piece popup "Sell all N plain Knife"
- ✅ Checks: migration lint/RLS checks, docs/online-save.md owner steps, typecheck + tests, web check screenshots online-*.png, server stopped — typecheck clean; tests 302 files / 3251 passed / 40 skipped (RO client not on this PC, RLS test without ONLINE_TEST); PGlite check of both migrations: RLS on every table, anon/authenticated cannot write game_settings, owner edit bumps updated_at; tools/online-test/rls.test.ts covers game_settings for the real project; screenshots C:/rAthena/assets-out/online-1..8-*.png; web server stopped


## 2026-11-30 — start of the game as the owner wants it (worker)

- ✅ Create character — unchanged creation screen; its command now carries `start: 'trainingGround'` (one line in create-form.ts)
- ✅ Automatically Novice — already so (character/create.ts)
- ✅ Start in the Novice training ground — party farms `new_1-3` from creation, home `new_1-1` (conf/char_athena.conf:116); engine default without `start` unchanged, so self-test/save-proof pins untouched
- ✅ That map must exist: real Pre-Renewal novice ground maps, monsters, art (check client); else say so, closest real one — `new_1-3` in the data with novice.txt:4278-4281, 4298 spawns (Poring, Drops, Lunatic, Chonchon 10 each, Fabre 5); asset extractor got `new_1-1`..`new_1-4` from F:/ro-client (4/4, 0 gaps)
- ✅ Farm the Novice ground (same idle fight loop) — same advance loop; test: 30 min gives levels; web check screenshot start-3-farm.png
- ✅ Choose a job: teleports to that job's guild town (Izlude, Geffen, Payon, Prontera, Alberta, Morroc; 2nd/trans too) — `chooseJob` + `jobs/job-guilds.ts` (every row of the table, NPC map cited); free and instant like Hanson (novice.txt:3376-3728)
- ✅ Change job by real requirements: job level + job quest items/tasks (farm maps, checklist); finish/correct what is built — was built (stage 5 Task 14, checklist + wait); corrected: Swordman/Acolyte/Priest/Assassin no longer ask invented items; added Basic Skill 9 row and per-item farm maps (Farm button) and shop towns
- ✅ Easy teleport to every city: Kafra-style list from the main screen, one tap per city; existing cost/time rules — Warp button on Fight → 24 towns; `sendPartyToTown` with the existing travel time/Kafra cost; ⚠️ 5 island towns greyed out (no ship in the reference warps)
- ✅ Checks — typecheck green; tests 302 files / 3232 passed / 9 skipped; pnpm bench 11 files green; web check screenshots C:/rAthena/assets-out/start-1..12-*.png; my web server (port 8095) stopped
- ✅ Merge main (2533402: Make Your Character window, Status window, app icon) into this branch, keep both — createCommand keeps the window's hair dye argument and the `start: 'trainingGround'`; typecheck green; test 302 files / 3242 passed / 9 skipped; web check new window → Mira in Training Ground 1 (assets-out/start-merge-1-create.png, start-merge-2-training-ground.png); server stopped; 8 owner-OK points unchanged

## 2026-11-30 — app icon from the owner's pink slime image (worker)

- ✅ Find every icon source: app.json/app.config.js (icon, adaptive icon, splash, favicon), desktop (builder .ico, BrowserWindow icon), release copy steps — app.json had no icon/adaptiveIcon/favicon (Expo defaults) and no splash; desktop: electron-builder win.icon = build/icon.ico, BrowserWindow sets no icon (Windows uses the exe's embedded icon); no release step copies icons
- ✅ Make icon files: transparent bg, crop + padding, square, nearest-neighbour; 1024 Expo icon, adaptive foreground (safe zone) + soft bg colour, .ico 16-256, favicon — apps/mobile/assets/icon.png (1024, slime 88%), adaptive-icon.png (1024, slime 62%) on #FCE4EC, favicon.png (48), apps/desktop/build/icon.ico (16/24/32/48/64/128/256 PNG entries); white removed by flood fill from the edges + halo peel; nearest-neighbour up, box down; Python one-off, not committed
- ✅ Check sizes; typecheck + pnpm test green; web export shows favicon; exe icon build check only if cheap; no APK, no release; preview PNG in assets-out — sizes checked; typecheck clean; 3204 passed / 9 skipped; web export dist/favicon.ico is the slime (16/32/48), check:web-export PASS; ⚠️ no exe build (not cheap), .ico read back with all 7 sizes; preview C:/rAthena/assets-out/icon-preview.png
- ✅ Merge into main, push main (voanhduy1710 then back to cntt-atino); no tag, no release — fast-forwarded main, pushed; no tag, no release
## 2026-11-30 — RO-style Status window and Character creation window (worker "ro-windows")

- ✅ Status window like the reference: equipment around sprite; Status block base + bonus, cost, raise button; Atk/Matk/Hit/Crit/Def/Mdef/Flee/Aspd/Status Point/Guild with Pre-Renewal x + y splits (cite status.cpp / clif.cpp); real RO window art if extracted; fits portrait — d282983 + 3rd commit: drawn on the client's own `equipwin_bg` / `statwin_bg` (copy script adds them; never committed), scaled to the width (fits 360 px); splits per pc.hpp:1254-1272 (#else RENEWAL) / clif.cpp:4142-4161, 3698-3731: Atk = batk + weapon atk (both hands) + refine atk (arrow atk in neither, status.cpp:4045; the old screen added the arrow and refine on the right), Mdef right = mdef2 − VIT/2 (old screen showed mdef2), Flee right and Critical cut to whole numbers (old screen showed 1 decimal); a press on a place opens the Equipment tab on it. ⚠️ The raise targets follow the art's 16 px rows (about 20 x 50 dp), under the kit's 44 dp minimum; ×1 / ×10 and Reset kept under the window
- ✅ Character creation like the reference: sprite preview with rotate + hair arrows, Name box, hexagon stat chart, stat table; check Pre-Renewal char_make rules vs current creation and build-plan picker — cff1c35: ▲ hair dye, ◀ ▶ hair style, turn arrows, Skia hexagon + table, name, gender, hair grid and preset picker kept. Rules unchanged: the game already uses rAthena's default (char.cpp:1459-1460, 2811: every stat 1 + 48 points, PACKETVER >= 20120307); the reference picture's 30-point pairs rule (each pair STR+INT, AGI+LUK, VIT+DEX = 10, stats 1-9, char.cpp:1437-1458) is the pre-2012 client and is not the design's intent (design 6: rAthena defaults). The hexagon only shows what the picked preset spends the 48 points on (engine run on a copy); ⚠️ owner: allotting stats by hand at creation would conflict with the preset spending them, so it is not offered
- ✅ Web check screenshots next to references into assets-out/ro-windows-*.png; stop server; typecheck + pnpm test green — ro-windows-status.png, ro-windows-status-360.png, ro-windows-create.png; server stopped; typecheck clean; test 300 files / 3214 passed / 9 skipped

## 2026-11-30 — build and publish RO Idle v0.2.0 (worker)

- ✅ Dry run release.mjs 0.2.0, fix real problems at the root — dry run clean; the real run then failed on `pnpm test`: all tests passed but vitest reported "Timeout calling onTaskUpdate" (synchronous tests blocking the worker over 60 s); fixed in 48a749f (yield after each test + between drift seeds); cleanup `git worktree remove` hit "Filename too long", now runs with core.longpaths (after the release)
- ✅ Real run without --publish: bump 0.2.0, typecheck + tests, signed APK (short path), exe + update files; fingerprint check; no token/secret in APK or exe — 0e18830 "Release 0.2.0" (versionCode 2); tests 3204 passed / 9 skipped; APK signer SHA-256 = secrets/android-signing.sha256; scan of the unzipped APK, win-unpacked (app.asar), setup exe, latest.yml, blockmap for update-token / ghp_ / github_pat_ / both signing passwords: no hits
- ✅ Exe smoke: new game, fight ~1 min, quit, relaunch, save loads; restore owner save; APK not installed on a device — new character fought on prt_fild08 ~4 min (Lv 1 -> 3), quit, relaunch: save loaded with "While you were away" summary; owner's %APPDATA%\RO Idle restored byte-identical (79 files); ⚠️ APK not installed on any device (no phone attached)
- ✅ Commit bump on main, push main, tag + push v0.2.0, GitHub release on voanhduy1710/ro-releases with APK, exe, latest.yml, blockmap, notes — https://github.com/voanhduy1710/ro-releases/releases/tag/v0.2.0
- ✅ Delete apps/desktop/release and APK output if large; remove C:\ro — apps/desktop/release (738 MB) and release-out deleted; C:\ro removed

## 2026-11-30 — last owner rules before v0.2.0, then merge to main (Opus worker)

- ✅ O2/M1: setPartyMap (incl. home) and huntBoss / cancelBossHunt mid-fight = loss like leaving (loseFightOnChange), watched + offline, app warnings; tests each command both ways — setPartyMap + bosses/hunt.ts sendParty call loseFightOnChange after refusals; no-op orders (already farming that map, cancel when on thenMap) lose nothing; party served in its town then sets out; streak +1 kept (huntBoss no longer zeroes it on a loss); a 3rd loss in a row holds the party in town as for a leave (order kept, resumeParty sends it); app: Lose the fight? confirm on Go here / Send party / Cancel hunt + PartyDetail note; tests send-loses-fight.test.ts (watched + rates, each command both ways), party-rows/bosses render tests; 3 old tests rewritten for the new rule (retreat, trips, hunt)
- ✅ O3/L1: rate-dropping command then leave must not escape the loss; fix at root (inFightByRates); test — withoutRates keeps PartyBackground.lastFight {share, members measured}; draw uses it while rates are null; only measured members die (newcomer unharmed); dropped on a map change; optional field, save v4, shape-checked; tests rename/join then leave or send
- ✅ O4: bench-catchup 8 h PC budget 1000 -> 1200 ms, note in test + stage-4 plan — CATCHUP_8H_BUDGET_MS 1200 in bench-catchup.ts; tuning.catchupPcBudgetMs stays 1000 for 30-day / predictAlerts bounds
- ✅ L6: rewrite README.md for public voanhduy1710/ro-releases (source + releases), short — makes no claim about art in releases (O1 still open)
- ✅ Record each decision here and in design doc (party/fight rules 6.x) — design 6.1 (O2, O3), stage-4 plan (O4), pre-release review doc, HANDOVER
- ⚠️ Checks: typecheck + pnpm test --maxWorkers=4 + pnpm bench green; review (taken over: Opus review of the 4 commits instead of Sonnet); local commits — typecheck green; test 3204 passed / 9 skipped, 300 files (exit 1 only from 2 vitest onTaskUpdate RPC timeouts); bench 160 passed, 1 failed: 8 h catch-up median 1264 ms > 1200 because the PC was loaded (another app using the CPU); A/B the same minute: base 0aed03c 1131-1353 ms, this branch 1071-1312 ms, so no slowdown from these commits; budget left at the owner's 1200
- ✅ Merge branch into s5-fixes-merge (ff), fast-forward main to s5-fixes-merge in parallel-claude; no push

## 2026-11-30 — Opus pre-release re-review 147651f..06197d9 + fix round 2 (worker)

- ✅ Review range for correctness vs reference, core purity/determinism, save v4 compat, offline vs watched, performance, release safety, UI regressions; judge join-then-leave and setPartyMap mid-fight gaps — 0 HIGH; M1 setPartyMap/huntBoss/cancelBossHunt mid-fight = free escape (owner O2, not changed); L1 any rate-dropping command then leave = no loss (owner O3); O1 RO client art in public APK/exe (owner); baseline typecheck green, test 3169 passed / 9 skipped, bench only 8 h 1026-1058 ms
- ✅ Write docs/superpowers/plans/2026-11-30-pre-release-review.md (HIGH/MEDIUM/LOW, file:line, why)
- ✅ Fix round 2: every HIGH/MEDIUM + cheap LOWs (Sonnet subagents, per-fix Sonnet review); rule/number changes listed for owner, not changed — no HIGH; M1 is an owner rule (not changed); L2 invalid current.tmp set aside b6a5bb2 (+note f9bf4cd), L3 bag scale clamp 3b90e6f, L9 fight log "m1 died" after reload 614d3e4 + 92e198e; Sonnet reviews 0 bugs; no pin / self-test changed
- ✅ Checks: typecheck; pnpm test --maxWorkers=4; pnpm bench (8 h budget left to owner); web check screenshots; desktop:build + exe run (create, fight, quit, relaunch, save loads); delete release if > 500 MB; no APK — typecheck green; test 3177 passed / 9 skipped / 0 failed (2 onTaskUpdate timeouts); ⚠️ bench run at 06197d9 only: all pass but 8 h 1026-1058 ms (owner's budget call); web screenshots assets-out/rereview-*.png; exe create/fight/quit/relaunch/load OK, owner save restored byte-identical; release 701 MB deleted; no APK built
- ✅ Local commits, no push; verdict READY / NOT READY for v0.2.0 — READY, after owner answers O1 (RO client art in public APK/exe) and O2 (map change / boss hunt mid-fight = free escape); also O3 rate-drop-then-leave, O4 8 h bench budget, L6 public repo README

## 2026-11-30 — owner chose the middle setting: rateReuseGrowth 1, cap 15 (coordinator)

- ✅ Change growth 0 -> 1, cap 75 -> 15 (worst 12); docs (design 6.7, tuning, stage-4 plan, root-cause doc, HANDOVER) say middle setting chosen by owner, with numbers — ed20962 (30 days 1, 12, 2, 1, 9; Review Focus 1 9, 12, 2, 1, 9)
- ✅ Merge latest s5-fixes-merge (50f1437) into branch, resolve conflicts — 3247c8e (HANDOVER + Task list only; both sides kept); data re-imported
- ⚠️ Re-check: typecheck green; pnpm test --maxWorkers=4 299 files / 3169 passed / 9 skipped; drift (post-merge rows identical to pre-merge, 500/500): 8 h L30 pay_dun00 2001-2500 +1.3% (SE 4.6), held 0.808 vs 0.796, bench 1-100 −10.4% pass, 2 h L30 1001-1300 +3.5% (SE 2.3), L40 / prt_fild08 unchanged (+0.4% / +3.4%); pnpm bench: every check passes except bench-catchup 8 h — ⚠️ under vitest 1047-1060 ms median (budget 1000, load 14-21% from other workers; growth 2 same run 822 ms); standalone tsx 876-911 ms, 30 days 1561-1600 ms, Review Focus 1 30 days 1850 ms (bound 5000), predictAlerts 1454 ms (bound 2500); cheap speedup tried (plain clone instead of structuredClone in replayRunOut): no gain, reverted; budget not loosened
- ✅ Sonnet review: 0 bugs; nits fixed (RF1 counts, "half or less" with numbers, superseded heading); local commits, no push

## 2026-11-30 — owner chose option B: re-measure offline rates after level-ups (coordinator)

- ✅ Apply B at the root (rateReuseGrowth 0 or equivalent), simple; watched results, pins, self-test unchanged unless written reason — tuning.rateReuseGrowth 2 → 0 (one value; reuseWindowMs unchanged, always 10 min now); no pinned state hash or self-test changed (full suite green)
- ✅ Record decision + new measures cap with reason (design doc 6.7 / tuning notes / contract, same commit) — design 6.7 bullet, tuning.ts comment, stage-4 plan note (where the ≤10 rule lived), root-cause doc decision section, HANDOVER, drift.test.ts comment
- ✅ Update measures-cap test to new measured worst case with margin + reason — MAX_MEASURES_30_DAYS 75 (bench-catchup.ts): worst 59 (1,59,2,1,42; Review Focus 1 45,59,2,1,42) + ~25%
- ⚠️ Drift before/after held-out (growth 2 → 0), within limits except the bench block: 8 h L30 pay_dun00 seeds 2001-2500 exp −0.9% (SE 4.7) → +3.3% (4.9), held 0.832/0.788 vs blow 0.796; 2 h L30 1001-1300 +3.7 → +3.3%; L40 301-600 +0.4% and prt_fild08 301-600 +3.4% identical; ⚠️ bench drift seeds 1-100 −12.6% → −16.1% (limit 15%, fails; 100-seed SE ~10%, limit not loosened)
- ⚠️ Performance: over budget, not loosened — quiet PC 8 h 710 → 1904 ms (budget 1000), 30 d 1254 → 6060 ms (plan 2000, bench bound 5000), predictAlerts 4.6×; pnpm bench (loaded) 8 h 2710, 30 d 7211, predictAlerts 3711 ms fail; no cheap hotspot (82% in measureAt, spread over real fight code, replays 43%); longer min window no help; proposal growth 1: seeds 1-2000 −3.6% (same gain as 0), held-out +1.3%, bench block −10.4%, 8 h 979 ms, 30 d 1688 ms, ≤12 measures (cap 15) — owner call
- ✅ Checks: typecheck green; pnpm test 3102 passed / 26 skipped (one local-art file needed assets-out linked, then green); pnpm bench 4 failed (3 wall-clock + drift block above); Sonnet review fixes applied; local commit, no push

## 2026-11-30 — review Codex branch cntt-atino/fix-open-review-lows (Sonnet reviewer)

- ✅ Check 68e0c49 L7 homunculus skill delay in state — correct; optional, validated, copied with the fighter; consumed in the same turn
- ✅ Check 3c4df65 L9 module counter removed — correct; caller-owned, no state effect
- ✅ Check 8cc065a L12 shop discount only where the reference sets it — correct (npc.cpp 2875, npc_parse_shop, duplicate copy); stale comments fixed bb95abd
- ✅ Check 4465180 L13 update-check 403/429 — correct for the primary limit
- ✅ Check 41968c5 L-11 homunculus 4th skill unlock kept — correct, v4 safe; fight-path test added 7cf6302
- ✅ Check 9a7fa67 public ro-releases update feeds, no token — feeds and tokenless paths right, but builds still embedded secrets/update-token.txt into the public APK/exe: fixed 2c5fa43
- ✅ Check 416a0b9 docs — contract row A7 still said private repo (fixed 2c5fa43); stale HANDOVER away-summary line removed
- ✅ Fix real problems in small commits, list nits left — report in docs/superpowers/plans/2026-11-30-review-lows-results.md
- ✅ Typecheck + pnpm test (maxWorkers=4) green; verdict READY — typecheck clean; 299 files passed / 1 skipped, 3169 tests passed / 9 skipped, 0 failed (exit 1 only from 2 onTaskUpdate timeouts); local commits, no push

## 2026-11-30 — remaining review lows (Codex worker)

- ✅ L7 — 68e0c49: pending companion skill delay saved/copied on combatant, consumed after scheduling attacks; 38 save-field + 46 companion skill tests pass; deterministic whole/sliced fights unchanged, no pins changed
- ✅ L9 — 3c4df65: removed global upkeep counter; caller-owned diagnostics threaded through advance; isolation + identical-state test passes, upkeep 13 passed / 1 bench skipped
- ✅ L12 — 8cc065a: importer retains yes/no/default and duplicate shop flags; prices compared after eligible discounts (reference src/map/npc.cpp:2875,4092-4098,4251-4258); importer + Discount/Compulsion/order tests pass
- ✅ L13 — 4465180: 403 remaining=0 and 429 report rate limits with retry advice and unauthenticated 60/hour limit; ordinary authenticated 401/403 retain token error; 9 initial tests pass
- ✅ L-11 — 41968c5: optional unlockedSkills keeps earned fourth-skill access through intimacy loss, feeding, evolution, learning, level-up and sacrifice; no-points unlock + v4 old/new save + malformed-field tests pass (15 skill-tree tests); old saves derive current eligibility, cannot recover unrecorded past intimacy
- ✅ Public releases (owner 2026-11-30) — 9a7fa67 code: feeds/targets now voanhduy1710/ro-releases, private:false; tokenless startup/check/download + release preparation; optional auth only when present; 86 updater/release tests pass; actual anonymous update-source check returns current; README/setup/desktop/HANDOVER docs refreshed, docs/ai-test-prompt.md removed
- ✅ Checks: typecheck green (7 projects); final RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=3: 299 files passed / 1 skipped, 3166 tests passed / 9 skipped, 0 failed (335.65 s); exit 1 only from 1 known onTaskUpdate timeout; purity, self-test and save-proof pins pass unchanged; ignored art/data only linked/generated locally; no native release built, no push/publication; report docs/superpowers/plans/2026-11-30-review-lows-results.md

## 2026-11-30 — owner L3 answers: joining a fighting party no longer loses its fight (Sonnet worker)

- ✅ 1. Wipe streak after a leave-loss = old + 1 and kept: already built, marked approved (owner 2026-11-30), no code change
- ✅ 2. Joining a party mid-fight does not lose it; only leaving (assign out, disband, delete, job-change start of a member) loses — 5e56110: assign-in no longer calls loseFightOnChange; joiner is a member at once, the running fight goes on without it (no exp, its level does not switch even share off), fights from the next one, goes to town unharmed if that fight is lost; leaving again counts as a leave; rate-fighting party re-measured with it; app warns only for the party left, row says Joins the next fight; tests both ways (watched, unwatched, rates); no pin changed, save v4; ⚠️ join then leave a rate-fighting party before the next advance costs nothing (rates just thrown away; rename / equip already did this)
- ✅ 3. Offline party loses only if the seeded draw puts it in a fight: already built, marked approved (owner 2026-11-30), no code change
- ✅ Answers recorded here and in design doc 6.1; typecheck green; pnpm test -- --maxWorkers=3: 3113 passed / 26 skipped, 1 file failed only for missing local art (asset-lookup, 13/13 with art linked in), 2 known onTaskUpdate timeouts; Sonnet review: 1 bug (even share) + 2 small fixed, tests added; local commits, no push

## 2026-11-30 — owner decisions L3 + L15 + away hom exp on s5-fixes-merge (coordinator)

- ✅ L3: leave/rejoin party mid-fight = loss (deaths, companions, town return, wipe streak), watched + background/offline — own code (outside AI work dropped by owner, nothing cherry-picked): b39a074 core (`loseFightOnChange`: reportDeath + died/companions hooks, afterBossFight, wipeParty; paths assign out/in, disband, delete, job-change start, each with reason + test in lose-fight-on-change.test.ts; rate-fighting party lost with chance = its fightShare via seeded draw `SEED_PURPOSE.membership`; carry settled with old bag scale, then rates/evidence/bag scale dropped), 39f0ad6 app warnings + review fixes, 959c0b4 job-change warning gate; no state-hash / self-test pin changed; owner answers 2026-11-30 on my choices: ✅ wipe streak = old+1 kept approved, ❌ joining a fighting party also loses it — rejected (changed, see top entry), ✅ background party loses only if the draw says it is in a fight approved
- ✅ L15: Debug cheat switch hidden in release builds, kept in dev; Debug screens (self-test, state hash) stay — 27388ee (isDevBuild() from Metro __DEV__; render + unit tests); exe: production web export compiles `isDevBuild=function(){return!1}` and the served export shows no switch; APK: RN gradle plugin release variant not debuggable → devEnabled false → `--dev false` (TaskConfiguration.kt:81, BundleHermesCTask.kt:151-152); no APK built here; a save with debug=true from a dev build keeps the flag (no release UI dispatches debug commands)
- ✅ Away summary card shows homunculus exp earned offline; render test — ccc6851 (tally homunculusExp/Levels on backgroundProgress → catch-up summary → card line "Homunculus Lif: +N exp (+1 level)"; additive, no state change; a fight finished blow by blow at catch-up start is not counted for the homunculus)
- ✅ Checks: typecheck green; pnpm test 3132 passed / 9 skipped, 0 failed (at 959c0b4) (exit 1 only from 3 onTaskUpdate timeouts); web dev check screenshots assets-out/l15-more-dev.png, l15-more-release-export.png, away-homunculus-exp.png, l3-disband-warning.png; servers stopped; 2 Sonnet reviews (0 blockers, fixes in 39f0ad6 / 959c0b4); local commits, no push
## 2026-11-30 — "root-cause the 8 h offline catch-up under-payment" (coordinator)

- ✅ Measure first: tighter estimate (more seeds, <= 4 processes), gap by phase (fighting / walking+town / dead+held, trips, run-outs, wipes) rates vs blow-by-blow; write evidence down — seeds 1-2000: exp −6.7% (SE 2.3), kills −4.8%; exp per hour on the map +2.1%, walking/town −0.5%, loss = holds (0.835 vs 0.781, +5.3 pts SE 1.3, all after hour 4); potions +7%, run-outs +6.6%, wipes +8.3% per hour on the map; evidence in docs/superpowers/plans/2026-11-30-catchup-8h-rootcause.md, scripts tools/sim/scripts/
- ⚠️ Real model fault: fix at root, watched results unchanged (pins/self-test unless written reason), drift before/after held-out within limits, bench in budget; noise / accepted limit: record with numbers — cause: stale lower-level rates kept by the reuse window (`rateReuseGrowth` 2, measures at 0/10/30/90/270 min) drink too many potions; bag scale, the measurement itself and the wipe/trip counts ruled out; growth 0 halves the gap (−3.4%, paired +3.3% SE 1.9) but gives 59 measures in 30 days (rule ≤10) and ~1.9× the 8 h time; not fixed (needs a rule change), recorded as an accepted limit in drift.test.ts + HANDOVER
- ✅ Change of approach to rates/balance: short note for the owner — options A keep (recommended for v0.2.0) / B growth 0 / C new cap, in the root-cause doc
- ✅ Checks: typecheck + pnpm test (maxWorkers=4) + pnpm bench; local commits, no push; report — c3ab397 (docs, drift.test.ts comment, scripts; no game code). Typecheck clean and 3087 tests passed (3 mobile files and the typecheck need the local art, run with it linked in). Bench 159 passed / 1 failed: bench-catchup 8 h 1097 ms vs 1000 under another worker's load; alone 816 ms, pass. Bench drift 8 h L30 seeds 1-100: exp −12.6% / kills −10.6%, pass (15%). Per-task Sonnet review: 0 blockers, wording fixes applied

## 2026-11-25 — final-review fix round 1 of 2 (coordinator 'fixes' worker)

- ✅ Merge voanhduy1710/final-review (ccd74c2) into s5-fixes-merge — 147651f
- ✅ Checks: typecheck green; pnpm test 2967 passed / 72 skipped, only failures = 9 data-import files needing reference/ (absent in this worktree; with RO_REFERENCE_DIR 95/95 pass) + vitest onTaskUpdate timeouts; pnpm bench 155 passed / 1 failed (bench-catchup 8 h median 1082 ms vs 1000 at ~32% CPU; alone 853-1201 ms, passes; was 2.1-3.3 s at review)
- ✅ F2 HIGH save write never replaces good copies with one that fails parse/validate; tests corrupt write + newest valid recovery — c216093 (pre-write loader check, NaN/Infinity/undefined × 40 bad saves keep every copy)
- ✅ F6/F7 save set-aside gaps — fc00efd (New game after blocked start moves every skipped file to set-aside-&lt;n&gt;-&lt;file&gt;, popup text aligned; invalid current.tmp no longer promoted), 4bb0954 (load from previous/backup copies current aside first); review follow-up 1647f1e (loader check on current at write, invalid current.tmp set aside, retries bounded to 3 then save anyway + log, set-asides rotate newest-first keeping 3 per file, honest refusal text; pre-write check +~50% of save cost: 21 ms on 366 KB proof state); L6 not done (online-loaded saves carry old times, unsafe)
- ✅ F3 HIGH homunculus exp in background/offline catch-up; consistency test vs step-by-step — 194ac10 (rates measure hom exp/h + deaths, paid per chunk, chunk ends at hom level-up; drift +1.7% prt_fild08 / +1.3% pay_dun00 vs watched; split-independent; no save version bump); review follow-up 524ca73 (death rate over ≥1 s, chunk ≥1 s, death marks rates stale, evidence capped in shape check, first-death time 4.7 vs 4.9 min); away summary does not show hom exp yet
- ✅ F4 HIGH mercenaries make fights 4.4-4.9x slower: profile, fix root cause, results unchanged — 4d39968 (caster/skill-list caching, no delete on hot object: 7.25× → 5.25× in vitest, 27 state hashes identical); rest is genuine behaviour (each merc starts one 1 s Decrease AGI cast per fight, no retry bug); catch-up 6 Knights + mercs 8 h 352 ms / 24 h 568 ms (loaded PC, budget 8 s) → coordinator option B: limits re-based to 8× with reason — 4f64c60
- ✅ F5 MEDIUM katar crit not doubled — 67d790c ((base + status bonuses) × 2 with katar, status.cpp:6146-6150; LUK 30 katar = 220)
- ✅ F9/F10 empty-party boss lock, free travel — d97bb7c (huntBoss refuses empty party, bossOrder cleared on last leave), fccaa5f (setPartyMap refuses empty party); review follow-up 5260bc6 (emptied party points back at thenMap, cancel on empty party sends no one, stop allowed); joining an arrived party unchanged (owner call); old saves with an empty party holding a boss: not cleaned on load (Cancel recovers)
- ⚠️ Other cheap lows in the doc — L1 65dcd8b (0-share pool counts as full), L2 2f56b22 (refund what was paid), L10 e2583be (comments: string order, order unchanged), L11 f4dbf86 (purity list); skipped: L7 (needs Combatant field + companions edit), L9 (needs counter threading), L3/L15 owner calls, L8/L12/L16 not cheap; L4/L5/L13/L14 release lows + F1 left to leftovers worker

## 2026-11-25 — companion owner decisions on s5-fixes-merge (Sonnet worker)

- ✅ Keep homunculus and mercenary skill-choice orders as built — marked approved (owner 2026-11-25) in homunculus-turn.ts, mercenary-turn.ts, tuning.ts, design 6.2; no code change
- ✅ Mercenary Berserk off by default: `tuning.mercenaryUsesBerserk` (false), group 4 skips MS_BERSERK unless on; test both (mercenary-turn.test.ts)
- ✅ Learn homunculus skill blocked while dead: Learn disabled + note "Cannot learn while dead" (companion-view.ts), engine refusal `homunculusDead` kept; render test + existing engine test
- ✅ Mercenary lays a trap only when none of its traps is active (mercenary-turn.ts group 6: own zone with IsTrap skill); test lays / holds / other owner's trap / gone
- ✅ Closes B3, L-2, L-4 of the batch review; save stays v4 (no persisted field, tuning only)
- ✅ L-7 homunculus Adamantium Skin / Brain Surgery rest regen (restCompanions, status.cpp:5346-5355: HP × (100+5·lv)%, SP × (100+3·lv)%); test companions/rest-regen.test.ts; L-11 stays documented (needs a save change)

## 2026-11-25 - "remove content that has no art" (coordinator)

- ✅ Committed exclusion list (65 monsters, 356 items + 5 boxes, 22 hair styles, 1 pet) in packages/game-data/src/art-exclusions.ts, applied by the importer (removeArtless: spawns, skills, drops, shops, groups, combos, arrows, pets, cards)
- ✅ Dependency check: no removed item is a drop, skill/quest need or arrow; only Thor guardians in spawns/summons (boss 1839 loses its guardian summon), Traditional Cookie shop line + Bacsojin pet removed, 5 hat boxes removed with their hats
- ✅ Old saves: dropRemovedArt on every load (save stays v4), tests; hair picker already offers styles 1-31 only, createCharacter/setLook refuse removed styles
- ✅ Import re-run, typecheck + pnpm test green; pins changed with reasons (mobs 1004 to 939, items 6169 to 5808, shop items 294 to 293); web screenshots assets-out/remove-art-*.png
## 2026-11-25 — "2 h L30 pay_dun00 held-out drift over 15%" (coordinator)

- ✅ Root cause: sampling noise, not a model fault — 2 h L30 pay_dun00 over seeds 1-1000: exp -1.8% (SE 1.3%), kills -0.2%; a 20-seed block has SE ~9%, 4 of 50 blocks past 15% (41-60 is one)
- ⚠️ measureFirstRunOuts 8 not adopted (not shown principled): shift 2 h L30 +2.3% (SE 1.2), 8 h L30 +4.0% (SE 3.8), L40 / prt_fild08 none; catch-up time under 8-process load mean 2.3 s vs 2.1 s per 8 h, max 12.3 vs 7.8 s; 24 h not measured (not adopted)
- ✅ Other sets: 2 h L40 300 seeds +0.3% (SE 0.7); prt_fild08 300 seeds +2.8% (SE 0.6, small real over-payment, unexplained, inside 10%); ⚠️ 8 h L30 500 seeds -8.7% (SE 4.5), kills -6.8%: borderline under-payment, not cleared; stale-rates-at-once diagnostic +5.6% (SE 3.8), not shown as cause
- ✅ No model change, limits unchanged; finding recorded in drift.test.ts comment (Sonnet-reviewed, numbers re-computed)
- ✅ drift.test.ts green (4 passed); no code change so pnpm test / bench as last run; local commit, no push
## 2026-11-25 — "review leftovers + one-command release script" (coordinator)

- ⚠️ Fix safe open review lows: L7 bag-scale redraw mid-bag (rates.ts:93, apply.ts:199) + drift on held-out seeds, limits unchanged — f6eed35 + c01ff08 (watched refill in serveInTown clears it): scale kept through withoutRates / leaveBackground / forgetRates / repair (cleared only by trip or wipe); cut bags (plain wipe, sample end) kept as cutBagMs, scale drawn by Kaplan-Meier; held-out before→after exp/kills: 8 h L30 seeds 201-300 −11.9/−9.7% → −11.2/−8.9%, 8 h L40 41-100 −2.7/−0.5% → −4.9/−2.4% (noise), 2 h L40 41-60 +2.6/+5.8% → −1.3/+1.9%, prt_fild08 unchanged; ⚠️ 2 h L30 pay_dun00 seeds 41-60 −15.2% before and −15.5% after (over 15%, not caused by L7); bench 8 h L30 seeds 1-100 −12.6/−10.6% pass; 4 wall-clock benches over budget under load
- ⚠️ Fix L11, L13, L14, L-7, L-11 and any other open low — L14 15b918f + test ade8933; L-10 --no-update-token test f0be603; L11 already fixed in 6b1e1c5 (no nested-button warning now); left: L13 (per-caster needs ~12 call sites, no path affected), L-7 + L-11 (companion files; coordinator gives L-7 to the companion worker; L-11 needs a saved unlock set), L2 / L-2 / L-4 / B3 (owner)
- ✅ tools/release/release.mjs <version> (f0be603, review risks e319549, 3-file versions 179a696, token gate 1eb66cd; dry-run exits 0; 35 release tests): bump app.json + desktop package.json, typecheck + tests, APK via temp short-path worktree (copy secrets/), exe, signature/fingerprint checks, print gh commands; --publish only, never run; --dry-run end to end; tests
- ✅ Owner decision D1 (2026-11-25): releases repo stays private, apps use the read-only update token secrets/update-token.txt; a real release refuses without it unless --no-update-token is passed — 1eb66cd (exe build has no gate of its own; release.mjs covers it)
- ✅ Owner decision D2 (2026-11-25): v0.2.0 ships with online save off (app.json without Supabase values); release.mjs must not require Supabase
- ✅ F1 (final review): release.mjs writes one version to app.json (+versionCode), apps/mobile/package.json, apps/desktop/package.json; test fails when they differ — 179a696 (version stays 0.1.0, owner tags v0.2.0)
- ✅ Per-task Sonnet review (release: 3 risks fixed e319549; L14: test gap ade8933; L7: watched-refill bug c01ff08), typecheck green, pnpm test 3031 passed / 9 skipped (2 onTaskUpdate timeouts, known), bench drift pass (4 wall-clock over budget under load), local commits, no push; report sent

## 2026-11-25 — "batch review fixes: merge batch-review, B1, B2, cheap lows" (coordinator)

- ✅ Merge batch-review (8c8e429) into s5-fixes-merge — fast-forward
- ✅ B1 homunculus matkMin = matkMax (hom_setting 0x3D HOMSET_SAME_MATK) — ab02a7f
- ✅ B2 Devotion level gap 10 (devotion_level_difference), Crusaders and Devotion mercenaries — c23c41d
- ⚠️ The 12 lows where cheap — L-1 a/an, L-6 comment (kept as safety net), L-8, L-9 comments e0cb6db; L-3, L-5 44354b7; L-10 fingerprint dedupe + limiter test 136459b (⚠️ no --no-update-token test: build-android.mjs runs at import, would need a restructure); L-12 tests 4aeb3a7; left: L-2 (owner), L-4 (owner question with B3), L-7 homunculus passives' regen not modelled (companion rest share is generic), L-11 4th-skill unlock re-checked at learn (left as builder's choice, matters only right after evolution)
- ✅ B3 (mercenary Berserk) and learn-while-dead (L-2), L-4: owner decided 2026-11-25, done (see the companion owner decisions entry above)
- ✅ Parallel subagents (4 Sonnet), Sonnet reviews 0 blockers, typecheck green, pnpm test 2991 passed / 9 skipped (exit 1 only from one onTaskUpdate timeout); RO_CLIENT_DIR default F:/ro-client 0fedb7a

## 2026-11-25 - smoke-test exe + APK emulator (coordinator)

- ✅ Exe: shipped build OK (225 MB setup), devtools guard exit 3 PASS; GUI run (create char, fight, quit, relaunch, save loads Lv 2 + away dialog) done on a RO_IDLE_ALLOW_DEVTOOLS=1 build via CDP; owner save restored; release folders deleted
- ✅ APK (copy patched to extractNativeLibs=true, throwaway key, API 36 x86_64 AVD): char, fight, background 90 s + reopen catch-up OK, Debug self-test SAME as dev PC; save speed 1135 ms vs limit 500 (emulated ARM, not a phone number); AVD + image deleted
- ✅ Bugs: none found in code (emulator-only SoLoader crash on the unpatched arm64-only APK, not an app bug)

## 2026-11-25 — "next implementation batch on s5-fixes-merge" (coordinator)

- ✅ Stage 5 screens leftovers — Tank / Front row / Back row aims a531e76 (✅ owner decision 2026-11-25: definitions approved as built — rows = reach split, tank = most monsters on it else first front-row member, enemy row pick = focus if in row else first in row; recorded in design 6.2); skill description text from the client's English skilldescript (Trinity.grf) via `pnpm assets:extract tables`, not committed 8d784d4; "Done while you were away" job changes in the away dialog bd93d74 (⚠️ no "Back into Party N" button: the party left is not recorded)
- ⚠️ Deferred lows: fixed L10 c122148, L6 8a39994, L11 6b1e1c5, L8 tests c1e131e (12 tests, replayRunOut exported); left: L2 old-build 'invalid' (owner's choice, no version bump; the new `pick` field falls under it too), L7 bag-scale redraw / wipe-cut bags (rates model change, needs drift re-run), L13 per-caster failure tracking (no path affected), L14 gemstone suggestion (needs gear bonuses outside a fight)
- ✅ Remaining non-release plan tasks in stages 4-7 shown unbuilt (check code first, correct plans); skip release / phone tasks — checked: Kafra wiring (stage 4 T10) and item groups (stage 6 T7) are built; unbuilt = stage 6 T5 homunculus skills and T6 mercenary skills
  - ✅ Stage 6 T5 homunculus: learnHomunculusSkill 8ea74f6, skills in fights 92b3d26, window 8379f83 (2958 passed); Sonnet review 0 blockers, Chaotic Blessings dead-owner fix 42de0f8; left: 4th skill re-checks intimacy at learn time (reference fixes availability once), skill delay lost when the homunculus rejoins a fight (small); ⚠️ owner OK needed: skill-choice order (heal owner < 50% → Mental Charge → Castling → buffs → Moonlight/Caprice), S.B.R.44 / Self-Destruction never used, skill delay blocks only skills (skill_delay_attack_enable), statuses last one fight; skipped Urgent Escape (walk speed), Castling swap (taunt kept), Summon Flora / Marine Sphere (need a new party-side fighter kind)
  - ✅ Stage 6 T6 mercenary skills: handlers 1406e8a, turn 55bf7b7, window ba5dc00 (2977 passed); Sonnet review 0 blockers, lows fixed 0b7f93a (Scapegoat kills even with owner down, Weapon Quicken 100 ms motion cap); 29 copy player handlers, own handlers for Crash, cures, Scapegoat, Weapon Quicken, Spiral Pierce; skipped MER_ESTIMATION (info only), MA_REMOVETRAP (traps go off at once); ⚠️ owner OK needed: skill-choice order (cures → Scapegoat → owner buffs → self buffs → debuffs → damage), Scapegoat off by default (`mercenaryUsesScapegoat`)
  - ✅ Found by the mercenary work: player Magnum Break asked HP and took it; reference takes only SP (skill.cpp:3537-3540, :9627) — 73b7d92
- ⚠️ Rebuild Windows exe … — moved to a separate worker by the coordinator; done before the move: `pnpm desktop:build` failed on electron-builder 26 ('unknown property signing'), fixed d65e8d1, rebuilt OK (setup 225 MB), launched, created a character, party travelling to prt_fild08; stopped there, exe closed, original exe save restored, release folder (763 MB) deleted
- ✅ Per task: Sonnet review, own local commit, typecheck + pnpm test green, web screenshots for UI into assets-out — task 1: assets-out/batch-1-rules-tank-rows.png, batch-1-rule-editor-aims.png, batch-1-skill-description.png, 0 console errors
- Report after task 2 (✅ sent; 2930 passed / 9 skipped, typecheck green) and at the end: commits, tests, screenshots, defaults needing the owner's OK

## 2026-11-25 — "N1, L3, R4, stage 6 Tasks 8-9" (coordinator)

- ✅ N1 buffs.ts:87 null -> no cast between fights; two-ally test — cd9a1f1
- ✅ L3 rule edit keeps target / selectedSkillId — e4867a1
- ✅ R4 held-out drift seeds: confirm drift fix, report numbers, no tuning — 8 h L30 seeds 101-200: exp +2.3%, kills +4.7%, wipes 4.76/4.75, held 0.86/0.84; 2 h seeds 21-40: pay_dun00 L30 exp 2.8% kills 1.5%, L40 3.1%/1.1%, prt_fild08 0.1%/1.0%; 8 h L40 seeds 21-40 exp -5.6% kills -3.7%; all pass unchanged limits
- ✅ Stage 6 Task 8: fallback art from Trinity.grf + hair/clothes dyes (reuse tools/asset-extract; no client files committed) — extractor side was Codex's (03392ae, 3486fbc, ac259a5); setLook + clothesColor + Look card + dyed sprites in this commit; standard dyes only; app copies head styles 1-31 only (web EMFILE otherwise)
- ✅ Stage 6 Task 9: fight backgrounds — ground drawn top-down from .gnd/.gat for 343/343 spawn maps (24 MB JPEG), Background.tsx with plain-colour fallback; ⚠️ owner still confirms method (a) over (b)/(c) (Needs the owner 3; loading art is not per map, minimap is a schematic)
- ✅ Check each plan task against what exists; correct plan in place; skip release tasks — Tasks 8 and 9 corrected; stage 4 T12, stage 6 T10, stage 7 T6 skipped (owner's Android setup)
- ✅ Typecheck + pnpm test after each, Sonnet review per task, web screenshots for 4-5 into assets-out, report after 3 and 5 — 278 files green; screenshots assets-out/stage6-task8-*.png, stage6-task9-*.png; spike pictures assets-out/backgrounds-spike/

## 2026-11-25 — "fix R1-R3 and cheap lows from the s5-fixes-merge review" (coordinator)

- ✅ Commit the reviewer's ticked Task list — 50511c8
- ✅ R1 All group aims at an ally meeting every ally condition (skill-rules.ts:120-136); two-ally test — 748137e (also L1: "any" aims only through a holding ally branch)
- ✅ R2 setSkillRules copies only validated per-kind condition/action fields; test old/odd data — 50b65c1
- ✅ R3 first pulse at the 100 ms pass for Storm Gust, Gravitation, Grand Cross, Gospel, Venom Dust and other ground zones; zone end per reference timers (zones.ts:140) — 1b4cf26 (also Sanctuary, Magnus, interval dances; end exclusive for timed pulses, skill.cpp:12217-12218); ⚠️ Fire Wall left at its 20 ms interval (below the 100 ms timer, count-limited, hits mostly on enter)
- ⚠️ Cheap lows fixed; the rest listed with reasons — fixed L1 748137e, L12 5ff30ce, L9 6533dd1, L5 5290572, L4 0322962; left: R4 held-out drift seeds (follow-up run), L2 old-build 'invalid' (owner choice, no version bump), L3 rule-draft target/selectedSkillId (mobile editor work), L6 editor reset + JobChangeCard state (UI), L7/L8 bag-scale redraw + tests (rates design), L10 skillup_limit text (UI copy), L11 nested button (stage 4 screen), L13 per-caster failure tracking (no path affected), L14 gemstone suggestion (needs gear bonuses outside a fight)
- ✅ Typecheck + pnpm test green, per-fix Sonnet review, local commits; report finding -> commit — 2879 passed / 9 skipped

## 2026-11-25 — "whole-branch Opus review of s5-fixes-merge" (coordinator)

- ✅ Stage 5 findings H1-H7, M1-M9 really fixed + tested vs reference; a1287db conflict resolutions right — all fixed once, merge clean; ⚠️ H4 first pulse only in groundDamageSkill (R3)
- ✅ Drift fix 608a5f1: sound reason, determinism, catch-up == step-by-step — ⚠️ 8h margin narrow (-12.4% vs 15%), held-out seeds wanted (R4)
- ✅ Screens: owner decisions, pure game-core edits, save v4, old/unknown rule data loads safely — ⚠️ R1 all-group ally aim, R2 setSkillRules copies unvalidated fields
- ✅ Contract Part A — pass; minor A2.7 literals (L9)
- ✅ Typecheck, pnpm test, pnpm bench once; web dev server check (skill tree, skill rules, job change), 0 console errors — 2857 passed / 0 failed, bench 155 passed; ⚠️ both exit 1 from one vitest onTaskUpdate load timeout each
- ✅ Review to docs/superpowers/plans/2026-11-25-s5-fixes-merge-review.md, commit only that file, report verdict — NEEDS FIXES (R1-R3)

## 2026-11-25 — "merge codex-fixes into s5-fixes-merge from integration-s5" (coordinator)

- ✅ apps/desktop/ leftover: only ignored build output (dist, release, node_modules), no source → moved to rAthena-leftovers/parallel-claude-desktop
- ✅ Branch s5-fixes-merge from integration-s5 78fc86b (integration-s5 not checked out)
- ✅ Merge codex-fixes; keep save v4 normalizers, ally targeting, dropped duplicates; re-pin checksums only with a reason — 11 conflicts; no checksum re-pin needed
- ✅ Typecheck + pnpm test green after each merge; Sonnet merge reviews, findings fixed (pnpm bench: only bench-catchup 8h over budget under load, 1060 vs 1000 ms)
- ✅ Then merge integration-s5 608a5f1 (drift fix) into s5-fixes-merge; re-run typecheck + pnpm test
- ✅ Then merge voanhduy1710/stage5-screens (13c12da) into s5-fixes-merge; typecheck + pnpm test, Sonnet merge review
- Report: merge commits, conflicts and resolution, tests

## 2026-11-25 — "finish the offline catch-up drift fix" (coordinator; Claude worker, after Codex)

- ✅ Finish the stopped worker's 7 uncommitted files: bag scale cleared with the rates, a wipe in a replayed bag's last part counts as a run-out outcome, replay end when no fight is open (no Infinity end), comment mojibake, rates.test.ts
- ✅ Root cause: rates held parties after wipes too often (bags all of the mean length, wipes double-classified); fixed in e76a841 + this commit, 15% limit unchanged
- ✅ Unskip both drift cases: 2h L30 pay_dun00 in the normal suite, 8h L30 at SEEDS=100 in serial `pnpm bench`
- ✅ 2h / 20 seeds: blow exp 15,526 kills 398.4 trips 7.30 wipes 2.60; rates exp 16,185 kills 425.8 trips 7.25 wipes 2.65 → exp +4.2%, kills +6.9% (L40 +3.1%/+0.7%, prt_fild08 +3.2%/+2.7%)
- ✅ 8h L30 / 100 seeds (bench): blow wipes 4.91 held 0.80 exp 37,408 kills 961; rates wipes 4.85 held 0.80 exp 32,767 kills 861 → exp -12.4%, kills -10.4% (was -21.6% exp)
- ✅ Earlier 200-seed check (stopped worker): exp -2.5% at 2h, -5.7% at 8h
- ✅ typecheck green; `pnpm test` 2772 passed, 9 skipped, 0 failed
- ⚠️ `pnpm test` also prints 2 vitest "Timeout calling onTaskUpdate" errors: same on HEAD under the same load (PC at 100% CPU, ~40 node processes of other workers), not from this change
- ⚠️ `pnpm bench`: drift 8h passes; 2 wall-clock benches over budget under that load (bench-catchup 1497 ms vs 1000, upkeep 4516 vs 4005 ms). A/B under the same load: tree 2.8/3.9 s, HEAD 3.9/2.6 s → no regression; re-run on an idle PC
- ✅ Sonnet review: 0 blockers; fixed the comment on when the bag scale is cleared and the Infinity replay end
- Local commit only; whole-branch Opus review follows (coordinator)

## 2026-11-24 — "fix offline catch-up model for the skipped L30 pay_dun00 drift cases" (coordinator)

- Fix rates wipe/hold model so the 2 skipped L30 pay_dun00 drift cases pass within 15% (root cause; no threshold/scenario change)
- Bring catch-up cost back toward integration's with fast paths, same results; pnpm bench green
- Determinism and catch-up == step-by-step tests hold
- Opus for the model work, Sonnet review
- Report with before/after drift and bench numbers

## 2026-11-25 — "build the stage 5 screens (Task 13) on integration-s5" (coordinator)

- ✅ Continue from the stopped Codex worker's 19 uncommitted files (conditions rewritten: wrong field names, import cycle, "any" + ally bug)
- ✅ Skill tree: list per job tier with tabs, skill detail pop-up — ⚠️ no skill description text (not in the data)
- ✅ Skill rules: drag to reorder, switch to turn off, "All of these" groups, plus "Any of these" (game-core, tested, save stays v4) — ⚠️ Tank / Front row / Back row aims not built (need new game-core targets; asked as open question); drag covered by unit test only (dropIndex)
- ✅ Job change and Rebirth as a card on the Status tab (no Job tab) — ⚠️ no "Done while you were away" card (no state records a finished change); no place name in "from Swordman · place"
- ✅ Copy rules only within the same job line; rules with skills the target lacks copied switched off
- ✅ Look B for list screens; map names readable + code (no new map names on these screens)
- ✅ Rendered tests per screen; typecheck + pnpm test green; pnpm bench once at the end — ⚠️ tools/data-import fails here only for want of reference/ (passes with RO_REFERENCE_DIR)
- ✅ Web dev server: open each screen with a real Knight or Priest, screenshots to assets-out/mockups/stage5/built/, 0 console errors (12 shots; 2 known require-cycle warnings)
- Local commits only; report built, commits, tests, screenshots, game-core edits, open questions

## 2026-11-24 — "merge stage5-merged into integration-s5 from integration" (coordinator)

- ✅ Branch integration-s5 from integration tip (bd03eae), merge stage5-merged; do not check out integration
- ⚠️ Job change/Rebirth and arrows/supply shop: integration canonical; drop my Task 14/15 duplicates, keep extras (quest-skill grant incl. Arrow Crafting, Armor arrow sources, importer row rules, restock suggestions) — done; ⚠️ dropped with the duplicates: normalizeJobChanges/detachWaitingCharacters and the in-fight refusal (integration's rules cover them); Compulsion Discount ported
- ✅ Save: integration v3; stage 5 normalizers become v3->v4, bump to 4, migration test from v2 and v3 saves (save/migrate-v3.test.ts)
- ✅ Wire Devotion/Providence and other ally-targeting skills to stage 4 ally targeting (NoTargetSelf support skills, usableOn filter, Resurrection on fallen allies; rules/ally-skills.test.ts)
- ✅ Recompute pinned checksums only when the change is intended (version 4 + monster skills: self-test 960/2444163362, save proof 36864/1260513644)
- ✅ Merge integration's review fixes bee9df5..3d7d82b (tanked members, devtools guard, update/online save) — ca334fd; monster skill damage not tanked via IncomingHit.skillId
- ✅ Wall-clock benches out of the parallel suite into serial `pnpm bench` (vitest.bench.config.ts, same budgets): 10 files, 153 tests green
- ⚠️ Catch-up cost: stage 5 makes it ~1.5× integration per action (bench-catchup 540-570 ms vs ~370 ms; 30 days 1517 ms vs plan bound 2000) — for the offline-model follow-up
- ✅ Typecheck + full suite green (267 files, 2769 passed, 10 bench tests skipped); Opus review: nothing severe, 1 medium + 3 low fixed in 826c673 (Devotion slots in usableOn, allyFits gets the fight, Resurrection fallback, redirected skill tanking)
- ✅ Web dev server check: created a character (save version 4 shown); imported a Knight 60 + Crusader 58 party with skill rules, fought on pay_dun00, SP spent on skills, no console errors (⚠️ 2 require-cycle warnings: targeting↔hiding↔status-changes, monster-ai↔damage)
- ✅ Report when done (⚠️ drift L30 pay_dun00 skipped for the rates-model fix; ⚠️ test scenario levels raised; ⚠️ dropped stage 5 job normalizers / in-fight refusal)

## 2026-11-24 — "merge opus-skills into stage5-merged from codex-parallel" (coordinator)

✅ Branch stage5-merged from codex-parallel 5a97945, merge opus-skills
✅ Resolve hub conflicts keeping both sides' behaviour (pipeline, registry, hooks, step/damage/encounter/events, types, validate, tuning) — 16 files; one Elementalchange status (Sage's), usableOn gets Codex's selectedSkillId/data
✅ Keep Codex's a5fa8ac metadata getter and its optional fields — monster skillAtLevel now reads through skillLevel; game data regenerated
✅ Save stays written v2 with both idempotent helpers chained (migrateStatusFields → normalizeCopiedSkills → normalizeJobChanges → detachWaitingCharacters)
⚠️ Tasks 14/15: kept whole on stage5-merged (extras depend on them, integration's rules are not on this branch); duplicates to drop at the integration merge
✅ SELF_TEST_EXPECTED not recomputed: merged output equals the pin from the monster-skill commit {972, 3860696695}
- ✅ Typecheck + full suite green (1,933 tests), Opus review done: nothing severe, 4 fixes in f5b3c1f
✅ Do not touch codex-parallel
✅ Report when done

## 2026-11-24 — "remaining stage 5 tasks: monster skills, arrows, job change, cheap ⚠️ gaps" (coordinator)

- ✅ Claim recorded in docs/superpowers/plans/2026-11-24-opus-skills-work.md and committed
- ✅ Task 12 monster skills (02f30f5, review fixes e68a434); Loki's Veil back and Wink of Charm fixed (c839401); ⚠️ Ugly Dance and Pang Voice stay excluded (SP drain / Confusion have no effect on monsters without a map, cited); ⚠️ 34 NPC_* left unregistered with reasons
- ⚠️ Task 14 job change and Rebirth (1d397cd, e18b7bd): duplicate of parallel-claude's version on integration; only the extras listed in the plan file are kept (quest-skill grant incl. Arrow Crafting)
- ⚠️ Task 15 arrows and supply shop (7ca95a6, 133c618): duplicate of integration; extras kept (Armor sources, importer row rules, restock suggestions); Arrow Crafting stays unregistered as a fight skill, granted by the quest-skill grant
- ⚠️ Whatever else stage 5 lists: Task 13 screens not done (need the owner's mockups); Task 16 after the merge
- ✅ gaps: sphere timers and failed Asura cost (78fd78d, da89070); Lex Aeterna needs no expiry (status.cpp:10816 INFINITE_TICK)
- ✅ Skip ally targeting (stage 4) and Professor (Codex)
- ✅ Report at the end

## 2026-11-24 — "Acolyte line — Priest, Monk, High Priest, Champion (plus Acolyte first-job leftovers)" (coordinator)

- ✅ Claim recorded in docs/superpowers/plans/2026-11-24-opus-skills-work.md and committed
- ✅ Acolyte first-job leftovers: Ruwach, Pneuma, Decrease AGI, Signum Crucis (ac69125)
- ✅ Priest (ac69125, review fixes 716a97f; ⚠️ no ally targeting in rules, revive only this fight's dead, Sanctuary no monster heal, Benedictio by row, Lex Aeterna no expiry)
- ✅ Monk (df55cb0, review fixes 2c74388; ⚠️ Body Relocation skip list; sphere expiry, Asura fail-path SP lock, Combo Finish splash, Steel Body move speed not modelled)
- ✅ High Priest (b69a1b6; ⚠️ Basilica skip list; Meditatio rest share tuning 12)
- ✅ Champion (f532f3d, review fixes 2c74388)
- ✅ Per job: reference-cited formulas, reference-valued tests, Sonnet review, local commit; workers in .wt/ inside this workspace, removed after (coverage 558e4d6; 1,744 passed / 1 todo)
- ✅ Report at the end with merge risks (plan file "Acolyte line results")

## 2026-11-24 — "stage 5 skill effects for the Archer, Merchant and Thief job lines (Opus)" (coordinator)

Workspace opus-skills, branch from codex-parallel 8a7955c. Plan/claim: docs/superpowers/plans/2026-11-24-opus-skills-work.md

- ✅ Claim file written and committed first (6100d64)
- ✅ Archer line (Hunter bbb4c85, Sniper a935a11, Bard 818dbf8, Dancer a3c9b42, Ensembles 8c9d8ec, Clown/Gypsy acb1376; coverage dc08a52; ⚠️ Pang Voice, Ugly Dance, Loki's Veil, Arrow Crafting excluded): Hunter, Bard, Dancer, Sniper, Minstrel/Clown, Gypsy (+ Charge Arrow leftover)
- ✅ Merchant line (e536ba8, 65586dc, 4311fc6, ffa4920, fix ed96064; ⚠️ walk speed, Maximize rest SP not modelled): Blacksmith, Alchemist, Whitesmith/Mastersmith, Creator/Biochemist (+ Pushcart, Cart Revolution, Crazy Uproar)
- ✅ Thief line (9bd9412, c6e688a, 580d3fd, 06af538, c072295, 2e5cab9, fix 7273452; ⚠️ Compulsion account-wide, Intimidate no teleport): Assassin, Rogue, Assassin Cross, Stalker (+ Steal, Hiding, Detoxify, Sand Attack, Stone Fling)
- ✅ Formulas from rAthena reference only, ref line comments, one reference-valued test per skill
- ✅ Save written version stays 2; new persisted fields via idempotent helper
- ✅ Per job: typecheck + full tests green, review, local commit; no push/merge
- ✅ Open owner decisions: plan default, marked ⚠️
- ✅ Report every ~3 jobs and at the end

## 2026-11-24 — "integration review fixes" (coordinator dispatch, review c277cb5)

- ✅ H1 party exp: count members who were hit / took part (exp-share.ts vs status.cpp:1669 / mob.cpp:2988), not only damage dealers — tankedBy entries count for the bonus and get the 1-exp floor (Knight/Priest test: 31/21 each, was 25/16); L1 dead homunculus entry's part lost too; drift and catch-up tests still pass
- ✅ H2 devtools guard: also catch Windows '/' prefix and any other Chromium prefix; re-run check:devtools on the real exe — `--`, `-`, `/`, any case, `_` for `-`; L4 TLS / proxy / sandbox / web-security switches refused too; process.exit after app.exit; rebuilt exe, check:devtools all PASS (16 refusals incl. /remote-debugging-port, port never answers, plain start runs)
- ✅ M: update token scoped to releases only, documented — releases move to a separate releases-only repo `ro-idle-releases` (APK feed, exe feed, electron-builder publish, release-android --repo); release-feed.test keeps them equal; checklist: create that repo, token only on it, token is extractable — ⚠️ owner must create the repo; same commit as the next point
- ✅ M: verify update signature/hash before install — exe: with CSC_LINK + ROIDLE_WIN_PUBLISHER the publisher name goes into app-update.yml and electron-updater refuses an installer not signed by it (sha512 from latest.yml was already checked); APK: Android itself refuses an update not signed with the same key; documented — ⚠️ unsigned exe stays sha512-only until the owner buys a certificate
- ✅ M: quit/5xx must not raise a false save conflict — fingerprint written before sending (last 3 kept), adopted at the next start and on a refused upload; quit upload limit 2 s inside the shell's 3 s; L6 failed link write logged and recovered the same way; fake server hang / 5xx-after-commit knobs + 4 tests
- ✅ M: MVP bonus constants from tuning.ts only — mvpExp reads tuning.expBonusAttackerPercent / expBonusMaxAttackers; test changes tuning and sees it
- ✅ M: notifications show map code — notify.web uses mapDisplayName ("Payon (payon)"); notify.web.test
- ✅ M: creation screen to Look B — LookScope lists, screen B background, refusal text tone bad; render test checks the surface; tab bar left as documented
- ✅ M: tests for the conflict dialogs — conflict-dialog.render.test: Replace dialog (Cancel uploads nothing, Replace uploads over rev 5), offer dialog (Keep uploads nothing, Load replaces with rev 5) — ⚠️ update popup / updates section still without rendered tests
- ✅ Lows where cheap — L1 (in H1), L2 tanking only from normal attacks ca33567, L3 noted as builder's call, L4 (in H2), L6 (in M3), L8 .env ignored dca663e — ⚠️ skipped: L5 CSP / redirects, L7, L9 constants, L10 id/code leaks in text, L11 boss level hint, L12 toStrictEqual, L13 key order (insertion order is stable; sorting would change pinned runs); M5 dist outside asar integrity and update UI render tests not done
- ✅ Typecheck + full suite green; one commit each with tests; list fix commits for integration-s5 — typecheck clean; full suite 206 files / 2042 passed / 3 skipped, 1 wall-clock bench failed only under full load and passes alone; M1+M2 share one commit (same files)

## 2026-11-24 — "devtools off in exe, stage 5 mockups, owner checklist" (coordinator dispatch)

- ✅ Packaged exe must not honour --remote-debugging-port or any devtools switch unless a build-time dev flag is set; test or smoke check proving it is off — src/devtools-guard.ts: packaged build exits with code 3 on any devtools switch unless built with RO_IDLE_ALLOW_DEVTOOLS=1; unit tests + build test; `pnpm --filter @ro-idle/desktop check:devtools` on the real exe: all PASS (exit 3, port never answers, plain start keeps running); devtools build with --expect=allowed answers; commit ca3f301
- ✅ Stage 5 Task 13 Look B mockups (job change, skill tree / skill rules for 2nd and transcendent jobs, other Task 13 screens) in assets-out/mockups/stage5/ with index.html; do not build the screens — 11 pages + shots/*.png in assets-out/mockups/stage5/ (git-ignored): job change, confirm, waiting, rebirth, skill tree Knight and Lord Knight, skill detail, skill rules High Priest and Lord Knight, rule editor, copy rules; 4 owner questions on index.html
- ✅ docs/owner-setup-checklist.md: every owner step to ship (Supabase, update token, code signing, GitHub release, Android SDK/JDK/keystore/phone) with exact commands and where values go; no real secrets — placeholders only; also covers exe build checks and the update round trip

## 2026-11-24 — "leftovers, stage 7 exe, online save" (coordinator dispatch)

- ✅ Leftovers: per-member restock on the party page — "Restock in town" panel, one row per member with a summary, opens the Character tab's editor (shared RestockEditor); commit 6e21b22
- ✅ Leftovers: storage screen via queryStorage (paged / throttled for phones) — pages of 50 + Show more, refresh at most 1/s, nothing while the tab is hidden; Sonnet review: 3 medium + 7 low, all fixed (hidden-tab work, sort tie-breaks, +N / [N] search, sold-out rows, double query, auto-sell pricing, tests); commit 6e21b22
- ✅ Leftovers: fix the 2 game-core require cycles — canAttack → fight/can-attack.ts, inNewJob / stillWearable → character/in-new-job.ts (re-exported from the old files); commit facd8e3
- ✅ Stage 7: Electron renderer half wrapping the web build, Windows exe packaging — host / window.roidle bridge, saves through the exe, hidden page keeps playing (1 s timer; sleep gap left to the away dialog), quit flush, desktop update state in the popup, notifications, web export check; electron-builder NSIS per-user, fuses, asar integrity, updater with build-time token; Sonnet review: 2 medium + 7 low fixed (sleep gap lost on taskbar close, double flush on install, atomic rename IPC, permissions, temp cleanup, …); commits 1a363dd, 0233c25 — ⚠️ needs the owner: secrets/update-token.txt, code signing, the GitHub release round trip and release script; --remote-debugging-port fixed later in ca3f301
- ✅ Stage 7: build the exe, launch once: create a character, fight a minute, quit, relaunch, save loads — `pnpm desktop:build` → apps/desktop/release/RO-Idle-Setup-0.1.0.exe (197 MB) + win-unpacked/RO Idle.exe; smoke 20 PASS; ran win-unpacked/RO Idle.exe (driven through its debug port): created ExeTester (Swordman plan), Party → Map → prt_fild08 → Go here, restock + 2 min walk, ~1 min of fighting (Poring/Drops kills, Lv 2, drops), closed the window (all processes gone in 0.5 s, current.json written at close, no stray .tmp), relaunched → Fight screen with ExeTester on prt_fild08 still fighting (Lv 3); More shows "Online save is not set up in this build" and "Update check failed: no update token in this build"; installer itself not run; earlier agent test saves moved to %APPDATA%\RO Idle\save.agent-runs-20261124
- ✅ Stage 7 online save per plan against an interface with a local fake in tests; no real Supabase, keys or network; mark what needs the owner's keys — OnlineBackend + fetch Supabase adapter + fake, migration (RLS, global revision sequence, definer bodies in private schema), More → Online save, login / conflict / overwrite dialogs, 20-min auto upload, upload on background / quit; Opus review: 3 medium + 8 low fixed; commit 0233c25 — ⚠️ needs the owner (docs/online-save.md): project + URL/anon key in app.json extra, supabase link / db push (SQL never run), login, sign-ups off, service-role key + ONLINE_TEST=1 for rls.test.ts, advisor run, phone ↔ exe round trip; secure-store for the session is a follow-up
- ✅ Skip Bioethics / Call Homunculus and stage 5 skills; Opus hard / Sonnet simple + per-task review, no Fable; local commits only, no push, no AI attribution, no secrets — typecheck clean, full suite 200 files / 2002 passed / 3 skipped (real-project tests)

## 2026-11-24 — stage 6 screens (Opus subagent)

- ✅ RefineScreen (`/refine?piece=`): piece, refine level, next try chance / fee / ore owned or bought / safe limit, red warning that failure destroys the piece and its cards, confirm popup, result from the engine's events, "to safe limit", combine ore — ⚠️ `refineInfo` / `refineQuote` were not exported from game-core: one export line added to index.ts
- ✅ CardScreen (`/cards?piece=`): slots used / free, compatible cards owned, slot with a "permanent" confirm; both screens open without a piece as a pick list
- ✅ BossesScreen (`/bosses`): 45 timers, boss name + level, map name + code, alive / time left, last MVP, watch switch; hunt popup (party, stay toggle, send, cancel hunt); entry "Bosses and gear" in More (also links Refine and Cards)
- ✅ Character screen: new "Allies" tab with Pet, Homunculus and Mercenary windows (state + commands; hire picker type / grade / renew with what the grade needs; refusals on the message line) — ⚠️ no learnHomunculusSkill (not built in rules); Bioethics / Call Homunculus have no skill handler, so in play nobody can create a homunculus yet
- ✅ Rendered tests (refine-card, bosses, companions, more game-section: 17 tests) green; typecheck clean; vitest apps/mobile 63/64 files — ⚠️ components.render.test.tsx fails to load on the other agent's in-progress PieceDetail.tsx (imports expo-router, which that test does not mock), not fixed here

## 2026-11-24 — stage 4 screens (Opus subagent)

- ✅ Party and roster (Task 9): Party tab = Parties / Roster / Map (Look B); party list (members, map as name + code, activity, exp/h, held in red) + detail (rename, disband with confirm, Kafra switch, Resume when held, wipe streak, Watch, Choose map → stage 3 map picker for that party, member picker / remove); roster 30 cells (characters, free slots → /create, locked with price, Buy on the first), character page (move to party, delete after typing the name, build plan editor: steps with move/remove, presets, copy from another character); Fight (Look A): party switcher across the top (held = red dot, tap only changes the watched party) and 3-column compact grid above 4 members (tap opens the full row); fightLayout (2 rows of 6, scale 1/0.8/0.65) used by the scene — ⚠️ per-member restock amounts stay on the Character tab (not repeated on the party page); mockup approval gate not done (screens built straight in the kit)
- ✅ Storage additions (Task 8): FilterBar (search waits 200 ms, sort + direction, type tabs, Auto-sell button), AutoSellRules (rules list, set keep, remove, "add a rule for every plain item this list shows" — cards/equipment/unsellable never offered), PieceDetail (refine, card slots, worn by, sell, Refine / Cards buttons → /refine?piece=… and /cards?piece=…) — ⚠️ routes are passed in from app/(tabs)/storage.tsx (onOpenRoute) so StorageScreen does not import expo-router (the shared components render test does not mock it)
- ✅ Away summary dialog (Task 7): screens/away/AwaySummary.tsx (progress while calculating, then per party exp/levels/top drops/trips/deaths, holds in red; only OK once done); store/AwayDialog.tsx now renders it, _layout unchanged — ⚠️ builder's call: kept the existing skip/catch-up path (minute slices, 8 s real budget) and swapped only its step for store.catchUpSkip (game-core stepCatchUp = the same state as skip, tested) which also adds up the summary; no runCatchUp/loop rewrite
- ✅ Tests: party.render (6), fight.render (4), storage.render (3), away.render (3), pure tests for fight-layout, party-rows, roster-cells/plan-steps, auto-sell-draft, away.test +1; `tsc` clean; `npx vitest run apps/mobile` 67 files / 428 tests green
- ✅ Review fix 1 (high): addRules reports what it really added and how many the cap (200 rules) left out ("Added 1 rule; 2 left out: the list holds at most 200 rules.")
- ✅ Review fix 2: confirms — Buy slot (price and zeny left), selling a refined or carded piece (what is lost), adding rules for a whole list (count, keep amount, warning when it takes potions, ammunition or, on All, materials), moving a member out of / into a party that is fighting (MemberPicker, roster Move to / No party, party page Remove: "ends the running fight of … with no reward")
- ✅ Review fix 3: the away dialog lists any party with exp (base or job), levels, drops, trips, deaths, wipes, zeny or an alert; test with a job-exp-only party
- ✅ Review fix 4: awayText no longer says "comes in 0.2.0"; a cut gap says covered of total, the 8 s limit, and how much is dropped
- ✅ Review fix 5: store test — 8 h, 3 parties, minute slices: catchUpSkip ends at the very state of skip; measured skip 434 ms vs catchUpSkip 421 ms, so slices stay a minute
- ✅ Review fix 6: compact grid cells drawn on the client's button art in look A (pressed when open), flat only in look B
- ✅ Review fix 7: fight layout reworked — at most two rows a side (a crowd past 12 squeezes them), two-row scale 0.5, party at most 0.75 under two monster rows, stagger kept in two rows; drawing order by y is right (party bottom row = nearer the viewer); test checks the real sprite boxes (70 × 170 / 64 × 76 at scale 1) for every 1–12 v 1–16 at 320/360/412 × 296: inside, ≤ 20% within a side, sides apart (Large monsters can still overlap more)
- ✅ Review fix 8: MapScreen takes an optional partyId; "Choose map" opens it for that party without watch(), so the Fight feed is kept
- ⚠️ Notes, no change: per-member restock stays on the Character tab; StorageScreen keeps allRows (not queryStorage) — measured 50,000 pieces + 5,000 stacks: allRows 87–179 ms, search 14 ms on this PC; allRows runs again on each storage change (every drop) while the tab is mounted, so on a phone it may want throttling
- ✅ Verify after fixes: tsc clean; vitest apps/mobile 68 files / 435 tests green

## 2026-11-24 — "integration branch, preset picker, stage 4/6 screens" (coordinator dispatch)

- ✅ Branch `integration` from stage-3-first-playable, merge parallel-claude; resolve the 8 shared files keeping both sides; save version 3 with Claude's migration; regenerate SELF_TEST_EXPECTED / SAVE_PROOF_EXPECTED only once the change is confirmed intended; setPartyMap Kafra line (routeForParty + chargeRoute); typecheck + full suite green; Opus review of the merge. Not codex-parallel or opus-skills — 5 conflicts (tuning, skill-rules, pipeline, fresh-novice test, lockfile) merged keeping both; save already version 3 on both sides; pinned checksums: the merged tree reproduces parallel-claude's values (972/2138304853, 36856/3622134962), no regeneration needed; 1 render test fixed (Condensed Red Potion now in the list); full suite 175 files / 1843 tests green; Opus merge review: 1 high + 1 medium in bosses/hunt.ts fixed (members who died in the running fight now count as down, as stage 3's H2 order; route checked before a party in town is sent)
- ✅ Build-plan preset picker on the character creation screen (pick per character at creation), Look B list style, rendered screen test — six presets as a flat list under the hair window; Create is off until one is picked; create.render.test.tsx
- ✅ Stage 4 and stage 6 screens from the plans (roster/parties, storage additions, refine, cards, companions, boss timers, catch-up summary); Look A only for Fight, Look B for the rest; map names as readable name + code; check in the web dev server (screens render, no console errors) — built by two Opus subagents, Sonnet review of each, all findings fixed (Refine "Make 1" twice, evolve confirm, hire label, refine facts deps); web check: create with preset, Fight (1 and 12 members: switcher, compact grid, member row, Look A), Party list / detail, Roster, Map (name + code), Character → Allies, Storage + piece detail, Refine, Cards, More, Bosses + hunt popup, away dialog after 2 h; console: no errors, only 2 require-cycle warnings in game-core; typecheck clean, full suite 189 files / 1900 tests green — ⚠️ the stage 6 note on components.render.test.tsx is fixed (routes passed in); mockup approval skipped; Fight header ‹ › kept beside the switcher
- ✅ Opus for hard, Sonnet for simple and per-task review, no Fable; local commits only; report after step 1 and at the end

## 2026-11-24 — stage 6 Tasks 4/5/6 companions as fighters (Opus subagent)

- ✅ companionCombatant for homunculus and mercenary, ids `${ownerId}:hom` / `${ownerId}:merc` (companions/combatant.ts, ids.ts)
- ✅ Fights: living companion of a living member joins, normal attacks at the focus target; monsters target it as part of its owner's row (random targeting too); leaves when the owner dies, back when the owner stands up; HP/SP written back to its record
- ✅ Dead mercenary → onMercenaryDied (loyalty −1), replaced at the next fight start with autoRenew; dead homunculus alive=false, back at the next town service
- ✅ Exp: no party share for companions; their damage counts as the owner's (sharing, MVP); homunculus base exp from its own damage entry (mob.cpp:3205-3206) through levelUpHomunculus — ⚠️ builder's call: its entry's share, not "full" exp
- ✅ Taming: tryTame at fight start — ⚠️ only blow by blow (no taming in background rates)
- ✅ Background rates measured with companions; rates cleared when a companion changes; advance slicing-independent (one call = minute slices = 7.2 s slices; background too)
- ✅ Tests (companions/combatant.test.ts, 17) + old onMercenaryDied test updated to the fight-start rehire
- ✅ Speed bench 8 h, 12 Knights each with a mercenary: 1.2–1.5× alone (best of 3), fights have 24 fighters instead of 12; test allows +200 ms load slack like the upkeep bench
- ❌ Companion skills and learnHomunculusSkill — out of scope (need the stage 5 skill pipeline, off-limits)
- ✅ Verify: typecheck clean; full suite 1626/1628, the 2 failures are speed benches under load (upkeep bench, sim bench-catchup) and pass alone; self-test checksum and save-proof unchanged
- ✅ Review (Sonnet): 1 fixed (an upkeep time inside a call cut earlier by a boss respawn skipped the upkeep step: result depended on slicing); kept for owner/merge: rest ambush fights skip the fight-start rehire and taming, a mercenary rehired by upkeep mid-fight joins only at the next fight, ally rules (heal/buff) can pick companions

## 2026-11-24 — stage 6 Task 3 boss hunts, rules half (Opus subagent)

- ⚠️ Party.bossOrder with save migration + shape check — no version bump: added to the 2→3 step as every stage 4/6 field before it (version 3 not released yet); optional field, left out = no hunt
- ✅ huntBoss / cancelBossHunt commands with refusals (bosses/hunt.ts) — also `rule: bossHunted` (one party per boss), `rule: notHunting`; setPartyMap away drops the hunt
- ⚠️ Fight rules: boss at fight start, farm until respawn, full HP each attempt, onBossDefeated on kill, respawn fed back, back to thenMap (auto: stays), wipes as any wipe — boss slaves (monster skills) and the 29-file immunity audit left out (stage 5 owners)
- ✅ Unwatched parties stay correct (advance watch=[] / catchUp), slicing-independent — rates while waiting, blow by blow while the boss is due
- ✅ predictAlerts: bossUp for watched timers; schedule.ts sentence
- ✅ Tests: 30 min early arrival, dead members no MVP, catchUp 80 h auto ≤ 40 kills, too strong → held once, slicing, save round trip
- ✅ Review (Sonnet): 1 high fixed (a kill between whole ms stored a fractional timer the save check rejects); kept as builder's calls: a won hunt leaves without resting, advanceByRates (bench path) ignores respawns

## 2026-11-24 — "finish the parallel Claude batch 2 (Opus), then stage 4/6 rules leftovers" (coordinator dispatch)

- ✅ Inspect the uncommitted batch 2 work; finish, verify (typecheck + full tests), review, commit in logical pieces — ⚠️ the uncommitted work was stage 4 Tasks 7 and 11 (presets were already committed); review: 2 high fixed (wipe deaths counted twice, level ups credited to the wrong party), Infinity guard, restock text; full suite needs RO_REFERENCE_DIR (no reference/ in this worktree) and the two speed benches fail only under full-suite load
- ✅ Finish the rest of batch 2: card importer half, remove the changeJob stand-in, boss hunts, companions as fighters, desktop first run — card importer, changeJob removal, desktop first run were already done (1f781ef, bbba2ed, ccc42e0); boss hunts e1d3c54 and companions as fighters b82acd0 built (rules halves; slaves, boss audit, companion skills wait for stage 5)
- ✅ Owner decisions approved: refine failure destroys the item; build plan waits until it can afford the next cost; every new character picks a build-plan preset at creation (picker UI after the merge) — already the built defaults; recorded in the plan file; `createCharacter.buildPlan` stays optional in the command, the picker makes it required
- ✅ Do not touch stage 5 job skills or tools/data-import/src/skills.ts
- ✅ Local commits only; report built, commits, tests, review findings, conflict list — conflict list in the plan file (2026-11-24 section)

## 2026-11-23 — background rates review fixes (Opus subagent; part of stage 4 Task 6)

- ✅ 1 HIGH background parties almost never wipe: sample takes items, restocks, runs through wipes; wipes drawn per chunk through the real wipe code — ⚠️ builder's calls: samples start from a full bag and run on to 3 run-outs, each run-out fight replayed 8 times; wipes at a run-out drawn at each real run-out; the 2-hour drift test's wipe-heavy L30 pay_dun00 scenario gets 15% (11.2% reached), the others keep 10%
- ⚠️ 2 HIGH apps/mobile watch list: unwatched non-fighting parties untouched, backgroundProgress opt-in — "reports nothing" test adjusted (summary kinds only); 2 app tests still fail by design: skip (watch []) vs step (watch [p1]) and the use-game feed count (B's levelUp/drop summary events); need an app/test decision
- ✅ 3 MEDIUM looking away mid-fight is a free escape: finish the live fight blow by blow, rest debt, no free raise
- ✅ 4 MEDIUM speed: bench-catchup CLI median 597 ms; test asserts median of 3 ≤ budget (≈ 900 ms in the full parallel suite)
- ✅ 5 MEDIUM stale-rate window depends on call length: anchorMs, tripling window, slicing-independent, ≤ 10 measures in 30 days (1, 8, 1, 1, 7)
- ✅ 6 LOW shape check accepts damaged saves that hang
- ✅ 7 LOW measure and drop roll share a seed
- ✅ 8 LOW progress tally counts exp paid, not gained
- ✅ 9 LOW tests: background party leaves watched party's rolls alone; drift wipe/hold comparison

## 2026-11-23 — party fight rules review fixes (Opus subagent; part of stage 4 Task 2 above)

- ✅ Owner decision: build plan presets chosen at character creation (rules side; the creation-screen picker waits for the merge)
- ✅ 1 MEDIUM monster turns only to a blow that connects (not a miss)
- ✅ 2 MEDIUM exp and loot paid at each kill, not at fight end — old mid-fight saves: kills without a paid mark are paid at the end of a won fight, as before
- ✅ 3 LOW randomTarget only among members in the monster's reach
- ✅ 4 LOW attackers count only monsters that arrived
- ✅ 5 LOW between-fight buffs take time; no recast while still on — ⚠️ builder's call: the fight is created at the search's end with its start pushed to when the slowest caster is done
- ✅ 6 LOW validate the new encounter fields on load
- ✅ 7 LOW tests that cannot fail
- ✅ 8 LOW sim party report: rests and carried items

## 2026-11-23 — "Keep going on the same branch … build the leftovers" (parallel Claude, second dispatch)

Same rules; Opus for hard tasks (Fable is blocked by the model hook), Sonnet for the rest. The setPartyMap Kafra line stays for the merge.

- ✅ Card importer half (stage 6 Task 2: more item-script statements) — ⚠️ autobonus and refine/job conditions were already translated; only 3 cards and 0 MVP drops were left, 7 items gained (3506 of 3602)
- ✅ Remove the changeJob stand-in (stage 5 Task 14) — ⚠️ the Character Status screen's job buttons now get a refusal until the screen is rewired to startJobChange (screen not touched)
- ✅ Desktop first run (stage 7 Task 2: bundle preload, build main, run the window) — smoke green on dev/hello and on the real web export (first screen renders); root scripts desktop:dev / desktop:build to add at merge
- ✅ Stage 4 Task 2 party fight rules (needed by hunts and companions) — ⚠️ apps/mobile rule editor no longer typechecks (new rule kinds and the `ally` target; not mine to edit); the reference gives 24 base, not the plan's 25, for the three-member Zombie case
- ✅ Stage 4 Task 3 extra monsters joining — ⚠️ builder's call: aggressive monsters also wander into rests (needed for the plan's "sitting when a joiner arrives" test); targetWeak test uses level 99, not 90 (Luciola Vespa is level 104)
- ✅ Stage 4 Task 4 party wipe and the 3-wipes hold — ⚠️ SELF_TEST_EXPECTED not updated (prints length 984, checksum 4106929541); a fresh Novice on prt_fild08 is now held after ~10 minutes
- ✅ Stage 4 Task 6 background parties by measured rates — ⚠️ phone speed ratio not measured (assumed 5); the app's Debug speed-check screen not built
- ⚠️ Stage 4 Task 7 offline catch-up (rules half) — built: game-core `catchUp` (= `advance(…, [])` + summary from events), resumable `startCatchUp`/`stepCatchUp` instead of the plan's per-party fold, summary rows in `screens/away/summary-text.ts`; 30 days 860 ms alone. Waits: AwaySummary dialog and the game-loop swap (mockup approval + merge), emulator check
- ⚠️ Stage 4 Task 11 predictAlerts (rules half) — built: game-core `predictAlerts` (1 day of bench state ~440 ms), `notifyHorizonMs`/`notifyRefreshMs` tunables, pure `notify/schedule.ts` planner. Waits: expo-notifications native/web scheduling, refresh in the loop, device check
- Boss hunts (stage 6 Task 3, second half)
- Companions as fighters (stage 6 Tasks 4, 5, 6, fighting half)
- Stage 5 rules-side tasks, as far as they can go without screens (status engine, pipeline, no-map rules, generic handlers, job lines, monster skills)

## 2026-11-23 — companions review fixes (Opus subagent; part of the parallel Claude list below)

- ✅ 1 HIGH pet bonuses never reach a fighter (fighter cache misses the pet)
- ✅ 2 MEDIUM upkeep speed: split advance only where upkeep meets the game
- ✅ 3 MEDIUM bulk starving keeps the loyal bonus on a live fighter
- ✅ 4 MEDIUM Embryo sold nowhere (supply shop entry, buy-then-create test)
- ✅ 5 LOW 100,000-step cap: stop cleanly, upkeepCapped event
- ✅ 6 LOW restore exact toEqual in migrate tests
- ✅ 7 LOW deleteCharacter companion clean-up
- ✅ 8 comment in takeDeathPenalty on the pet's owner-death loss

## 2026-11-23 — "build RO Idle plan parts that do not depend on Codex's current work" (parallel Claude, branch voanhduy1710/parallel-claude)

Plan and results: docs/superpowers/plans/2026-11-23-parallel-claude-work.md. Rules halves only; no screens, no phone.

- ✅ List the independent tasks of stages 4–7, write the plan file, commit
- ✅ Stage 4 Task 1 roster and party admin (Sonnet)
- ✅ Stage 4 Task 5 build plans (Sonnet) — ⚠️ builder's call for owner review: a stat step blocked only by its cost waits and keeps the points instead of spending on a later step (`tuning.buildPlanWaitsForCost`)
- ⚠️ Stage 4 Task 10 Kafra connections (Sonnet) — done except the setPartyMap wiring: engine/command-party.ts must call routeForParty and chargeRoute (not edited, another developer owns it)
- ⚠️ Stage 4 Task 8 storage query and auto-sell rules (Sonnet) — rules built; storage screen and phone save-size check not done
- ✅ Stage 5 Task 5 skip list as data (Sonnet) — ⚠️ owner has not approved the 54 skills; plan's list used
- ✅ Stage 5 Task 14 job change table, wait timer, Rebirth (Opus) — ⚠️ owner has not edited the table; plan's draft used; stand-in changeJob kept until the screen is rewired
- ✅ Stage 5 Task 15 arrow unlock and supply shop (Sonnet) — ⚠️ supply shop items and the chosen prices are builder's calls for owner review
- ✅ Stage 6 Task 1 refine (Opus; the model hook refuses Fable for subagents) — ⚠️ failure destroys the piece (plan default, owner to confirm; `tuning.refineFailure`)
- ⚠️ Stage 6 Task 2 card slotting (Opus) — rules built; the importer part (more item-script statements) and the screen are not done
- ⚠️ Stage 6 Task 3 boss timers and MVP reward choice (Opus) — timers, respawn and MVP reward rule built; hunts, boss alerts, the 29-file boss audit and the screen wait for stages 4–5
- ✅ Stage 6 Task 7 item groups / boxes (Sonnet)
- ⚠️ Stage 6 Tasks 4b, 5, 6 companions, upkeep half (Opus) — ⚠️ pets do not fight (plan default, owner to confirm); built: companion types, slicing-independent `upkeep` hooked into `advance`, pets (taming commands, `tryTame`, feeding, bonuses, owner-death penalty wired), mercenary contracts with auto-renew, homunculus create/evolve/level-up/hunger, save migration and shape checks; not built: companion combatants and skills, the taming call at fight start, mercenary death and homunculus exp wiring, Pet/Homunculus/Mercenary windows, food on the restock list
- ⚠️ Stage 7 Task 2 desktop shell, Node half (Sonnet) — tested modules built; main/preload written but not run (needs web export)
- ⚠️ Stage 7 Task 5 sync decision table and save summary (Sonnet) — pure decision and summary built; upload/download, dialogs and auto-upload wait for the Supabase project (Task 4)

## 2026-11-24 — "Codex stage 5 review fixes" (coordinator dispatch; branch codex-fixes from codex-parallel 5a97945)

- ✅ H1 negative skill range -> abs (pipeline.ts:120; skill.cpp:330-334) — Asura 2 cells, Double Strafe 9; evidence doc corrected
- ✅ H2 Shield Chain max(100, rnd(100, 7*weight/100 + (lv+refine)^2)) bonus; fix the test expecting 700 — Buckler +7 lv5: 1200..1630; with M6 +20 hit after the cap (same commit, same code path)
- ✅ H3 after-cast delay: players max(time,0), monsters fixed 100 — also negative delay + amotion (:10397)
- ✅ H4 Lord of Vermilion 4 waves (generic.ts:64) — first pulse on the 100 ms unit-timer pass (100/1350/2600/3850); Thunderstorm, Heaven's Drive still 1 pulse, Storm Gust (own placement) still 10; Meteor kept after the interval (lands at unit end)
- ✅ H5 Auto Spell rolls on every attack (sage.ts:40; battle.cpp:7489)
- ✅ H6 Dispell on bosses per reference (sage.ts:73)
- ✅ H7 Mistress / Into the Abyss gemstone rule (pipeline.ts:178,301)
- ✅ The 9 mediums (skip any already fixed on stage5-merged: Fog Wall / Spell Breaker / Random element items) — none overlapped stage5-merged; M1-M5, M7, M8, M9 one commit each, M6 with H2
- ✅ Cheap lows — stealth, Fire Pillar arm, Charge Attack tuning key, Gospel recast, Reflect Shield cap, monster Shield Boomerang/Chain/Spiral Pierce, Fire Wall, Meteor timing, cast truncation/Memorize/delay flags, Siegfried, ensemble partner; Ganbantein oldest-zone kept as documented plan choice
- ✅ Test gap: one uneven-slice replay test per second-job file (skills/second/replay.test.ts)
- ⚠️ Speed checks (statuses/benchmark, physical 100,000 attacks < 1 s) left as is — plan budget; flakes only under parallel load
- ✅ One commit per finding with a reference-valued test; Sonnet review; full suite green; report the commit list

## 2026-11-21 — "Start implementing according to the plan" (stage 2 onward; relayed by Minh Nguyệt, the Lead Dev bot)

Models: Fable for hard tasks, Sonnet for the rest. Branch per stage, local commits, no push. Report to the Lead Dev
bot at the end of each stage.

Stage 2 — rules core (branch stage-2-rules-core, plan docs/superpowers/plans/2026-11-20-stage-2-rules-core.md)

- ✅ Task 1 status database import + GameData (Sonnet)
- ✅ Task 2 characters, levels, points (Sonnet)
- ✅ Task 3 equipment and effects (Fable)
- ✅ Task 4 derived stats (Fable)
- ✅ Task 5 physical damage (Fable)
- ✅ Task 6 magic damage (Fable)
- ✅ Task 7 monsters as combatants (Sonnet)
- ✅ Task 8 rewards: exp, drops, death penalty (Sonnet)
- ✅ Task 9 fight engine (Fable)
- ✅ Task 10 engine entry points (Fable)
- ✅ Task 11 save (Fable)
- ✅ Task 12 simulator + speed benchmark (Sonnet)
- ✅ Stage 2 integration, review, report to Lead Dev bot (main agent) — 664 tests pass, typecheck clean, simulator run by hand
- ⚠️ Carried into stage 3: arrows cannot be worn through commands (ammunition is a stack, equip takes pieces); full heal after each fight is a stand-in; exp goes to the first fighter only; target choice is first-living; search time between fights may be short (tunable); save not yet run on phone or exe

Stage 3 — first playable APK (branch stage-3-first-playable, plan docs/superpowers/plans/2026-11-20-stage-3-first-playable.md)

- ✅ Review H1: new characters get editable potion/rest defaults (HP rest <90%, SP rest <20%, carried Red Potion <30% HP); thresholds in tuning.ts, builder defaults for owner review. Seed-7 untouched Novice rests and levels over an hour on prt_fild08; Node proof pins updated for intentional rule changes. This does not guarantee no deaths against stronger monsters with all 48 initial stat points unspent.
- ✅ Review H2: map changes and return-to-town commands write live encounter HP/SP/statuses back before discarding the encounter; no free heal. Frozen-input regressions cover both destinations; 22 focused tests pass.

Lead Dev bot's instructions for stage 3 (2026-11-21): build first what needs nothing from the owner; make screen
mockups and send them to the Lead Dev bot; if the owner has not answered when the rules are done, build screens from
the plan's defaults and mark them ⚠️ "awaiting owner review"; do NOT install the Android SDK (owner handles build
tools, phone, GitHub token and PAT) — when the APK step is reached without them, report and stop that step only.

- ✅ Check the stage 3 plan against what stage 2 produced; fix the plan in place (Fable)
- ⚠️ Task 1 Android tools, app skeleton, signed APK, installer check (Fable) — skeleton and web build done; APK, keystore and phone check wait for the owner's Android tools
- ⚠️ Task 2 data and art into the app; game-data loader split first (Sonnet) — bundled; readable map-name fallback now covers farmable maps/towns and labels include codes. Exact client name-table extraction still pending.
- ⚠️ Task 3 sprite renderer (Fable) — renderer, tests and Debug → Sprites done and checked on web (60 frames/s with 24 sprites); Android emulator look and memory check wait for the Android tools
- ✅ Task 4 UI kit and mockups — built; owner selected Look A for Fight, Look B for list screens/rules/More; HP green. Device visual acceptance remains with the skipped phone checks.
- ⚠️ Task 5 store and game loop; Hermes self-test (Fable) — store, loop, catch-up, away notice, Debug → Loop and Debug → Self-test done and watched on web; the self-test has not run on Hermes (no Android tools), so `docs/dev-setup.md` has no phone figures yet
- ✅ Task 6 rules: skills, rule list, consumables, sit and regen, arrows (Fable) — 36 skills have handlers (Holy Light is a quest skill no character has yet); save is version 2; re-runs in docs/superpowers/plans/2026-11-20-stage-3-rules-results.md
- ✅ Task 7 rules: travel, town, shops, restock (Fable) — 324 farmable maps, 59 with no route from Prontera (list and reasons in docs/superpowers/plans/2026-11-20-stage-3-rules-results.md); save stays version 2; loot is not sold by itself until stage 4
- ⚠️ Task 8a Fight screen + tab shell — owner-selected Look A, green HP, readable map names plus codes (wrapped for narrow screens). Prior web checks at 412/360 covered travel/fight/rest/death; device check is still skipped. Multi-member party behavior is stage 4; picture backgrounds are stage 6; no sound.
- ✅ Task 8b Character — Status, Equipment, Skills, ordered rules, carried items and restock editor; engine-backed models; typecheck and 1,113 tests pass. Device visual check waits for Android tools.
- ✅ Task 8c Storage / Map picker / More — stacks, pieces, buy/sell, map details and routes, rates and debug; Look B lists, readable map names plus codes. Typecheck and 1,113 tests pass; browser/device checks recorded separately.
- ⚠️ Screen defaults: hand-written map-name fallback is used until client map-name extraction; inherited search/filter/sort controls retained; rate steppers replace free text (positive rates only).
- ✅ Task 9 character creation and stand-in job change — existing creation checked, six first jobs selectable from Character Status; job/gear rules covered; hair colour stays 0. Typecheck and 1,113 tests pass.
- ⚠️ Starter equipment default: retained inherited Knife (1201) + Cotton Shirt (2301), matching reference/conf/char_athena.conf start_items_pre; each new character wears its own kit. Awaiting owner review; no free zeny.
- ✅ Task 10 local save — startup load before play, autosave every 60 seconds and on background, backups and write recovery, export/import/undo, migration fixture and large-save proof. Typecheck and 1,114 tests pass; undo during catch-up regression reproduced then fixed.
- ⚠️ Task 10 Hermes round-trip/performance proof waits for Android tools; Debug → Self-test includes save proof. Node pinned save proof: 36,544 characters, checksum 1465684265; no phone figures claimed.
- ⚠️ Task 11 updater, release script and key handling — software built: private GitHub source, startup/foreground/manual checks, timeout, persisted dismissal, APK download with auth-free redirect fallback, byte verification/cleanup and save-before-installer; signing/build/release scripts have dry-run mode and never push. Typecheck and 1,149 tests pass. Actual private download, Android installer and update-over-install checks wait for token, SDK and phone.
- ⚠️ Task 12 release 0.1.0 and phone install — skipped explicitly: no SDK installation, Android build, keystore generation, private release upload/download, phone/Hermes check or 0.1.0 → 0.1.1 upgrade. Nothing pushed or merged; stage 3 is not a verified APK release.
- ✅ First-playable integration fixes — creation opens Fight, rule drafts reset per character, map labels wrap, shop prices refresh after skills change, import undo preserves live progress, update notes scroll, Windows Metro cache I/O is bounded. Typecheck and 1,152 tests / 111 files pass.
- ⚠️ Final web proof: creation/map picker rendered in the initial Orca run, which also reproduced Metro EMFILE; cache concurrency tests pass after the fix. Final minified (~7 min) and unminified (~5 min) exports were stopped without a bundle, so final export/browser smoke remains open; see docs/superpowers/plans/2026-11-23-stage-3-continuation-results.md.
- ⚠️ Workboard reporting: the installed Agent Ops command rejects the required repository .tasks plan path; its skill defines no task-sync.mjs. Plan/evidence is saved in .tasks/ro-idle-stage-3-codex.md; no successful refresh is claimed.
- Stage 4 … 7: lists added when each stage starts

## 2026-11-20 — "Create full solid implementation plan first"

- ✅ Roadmap + shared contract for all stages: docs/superpowers/plans/2026-11-20-roadmap-and-contract.md
- ✅ Stage 2 plan (main agent) — 12 tasks: docs/superpowers/plans/2026-11-20-stage-2-rules-core.md
- ✅ Stage 3 plan (subagent A) — docs/superpowers/plans/2026-11-20-stage-3-first-playable.md, 12 tasks (task 8 in three parts)
- ✅ Stage 4 plan (subagent A) — docs/superpowers/plans/2026-11-20-stage-4-roster-and-parties.md, 12 tasks
- ✅ Stage 7 plan (subagent A) — docs/superpowers/plans/2026-11-20-stage-7-exe-and-online-save.md, 6 tasks
- ✅ Stage 5 plan (subagent B) — docs/superpowers/plans/2026-11-20-stage-5-all-jobs.md; owner to approve the skip list (54 skills) and edit the job change table
- ✅ Stage 6 plan (subagent B) — docs/superpowers/plans/2026-11-20-stage-6-systems.md, 11 tasks; owner to confirm refine failure rule and that pets do not fight
- ✅ Consistency review of all plans against the contract, commit (main agent) — conflicts settled in the contract (A7, A9) and stage 2 plan; no second independent reviewer was run

## 2026-11-20 — "approve all, anything else you decide, implement with Fable and 2 more Fable subagents"

- ✅ Approve all: design doc marked approved; build plan (auto stat/skill points) and 3-wipes rule recorded
- ✅ Plan for stage 1 written: docs/superpowers/plans/2026-11-20-stage-1-foundations.md
- ✅ Task 1 workspace skeleton + seeded random source (main agent) — tests pass, committed on branch stage-1-foundations
- ✅ Task 2 importer core + monsters (subagent A) — 1,004 monsters, 703 with skills
- ✅ Task 3 items, cards, equipment scripts (subagent A) — 6,169 items, 97.1% of item scripts translated
- ✅ Task 4 maps, warps, spawns, shops (subagent A) — 1,265 maps, 3,461 warps, 3,911 spawns, 186 shops
- ✅ Task 5 jobs, stats, exp, skills, tables (subagent A) — 46 jobs, 1,228 skills, exp and element tables, pets, homunculus, mercenaries
- ✅ Task 6 GRF reader (subagent B) — tests pass on the real archives (2 GB offset, Korean names, rdata wins)
- ✅ Task 7 SPR / ACT decoders + sheet packer (subagent B) — all 570 Pre-Renewal monster sprites decode
- ✅ Task 8 extraction commands + viewer (subagent B) — monsters 939/1004 (65 missing are 3D models), item icons 5813/6169, players 70 bodies + 62 heads; run used the reference's lists because mobs.json / items.json did not exist yet
- ✅ Task 9 integration, review, commit (main agent) — clean run: typecheck, 104 tests, import, extract all pass; committed
- ⚠️ Carried to later stages: item groups (box contents) not imported; Kafra / function teleports missing from warps; baby jobs left out; data loaders use Node file access (need a phone-friendly loader in stage 3); hair / clothes dye not applied; 356 item icons and 65 monster sprites missing (monsters are 3D models in the client)

## 2026-11-20 — last five details (design inputs; ✅ = recorded in the design doc)

- ✅ Travel: 2 mins every map
- ✅ Regen: starts 10 seconds after using sit
- ✅ Storage: actually unlimited
- ✅ Autoloot everything into a storage shared between everyone
- ✅ Job quests should exist — checked: reference has them for every job; real item requirements used, tests become wait time
- ✅ Stage order approved
- ✅ RO client at F:\TrinityRO checked: all archives readable, sprites extract fine

## 2026-11-20 — answers to the 22 questions (design inputs; ✅ = recorded for the design doc, nothing built yet)

- ⚠️ Q1–8 (exe UI, order, RO client, language, speed, offline cap, same save, notifications): no answer given — my defaults taken, owner to confirm
- ✅ 9. Job change: quest allowed, but only collect items -> give to NPC -> wait x hours by difficulty -> done
- ✅ 10. Stat / skill reset: free for now
- ✅ 11. 12 slots open, each new slot costs 1 mil zeny (up to 30)
- ✅ 12. Looks: yes (gender, hair, headgear shown)
- ⚠️ 13. Any map any time, with travel time, about 5 minutes per map — open: flat 5 min or 5 min per map on the route
- ✅ 14. Weight limit: keep
- ✅ 15. Pots auto-rebuy: approved
- ⚠️ 16. Autoloot by list of item ids — open: which character's bag gets the item
- ✅ 17. Arrows: craft once to unlock, then unlimited and 0 weight; other consumables must be bought
- ⚠️ 18. SP/HP regen own rule: after 10 seconds, 4% per second, full after 25 more seconds — open: when the 10 seconds start
- ✅ 19. Skill rules with conditions: approved
- ✅ 20. MVP bosses with real respawn timers: approved
- ✅ 21. NPC economy, no player market: approved
- ✅ 22. In from the start: refine, card slotting, pets, homunculus, mercenary. Out: other quests, guild/WoE, PvP, crafting

## 2026-11-20 — game plan inputs (design stage, nothing built yet)

- Combat screen: yes like the vertical sketch, but UI should be better
- Add a Windows exe version (like ITRTG) to the plan
- ✅ RO client files: "isn't it in reference folder?" — checked: no, reference has no sprites at all; answered
- ✅ Party size: what is the problem with up to 12? — answered (proposal: allow 12)
- Target: whole party fights same monster for now; note wizard AoE spells
- Other parties run by calculation in background: approved
- Death: 1% exp loss, auto return to town and walk back: approved
- 10 minutes in app = gearing, stat/skill points, moving parties, storage: approved

- ✅ Build approach: owner chose option B (Orca's way: Expo / React Native phone app + Electron exe)
- Ask more questions so the owner can answer — asked 22, waiting for answers

Earlier decisions (same day): portrait only; Android only + exe; only the owner plays; real RO sprites, numbers and
names; Pre-Renewal up to transcendent jobs; up to 30 characters, many parties on different maps; shared storage is very
important; online save through Supabase later; endless loop left open for later.
