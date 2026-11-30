# Pre-release re-review before v0.2.0 (2026-11-30)

Range: `147651f..06197d9` (143 files, +5.3k / −0.5k): final-review fix round 1 (F2-F10 + lows), companion owner
decisions, removal of content without art, release script + version sync, offline bag-scale L7, L3 party leave =
loss, L15 cheats hidden in release, away card homunculus exp, offline re-measure middle setting, Codex lows (L7, L9,
L12, L13, L-11), public `voanhduy1710/ro-releases` with no update token.

Reviewer: Opus 5.5 (worker on `cntt-atino/opus-rereview-fixes-v0`). Review first, then fix round 2 (below).

## Verdict

**READY for v0.2.0**, once the owner has answered O1 (art in a public download) and O2 (other ways out of a fight).
No HIGH code finding. The new save, offline and release code holds up under review. The open items are owner calls
or LOWs. Fix-round-2 commits are listed at the end.

## Runs at 06197d9 (before any fix)

| Check | Result |
| --- | --- |
| `pnpm typecheck` | green (7 projects; art linked from `C:\rAthena\assets-out`, data imported) |
| `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4` | 299 files passed / 1 skipped; 3169 passed / 9 skipped / 0 failed; exit 1 only from 2 `onTaskUpdate` timeouts |
| `pnpm bench` | 10 files passed / 1 failed: only `bench-catchup` 8 h, median 1026-1058 ms vs 1000 (known, owner is choosing the budget, left as is). 30 days median 2110 ms (passed), measures 9, 12, 2, 1, 9 (cap 15); predictAlerts 1430 ms; mercenaries 4.78× (limit 8×) |
| Public repo `voanhduy1710/ro-releases` | public; one commit, only `README.md` + `.gitignore`; no releases yet; no secret |
| Secret scan of the range | added lines grepped for `ghp_`, `github_pat_…`, `sb_secret`, private keys, `AKIA`, JWTs, passwords; only the test placeholder `'ghp_x'` in `tools/release/src/release.test.ts`. No `secrets/`, keystore, `.env` or PAT file touched |

## Findings

### HIGH

None.

### MEDIUM

**M1 — owner rule (O2), done 2026-11-30: other ways out of a fight now lose it (owner chose (b)).** Was: other ways out of a fight lose nothing. L3 made leaving, disbanding,
deleting and starting a job change lose a running fight (`account/party-admin.ts:72` `loseFightOnChange`). Three
commands still end a fight with no loss and no death:
- `setPartyMap` (send to a map, or `map: null` = go home): `engine/command-party.ts:61` writes the fighters back and
  `:80` stores `encounter: null`;
- `huntBoss` and `cancelBossHunt`, both through `bosses/hunt.ts:171,190` (`sendParty`).

A player who sees a watched fight going badly (a boss fight above all) can tap "Go home" or another map and the
party walks off alive. That is the same free way out L3 closed. In real RO a Fly Wing / Butterfly Wing gets you
out, so the escape is defensible. It changes what the player feels either way, so it is listed for the owner (O2),
not changed. Choices: (a) keep it, (b) treat a map change during a live encounter as a loss (call `loseFightOnChange`
first), (c) let it go only after the current fight.

### LOW

**L1 — owner rule (O3), fixed 2026-11-30 at the root: `withoutRates` keeps `lastFight` (share + measured members), so a leave after a rate-dropping command still loses.** Was: rates dropped first, then leave = no loss. `inFightByRates` (`party-admin.ts:103`)
needs the party's rates. Any command that throws them away (join, rename, equip, restock, skill rules:
`applyCommand` → `withoutRates`) leaves the party "not in a fight" until the next `advance` measures again, so the
leave right after it costs nothing. This is the known join-then-leave gap, but wider: any rate-dropping command
opens it. It only affects parties fighting out of sight (a watched fight keeps its encounter through a join, so the
leave still loses). The player gains a dodge of a `fightShare` chance, not a rescue from a fight they can see. Worth
little. Owner call: keep it, or keep the last `fightShare` on the background record after the rates are thrown away
(rule change, needs drift re-check).

