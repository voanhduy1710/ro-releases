# Remaining review lows and public updates — 2026-11-30

Agent: Codex. Branch: `cntt-atino/fix-open-review-lows`. Local commits only; nothing pushed or published.

| Item | Commit | Change and focused proof |
|---|---|---|
| L7 | `68e0c49` | Pending companion delay is an optional combatant field, consumed after the pipeline schedules attacks. Copy/save/old-save/invalid-field coverage; 38 save-field and 46 companion-skill tests pass, including deterministic sliced fights. |
| L9 | `3c4df65` | Caller-owned diagnostics replace the module counter. Isolation and unchanged simulation results tested; upkeep 13 pass / 1 benchmark skipped. |
| L12 | `8cc065a` | Import yes/no/default NPC discount flags, retain flags on duplicates, compare prices after eligible discounts. Importer and Discount/Compulsion/shop-order tests pass. Reference: `C:/rAthena/reference/src/map/npc.cpp:2875`, `:4092-4098`, `:4251-4258`. |
| L13 | `4465180` | 403 with remaining quota 0 and 429 report rate limits; ordinary authenticated 401/403 report token rejection. Initial 9 tests pass; public-feed tests extend this to tokenless checks. |
| L-11 | `41968c5` | Optional `unlockedSkills` retains fourth-skill access across intimacy loss, including access earned without spare points. Tree rules: reference `src/map/homunculus.cpp:327-356`. 15 skill-tree tests pass, including v4 old/new saves and malformed markers. |
| Public updates | `9a7fa67` | All APK/exe feeds and publication targets use public `voanhduy1710/ro-releases`; no read token required for builds, checks or downloads. Optional auth is sent only when present. Desktop keeps the public provider even with optional auth. 86 focused updater/release tests pass. |

README, development/setup/desktop/handover docs now describe public updates. The retired outside-AI prompt `docs/ai-test-prompt.md` is deleted by owner instruction.

## Validation

- Reference import completed against `dd073ca472`; generated files remain ignored.
- `pnpm typecheck`: exit 0, all seven projects; existing ignored local art linked into this worktree.
- `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=3`: **299 files passed / 1 skipped; 3,166 tests passed / 9 skipped; zero failed** (335.65 s). Exit 1 solely from one known `onTaskUpdate` timeout. Initial run's missing ignored `assets-out/manifest.json` was resolved by linking existing art; the 13 asset-lookup tests pass.
- Real anonymous mobile update-source request to `voanhduy1710/ro-releases`: returned `{kind:"current"}` with no token.
- Self-test/save-proof pins remain unchanged and pass. Save version stays 4. No changes to `background/*`, `tuning.ts`, or `tools/sim/*`.

## Remaining limits

- Native APK/exe installation and update round trip require the owner; no native release built or published here.
- Old saves cannot reconstruct an unrecorded past unlock after intimacy already fell; absent markers safely derive eligibility from current state or a learned skill.
- Workboard: plan saved at `C:/rAthena/.tasks/ro-idle-review-lows.md`, but Agent Ops rejects that required path. Installed task-plan skill defines no `task-sync.mjs`; no successful refresh claimed.

## Review of this branch (Claude Sonnet reviewer, 2026-11-30)

Verdict after the fixes: **READY**. Reviewed `57a5498..416a0b9`.

| Finding | Severity | Commit |
|---|---|---|
| `app.config.js` and `apps/desktop/scripts/build.mjs` still put `secrets/update-token.txt` into the APK and exe when it existed; both are published in a public repository, so anyone could read the token. Builds now read and embed none; contract A7 and docs updated. | Critical | `2c5fa43` |
| L-11: no test covered the record made before a fight skill lowers intimacy (added; fails without the record). Header comment said "once it is known". | Minor | `7cf6302` |
| L12: comments still said `buy` goes through `shopPrice`. | Nit | `bb95abd` |

Checks after the fixes: `pnpm typecheck` exit 0; `pnpm test -- --maxWorkers=4`: 299 files passed / 1 skipped, 3,169
tests passed / 9 skipped, 0 failed, 2 `onTaskUpdate` timeouts. No pin file changed.

Nits left:

- `--no-update-token`, `ROIDLE_ALLOW_NO_UPDATE_TOKEN` and `ROIDLE_WEB_BUILD` now change nothing in the app config;
  the mobile update code keeps an unused optional `token` field (always empty in the app).
- L13: a GitHub secondary rate limit (403 with `retry-after`, quota left) reads as "access denied; try again later";
  a rate-limited APK download shows only "Download failed: HTTP 403".
- L-11: rAthena saves only skills of level 1 or more (`int_homun.cpp:129`), so there an unlearned unlock is worked out
  again after a relog; this branch keeps it, as the task asked.
- L12: `shopPrice` is now used by tests only.
- L7 uses `delete` on the fighter. Not changed: a probe showed the fighter leaves V8 fast mode with or without it
  once a cast ends (`delete caster.casting`, older code).

Owner: the public APK and exe carry the art copied from the RO client; publishing them is the owner's call. No
`secrets/update-token.txt` was found in the worktrees checked on this PC; revoke any such token made earlier.
