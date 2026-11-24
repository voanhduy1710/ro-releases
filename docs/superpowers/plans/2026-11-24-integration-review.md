# Integration branch review — 2026-11-24

Whole-branch review of `integration` at `bee9df5`, covering everything after `stage-3-first-playable` `c9c0a12`
(34 commits, 392 files, +36,027 / −899). That is the parallel-claude work (stage 4 roster, parties, build plans,
Kafra, storage and auto-sell, catch-up, alerts; stage 5 job change, Rebirth, arrows, supply shop; stage 6 refine,
cards, bosses and hunts, boxes, companions; stage 7 desktop shell and online save), the merge `aa33673`, the
stage 4 and 6 screens, the preset picker and the exe devtools guard.

Reviewer: Opus (lead, formulas, security, merge); Sonnet subagents for plan conformance, contract scan and the
screens check. Read only: no feature code changed, no SQL run, no network.

## Verdict

**Approve with fixes.** The branch builds, typechecks and passes its suite. The rules engine matches rAthena
Pre-Renewal on refine, card slotting, MVP choice, MVP exp/items, respawn timers and the save chain; catch-up is
proven equal to step-by-step play with exact equality tests. One rules bug (H1) costs every party with a support
member 20% of its kill exp and should be fixed before the next release. One exe hole (H2) is a likely bypass of the
new devtools guard. The rest is medium/low.

## Tests run

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | ok |
| `pnpm data:import` (RO_REFERENCE_DIR=C:/rAthena/reference) | ok — 3506 / 3602 item scripts translated, 36 Kafra edges, 99 untranslated item scripts |
| `pnpm typecheck` | clean (after `pnpm data:import` and `apps/mobile assets:copy`; both outputs are git-ignored) |
| `pnpm test` (full suite) | 201 files: 199 passed, 2 failed; 2018 tests passed, 2 failed, 3 skipped |
| The 2 failures run alone | pass: `tools/sim/src/bench-catchup.test.ts` (543–618 ms vs 1000 ms budget), `companions/upkeep.test.ts` 8 h bench. Both are wall-clock benches that failed only while four review agents loaded the PC. |
| Web dev server (`pnpm --filter @ro-idle/mobile web`), headless Chrome 412×860 | Create (with preset) → Fight (Look A) → Party list / Roster / Map (name + code) → Go here prt_fild08 → Fight travelling → Character → Allies → Storage → More → MVP bosses → hunt popup → Send party → Refine (Knife [3]) → Cards. All render; **no console errors or warnings**. |

Not run: `desktop:build` / the exe (owner keys missing in this checkout), `tools/online-test/rls.test.ts`
(needs `ONLINE_TEST=1` and a service-role key), phone runs.

## Findings, ranked

### High

**H1. Party exp: members who were only hit are not counted as attackers.**
`packages/game-core/src/party/exp-share.ts:43-46` (and `homunculusExpShares` at `:110-113`) builds the attacker
list and the bonus `count` from `damageBy` only. In rAthena a monster's normal attack logs its target into the
damage log with 0 dealt (`reference/src/map/status.cpp:1669-1672`, "This counts as exp tap"); `mob_dead` counts every
such entry (`mob.cpp:2988-3005`), which feeds the +25%-per-attacker bonus (`mob.cpp:3119-3131`), and the entry
itself gets the 1-exp floor (`mob.cpp:3158-3171`).
Scenario: a Knight deals all damage to a Zombie (50 base), the Priest only heals and is hit once. rAthena: count 2,
62 base, 31 each with even share. Game: count 1, 50 base, 25 each — 20% less on every kill for parties with a
support member, and it carries into the measured background rates. The game is also inconsistent with itself:
`bosses/mvp-reward.ts:83-87` `attackerCount` does count tanked-only entries for MVP exp.
Fix: attackers = union of `damageBy` and `encounter.tankedBy` keys for that monster (pass `tankedBy` into `Kill`);
tanked-only entries add to `count` and get the minimum 1 exp; add a test with the scenario above.

**H2. Devtools guard misses `/`-prefixed switches (likely bypass, not run against a built exe).**
`apps/desktop/src/devtools-guard.ts:32` matches `^--?name`. On Windows Chromium also takes `/` as a switch prefix
(`base/command_line.cc` `kSwitchPrefixes = {"--", "-", "/"}`), so `"RO Idle.exe" /remote-debugging-port=9222` would
pass `devtoolsDecision` and open CDP on the packaged exe — the exact thing ca3f301 set out to close.
Fix: match `^(?:--?|\/)([A-Za-z0-9-]+)(=.*)?$`; add unit tests and a `/` case to `scripts/check-packaged-devtools.mjs`,
then run that check on the real exe. Also add `return`/`process.exit(3)` semantics after `app.exit(3)`
(`main.ts:53`) so no further top-level code runs on a refused start.