**L2 — fixed: a whole but invalid `current.tmp` is overwritten when the game loads from `previous` or a backup.**
`apps/mobile/src/save/save-file.ts:241-256`: `load` only adds an invalid `current.tmp` to `blockedBy`, which is used
only for a blocked start. When `current` is missing (a crash between "move current → previous" and "write current")
and `current.tmp` fails the rules (for example a validator bug in a new build), the start loads `previous`, and the
first write overwrites `current.tmp`, the newest game, with no copy. This is rare (a crash and a bad validator
together), but it breaks "never lose a save that might be good". Fix: set an invalid temp file aside before the first
write whenever a start loads from a file other than `current`/`current.tmp`.

**L3 — fixed: the bag scale can leave the save's shape bound.** `background/chunk.ts:98` `drawBagScale` returns
`pick × total ÷ sum` with no upper limit; `background/shape.ts:128` refuses a `bagScale` above `MAX_BAGS` (10,000).
Since F2 a save that fails the shape check is never written (`save-file.ts:268-271`), so a party whose drawn scale
went past the bound would stop all saving until it next goes to town. Plain bags cannot get near it (the scale is at
most the bag count). The product-limit weights added for L7 bring it up to about the bag count squared, which a
1-hour sample would need around 100 bags to reach. That is not reachable in normal play, but a one-line clamp to the
shape bound costs nothing. No number moves at any value a sample can produce.

**L4 — not changed: dropping a fight against a removed monster does not write the fighters back.**
`save/drop-removed-art.ts:139-143` sets `encounter: null` without `writeBackPlayers`: the members go back to the HP,
SP and statuses they had when that fight began. This runs once per old save, only for a fight against a treasure
chest, guardian or Emperium (`REMOVED_MONSTERS`, which only spawn in WoE castles). Harmless; left.

**L5 — not changed: mercenary-turn speed.** L7 put back a `delete` on a hot fighter object
(`skills/homunculus.ts:68`, `delete caster.companionSkillDelayUntilMs`). The bench shows 4.78× with mercenaries
against the 8× limit (5.25× after F4), so nothing measurable was lost. Left.

**L6 — done 2026-11-30: README.md rewritten for the public repo (source + releases).** Was: the public repo README is the old source-repo README. `voanhduy1710/ro-releases` holds the
source repo's first `README.md` ("Mobile game project inspired by Ragnarok Online … `reference/` holds a local clone
of rAthena") and its `.gitignore` (`PAT`, `reference/`). Nothing secret, but players opening the releases page see a
developer note. Replace it with a short player README before the first release.

**L7 — nit, left: the dead `--no-update-token` flag.** `tools/release/release-lib.mjs:28,117,164` and
`build-android.mjs:11-13` still accept and pass `--no-update-token` / `ROIDLE_ALLOW_NO_UPDATE_TOKEN`, which nothing
reads now. Harmless. Remove it after the release.

**L9 — fixed (pre-existing, found in the exe run): the fight log printed "m1 died" after a relaunch mid-fight.** `apps/mobile/src/screens/fight/feed-text.ts` `buildLog` named monsters only from `encounterStart` events in the feed; the running fight's start is not in the feed after a reload. Now seeded from the shown party's encounter, joined monsters named from `monsterJoined`, and an unknown `m<n>` reads "A monster died". Left: companion deaths still print `c1:hom` (older behaviour).

**L8 — nit, left: rate-limit messages.** As the 2026-11-30 Sonnet review noted: a secondary rate limit (403 with
quota left) reads "access denied; try again later", and a rate-limited APK download shows only "HTTP 403".

### Owner decisions

- **O1 (release, before publishing): RO client art in a public download.** The APK and the exe carry sprites, icons
  and UI pieces copied from the owner's RO client (`apps/mobile/assets/game`, 7,737 files, 103 MB; the exe's
  `resources/dist`). With `ro-releases` public, anyone can download and unpack them. The art is Gravity's. Publishing
  it is the owner's call (also raised by the 2026-11-30 Sonnet review); the code does nothing wrong.
