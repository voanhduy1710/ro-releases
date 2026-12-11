# Three owner-approved rule changes (2026-12-11)

Spec: `docs/superpowers/specs/2026-11-20-ro-idle-game-design.md` (6.3 rest, 6.7 background/offline, 6.9 job change).
Contract: `docs/superpowers/plans/2026-11-20-roadmap-and-contract.md`. Background for Task 1: bug B1 in the
GPT review (catch-up stops after 8 s of work and drops the rest).

## Global Constraints

- game-core (`packages/game-core`) stays pure and deterministic: no clock, timers, file access or `Math.random()`.
- Offline rewards = online rewards; no time bank; catch-up re-measures rates after level-ups (owner rules, unchanged).
- Existing saves load unchanged. New state fields are optional (left out = old behaviour where that is safe); no save
  version bump unless unavoidable.
- Record each rule change in the design doc (and `tuning.ts` doc comment / contract where it applies) in the SAME
  commit as the code. Mark owner decisions as `Owner 2026-12-11: ...`.
- UI edits minimal: another branch restyles Fight, Map, Character, Storage, Welcome back, `JobChangeCard.tsx`.
  Change only sentences/hooks named here; no restyling.
- No Claude/AI attribution in commits. Commit messages plain English.
- Verify with `pnpm typecheck` and `pnpm test` (use `pnpm vitest run <paths>` for focused runs; full run may need
  `--maxWorkers=2`).

## Task 1: Offline catch-up never drops time

Files: `apps/mobile/src/store/catch-up.ts`, `apps/mobile/src/store/away.ts`, their tests (`catch-up.test.ts`,
`away.test.ts`, `catch-up-skip.test.ts` if affected), `apps/mobile/src/store/AwayDialog.tsx` only if it reads the
removed constant, design doc 6.7.

- Remove `CATCHUP_REAL_BUDGET_MS` and the `break` on it in `runCatchUp`: the loop runs until all of `gapMs` is
  covered. Keep the existing slicing (`CATCHUP_SLICE_MS` = 60 000 game ms per `skip`) and the yield every
  `CATCHUP_YIELD_EVERY_MS` (50 ms) of real work with `onProgress(coveredMs)` before each pause, so the UI stays
  responsive and the Welcome back notice shows progress (`setAway({ awayMs, coveredMs, done:false })` already exists:
  that is the progress state). Same seeds, same order: the sequence of `skip` calls for the first N minutes must be
  exactly what the old code produced for those N minutes.
- `runCatchUp` returns `{ coveredMs }` which now always equals `max(0, floor(gapMs))`.
- `awayText`: remove the "dropped" sentence and the `CATCHUP_REAL_BUDGET_MS` import. While not done keep
  `Away X. Calculating: Y done…`; when done always `You were away for X. Every party carried on meanwhile.`
  Doc comments must no longer talk about a budget or dropped time.
- Check no other code imports `CATCHUP_REAL_BUDGET_MS` (grep apps and packages); also check
  `apps/mobile/src/store/app-loop.ts`, `game-loop.ts`, `use-game.ts` for code that assumes catch-up ends early or
  that a new frame gap during a running catch-up is handled (it was before; just do not break it).
- Tests: (a) a 20-minute gap with an injected work clock advancing 1 000 ms per slice covers all 20 minutes (the B1
  reproduction: old code covered 8); (b) a long gap (e.g. 30 days) finishes and reports progress monotonically,
  pausing between bursts; (c) the skip sequence for a gap that fit in the old budget is identical to the old one
  (same slice sizes, same order) — assert the slice list explicitly; (d) `awayText` done text never mentions
  dropped time even when given a report with `coveredMs < awayMs` (treat as done text). Replace the old test that
  expected dropping.
- Design doc 6.7: add `Owner 2026-12-11: catch-up never drops time; all owed time is calculated in slices in the
  background, yielding to the screen between them, with progress shown on the Welcome back notice. The old 8-second
  cut-off is gone.`

## Task 2: Job change keeps the party