### Medium

**M1. Update token can read the whole private repo.** `apps/desktop/scripts/build.mjs:194` writes it into
`dist/main.js` inside an unencrypted `app.asar` (`npx asar extract` recovers it); the APK carries the same token.
`docs/owner-setup-checklist.md:40,50` asks for "Contents: Read-only" on the source repo, which clones all code,
history and plans. Fix: publish releases from a separate releases-only repo and scope the token to it; say in the
docs that the token is extractable. (The devtools guard comment at `devtools-guard.ts:3` overstates its protection.)

**M2. Updates are not signature-checked.** No code signing and no `publisherName` in
`apps/desktop/electron-builder.config.cjs`; the only check is the sha512 in `latest.yml` from the same release, and
install is silent (`quitAndInstall(true, true)`). A repo-write compromise ships code to every client. Sign builds
(owner checklist already lists it) or record it as an accepted risk.

**M3. Upload lost on quit / 5xx turns into a false conflict.** The shell's flush limit is 3 s
(`apps/desktop/src/main.ts:36`) but the page's online step may take 5 s; the "unanswered" fingerprint is saved only
on an `offline` error (`apps/mobile/src/online/online-save.ts:176`), not when the process is killed mid-request or on
a 5xx after commit. Next start offers the device its own save as "newer" and pauses auto-upload. No save is lost,
but it trains the player to press Replace, which weakens the real two-device guard. Fix: store
`unanswered = fingerprint(text)` before sending and clear it on success; treat 5xx/abort as "maybe committed";
make the page's upload limit fit inside the shell's.

**M4. MVP exp bonus duplicates tuning.** `packages/game-core/src/bosses/mvp-reward.ts:75-76` hard-codes 25 / 12 while
`party/exp-share.ts` uses `tuning.expBonusAttackerPercent` / `expBonusMaxAttackers` (`tuning.ts:276-277`). Same
values today; changing tuning will silently split them. Contract A2.7. Fix: read tuning.

**M5. Game web files are outside the asar integrity check.** `electron-builder.config.cjs:212` ships `dist` as
`extraResources`, so `EnableEmbeddedAsarIntegrityValidation` does not cover the JS served as trusted `app://game`
(with the save/update bridge). Same-user attacker only; pack `dist` into the asar or hash-check it at start.

**M6. Notifications show the map name without its code.** `apps/mobile/src/notify/notify.web.ts:13` passes
`readableMapName(map) ?? map`; owner rule is name + code everywhere. Use `mapDisplayName`.

**M7. Character creation is Look A.** `apps/mobile/src/screens/create/CreateCharacter.tsx:85` uses
`LookScope surface="fight"` (since stage 3, 81fcc5d); the new preset list inside it is forced to Look B, so the
screen is mixed (seen in the web check). Owner rule is Look A only on Fight: switch to `surface="lists"` or get the
owner to confirm creation as an exception. The tab bar (`ShellTabBar.tsx:28`, Look A on every tab) is documented as
intended — confirm with the owner.

**M8. No rendered tests for the online conflict dialogs and the desktop update UI.** `ConflictDialog` /
`OnlineOfferDialog` (`apps/mobile/src/screens/more/ConflictDialog.tsx`) hold the "Load online / Keep this device's"
and "Replace" choices; `UpdatePopup.tsx`, `UpdatesSection.tsx` have none either.

### Low

- **L1.** Dead homunculus still earns its share: `exp-share.ts:58-63` checks only the owner; rAthena skips the entry
  when `!hom_is_active` (`mob.cpp:3013-3018`).
- **L2.** `tankedBy` also records skill damage (`fight/damage.ts:78-85` via `skills/pipeline.ts:291`); rAthena logs
  only normal attacks (`status.cpp:1671`, `skill_id == 0`). Harmless until monster skills land, then it skews MVP.
- **L3.** Even share re-enables itself when the level gap closes (`exp-share.ts:141-152`); rAthena turns it off
  until the leader turns it on (`int_party.cpp:341`). Fine for idle play — record it as a builder's call.
- **L4.** Other Chromium switches still honoured by the packaged exe: `--ignore-certificate-errors`,
  `--proxy-server`, `--disable-web-security`, `--no-sandbox`. Add to the refuse list.
- **L5.** No CSP on `app://game` (`apps/desktop/src/app-protocol.ts:233-240`); `will-redirect` /
  `will-frame-navigate` not handled; `setWindowOpenHandler` opens any http(s) URL externally.
- **L6.** `succeeded` ignores the result of `setOnlineLink` (`online-save.ts:200`): a failed local write after a good
  upload gives the M3 false conflict on restart.
- **L7.** One `before-online-load` backup only; a second Load online replaces it. `p_save_version` has no upper bound
  in the SQL (a client can lock only its own row). Refresh token in plain `localStorage` on the exe.