- **O2:** M1 above (map change / boss hunt during a fight).
- **O3:** L1 above (rate-dropping command, then leave).
- **O4 (done 2026-11-30):** bench-catchup 8 h at 1026-1058 ms against the 1000 ms PC budget after the middle setting; owner raised the 8 h budget to 1,200 ms.

## Checked and fine (one line each)

- **L3 loss path** (`party-admin.ts:72-99`): the result is deterministic. The draw uses the party's own seed with
  `SEED_PURPOSE.membership` at the command's clock. Deaths go through `reportDeath`, and the companions leave through
  the world hooks. The fighters are written back, a boss already killed still ends the hunt (`afterBossFight`), and
  the wipe streak becomes old + 1 and is kept (`wipe.ts:146`). The open chunk is paid up to `paidToMs`, which
  `endBackgroundCall` (`apply.ts:304-308`) keeps at the call's end, so no exp is dropped. Join adds the member
  without touching the encounter (`:201-209`). `partyInFight` keeps the joiner out of `payKill` and out of the even
  share (`fight-world.ts:128`, `party-step.ts:267`). A joiner's statuses tick outside the fight, and only for watched
  parties, so the result does not depend on where the calls are cut (`party-step.ts:64-69`).
- **Empty party refusals (F9/F10):** `setPartyMap` and `huntBoss` refuse an empty party. When the last member leaves,
  the boss order is cleared and the party points back at `thenMap`. `cancelBossHunt` on an empty party sends no one.
- **Homunculus exp by rates (F3):** paid per chunk from `carry.homunculusExp`, and a level-up only at a chunk's end
  (`chunkEnd` limits the chunk), so the result does not depend on the split. Death draws use their own seed purpose.
  The new fields are optional with shape bounds that match how they are made: `homunculusSample.outMs ≤ sampleMs`
  (same accumulation as `onMapMs`, `measure.ts:194-203`), carries in [0, 1), and evidence capped. `withoutRates` drops
  the evidence. Old rates without homunculus exp are measured again once (`lacksHomunculusExp`), not at every chunk.
- **Bag scale L7:** kept across `withoutRates`, `leaveBackground` and `forgetRates`; cleared on a town service
  (`trips.ts:139`) and on a background wipe or trip. `cutBagMs` is bounded like `bagMs` and left out when there is no
  whole bag.
- **Middle setting:** `rateReuseGrowth` 1 (`tuning.ts:470`). `reuseWindowMs` reads only from the state, and the
  bench shows at most 12 measures in 30 days (cap 15).
- **Save v4:** every new field is optional (`unlockedSkills`, `companionSkillDelayUntilMs`, `homunculusExpPerHour`,
  `homunculusSample`, `homunculusEvidence`, `carry.homunculusExp`, `cutBagMs`, `chunk.homunculusDeath`), with shape
  checks. `withHomunculusUnlocks` only adds ids and sorts them, so it is idempotent. `dropRemovedArt` returns the
  input untouched when nothing is removed and is idempotent. It covers storage stacks and pieces, cards, worn pieces,
  carried items, ammo, skill rules, restock, auto-sell, arrows, pets, tame orders, encounters, boss orders, boss
  timers and background counters. The `structuredClone` it calls exists on Android: Hermes has no native one, but
  Expo's winter runtime installs it (`expo/src/winter/runtime.native.ts:27`).
- **Save safety (F2/F6/F7):** a save is judged with the same `judgeText` the loader uses before anything is moved.
  The keep steps give way only after `KEEP_TRIES` (3) failed writes, and the load check never does. A start from
  `previous` or a backup copies `current` aside before the first write. A new game after a blocked start moves every
  passed-over file to its own `set-aside-<n>-<file>`. Set-asides rotate, 3 kept per file. A newer-version block
  offers no new game (`local-save.ts:205`).
