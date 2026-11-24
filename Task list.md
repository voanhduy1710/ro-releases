# Task list

## 2026-11-24 — "merge opus-skills into stage5-merged from codex-parallel" (coordinator)

✅ Branch stage5-merged from codex-parallel 5a97945, merge opus-skills
✅ Resolve hub conflicts keeping both sides' behaviour (pipeline, registry, hooks, step/damage/encounter/events, types, validate, tuning) — 16 files; one Elementalchange status (Sage's), usableOn gets Codex's selectedSkillId/data
✅ Keep Codex's a5fa8ac metadata getter and its optional fields — monster skillAtLevel now reads through skillLevel; game data regenerated
✅ Save stays written v2 with both idempotent helpers chained (migrateStatusFields → normalizeCopiedSkills → normalizeJobChanges → detachWaitingCharacters)
⚠️ Tasks 14/15: kept whole on stage5-merged (extras depend on them, integration's rules are not on this branch); duplicates to drop at the integration merge
✅ SELF_TEST_EXPECTED not recomputed: merged output equals the pin from the monster-skill commit {972, 3860696695}
✅ Typecheck + full suite green (1,933 tests), Opus review done: nothing severe, 4 fixes in f5b3c1f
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