- **L8.** Root `.gitignore` has no `.env` / `.env.*` (only `supabase/.gitignore` does); Expo reads `apps/mobile/.env`.
- **L9.** Hard-coded reference numbers outside `tuning.ts`: `companions/mercenary.ts:29-52`,
  `companions/homunculus.ts:23-49`, `companions/pets.ts:28-42`, `bosses/timers.ts:98`; `engine/command-debug.ts:16-18`
  duplicates `MAX_REFINE` and `maxItemAmount`. Reference constants with `ref:` comments, so low.
- **L10.** User text leaks ids or codes: fallback labels `Item ${id}`, `card ${id}`, `monster ${mobId}`,
  `Skill ${id}` (`summary-text.ts:51`, `storage-rows.ts:125`, `refine-view.ts`, `card-view.ts`, `bosses-view.ts:40`,
  `plan-steps.ts:40`, …); engine refusals quote map codes alone (`bosses/hunt.ts:240,265`,
  `engine/command-party.ts:46-49`) and item/monster ids (`companions/pets.ts:290-308`); `MapDetailPopup.tsx:50` shows
  the code alone.
- **L11.** Boss hunt popup lets a level 1 Novice be sent to Atroce (Lv 82) with no warning (seen in the web check);
  the rules hold the party after the wipe, but a level hint in the popup would save a trip.
- **L12.** Catch-up equality tests use `toEqual` (ignores `undefined` vs missing); saves go through JSON so harmless;
  `toStrictEqual` would be exact.
- **L13.** Unsorted `Object.values/entries` over `state.parties` / `state.characters` in `bosses/hunt.ts:218,279`,
  `background/rates.ts:129`, `companions/combatant.ts:375`, `bosses/timers.ts:144,159`: insertion order is stable for
  `c1`/`p1` ids, but any RNG roll inside such a loop depends on it. Sort keys as `advance.ts:145` does.

## Check 1 — plans built as planned

| Plan | Built | Partial | Missing |
|---|---|---|---|
| Stage 4 | 1 roster, 2 party rules, 3 joiners, 4 wipes, 5 build plans, 8 storage, 10 Kafra | 6 rates (no Speed check screen, phone ratio never measured: `catchupPcBudgetMs` 1000 is assumed), 7 catch-up (no per-party `catchUpParty`, resumable `startCatchUp`/`stepCatchUp` instead; `runCatchUp` loop kept), 9 screens (mockup gate skipped, Debug → Crowd and frame-rate check not done), 11 alerts (no `notify.native.ts`, Expo scheduling not done) | 12 release 0.2.0 (versions still 0.1.0) |
| Stage 5 (5, 14, 15) | 5 skip list, 15 arrows + supply shop | 14 job change (rules only; `JobChangeScreen` not built, mockups only) | — |
| Stage 6 | 1 refine, 2 cards, 4 companion base, 4b pets, 7 boxes | 3 bosses (no `BossResist` / immunity audit, no slaves), 5 homunculus (no `learnHomunculusSkill`; Bioethics / Call Homunculus have no skill handler, so no homunculus can be created in play), 6 mercenaries (no skills) | 8 Trinity / dyes, 9 fight backgrounds, 10 integration release 0.4.0; Ore Discovery |
| Stage 7 | 2 Electron shell | 1 web build (no `loadSkia` / web save twins as named), 3 installer + updater (no `tools/release/release.mjs`, no round trip), 4 Supabase (SQL never run; owner keys), 5 online save (no Debug "State hash") | 6 release 1.0.0 |

Off-plan but owner-approved or harmless: build-plan presets and the creation picker, devtools guard,
`docs/owner-setup-checklist.md`, `quit-flow.ts`, `PartyRestock.tsx`, `MoveConfirm.tsx`, require-cycle split
(`fight/can-attack.ts`, `character/in-new-job.ts`). No TODO / FIXME / "not implemented" stubs added; not-built parts
are named in comments and in `Task list.md`.

Merge `aa33673`: the five conflicts were resolved keeping both sides correctly (`tuning.ts` both caps;
`skill-rules.ts` self items keep stage 3's heal check, ally items stay revive-only; `pipeline.ts` `skillProblem`
takes both `allyId` and `castTarget`, with `castTarget` passed only for non-ally casts). Follow-up `543eaa7` fixed the
two hunt issues the merge review found.

## Check 2 — contract Part A

- Purity / game time: no `Math.random`, `Date.now`, `new Date`, timers, `crypto`, `process`, DOM or platform
  imports in non-test game-core files; `engine/purity.test.ts` enforces it.
- Integer maths: divisions are floored/truncated where rAthena uses integers; the exp share uses doubles exactly
  where rAthena does (`mob.cpp` `per`, `apply_rate2`); `Math.fround` for cast time is deliberate C-float mimicry.
  `Math.ceil`/`Math.round` are only on game-time ms scheduling.