Files: `packages/game-core/src/state/types.ts` (`JobChange`), `jobs/job-change.ts`, `jobs/job-change-shape.ts`,
`account/party-admin.ts`, `fight/events.ts`, `background/catch-up.ts` (comment + summary if needed),
`tuning.ts` (`jobChangeAwayDuringWait` doc), tests next to them; `apps/mobile/src/screens/away/summary-text.ts`
and the one sentence in `apps/mobile/src/screens/character/JobChangeCard.tsx`; any feed/event text mapper in
`apps/mobile` that switches exhaustively on event kinds; design doc 6.9; contract table row for `jobChange`.

Rules (owner decided, implement exactly):
- When a job change with a wait starts, the character still leaves the fighting line-up as today (the existing
  `putPartyWithout` path, so starting while the party fights still loses that fight as today — unchanged), but
  `Character.jobChange` remembers the party: new optional field `JobChange.partyId?: string` (left out / absent = no
  party to return to; old saves have none). The slot is not reserved (builder's ruling): others may join meanwhile.
- When the wait ends (`finishJobChanges`, after the new job is applied, HP/SP full), the character is put back in that
  party, wherever the party is now (same map as the party; if it moved, the character goes with it):
  - party exists and has fewer than `tuning.maxPartyMembers` members → joins it. Joining a fighting party does NOT
    count as a loss (owner rule 2026-11-30): same semantics as `assignToParty` — a live encounter runs on without the
    newcomer, who fights from the next one; a party fighting by rates must have its rates thrown away / re-measured
    with the newcomer exactly as `applyCommand` does after a join (find how `applyCommand` drops rates —
    `withoutRates` etc. — and do the equivalent inside the engine, so watched and background play agree). Extract a
    shared join helper in `party-admin.ts` used by both `assignToParty` and the rejoin, so they cannot drift.
  - party no longer exists (disbanded / deleted) → character stays in no party; event says so.
  - party is full → character stays in no party; event says so.
  - Event: add `jobChangeRejoined { atMs, characterId, partyId }` and
    `jobChangeNotRejoined { atMs, characterId, partyId, reason: 'gone' | 'full' }` to `GameEvent`, emitted right after
    `jobChanged` in the same `finishJobChanges` call. Handle them wherever event kinds are switched exhaustively.
  - A change dropped as invalid (`jobChangeDropped`) also returns the character to its party by the same rules
    (it would otherwise be stranded); same events.
- Offline catch-up crossing the wait end: `advanceAcrossJobChanges` already steps to the due moment and finishes the
  change there; the rejoin happens at that moment and the rest of the step runs with the character in the party. Must
  be deterministic and slicing-independent (one big advance = many small ones; add a test). Check
  `background/catch-up.ts` summary comment about `jobChangeAwayDuringWait` and update it.
- While waiting, `assignToParty` to a party is still refused (`changingJob`); `assignToParty` with `partyId: null`
  for a waiting character clears `jobChange.partyId` (player chose to keep it out) — allowed, no other change.
  Deleting or disbanding the party needs no special handling (the rejoin sees it gone).
- Save validation (`job-change-shape.ts`): `jobChange.partyId` optional, a string when present.
- `tuning.jobChangeAwayDuringWait` stays `true`; update its doc comment to say the character returns to its party when
  the wait ends (owner 2026-12-11).
- UI text only: `JobChangeCard.tsx` sentence becomes
  `The wait is X. ${name} leaves the fight until it is done and then rejoins ${partyName} if there is room.` (or
  `...and cannot fight.` when the character is in no party). `summary-text.ts` `awayJobChangeLines`: keep the
  `· not in a party yet` suffix when the character is in no party after the change; doc comment updated.
- Tests (game-core): rejoin when party unchanged; party moved to another map (character ends on party's map / location);
  party disbanded; party full; party fighting by live encounter (no loss: nobody dies, no penalty, newcomer not in
  the encounter); party fighting by rates (no loss, rates re-measured, result equals an `assignToParty` join at the
  same moment); catch-up across the wait end equals sliced advance; old save without `partyId` → stays out as before;
  assign-to-null during wait clears the return.
- Design doc 6.9: replace the `Owner 2026-12-01: ... leaves its party` line with
  `Owner 2026-12-11: the character keeps its party: it leaves the fight while it waits and is put back in the same
  party (wherever that party is) when the wait ends; if the party is gone or full it stays out. Rejoining a fighting
  party is not a loss (owner rule 2026-11-30).` Contract row for `jobChange`: mention optional `partyId`.

## Task 3: Starting rules for new characters

Files: `packages/game-core/src/tuning.ts`, `packages/game-core/src/character/create.ts`, its tests, design doc 6.3.

- `tuning.startingRestHpPercent`: 90 → 50 (raised to 70 later the same day, see Follow-up). Doc comment: `Owner 2026-12-11: new characters rest (sit) below 50% HP.`
- New `tuning.startingFirstAidHpPercent: 60` with doc `Owner 2026-12-11: new characters that have First Aid
  (NV_FIRSTAID, skill id 142, reference db/pre-re/skill_db.yml Id 142) use it below 60% HP.`
- `createCharacter` skill rules, in this order (first matching rule wins in `chooseTurn`):
  r1 potion below `startingPotion.hpPercent` (30) → item 501; r2 First Aid below 60% → `{ kind: 'skill', skillId:
  SKILL.NV_FIRSTAID, level: 1 }` (only when the new character has the skill — new characters get NV_FIRSTAID 1 —
  so write it conditionally on `skills[SKILL.NV_FIRSTAID]`); r3 sit below 50% HP; r4 sit below SP 20%. Verify the
  rule action shape and skill-rule validation accept this rule (`setSkillRules` would accept it); verify that
  First Aid is a working skill in a fight (find its handler) — if it is not implemented, stop and report.
- Existing saves keep their own rules: nothing migrates. Test: a loaded old character's rules are untouched.
- Tests: new character has exactly these 4 rules; with HP 55% in a fight it casts First Aid (chooseTurn); with HP 45%
  between fights it sits; with HP 55% between fights it does not sit. Update tests that pinned the old 3 rules /
  90%. Determinism pins (seeded fight checksums) may change if they use new characters: if a pin changes, report the
  old and new value and the reason, do not silently update without saying so.
- Design doc 6.3: add `Owner 2026-12-11: new characters start with: Red Potion below 30% HP, First Aid below 60% HP,
  sit below 50% HP, sit below 20% SP (was sit below 90% HP). Existing characters keep their rules.`

## Follow-up (2026-12-11, PR #2): homunculus drift fix and sit below 70%

Asked by the coordinator: (a) fix the Knight + Lif drift instead of skipping its tests; (b) owner decision: new
characters sit below 70% HP (not 50%). Contract change: `startingRestHpPercent` is 70 (r3 of the starting rules sits
below 70% HP); everything else in the contract above stands.

Homunculus deaths by rates (`background/measure.ts`):
- The sample is a few minutes long, so a Lif's death was usually unseen and its chance of dying was read from its HP
  at the sample's last moment (`homunculusWear`); just after a heal that is nearly nothing. Fix: a homunculus out from
  the start and still alive when the sample ends is followed on in the same scratch run until it dies, or for at most
  `tuning.measureHomunculusLifeMs` (30 min) more time out on the map. Only its death evidence comes from that
  stretch; every other rate is the sample's. `shape.ts` allows `homunculusSample.outMs` up to
  `sampleMs + measureHomunculusLifeMs`.
- A followed homunculus still alive at the end gets no wear: its time out is long now and the wear made a sturdy one
  die by rates far too often (Amistr on pay_dun00, 100 seeds, 1 h: blow by blow 2 down, by rates 34 down and 22% less
  exp; without the wear 2 / 1 down and -6.5%). A homunculus that was not followed keeps the wear as before.
- Review of the follow (Sonnet, 2026-12-11), fixed: the wear of a homunculus that is not followed is read at the
  sample's end, before the follow changes the scratch state; the follow goes on while a followed homunculus is alive
  even when its owner is down or the party wiped (that does not kill it; only time out with its owner standing
  counts); it has a step bound; a sample that ran its whole `measureMaxSimMs` adds no wear. Numbers unchanged (Lif
  8.6%, first death 3.7 / 4.8 min, Amistr 2 / 1 down, -6.5%).
- Cost check (2026-12-11): following a sturdy homunculus the whole 30 minutes at every measurement made an 8-hour
  catch-up of one Knight + Amistr on pay_dun00 take 2,806 ms against 115 ms on main (one measurement 701 ms against
  34 ms). Now a homunculus is followed only while the party's pooled evidence for it holds less than
  `measureHomunculusLifeMs` of time out (normally once); later samples add their plain time out and deaths, no wear.
  8 hours, one party: Amistr pay_dun00 687 ms (7 measurements; main 4, its Amistr died wrongly and levelled less),
  Amistr prt_fild08 184 ms (main 150), Lif pay_dun00 64 ms (main 81), Lif prt_fild08 233 ms (main 178), no homunculus
  79 ms (main 66). A 10-minute follow was tried: cheaper (249 ms), but about one Lif in ten outlived it with no death
  in its evidence and never died by rates (pay_dun00 drift 42%), so 30 minutes stays.
- The remaining pay_dun00 "drift" was test noise, not the sim. Measured over 300 seeds (1 h, Lif, rest below 70%):
  life 3.81 min blow by blow, 3.76 by rates; exp 892 / 799 (-10%). The standard error of a 30-seed mean drift is
  34% (blocks of 100 seeds gave +26%, -24%, -26%); the 25% check at 30 seeds passed or failed by the luck of the
  seeds. The by-rates death draw itself is calibrated (5,000 lives at a fixed rate: mean 1.02 expected lives).
  So the pay_dun00 drift check now runs 300 seeds over 1 hour (no life is longer than 40 minutes): drift 8.6%; the
  first-death check runs 100 seeds over 1 hour: 3.7 / 4.8 min (limit 50%). Limits unchanged.
- Other homunculus kinds, 100 seeds, 1 h, after the fix: Lif / Amistr / Filir / Vanilmirth on prt_fild08 (never
  killed) -7.1 / -4.8 / -4.4 / -6.7%; on pay_dun00 Lif +31% (standard error 27%), Amistr -6.5% (SE 0.8%), Filir
  +4.7% (SE 24%), Vanilmirth +66% (SE 68%, it lives 0.4 min). Known, not changed here: by rates a homunculus earns
  about 5% less than blow by blow. For the Amistr it is the rates lagging behind its fast level ups (its exp per
  10 minutes grows 2,984 → 4,458 in the hour blow by blow; rates are measured again every 10, 20, 40 minutes, the
  owner's 2026-11-30 rule), the same lag the members have (their drift limit is 10%).

Mercenaries (checked, NOT fixed here, reported to the coordinator): by rates a mercenary never dies. Knight level 60
with a grade 1 mercenary on pay_dun00, 20 seeds, 1 h: blow by blow it dies 12 to 24 times an hour; with autoRenew the
re-hire fees are 86,800 (Swordman) / 168,350 (Archer) zeny an hour blow by blow against 14,000 by rates, loyalty ends
at 0 against +2; without autoRenew the Knight fights alone blow by blow and earns 26 to 30% more exp by rates. Grade 5
mercenaries on the same maps never die and match (zeny, loyalty, Knight exp within 3%).

Fresh Novice first hour (rest below 70%, First Aid below 60%), `engine/advance.test.ts` (seed 4, Knife, prt_fild08):
3 wipes in the first six minutes, held, level 2 after the hour (main, rest below 90% and no First Aid: level above 5).
The rest threshold does not change it (50, 70, 80, 90% give the same hour). In this seed the First Aid rule does:
below 60% HP the level 1 Novice (40 HP) casts First Aid (5 HP) turn after turn instead of hitting and loses its
first fights; without that rule seed 4 is level 8. Over 8 seeds it is the other way round: about 3 wipes and held in
every seed with any of these rules, mean level 4.6 with First Aid against 3.8 without. A fresh Novice on prt_fild08
wipes about three times in its first hour whatever the rules; the pinned seed is an unlucky one for First Aid.
`engine/fresh-novice.test.ts` (allocated stats): 0 deaths in the hour at 70% (2 at 50%).
Training Grounds start (the real new-player start, `jobs/start-of-game.test.ts`, 30 min, 10 seeds): base 4.9 / job
3.5 on average at 70% (50%: 4.4 / 3.3; 90%: 4.3 / 3.2; without First Aid 5.5 / 4.2), about 2 deaths each. Seed 1 alone
ends at base 2, job 1 at 70%, so that test now runs 5 seeds (every seed gains a base level, job level above 2 on
average).

Pins (70% rule only; checked by setting 50 back: the old pins pass): self-test 968/3270425389 → 964/3242226069,
save proof 36988/3140519365 → 36988/1650120439.
