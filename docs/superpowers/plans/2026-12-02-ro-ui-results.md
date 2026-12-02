# Ragnarok UI changes — 2026-12-02

Branch: `cntt-atino/ro-style-settings-login`, based on main `2eb3e9b`. No merge, push or publication.

## Delivered

- Shared drawn RO bevel buttons and blue-grey title bars; button and close targets remain at least 44 dp. No client art added to Git.
- More now contains Settings, local saves/backups, online account/saves, read-only server rates, display options, draft project information and release notes. Debug is development-only; `/debug/*` and `/kit` also reject release entry.
- MVP boss hunts open from Fight. Refine and Cards open from Storage and Items, with the existing per-piece routes retained.
- LogOn contains ID/email, password, keep/stay signed in, login, exit and account creation; sign-out remains in the online account panel. An unchecked keep box removes the stored session and prevents subsequent token refreshes from writing it back. Passwords are cleared when the dialog closes.
- Existing online conflict and overwrite revision checks remain in place. Local Load imports save text; Export remains available. Load Backup appears for a valid local backup, chooses the newest timestamp, confirms before replacement and uses the existing import/undo safety path. Its chosen backup is fixed while confirmation is open.
- Display settings work: reduce animations freezes fight sprite frames and suppresses floating numbers; damage numbers can also be switched independently. These preferences are device-local, outside the game save and online sync.
- Storage and Items use compact search fields, less outside padding, category tabs and a shared selection implementation. Plain unworn, unrefined, uncarded copies occupy one visual stack **before pagination**; their saved piece ids remain distinct. A single tap selects all safe copies, and Qty can choose part of a stack or a number of equipment copies. Different item types can be selected across tabs.
- One sale confirmation shows the item count and zeny total. Equipped gear is never sold; refined/carded gear needs the explicit extra tick. Confirmed quantities are fixed, so incoming drops do not silently enlarge a sale. A changed price requires a new confirmation.
- Stack moves use one atomic `carryMany` command. It delegates each entry to the existing carry/weight rules and returns the original state if any entry fails. Equipment stays shared and is equipped from Character.

## Item categories and sources

Sources are the local rAthena reference at `C:/rAthena/reference` (reference revision `dd073ca472`). The YAML spells some types `Delayconsume`, `Petegg` and `Petarmor`; the existing importer normalizes their case.

| Source type / rule | Storage | Items | Reference |
| --- | --- | --- | --- |
| Healing / Usable / DelayConsume | Usable, except taming items | Usable | `db/pre-re/item_db_usable.yml:95`, `:1057`, `:879` |
| Weapon / Armor | Equipment, with Both / Weapon / Armor subfilters | Weapon / Armor | `db/pre-re/item_db_equip.yml:95`, `:14406` |
| Ammo | Ammo | Misc | `db/pre-re/item_db_etc.yml:2096`; Arrow `:2097`, throwing Dagger `:2511`, Bullet `:20307`, Shuriken `:20427`, Kunai `:20492` |
| PetEgg / PetArmor | Pets | Misc | `db/pre-re/item_db_equip.yml:36492`, `:36778` |
| Pet taming items | Pets (takes priority over usable) | Usable for usable source types | `db/pre-re/pet_db.yml:26`, `:59`; `db/pre-re/item_db_usable.yml:1234` (`pet` script). Classification reads imported `TameItem` ids and typed taming effects. |
| Cash | Premium | Premium | `db/pre-re/item_db_usable.yml:9491` |
| Etc / Card | Misc | Misc / Card | Default type: `db/pre-re/item_db.yml:28`; Card: `db/pre-re/item_db_etc.yml:2544` |

`ShadowGear` maps to Equipment in the classifier, but this Pre-Renewal import has no ShadowGear items or generated ShadowGear item type; no Renewal equipment or mechanics were introduced. Premium displays existing items and a planned-farming note; no acquisition method was invented. Shop rows exclude Cards regardless of filter. Tests check that all 5,808 imported items belong to exactly one category in each view.

## Verification