- JSON state: no Map / Set / class / Date / BigInt in `GameState`; Maps and Sets are local scratch or
  `WeakMap<GameData, …>` caches. `engine/party-run.ts:33` has `Set`s in a run structure that is not saved.
- Tuning: stage 4–6 owner/builder numbers are in `tuning.ts`; exceptions are M4 and L9.
- Determinism: see L13.

## Check 3 — hard parts against the reference (Pre-Renewal: `db/pre-re/*.yml`)

| Part | Result |
|---|---|
| Refine | Correct: rates from `db/pre-re/refine.yml`, armor level 1 / weapon 1–4, cap +10, pay then roll, safe = rate ≥ 10000, Phracon 200 / Emveretarcon 1000, 5 rough → 1, Whitesmith formula `skill.cpp:10646-10653`. Failure destroys piece + cards (owner decision). |
| Card slotting | Correct: `pc_insert_card` (`pc.cpp:5620-5639`) location overlap, first free slot, permanent. |
| MVP | Correct: dealt + tanked 1:1, living only, strict lead, ties to earlier entry (`mob.cpp:2907-2927`); MVP exp integer bonus ≥ 1 (`mob.cpp:3454-3462`); MVP items in order, linear rate, first drop ends (`mob.cpp:3473-3531`); respawn `delay1 + rnd()%delay2`, ≥ 1 s. Except M4 (constants). |
| Party exp / drops | Order of `per` / bonus / cap / floor matches; even share pool divided by living members, bonus 0; drops rolled once per kill to storage. **H1** and L1–L3 are the gaps. |
| Catch-up = step by step | Correct: `catchUp` is `advance(…, [])`; exact deep-equality tests for uneven step sizes (`background/catch-up.test.ts:69-80`, `apply.test.ts:319-386`, `upkeep.test.ts:58-89` 8 h = 28,800 steps, `bosses/hunt.test.ts:253-285`); only drift tests (rates vs blow-by-blow) are approximate, as they should be. Store `catchUpSkip` ends at the same state as skip (store test). |
| Save v1 → v3 | Correct: chain `{1: fromVersion1, 2: fromVersion2}`, version stamped per step, shape check after (`serialize.ts:38-40`), defaults-then-existing so idempotent; every required field added since c9c0a12 has a default; nothing added after v3 without migration. |

## Check 4 — security

Verified fine: `contextIsolation`, `sandbox`, no `nodeIntegration`, permissions all refused; fuses (RunAsNode off,
NODE_OPTIONS off, `--inspect` off, cookie encryption, asar-only, embedded asar integrity); packaged build ignores dev
argv/env; IPC checks sender origin, argument count/type, save names `[a-z0-9-]{1,64}` minus device names, 16M cap;
`app://` resolver refuses double-encoding, `\`, `:`, NUL and stays under `dist`; atomic fsynced save writes;
updater never auto-downloads or auto-installs. SQL (read only, never run): RLS on both tables, all privileges revoked
from public/anon/authenticated then only `select` granted, policies `(select auth.uid()) = user_id`, no write
policies, security definer functions in `private` with `search_path = ''`, execute revoked from public/anon,
revisions from a server sequence, row locked `for update`, first-insert race handled. No secrets in tracked files or
history after c9c0a12 (only the `github_pat_test` placeholder); `secrets/` and `PAT` ignored; `app.json` Supabase
values empty. Sync: `decideSync` never overwrites a different remote revision without asking; overwrite pinned to the
revision shown; failed upload never moves `baseRevision`; download keeps `before-online-load` and checks version
first. Gaps: H2, M1, M2, M3, M5, L4–L8.

## Check 5 — screens

Look A on Fight only, Look B on Party, Roster, Map, Storage, Character, More, Refine, Cards, Bosses (confirmed in the
web check), except M7. Map name + code on Party list/detail, Map picker, Fight header/banner, Bosses, Away (confirmed
in the web check), except M6 and L10. Rendered tests exist for party/roster/build plan, Fight switcher + compact
grid, storage filter/auto-sell/piece detail/paging, refine, cards, bosses + hunt, away summary, Allies, More game
section, online save section, creation presets; missing per M8 and for `MapScreen`. Dangerous actions all confirm
(refine with destroy warning, card slot "for good", delete by typing name, disband, sell refined/carded, buy slot,
dismiss mercenary, move out of a fighting party, online Replace).

## Suggested order of fixes

1. H1 (exp share) with the Knight/Priest test, then re-measure background rates.
2. H2 (`/` switches) and re-run `check:devtools` on the real exe; L4 switches at the same time.
3. M3 + L6 (unanswered fingerprint before send).
4. M4, M6, M7 (small), M8 tests.
5. M1 / M2 / M5 as owner decisions in `docs/owner-setup-checklist.md`.
