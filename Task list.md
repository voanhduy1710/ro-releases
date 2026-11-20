# Task list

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
