# Batch review on s5-fixes-merge, after 5000073 — 2026-11-25

Reviewer: Opus 5.5. Sonnet 5.5 subagents ran the mechanical checks, one per area: homunculus skills against the
reference, mercenary skills against the reference, hygiene/build/purity, UI decisions, and save safety. No Fable.
Every medium finding below was re-checked by the reviewer against the reference source.

Scope: `5000073..3ec5e83` on `s5-fixes-merge` (28 commits, 133 files, +4,483 / −229):
- rule aims Tank / Front row / Back row `a531e76` (owner approved the definitions, recorded in `19b5436`)
- skill descriptions `8d784d4`
- away summary job changes `bd93d74`
- review lows `c122148` (L10), `8a39994` (L6), `6b1e1c5` (L11), `c1e131e` (L8 tests)
- review N1 `cd9a1f1`, L3 `e4867a1`, R4 `cc8b20a`
- stage 6 Task 8 dyes `0d4bedc`, Task 9 fight backgrounds `004825a`
- Android / Windows release fixes `5dcc1f1`, `aae3dd2`, `5c035fd`, desktop signing helper `d65e8d1`
- stage 6 Task 5 homunculus skills `8ea74f6`, `92b3d26`, `8379f83`, `42de0f8`
- stage 6 Task 6 mercenary skills `1406e8a`, `55bf7b7`, `ba5dc00`, `0b7f93a`; Magnum Break HP `73b7d92`
- plan and task-list ticks `abc7080`, `2159f32`, `3ec5e83`

Reference: `C:\rAthena\reference` (`RO_REFERENCE_DIR=C:/rAthena/reference`) @ `dd073ca472`, pre-renewal, default
`conf/battle`.

## Verdict: NEEDS FIXES (small)

The batch is sound. The rule aims, N1, L3, L6, L10, L11, the dyes, the backgrounds and the release fixes all do what
their commits say. Game-core stays pure, the save stays v4 and old saves load, and no client file or secret is
committed. Look A stays on Fight only.

Three medium findings come from the companion skills. Two of them are older code (stage 6 Task 4 and the Crusader
work) that the new skills now reach. None needs a save bump.

- **B1:** a homunculus's MATK has a min–max spread. The reference's default `hom_setting` makes min equal max.
- **B2:** Devotion allows a 15-level gap. The reference default is 10. This affects Crusaders and now Devotion mercenaries.
- **B3:** a mercenary with Berserk casts it on its first turn, which empties its SP for 5 minutes.

## Gates