- **Reference:** katar ×2 after the status bonuses matches `status.cpp:6146-6150` (`derived.ts:180`, and
  `statuses/registry.ts:195-199` doubles the status change). The L12 shop discount follows the NPC flag
  (`npc.cpp:2875`). Homunculus tree gates follow `homunculus.cpp:327-356`. Adamantium Skin / Brain Surgery rest
  regen follows `status.cpp:5346-5355`.
- **Purity:** no clock, timer, random or I/O in the new game-core code. The new module state is two `WeakMap`
  caches keyed by immutable records (`mercenary-turn.ts:83,103`), which affect speed only. L9's counter is
  caller-owned.
- **Release:** `release.mjs` refuses a dirty tree (`release-out/` is git-ignored), bumps all three version files
  (`release-lib.mjs:43-74`, versionCode +1 only when the version changes), and builds the APK in a short-path
  worktree with `secrets/` removed first in cleanup. It verifies the APK signer against the stored fingerprint and
  checks the `latest.yml` version and sha512 against the setup exe. It commits locally, never pushes, and publishes
  only with `--publish` and a tag at HEAD. The upload goes to `voanhduy1710/ro-releases`
  (`shared.mjs:16`, `electron-builder.config.cjs:62`, `main.ts:164`, `app.config.js:7-8`; one test keeps them equal).
  No build reads `secrets/update-token.txt` any more (`app.config.js`, `apps/desktop/scripts/build.mjs`). The
  keystore password is read from `secrets/android-signing.env` and never printed. The exe ships with devtools off,
  fuses on and asar integrity on. electron-updater uses the public provider (`updater.ts:77`), and the APK updater
  sends no `Authorization` header without a token (`update-source.ts:15`).
- **L15:** the debug switch shows only when `__DEV__` (`DebugSection.tsx:19`). The Debug screens stay.
- **UI:** the leave/disband/delete/job-change warnings cover a live fight ("loses") and a fight by rates ("if … is in
  a fight right now"). A joiner shows "Joins the next fight". The away card shows the homunculus line.

## Fix round 2

| Finding | Commit | What |
| --- | --- | --- |
| L2 | b6a5bb2 | invalid `current.tmp` set aside before the first write after a start from `previous`/backup (not when `current`, set aside too, holds the same text); tests: invalid temp kept, cut-off temp only written over |
| L9 | 614d3e4, 92e198e | fight log names monsters after a reload / when they join; tests |
| L3 | 3b90e6f | `drawBagScale` clamped to `MAX_BAGS` (now exported from `shape.ts`); values below it unchanged; 3 tests |

Sonnet reviews: L2/L3 0 bugs (1 minor noted in a comment, f9bf4cd); L9 0 bugs (monsterJoined suggestion applied).

## Checks after fix round 2 (92e198e)

| Check | Result |
| --- | --- |
| `pnpm typecheck` | green |
| `pnpm test -- --maxWorkers=4` | 299 files passed / 1 skipped; 3177 passed / 9 skipped / 0 failed; exit 1 only from 2 `onTaskUpdate` timeouts |
| `pnpm bench` | run at 06197d9 only (above); the fixes do not touch the measured paths except a `Math.min` clamp that leaves every value below the bound unchanged |
| Web check (dev server, 430×900) | create character, travel to prt_fild08, fight to Lv 3, Party / Character / Storage / More render; console: 2 known require-cycle warnings, no errors; screenshots `assets-out/rereview-{fight,party,character,storage,more}.png` |
| Exe (`pnpm desktop:build`, 197 MB setup, unsigned) | owner save moved aside and restored byte-identical after; fresh start → create character → prt_fild08 → fight to Lv 2 (~1 min) → close window → quit save written → relaunch → save loads (Lv 2, fighting, same map). `apps/desktop/release` 701 MB → deleted |
| Built `main.js` | no `ghp_`, `github_pat_`, `update-token` |

Not changed (owner): M1/O2, L1/O3, O1, O4. Left as nits: L4, L5, L7, L8. Owner step: L6.