- `pnpm install`: passed; lockfile unchanged. Generated data imported from the local reference and the existing ignored art copied through the ignored `assets-out` junction.
- Final full reference suite: 305 files / 3,284 tests passed, 40 skipped, exit 0 (376.99 s).
- Latest focused check after the category correction: 2 files / 29 tests passed, including disjoint categories for every imported item.
- Typecheck: final repeat passed across all seven projects, exit 0; the final LogOn checkbox also passed a focused mobile typecheck and all six online UI tests.
- `pnpm bench`: 11 files / 161 passed / 4 skipped, exit 0. Eight-hour medians: catch-up 1,074 ms; advance-by-rates 1,164 ms, both below the unchanged 1,200 ms budget. No pin, budget, rate or balance changes.
- Save remains v4. No game settings fields or save schema changes. New transfer tests verify deterministic output, all-or-nothing rollback, quantities, weight/item restrictions and v4 roundtrip; the existing migration and pinned proof tests pass.
- Web checked through `pnpm mobile:web`, at 360 × 800. Screenshots below. Real Supabase credentials were not entered or changed; development account UI uses the existing fake backend. Public server-rate reads are unchanged.
- Release-mode browser check: actual Metro `--no-dev` run, `__DEV__ === false`, Debug hidden; direct `/debug/loop` and `/kit` each redirect to `/more`. All three checks have width/viewport 360; proof: `C:/rAthena/assets-out/ui-release-proof.jsonl`. Native APK/exe binaries were not rebuilt for this UI task.
- Both task browser tabs closed; Metro stopped, port 8112 has no listener. Temporary release-check HTML removed.

Logs: `C:/rAthena/assets-out/ui-{full-tests-complete,typecheck-complete,bench,last-checks,category-final}.txt`.

## Screenshots

All files are under `C:/rAthena/assets-out/` and remain outside Git:

- `ui-more-settings.png`, `ui-settings-display-information.png`, `ui-login.png`, `ui-changelog.png`, `ui-privacy-draft.png`.
- `ui-fight-boss-hunts.png`, `ui-boss-hunts.png`.
- `ui-storage-{usable,equipment,ammo,pets,misc,premium}.png`, `ui-storage-select-stack.png`, `ui-storage-refine.png`, `ui-storage-cards.png`.
- `ui-items-{usable,weapon,armor,card,premium,misc}.png`, `ui-items-multi-select.png`.
- `ui-storage-quantity.png`, `ui-storage-partial-stack.png`: 25 of 100 copies selected, quoted total 250z.
- `ui-release-settings.png`, `ui-release-no-debug.png`, `ui-release-debug-blocked.png`, `ui-release-kit-blocked.png`, `ui-character-ro-buttons.png`.
- Screenshot dimensions are recorded in `C:/rAthena/assets-out/ui-screenshots.json`; every capture is 360 px wide.

## Needs the owner's OK

- Legal, Terms of Use and Privacy are explicitly labelled **Owner draft**. Confirm fan-art distribution rights, wording, a public deletion contact and whether to add self-service deletion. The current draft describes requesting deletion from the owner; deleting the Supabase Auth user cascades to its game save (`supabase/migrations/20261123200952_ragnarok_saves.sql:40`). Nothing was published.
- Audio: the app has no audio playback or audio dependency, so no dead volume sliders were added. `F:/TrinityRO/BGM` contains 184 local files, but none is wired into the app. Approve which client BGM may be bundled, track/map choices and an actual playback feature before adding volume controls; sound effects likewise need implementation.
- Items is a dedicated view of the **existing shared inventory**, because this checkout had only Storage's Items page and no separate equipment bag. Personal equipment storage would change the game's inventory rules/save model and was not invented. Existing stack-carry rules remain authoritative.
- Display preferences stay on each device rather than following an online game save. Premium farming remains for later owner design.

## Handoff

Implementation commits: `92d0b9f`, `4d312bc`, `0dbfd3a`, `44f0bed`, `8e58ba4`, `b92106d`, `4181ecb`. A Claude review is still required before merge.

The shared plan is `C:/rAthena/.tasks/ro-style-settings-storage.md` (`Agent: Claude`, `Executor: Codex`). The installed task-plan skill provides no `task-sync.mjs` protocol, neither task-sync/task-report command is on PATH, and no Agent Ops report command is configured. The plan is written; no successful Workboard refresh is claimed.
