# Empty parties and Hard reset — 2026-12-02

Branch: `cntt-atino/fix-deleted-character-party`. Reporter/executor: Codex, dispatched by the coordinator. Based on main `02c5e50` after `git -C C:/rAthena pull --ff-only` and `pnpm install`; no merge or push.

## Deleted characters leaving party tabs

`deleteCharacter` already called `putPartyWithout`. That helper explicitly kept a party whose last member left: `members: []`, idle, no encounter or hunt. The Fight switcher and header read all keys of `state.parties`, so those empty records stayed visible. Moving the last member and the job-change waiting period used the same helper. The new two-character/two-party regression failed on the original code with `['p1', 'p2']` instead of `['p1']`.

There was value to preserve: `PartyBackground.unrolledKills` contains earned drops not yet rolled into shared storage, and `carry.zeny`/an open chunk can contain unsettled zeny. Work stopped for the task's explicit value gate; the coordinator authorized normal deterministic settlement before removal and on load. `settlePartyRewards` now uses the existing `closeChunk` and `rollKills` paths, the party's seed, current game time and `dropsOnLeaving` salt. A chunk is closed only where it was already paid, so removal advances no combat, exp or consumable usage. Old no-chunk zeny carry is settled with the same integer truncation and debt cap. Tests compare account items and zeny with normal background exit, including positive/negative carry and old saves; input state remains untouched.

No zeny purse, item bag, pet, homunculus, mercenary contract or storage belongs directly to a party. Zeny, storage, pets and tame orders belong to the account; carried items and homunculus/mercenary state belong to characters. Existing deletion still returns carried items and taming reservations, puts pets into eggs and deletes character-owned companions. Tests retain those checks. Encounter rewards already paid stay paid; membership changes still lose an ongoing fight exactly once. Removing the party also removes its encounter, rates, chunk, background and boss order, releasing the hunt. Boss timers remain shared history.

Every load normalizes empty parties after shape validation and reward settlement, including local files, pasted imports, backups and online downloads. Save version stays **4**, and normalization is idempotent. Only an empty party may load a bounded whole zeny carry from an older membership command; occupied-party validation stays strict. A malformed empty party still referenced by a character is refused. Core callers loading a save with pending rewards must supply `GameData`; without it the loader refuses safely. Application load paths supply bundled data.

Fight chips, previous/next navigation, party rows, roster destinations and the boss party picker exclude zero-member parties. The watched pointer chooses a surviving populated party and clears the old feed, or becomes null. An explicitly created empty staging party opens directly for adding members. Fight with no party shows “No party to watch” and a Create character button.

Commits:

- `7f34628` — settle rewards and remove parties on last-member leave; v4 load normalization and regression tests.
- `49b8ec6` — load adapters, list filtering and watched-party fallback.
- `338a3ba` — simulator fixture stops disbanding solo parties already removed by moving their member.
- `22b7b8f` — explicit no-party guidance and loader documentation.
- `dd43e30` — regression proving that an empty party still referenced by a character is refused safely.

## Hard reset in More

The release-visible RO danger button sits at the bottom of More. The popup has the requested deletion/online-save wording, explains the recovery backup and preserved settings, focuses Cancel, and enables Reset only for exact `RESET`. Enter in the text field does not submit a reset.

Reset freezes gameplay while writing, force-saves the current snapshot, writes and reads back a dedicated `before-reset` envelope, and only then uses the existing safe replacement path. Refused, torn and silently corrupted backup writes abort without changing the running game. Load Backup prioritizes the reset recovery copy even after later autosaves. The first-launch state comes from `createNewGame`, preserving only the last exp/drop rates and their server marker; debug/progress/characters/parties/storage/zeny reset. Device display/session stores are untouched. Creation offers Save / Settings so recovery is reachable immediately without making a placeholder character.

The local reset runs in the existing online action queue, after any pending upload. It performs no backend/session operation, clears the replacement game's saved online ancestry and pauses automatic uploads. Fake-server tests verify the online row and signed-in session stay unchanged, an explicit upload still requires overwrite confirmation, and a restart cannot silently replace the server save. All storage uses the existing web/Android/exe adapters and host bridge; the owner's actual exe files were never read or changed.

Commits:

- `125d126` — verified recovery backup, first-launch reset, gameplay freeze and online protection.
- `bfbcc38` — danger button, confirmation, Cancel focus and creation-to-Settings recovery access.

## Verification

- `pnpm install` completed; lockfile unchanged.
- `pnpm typecheck`: all seven projects passed, exit 0 on the final frozen sources. Output: `C:/rAthena/assets-out/fix-party-reset-typecheck-release.txt` and its `.exit.txt` file.
- Focused reset/save/online tests: 59 passed. Creation/reset UI follow-up: 8 passed. Settlement/job-change follow-up: 27 passed; the final settlement/reference-guard file has 6 passing tests.
- Final `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4`: **307 files passed, 4 files skipped; 3,304 tests passed, 40 skipped; exit 0**, 329.54 s. Sources remained fixed during this final run. Output: `C:/rAthena/assets-out/fix-party-reset-tests-release.txt`; its `.exit.txt` file contains `0`.
- An earlier run passed all 3,303 assertions then returned exit 1 for the documented `onTaskUpdate` RPC timeout under load. The final run above was clean after stopping the web server.
- Save v4, pinned checksums, balance, rates rules and budgets unchanged. No pin adjustment.
- Web via `pnpm mobile:web` on port 8117: three characters set up with real commands (debug level used only to satisfy the existing level-30 roster gate); ExeTester and test deleted through the actual Roster confirmation UI; Fight retained only wtf. Importing a v4 empty party with pending drops returned the drops to storage and removed the party. Deleting wtf showed the creation empty state.
- Web reset: Cancel initially focused, Reset initially disabled, exact RESET enabled it; reset opened `/create` with empty characters/parties/storage and 0 zeny, preserving x5 rates. `backupExact` and `displayAndSessionUnchanged` were true. Save / Settings → Load Backup restored wtf and identical storage, zeny and settings. Proof JSON files: `fix-hard-reset-web-proof.json`, `fix-hard-reset-restored-proof.json`, `fix-delete-party-old-load.json` under `C:/rAthena/assets-out`.
- Browser console: no errors; existing require-cycle warnings. Test tabs closed; Orca confirmed the web terminal's PTY killed, and port 8117 no longer listened. No Android build or live exe smoke was run for these changes.

Screenshots, all under `C:/rAthena/assets-out/`:

- `fix-delete-party-two-deleted.png`
- `fix-delete-party-old-save-loaded.png`
- `fix-delete-party-empty-state.png`
- `fix-hard-reset-settings.png`
- `fix-hard-reset-confirm-disabled.png`
- `fix-hard-reset-confirm-enabled.png`
- `fix-hard-reset-new-game.png`
- `fix-hard-reset-backup-restored.png`

Shared work plan: `C:/rAthena/.tasks/ro-idle-delete-empty-party.md`. The installed task-plan skill contains the newer Agent Ops protocol; task-report/task-sync scripts and configured report command were absent from the supplied locations/PATH, so no external refresh is claimed.