| Gate | Result |
|---|---|
| `pnpm data:import` (reference `dd073ca472`) | exit 0 |
| `pnpm --filter @ro-idle/mobile assets:copy` | exit 0 (from the implementer's `assets-out`, linked in, not committed) |
| `pnpm typecheck` | exit 0, all 7 projects |
| `pnpm test` (RO_REFERENCE_DIR set) | 286 files passed / 1 skipped; **2,977 tests passed, 9 skipped, 0 failed**; 411.7 s. Exit 1 only from 3 vitest `[vitest-worker]: Timeout calling "onTaskUpdate"` unhandled errors (the known load-only RPC timeout; other worktrees were running suites), with no failing test behind them. |

## Part 1 — commits checked

| Item | Verdict | Where | Notes |
|---|---|---|---|
| Tank / Front row / Back row (`a531e76`) | OK, matches the approved definitions | `fight/row-pick.ts:20-70`, `rules/skill-rules.ts:100-113,382-388`, `skills/pipeline.ts:487-490`, `party/buffs.ts:88-93` | Tank = most living arrived monsters on it, else the first front-row member, else the first living member. A row is the `rowOf` reach split. An enemy row pick takes the focus if it is in that row, else the first targetable monster of that row, and the rule fails when the row is empty. A Self skill ignores the pick. The validator ties `tank` to `target: 'ally'` and a row to ally or enemy. `copySkillRule` keeps `pick`. |
| N1 (`cd9a1f1`) | OK | `party/buffs.ts:91-92` | `allyFound` returns `undefined` for rules with no ally condition, so only the "no single ally" case (`null`) stops the cast. Plain buff rules still fire. |
| L3 (`e4867a1`) | OK | `rule-draft.ts` | Keeps the item target and the chosen skill only while the same item or skill stays chosen. Round-trip test `rules.test.ts:196` covers all three picks. |
| L6 (`8a39994`) | OK, redundant | `RulesTab.tsx:38`, `SkillsTab.tsx:27` | `CharacterScreen.tsx:75` already keys `TabBody` by character id, so the tabs remount anyway (L-6 below). |
| L10 (`c122148`) | OK | `character/skill-points.ts:70-80` | The message names the earlier job and the points left. This is `player_skillup_limit` (`pc.cpp:2893`). |
| L11 (`6b1e1c5`) | OK | `ui/ListRow.tsx` | With a right-hand action, the row is a `View` holding a `Pressable` next to the button, so buttons no longer nest. All 6 callers are updated. |
| L8 tests (`c1e131e`) | OK | `background/bag-scale.test.ts` | Tests only. `replayRunOut` is exported for them. |
| R4 (`cc8b20a`) | OK | `background/drift.test.ts` | Held-out seeds come in through `RO_IDLE_DRIFT_FIRST_SEED`. Tolerances are unchanged. |
| Skill descriptions (`8d784d4`) | OK | `tools/asset-extract/src/tables.ts` | Built from the client's English `skilldescript` into `assets-out/tables`, not committed. |
| Away job changes (`bd93d74`) | OK but for L-1 | `background/catch-up.ts:203`, `away/summary-text.ts:125-133` | `jobChanges` is optional and copied in `copySummary`. |
| Dyes (`0d4bedc`) | OK | `engine/command-look.ts`, `save/validate.ts:166-169`, `LookCard.tsx`, `sprite-cache.ts` | `setLook` checks the character and 0..999 whole numbers and goes through the draft. Only dyes present in the strip are offered. Cache keys include the palette, so colours do not bleed. |
| Backgrounds (`004825a`) | OK | `tools/asset-extract/src/backgrounds/*`, `fight/Background.tsx` | `.gat` (GRAT, 20-byte cells, type at +16) and `.gnd` (GRGN) parsing match the formats and check lengths. Output goes to `assets-out` only. An unknown map gives `null` and falls back to the plain colour. |
| Release fixes | OK | `tools/release/build-android.mjs:13-15`, `fingerprint.mjs:14`, `apps/mobile/plugins/limited-read-file.js`, `apps/desktop/builder-signing.cjs` | `--no-update-token` is opt-in only and clears a stray env var. The limiter releases its slot in `finally`. The apksigner parse reads both the old and the build-tools 37 forms and fails closed. The signing helper reads the env only. |
| Homunculus skills | OK but for B1 and lows | `skills/homunculus.ts`, `statuses/homunculus.ts`, `companions/homunculus-*.ts` | See Part 2. |
| Mercenary skills, Magnum Break | OK but for B2, B3 and lows | `skills/mercenary.ts`, `companions/mercenary-turn.ts`, `skills/pipeline.ts:440` | See Part 2. |

## Part 2 — companion skills against the reference

**Homunculus: verified.**
- **Lif.** Healing Touch uses `(lv+INT)/8·(4+8·lv)` plus Brain Surgery at 2%/lv (`skill.cpp:584-601`). It takes item 545 from the owner's bag (`skill.cpp:3561-3564`), ends Bite Scar and is aimed at the owner (`unit.cpp:2176-2186`). Mental Charge is a full heal (pre-renewal), then VIT +30·lv and INT +20·lv, with the DEF/MDEF follow-ups (`status.cpp:6033-6079`), and 10 HP/SP on expiry. Urgent Escape is rightly skipped (walk speed only).
- **Amistr.** Castling has a 20·lv % chance and `unit_changetarget_sub`. Defense gives the owner VIT +2·lv and the homunculus DEF. Adamantium Skin adds DEF after the cap and max HP +2·lv %. Blood Lust adds 20+10·lv % attack and has a 9·lv % chance to heal 20% of the damage (`battle.cpp:1980,4381`).
- **Filir.** Moonlight's ratio and hit counts, Flitting, Accelerated Flight, and S.B.R.44 (needs intimacy 4.00 or more, `skill.cpp:1010`, and sets intimacy to 1.00) all match.
- **Vanilmirth.** Caprice's random bolt, Chaotic Blessings' chance tables and random level with self fallback, Instruction Change, and Self-Destruction (`battle.cpp:6535`; needs intimacy 450.00) all match.
- **Skill tree.** A point every 3rd level, the intimacy threshold compared with `<`, `RequireEvolution`, and the max levels and prerequisites all match.
- **SP rule.** A skill needs SP strictly above its cost (`skill.cpp:3605-3609`).

**Mercenary: verified.**
- **Data rows.** The per-row skills and levels match `db/mercenary_db.yml` for all 44 mercenaries (checked with a script).
- **Skills that match their `skills/mercenary/*.cpp` file:** Bash, Magnum Break, Bowling Bash, Parrying, Reflect Shield, Berserk, Double Strafe, Arrow Shower, Charge Arrow, Sharp Shooting, the traps, Pierce, Brandish Spear, Spiral Pierce, Crash, Provoke, Decrease AGI, Lex Divina, Kyrie, Blessing, Increase AGI, Sight, Auto Berserk, Auto Guard, Defender, Quicken (motion cap `status.cpp:6422-6430`) and the six cures.
- **Scapegoat.** It heals the owner by the mercenary's HP. The mercenary dies, also when the owner is down, and loses 1 loyalty (`mercenary.cpp:313-316`). It is off by default.
- **Magnum Break.** It asks for its HP but does not take it, for players and mercenaries alike (`skill_consume_hpspap`, `skill.cpp:3531-3541`; player path `:9627`).
- **Turn order.** Refusals (HP, target, cooldown) happen before SP is spent, so a refused skill is skipped, not looped.
- **Builder's calls.** The turn orders and the four new tunables are builder's calls marked OWNER TO CONFIRM in `tuning.ts:295-314`, which A2.7 requires.

## Part 3 — contract Part A, save, hygiene, UI

| Check | Result |
|---|---|
| A2.1 pure / deterministic | PASS: no `Math.random`, `Date.now`, `new Date`, timers, `fs` or React in the game-core lines added. Rolls go through `ctx.rng`. |
| A2.3 integer maths | PASS: every division in the new formula code is wrapped in `Math.trunc` (multiply first, then truncate, as in C). |
| A2.4 / A2.6 data through `GameData`, no script text | PASS |
| A2.5 plain-JSON state | PASS: the new fields are numbers and strings only. |
| A2.7 tunables in `tuning.ts` with who chose them | PASS: 5 new entries, all builder's call / owner to confirm. |
| A9 extra fields optional | PASS: `Character.clothesColor?` and `RuleAction.pick?`. Every reader defaults them (`?? 0` or an `undefined` check). |
| Save v4, old saves load | PASS: `CURRENT_SAVE_VERSION` is 4. The only validator change, `clothesColorProblem`, accepts the field being absent. `SELF_TEST_EXPECTED` / `SAVE_PROOF_EXPECTED` are untouched. No `supabase/` change. |
| No client files, generated data or secrets | PASS: no binary in the range. `.gitignore` covers `assets-out/`, `packages/game-data/data/`, `apps/mobile/assets/game/`, `secrets/`, `.env*` and `PAT`. The only token strings are test placeholders. |
| Look A on Fight only, Look B on lists | PASS: `LookScope surface="fight"` is used only by `app/(tabs)/fight.tsx`. The new Look, Homunculus and Mercenary cards inherit `lists`. `CreateCharacter.tsx:86` is now `lists` (closes M7). |
| Mercenary window read only; homunculus Learn uses the engine's refusal | PASS but for L-2 |

## Findings

### Fix before this goes on

**B1 (medium). A homunculus's MATK rolls a spread; the reference uses max MATK as min.**
- **Where:** `packages/game-core/src/companions/combatant.ts:110,165`, `packages/game-core/src/statuses/homunculus.ts:104`. The code dates from `b82acd0` (stage 6 Task 4); Caprice in this batch is its first real reader.
- **Reference:** `conf/battle/homunc.conf:20` sets `hom_setting: 0x3D`, which includes `HOMSET_SAME_MATK` (0x20, `homunculus.hpp:169`). `status.cpp:6259` and `:6321` then set a homunculus's min MATK to its max.
- **Scenario:** a Vanilmirth with 60 INT has MATK 132..204 in the code. In the reference it is 204..204, so every Caprice bolt deals less on average than it should.
- **Fix wanted:** for a homunculus, set `matkMin = matkMax` in all three places, as a named constant tied to `hom_setting` (or a `tuning` entry citing `homunc.conf`).
- **Test:** check that `matkMin === matkMax` at creation and under Mental Charge. The current Change test checks only `matkMax`.

**B2 (medium, older code now reached by mercenaries). Devotion allows a 15-level gap; the reference default is 10.**
- **Where:** `packages/game-core/src/skills/second/crusader.ts:41,44,46` (`<=15`, `>15`; the comment says "devotion_level_difference=15 (battle.cpp defaults)").
- **Reference:** `conf/battle/skill.conf:206` and `battle.cpp:8469` both set `devotion_level_difference` to 10. It is used by `swordman/sacrifice.cpp` and `mercenary/mercenary_sacrifice.cpp:27-29`.
- **Scenario:** a level 60 Crusader, or a Devotion mercenary (M_DOPPELGANGER, M_YGNIZEM, Lancer rows 03/07/10), devotes an ally 12 levels away. The reference refuses.
- **Fix wanted:** use 10, from one named constant used in both checks. Fix the comment.
- **Test:** a gap of 10 is accepted and a gap of 11 is refused, for a Crusader and for a mercenary on its owner.

**B3 (medium, builder's call). A mercenary with Berserk casts it on its first turn and then has no SP.**
- **Where:** `packages/game-core/src/companions/mercenary-turn.ts:46` (`MS_BERSERK` in `ON_SELF`, group 4, ahead of every damage skill).
- **Reference:** SC_BERSERK sets SP to 0 when it starts (`status.cpp:13248-13252`), and `lord-knight.ts` does the same.
- **Scenario:** the Swordman 10 row (Quicken, Bowling Bash, Bash, Berserk) Berserks at once and never uses Bowling Bash or Bash during the 5 minutes.
- **Fix wanted:** move Berserk after the damage skills, or use it only below an HP percent, as a tunable. This is the owner's call, since the order is already marked OWNER TO CONFIRM; list it in the owner questions.

### Lows (fix when convenient)

- **L-1** `apps/mobile/src/screens/away/summary-text.ts:130`
  - Problem: "is now a ${job}" and "reborn as a ${job}" always use "a". This gives "a Acolyte", "a Archer", "a Assassin" and "a Alchemist".
  - Fix: pick "an" before a vowel, and add a test with Acolyte.
- **L-2** `apps/mobile/src/screens/character/companion-view.ts:177`
  - Problem: Learn is enabled for a dead homunculus. The engine then refuses it (`homunculus-skills.ts:98`), so the player sees a refusal.
  - Note: the reference refuses only a vaporized homunculus (`homunculus.cpp:453-454`), so the engine's refusal is itself a builder's choice.
  - Fix: either allow learning while dead (as the reference does), or disable the button with the note "is dead".
- **L-3** `companions/mercenary-turn.ts:103-105`
  - Problem: Decrease AGI and Lex Divina are recast every turn on a monster the status never lands on (Boss or immune), until SP runs out.
  - Fix: skip targets the status cannot land on (the same resistance check `applyStatus` uses), or remember one failure per target.
- **L-4** `companions/mercenary-turn.ts:30-31` (group 6)
  - Problem: the first damage skill in the data row is used every turn until SP is gone, and traps are laid every turn with no check for an existing one.
  - Fix: no loop, since SP and delay gate it. Note it in the owner questions with B3.
- **L-5** `skills/pipeline.ts:266`
  - Problem: the cast-end re-check is `sp < cost`, but companions need `sp > cost` (`skill.cpp:3605-3609`, re-run at `:5063`). A companion whose SP falls to exactly the cost mid-cast still lands the skill.
  - Fix: use the strict check for `homunculus` and `mercenary` casters.
- **L-6** `RulesTab.tsx:38`, `SkillsTab.tsx:27`
  - Problem: the L6 reset effects duplicate the `key={id}` remount in `CharacterScreen.tsx:75`.
  - Fix: delete them, or say in a comment that they are a safety net.
- **L-7** Homunculus passives:
  - Problem: Adamantium Skin and Brain Surgery do not raise HP/SP regen (`status.cpp:5346-5355`), and rest regen for companions is generic.
  - Fix: fold them into the companion rest share, or list them as left out.
- **L-8** `skills/mercenary.ts:107-110`
  - Problem: the comment says the damage rules read Watk_Element for a mercenary. `combat/physical.ts:131` reads it for players only, which is right (`battle.cpp:3754-3764`).
  - Fix: correct the comment.
- **L-9** `skills/mercenary.ts:88-89` (Magnificat)
  - Problem: the status goes to every ally. The reference gives it to the mercenary and the owner's party (`mercenary_magnificat.cpp:12-24`).
  - Fix: limit it to the mercenary and its owner's party; in an idle party that is the same set, so a comment is enough.
- **L-10** Release tooling:
  - `tools/release/fingerprint.mjs:15`: a V3.0 and a V3.1 signer line for the same certificate (after a key rotation) fails as "multiple signers". Dedupe the digests first.
  - `apps/mobile/plugins/limited-read-file.test.ts`: covers only the happy path. Add a rejecting read with queued waiters.
  - `build-android.mjs`: the `--no-update-token` gate has no test.
- **L-11** `companions/homunculus-skills.ts:33-34,60-61`
  - Problem: intimacy and prerequisites are re-checked on each learn. The reference unlocks a skill once and keeps it raisable (`homunculus.cpp:327-356`). This only matters right after evolution, when intimacy resets.
  - Fix: note it as left out, or keep the unlock.
- **L-12** Homunculus test gaps (`skills/homunculus.test.ts`): add exact-number tests for:
  - Moonlight (only checked as a ratio)
  - S.B.R.44 above level 1 and with DEF
  - Chaotic Blessings at levels 2-5
- **Info:**
  - `save/validate.ts:166`: a `null` clothesColor makes the save invalid. Old saves never have it, so this is fine.
  - `ListRow.tsx:56`: `aria-selected` on a button predates this batch.
  - Self-Destruction hitting every monster at once, and Castling without the swap, are documented abstractions.

## Owner questions raised by this batch

1. **Companion turn orders** (`homunculus-turn.ts`, `mercenary-turn.ts`) and the four tunables in `tuning.ts:295-314`: are the builder's orders OK? In particular, where should Berserk go (B3), and should damage skills rotate (L-4)?
2. **Learning while dead:** should a dead homunculus be able to learn skills, as in the reference (L-2)?

**Owner answers, 2026-11-25:** (1) orders approved as built; (B3) mercenary Berserk off by default (`tuning.mercenaryUsesBerserk`); (L-4) a mercenary lays a trap only when none of its traps is active, no rotation of damage skills; (2/L-2) a dead homunculus cannot learn: Learn disabled with the reason, engine refusal kept.
**L-7 (owner, 2026-11-25):** done — homunculus rest regen now follows Adamantium Skin (HP × (100 + 5·lv)%) and Brain Surgery (SP × (100 + 3·lv)%), `restCompanions`, status.cpp:5346-5355. L-11 stays documented (needs a save change).
