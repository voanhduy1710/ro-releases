# RO Idle UX overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Fight the real home, give every screen one flat chrome around the real RO art, and remove the
start-of-game dead ends, without changing any game rule.

**Architecture:** All work is in `apps/mobile` (screens, `src/ui` kit, `src/audio`, scripts) plus one new section in
`tools/asset-extract`. New shared chrome components live in `apps/mobile/src/ui/` and are shown in the kit gallery
(`/kit`) before screens use them. Screen logic that decides text goes in small pure `*-view.ts` / `*-rows.ts`
files with unit tests; components stay thin and get `*.render.test.tsx` tests. Commands go through the existing
`dispatch` / `useSend` / `useSendConfirm`; no new game-core command.

**Tech Stack:** Expo 58 / React Native 0.88 / react-native-web, expo-router tabs, zustand, Skia scene, vitest +
happy-dom + @testing-library/react (render tests), pnpm workspace.

**Spec:** `C:\Users\Administrator\.orca\bots\nguye-t\memory\ux-overhaul-plan.md` (merged plan + owner decisions),
with `review-ux-fable-5.2.md`, `review-ux-gpt-sol-6.2.md`, `review-fable-5.2.md` (bugs table, quick wins) in the same
folder. Owner scope additions of 2026-12-11 are folded in below (marked **[add]**).

## Global Constraints

- 5 bottom tabs, names unchanged: Fight, Party, Character, Storage, More. Map is a bottom sheet opened from Fight's
  action row (Map · Town · Rules · Bosses). Roster moves to Character.
- One look: real RO art and RO windows (`Window`, `EquipStatusWindow`, sprites, item icons, minimap, scene) stay
  exactly as they are. Tabs, chips, sheets, popups, buttons, strips, badges, toasts get one flat style from
  `apps/mobile/src/ui/theme.ts` tokens, the same on every surface.
- The exe stays phone-shaped; do not touch `apps/desktop`. No wide layout.
- No power number, no offline time bank, offline rewards = online rewards. Goal strip is guidance only, no rewards.
- No game rule or balance change. `packages/game-core` stays untouched unless a pure, deterministic display helper
  is needed.
- Do not touch (another worker, branch `rule-fixes`): `apps/mobile/src/store/catch-up.ts`, `apps/mobile/src/store/away.ts`,
  job-change keep-party logic, starting rest % / First Aid rules. Edits to job-change UI text and away *display* stay
  minimal so the branches merge cleanly.
- Spacing only 4/8/12/16/24; text never under 12; every colour from `theme.ts`; touch targets ≥ 44 × 44 dp, 8 dp
  apart; one primary action per sheet; bottom sheet for pickers, `Popup` only for confirms/short messages (≤ 2 buttons).
- Motion 100–150 ms and none at all when Settings → Reduce animations (`useVisualPreferences().reduceAnimations`) is on.
- Player-facing place names never carry the map code (`"Training Ground 1"`, not `"Training Ground 1 (new_1-3)"`);
  the code shows only in the map detail.
- Sound cues follow the Sound switch; cue files are extracted to the git-ignored `assets-out` and never committed.
- Tests must be silent: browser with `--mute-audio` or Music off in the test profile only; never change default
  audio settings. Fresh web profile; never touch real saves.
- Commits: plain messages, no Co-Authored-By, no AI attribution. Never push to main, never force push.

## Review Focus

1. **Party switch while a sheet is open** — the Map sheet / Town confirm act on the party they were opened for, not
   the newly watched one. Test in Task 3.3 (`partyId` captured at open).
2. **Town / Go here during a fight or a trip** — the fight-loss confirm must appear whenever `sendLosesFight` says so,
   from every entry point (Fight Town button, Map sheet, Job "Farm" shortcut, Welcome back actions). Tests in 0.1, 0.3, 6.2.
3. **Many parties / long names at 360 px** — chip row scrolls, place line one line with ellipsis, action row never
   wraps. Render tests with 12 parties and a 24-char name in 2.5.
4. **Sell loot never sells protected items** — cards, equipment, refined/carded pieces, items a chosen job still
   needs; zero eligible items shows a disabled button with the reason. Tests in 5.3.
5. **Sound cue flood after catch-up** — hundreds of level-ups/drops replayed at once must play at most one cue per
   kind per 2 s and nothing while `away.done === false`. Test in 8.4.

---

## Phase 0 — Correctness: no dead ends

### Task 0.1: Town button for the watched party

**Files:**
- Create: `apps/mobile/src/screens/travel/TownButton.tsx`, `apps/mobile/src/screens/travel/town-view.ts`
- Create: `apps/mobile/src/screens/travel/town.render.test.tsx`, `apps/mobile/src/screens/travel/town-view.test.ts`
- Modify: `apps/mobile/src/screens/fight/FightHeader.tsx` (replace `CityWarp` with `TownButton`),
  `apps/mobile/src/screens/party/PartyDetail.tsx` (add `TownButton` next to Resume)

**Interfaces:**
- Produces: `townAction(state: GameState, data: GameData, partyId: PartyId): TownAction` where
  `type TownAction = { kind: 'cityList' } | { kind: 'home'; town: string } | { kind: 'none'; reason: string }`.
  `cityList` when `cityAccessProblem(data, party) === null` (party stands in a town → existing Kafra list);
  `home` when the party is in a field / training ground / travelling to a map → `setPartyMap(map: null)` sends it
  to `party.town`; `none` when it is already in or heading to its town ("Already in <town>") or has no members.
- Produces: `TownButton({ partyId, label?: string, testID?: string })` — `cityList` opens the existing `CityWarp`
  popup (refactor `CityWarp` to accept `open/onClose` props and render no button, keep its city list);
  `home` runs `useSendConfirm().ask(\`Sending ${party.name} to ${townName}\`, sendLosesFight(party, null), send)`
  with `send = () => dispatch({ kind: 'setPartyMap', partyId, map: null })`; `none` → button disabled,
  `accessibilityHint` = reason. testID default `town`.

- [ ] Step 1: tests in `town-view.test.ts`: party in `prt_fild08` → `{kind:'home', town:'prontera'}`; party idle in
  Prontera → `cityList`; party travelling to town → `none` with "Already"; party on `new_1-3` → `home`.
  Render test: fighting party → tap Town → dialog "Lose the fight?" shows; Cancel → no dispatch; Send → state
  `targetMap === null`.
- [ ] Step 2: run `pnpm vitest run apps/mobile/src/screens/travel` → FAIL.
- [ ] Step 3: implement; mount in FightHeader (label "Town") and PartyDetail.
- [ ] Step 4: tests PASS; `pnpm typecheck` clean.
- [ ] Step 5: commit `Add Town button for parties in a field`.

### Task 0.2: Shared "go here" flow with the training-ground warning

**Files:**
- Create: `apps/mobile/src/screens/map/use-go-here.tsx`, `apps/mobile/src/screens/map/go-here.test.ts`,
  `apps/mobile/src/screens/map/go-here.render.test.tsx`
- Modify: `apps/mobile/src/screens/map/MapDetailPopup.tsx` (use the hook instead of its own confirm)

**Interfaces:**
- Produces (pure, in `use-go-here.tsx` or a sibling `go-here.ts`): `leavesTrainingGround(party: Party, map: string): boolean`
  — true when `party.location` (or its travel origin) matches `/^new_1-[1-4]$/` and `map` does not. And
  `trainingWarning(state, data, party): string` = `"You cannot come back to the training ground."` plus, when a member
  has a job goal whose hand-in items drop on the training maps, `" <Job> needs <n> <Item> and … — they drop here."`
  (use `requirementLines`/`checklist` from `screens/character/job-change-view.ts`; omit the sentence when none).
- Produces: `useGoHere(): { go(partyId: PartyId, map: string, placeName: string, after?: () => void): void; popup: ReactNode; error: string | null }`.
  Order: training warning popup (title "Leave the training ground?", buttons Cancel / Leave) → then
  `useSendConfirm().ask(...)` fight-loss confirm → `dispatch(setPartyMap)`. Refusal text lands in `error`.

- [ ] Step 1: tests: `leavesTrainingGround` true for `new_1-3 → pay_fild03`, false for `new_1-3 → new_1-4`,
  false for `prt_fild08 → pay_fild03`. Render: Go here from training ground shows "Leave the training ground?";
  Leave + no fight → party targetMap = `pay_fild03`; Cancel → unchanged.
- [ ] Step 2: FAIL. Step 3: implement, switch MapDetailPopup to it. Step 4: PASS + typecheck.
- [ ] Step 5: commit `Warn before a party leaves the training ground`.

### Task 0.3: Job "Farm" shortcut asks the same confirms

**Files:** Modify `apps/mobile/src/screens/character/JobChangeCard.tsx:149-152`; test in
`apps/mobile/src/screens/character/jobchange.render.test.tsx`.

**Interfaces:** Consumes `useGoHere()` from 0.2. The Farm button calls `go(party.id, spot.map, spot.name)`; render
`popup` in the card.

- [ ] Step 1: render test: character's party fighting (encounter set) → tap Farm → "Lose the fight?" dialog; no
  state change until Send. Step 2: FAIL. Step 3: implement. Step 4: PASS. Step 5: commit
  `Ask the fight-loss confirm from the job Farm shortcut`.

### Task 0.4: 44 dp stat raise buttons

**Files:**
- Create: `apps/mobile/src/screens/character/StatRaiseButtons.tsx`, `apps/mobile/src/screens/character/stat-raise.render.test.tsx`
- Modify: `apps/mobile/src/screens/character/StatusTab.tsx` (render under the Equip window when status points > 0),
  `apps/mobile/src/screens/character/EquipStatusWindow.tsx` (arrows become display only: drop the `Pressable`
  `raise-<stat>`; keep the `arw_up` art exactly)

**Interfaces:**
- Produces: `StatRaiseButtons({ character: Character, perPress: 1 | 10, onRaise(stat: StatName): void })` — 3 × 2
  grid, each cell ≥ 44 × 44 dp, label `"STR +"` and muted `"costs 3"`, disabled with `accessibilityHint` when not
  affordable; testIDs `raise-str` … `raise-luk` (keep the old ids so existing tests keep working). StatusTab passes
  its existing `raise(stat)`.

- [ ] Step 1: render test: each button height ≥ 44 (style `minHeight`), tapping `raise-str` sends one `raiseStat`
  (×10 sends `affordableRaises` count). Step 2: FAIL. Step 3: implement. Step 4: PASS; existing
  `skills.render.test` / status tests still pass. Step 5: commit `Raise stats with 44 dp buttons`.

### Task 0.5: Small text bugs and dev start **[add]**

**Files:** `apps/mobile/src/screens/fight/feed-text.ts` (+test), `apps/mobile/src/screens/character/job-change-view.ts`
(+test), `apps/mobile/src/screens/character/RuleEditor.tsx` (+`rules.render.test.tsx`),
`apps/mobile/src/screens/roster/Roster.tsx` (+test), `apps/mobile/scripts/expo-web.mjs`, `docs/dev-setup.md`

- Log time (`minutesText`, bug 13): clock time of the game clock as `HH:MM` in local time
  (`new Date(atMs)` formatted `en-GB` 2-digit hour/minute) instead of minutes since start. Test: `atMs` of 13:05 → `"13:05"`.
- Job countdown (`waitText`, bug 10): round **down** to whole minutes after the first, so 3,600,000 ms and
  3,659,999 ms → `"1 h left"`; 3,660,000 → `"1 h 1 min left"`; under 1 min → `"under 1 min left"`. Tests.
- New rule popup (bug 14): "Choose which skill to use." shows only after the player tried Save once
  (`attempted` state). Render test: open "+ Add rule" → no red text.
- Roster "+ New" tile (bug 15): when `creationProblem(state) !== null` the tile is disabled and shows the reason on
  the tile; tapping does nothing. Test.
- Dev start **[add]**: `expo-web.mjs` runs `pnpm data:import` first when
  `packages/game-data/data/element-table.json` (path the bundle imports) is missing, printing one line. Document in
  `docs/dev-setup.md`. Verify by temporarily renaming the file in a scratch copy is NOT needed; unit-test the
  `needsDataImport(rootDir): boolean` helper exported from a small `scripts/data-ready.mjs` with vitest.
- [ ] Steps: failing tests → implement → PASS → commit `Fix small text bugs and run data import on web start`.

**Phase 0 end:** whole-branch Opus review of phase 0, fix, push branch, open draft PR.

---

## Phase 1 — Tokens and shared components (kit gallery first)

### Task 1.1: Tokens

**Files:** `apps/mobile/src/ui/theme.ts`, `apps/mobile/src/ui/theme.test.ts`

**Interfaces (Produces):**
- `spacing` gains `xxl: 24` (existing keys kept; new code uses `sm`…`xxl` only).
- `colors` gains: `warn: '#8a5a00'`, `warnBg: '#fff3d6'`, `badBg: '#fde8e6'`, `goodBg: '#e3f4e6'`, `infoBg: '#e6edfb'`,
  `chip: '#ffffff'`, `chipSelected: '#234b90'`, `chipBorder: '#98a8cf'`, `sheet: '#ffffff'`, `grab: '#c8d0e6'`,
  `focus: colors.accent`, `toast: '#19243c'`, `banner: '#7a8dc0'` (moved from `ActivityBanner.tsx`), and every other
  hard-coded hex found by `grep -rn "#[0-9a-fA-F]\{3,8\}" apps/mobile/src/screens apps/mobile/src/ui --include=*.tsx`
  outside `theme.ts` (name each by role; element chip colours as `element.<name>`).
- `TextKind` gains `'display'` (20/26 bold); `title` becomes 16/22 bold. Nothing under 12.
- `radius = { card: 4, chip: 14, sheet: 10 } as const`; `motion = { sheetMs: 150, fadeMs: 100, toastMs: 2500 } as const`.
- [ ] Test: every `textSizes` fontSize ≥ 12; `spacing` new keys; a test that greps `src/ui` and `src/screens` `.tsx`
  files for `#hex` literals and fails if any remain outside `theme.ts` (allow-list `render/` art code only).
- [ ] Commit `Add design tokens and move colours into theme`.

### Task 1.2: Sheet

**Files:** Create `apps/mobile/src/ui/Sheet.tsx`, `apps/mobile/src/ui/sheet.render.test.tsx`

**Interfaces:** `Sheet({ visible: boolean; title: string; onRequestClose(): void; children: ReactNode;
footer?: ReactNode; height?: 'auto' | 'full'; testID?: string })` — scrim (`colors.scrim`), panel from the bottom
(`radius.sheet` top corners), grab bar, title row with a 44 dp "Close" (×) button, scrolling body, sticky footer
above the safe-area inset. Slides `motion.sheetMs` unless `reduceAnimations`. `role="dialog"`, Escape closes on web,
scrim tap closes. Returns null when not visible (as `Popup`).
- [ ] Tests: renders dialog with title; scrim press & Close call `onRequestClose`; footer rendered outside the
  scroll body; `reduceAnimations` → no animated style. Commit `Add Sheet`.

### Task 1.3: SegmentedTabs

**Files:** Create `apps/mobile/src/ui/SegmentedTabs.tsx` (+render test); modify `apps/mobile/src/ui/Tabs.tsx` to
render `SegmentedTabs variant="underline"` for both looks (keeps its props, so every screen switches at once).

**Interfaces:** `SegmentedTabs({ items: { key: string; label: string; badge?: number | null; testID?: string }[];
activeKey: string; onSelect(key: string): void; variant?: 'underline' | 'segment' })` — one row, horizontal
scroll, never wraps, items ≥ 44 dp high, `accessibilityRole="tab"` + selected state, `Badge` (1.4) when `badge > 0`.
- [ ] Tests: 5 items render in one row container (`flexWrap` not `wrap`); selected item has
  `aria-selected=true`; badge text "81" shown. Existing render tests using `Tabs` still pass. Commit `Add SegmentedTabs`.

### Task 1.4: Chip and Badge

**Files:** Create `apps/mobile/src/ui/Chip.tsx`, `apps/mobile/src/ui/Badge.tsx`, `apps/mobile/src/ui/chip.render.test.tsx`

**Interfaces:** `Badge({ count?: number; label?: string; tone?: 'bad' | 'warn' | 'info' })` — returns null for
`count <= 0`; shows `99+` above 99. `Chip({ label: string; selected?: boolean; tag?: { text: string; tone: 'bad' | 'warn' | 'good' | 'info' };
badge?: number; icon?: ReactNode; onPress?(): void; disabled?: boolean; testID?: string })` — 44 dp high,
`radius.chip`, flat.
- [ ] Tests: Badge null at 0, "99+" at 120; Chip selected state, tag text, press. Commit `Add Chip and Badge`.

### Task 1.5: Strip and EmptyState

**Files:** Create `apps/mobile/src/ui/Strip.tsx`, `apps/mobile/src/ui/EmptyState.tsx`, `apps/mobile/src/ui/strip.render.test.tsx`

**Interfaces:** `Strip({ tone: 'info' | 'warn' | 'bad' | 'good'; text: string; detail?: string;
actions?: { label: string; onPress(): void; testID?: string }[]; onPress?(): void; testID?: string })` — one line
min 44 dp, at most 2 actions (throws in dev if more), text ellipsis 1 line. `EmptyState({ text: string;
action?: { label: string; onPress(): void; testID?: string } })`.
- [ ] Tests: two actions render, three throws; EmptyState sentence + button. Commit `Add Strip and EmptyState`.

### Task 1.6: Toast

**Files:** Create `apps/mobile/src/ui/toast-store.ts`, `apps/mobile/src/ui/Toast.tsx`, `apps/mobile/src/ui/toast.test.ts`;
modify `apps/mobile/app/_layout.tsx` (mount `<ToastHost />` beside `<SaveNotices />`).

**Interfaces:** `showToast(text: string, tone?: 'info' | 'good' | 'bad'): void`, `toastStore` (zustand vanilla:
`{ current: { id: number; text: string; tone } | null }`), `ToastHost()` — bottom, above the tab bar, auto-hides after
`motion.toastMs`, newest replaces older, `accessibilityLiveRegion="polite"`, no motion under reduce animations.
- [ ] Tests (fake timers): show → visible; after 2,500 ms → null; second show replaces first. Commit `Add Toast`.

### Task 1.7: One flat chrome + kit gallery

**Files:** `apps/mobile/src/ui/Button.tsx`, `Popup.tsx`, `TabBar.tsx`, `Scroller.tsx`, `KitGallery.tsx`, `KitSection.tsx`
(+ existing render tests)

- `Button`: one flat style from tokens for both looks (bg `buttonFlat`, border `buttonFlatBorder`, pressed
  `buttonFlatPressed`, disabled tokens, radius `card`, ≥ 44 dp). The `variant` prop stays accepted but no longer
  switches to bevel art.
- `Popup`: flat panel (`radius.sheet`), no bevel art, title row `title` kind, ≤ 2 buttons; body scroll gets
  `spacing.md` padding; **no black focus outline** (bug 8): `Scroller`/popup scroll boxes use `outlineStyle: 'none'`
  and show a `colors.focus` ring only on keyboard focus (`:focus-visible` on web via `focusable` + style).
- `TabBar`: keeps the client menu icons; flat background token; `items[].badge?: number` drawn with `Badge`.
- RO windows (`Window`, `TitleBar`, `EquipStatusWindow`, `FrameArt`) unchanged.
- `KitGallery` / `KitSection`: one section per new component (Sheet open button, SegmentedTabs both variants, Chips
  with tags, Badges, Strips in 4 tones, Toast button, EmptyState) on the flat style.
- [ ] Tests: existing ui render tests updated; KitSection renders every new component's testID. Web check `/kit` at
  360 px. Commit `One flat chrome for buttons, popups, tabs`.

**Phase 1 end:** Opus whole-branch review; screenshots of `/kit` and every tab at 360 × 800 and 450 px.

---

## Phase 2 — Fight home

### Task 2.1: Readable place names **[add]**

**Files:** `apps/mobile/src/data/map-names.ts` (+test), `apps/mobile/src/screens/fight/Minimap.tsx` (+`minimap.render.test.tsx`)

**Interfaces:** `mapPlaceName(code: string): string` — the name without the code (falls back to the code when no
name). `mapDisplayName` keeps its current `"Name (code)"` output for map detail only. Replace player-facing uses
(FightHeader, banner-text callers, CityWarp, summary placeName, party rows, job hints) with `mapPlaceName`;
`Minimap` label uses `mapPlaceName` too (bug 12).
- [ ] Tests: `mapPlaceName('new_1-3') === 'Training Ground 1'` (whatever the table gives, no `(`); minimap label has
  no `_`. Commit `Show readable place names`.

### Task 2.2: Goal view

**Files:** Create `apps/mobile/src/screens/fight/goal-view.ts`, `goal-view.test.ts`

**Interfaces:** `goalOf(state: GameState, data: GameData, party: Party, placeName: (map: string) => string): Goal | null`
with `interface Goal { key: string; text: string; progress: string | null; target: GoalTarget }` and
`type GoalTarget = { tab: 'character'; sub: 'status' | 'skills' | 'equipment'; characterId: string } | { sheet: 'map' } | { tab: 'storage' }`.
Leader = first member. First that applies:
1. unspent status points → `"Spend 81 status points"` → status
2. unspent skill points → `"Learn skills (6 points)"` → skills
3. Novice job level < 10 → `"Reach job level 10"`, progress `"7 / 10"`
4. Basic Skill < 9 → `"Learn Basic Skill 9"` → skills
5. job goal set, missing hand-in item → `"Collect 7 more Clover"` (from `checklist`) → map sheet
6. Novice, no job goal → `"Choose a job in town"` → status
7. otherwise base level → `"Reach base level <n+1>"`, progress `"38%"`.
Pure; no rewards.
- [ ] Tests: one per rule with fixture characters (reuse `store/roster-fixture.ts` or `createGameStore`).
  Commit `Add Fight goal view`.

### Task 2.3: Earnings line

**Files:** Create `apps/mobile/src/screens/fight/earnings-view.ts` (+test), `apps/mobile/src/screens/fight/EarningsLine.tsx`

**Interfaces:** `earningsOf(party: Party, state: GameState, data: GameData): Earnings | null` →
`{ baseExpPerHour: number; jobExpPerHour: number; killsPerHour: number; levelInMs: number | null }` from
`partyExpPerHour` (`party-rows.ts:32`) and `party.background.rates.killsPerHour`; null when not measured.
`EarningsLine({ partyId })` — one 32 dp line `"Base 1,240/h · Job 610/h · 85 kills/h · level in 31 min"`,
tap collapses to `"Earnings ▸"` (local state); "Measuring…" when null.
- [ ] Tests: sums, null case, `levelInMs` from exp to next level / rate. Commit `Add earnings line`.

### Task 2.4: Monster names and exp numbers **[add]**

**Files:** `apps/mobile/src/screens/fight/FightScene.tsx` (+`scene.render.test.tsx`), `StatusRow.tsx`,
`CompactStatusGrid.tsx`, `member-view.ts` (+test)

- Monster name (from `data.monster(id).name`) in `small` text under each monster's HP bar; one line, clipped to the
  sprite's slot width.
- `expBarText(current: number, next: number): string` in `member-view.ts` → `"540 / 1,420 · 38%"`; shown beside the
  base exp bar in `StatusRow` (full rows only; compact grid shows `38%`).
- [ ] Tests: text format, name rendered for a scene monster. Commit `Name monsters and number the exp bar`.

### Task 2.5: Fight home layout

**Files:**
- Create: `apps/mobile/src/screens/fight/PartyChips.tsx`, `ActionRow.tsx`, `GoalStrip.tsx`, `fight-home.render.test.tsx`
- Modify: `FightScreen.tsx`, `FightHeader.tsx` (becomes the one place line), `PartySwitcher.tsx` (deleted or
  replaced by `PartyChips`), `apps/mobile/src/screens/character/CharacterScreen.tsx` (read `tab` route param)

Layout top → bottom: `PartyChips` (always shown; chip = party name + state tag: Fighting / Resting / Travelling /
Held (bad) / In town; zeny purse at the right) · place line (`mapPlaceName`, one line, + "· 3 members", travel
`"→ Payon Field 03 · 3 min"`) · `GoalStrip` · `ActivityBanner` · scene · `EarningsLine` · Party window · Log window
(2 lines min) · `ActionRow`.
- `GoalStrip({ party })`: held → `Strip tone="bad"` text "Held in <town> after 3 wipes", actions Resume
  (`resumeParty`, toast) and Change map (opens Map); otherwise goal → `Strip tone="info"` with progress, tap goes to
  `goal.target` (`router.push('/character?tab=skills&id=<id>')`, Map sheet, `/storage`).
- `ActionRow({ partyId })`: four 48 dp buttons Map · Town · Rules · Bosses. Map opens `<Sheet>` with
  `<MapScreen partyId>` (replaced by MapSheet in 3.3); Town = `TownButton` (0.1); Rules →
  `/character?tab=rules&id=<leader>`; Bosses → `/bosses`.
- Removed: ‹ › arrows, `+ New` (stays on Party/Roster), lock-reasons line, full-width "MVP boss hunts".
- `CharacterScreen`: `useLocalSearchParams<{ tab?: string; id?: string }>()` selects sub-tab and character.
- [ ] Render tests: no `party-previous`, `fight-bosses`, reasons text; action row has 4 buttons with testIDs
  `action-map|town|rules|bosses`; held party shows Resume and pressing it dispatches `resumeParty`; 12 parties +
  24-char name: chips container horizontal scroll, place line `numberOfLines={1}`.
- [ ] Commit `Make Fight the home: chips, place line, goal strip, action row`.

**Phase 2 end:** Opus review; play fresh character 360 × 800 and 450 px: fighting, travelling, held (debug fixture),
two parties; screenshots.

---

## Phase 3 — Map sheet and Party tab (parallel with 4 and 5)

### Task 3.1: Map rows nearest-first **[add]**

**Files:** `apps/mobile/src/screens/map/map-rows.ts` (+test), `MapRowItem.tsx`

**Interfaces:** `MapRowsInput` gains `sort?: 'near' | 'area'` (default `'near'`: route minutes ascending, then
difficulty easy→deadly, then name) and `suited?: boolean` (only `easy`/`fair` for the leader). `MapRow` rows show
up to 3 monster sprites (`SpriteView` / existing monster icon), place name (no code), `"2 maps · 4 min"`, level
range, one difficulty tag (Chip tag).
- [ ] Tests: from `prt_fild08`, first row is the nearest map; `suited` drops `hard`/`deadly`; area sort unchanged
  behaviour. Commit `Sort maps nearest first`.

### Task 3.2: Map detail sheet with all drops, chances, exp at rate **[add]**

**Files:** `apps/mobile/src/screens/map/map-details.ts` (+test), `MapDetailPopup.tsx` → `MapDetailSheet.tsx`

**Interfaces:** `MonsterFacts` gains `drops: { itemId: number; name: string; chance: string; card: boolean }[]` (all
drops, chance via `chanceText` from `job-change-view.ts`, rate-adjusted by `state.account` drop rate if one exists —
display only) and `expAtRate: { base: number; job: number }` (base × `expRate`); behaviour tag
(aggressive/assist/passive from mode flags). Sheet: header place name + code + minimap; warnings (training ground,
fight loss) from 0.2 text; monster rows; footer "Go here · 4 min" via `useGoHere` and "Add to roam".
- [ ] Tests: Poring on `prt_fild08` has every drop listed with `%`, `expAtRate.base === base × rate`. Commit
  `Map detail sheet with drops, chances and exp at rate`.

### Task 3.3: Map sheet

**Files:** Create `apps/mobile/src/screens/map/MapSheet.tsx`, `map-sheet.render.test.tsx`; modify
`MapScreen.tsx` (body reusable inside the sheet), `fight/ActionRow.tsx`, `party/PartyDetail.tsx` ("Choose map" opens it)

**Interfaces:** `MapSheet({ visible, partyId: PartyId, onClose })` — `partyId` captured at open (Review Focus 1);
title `"Where should <party> go?"`; top rows `Town · <town>` (TownButton action) and `Roam…` (existing `RoamPanel`
in a step); search; chips `Suited` (default on) / `All` / area filter; list (3.1); detail (3.2).
- [ ] Tests: open for party A, watch party B, Go here → A moves, B unchanged; Suited chip default selected.
  Commit `Open the map picker as a sheet from Fight`.

### Task 3.4: Party tab cleanup

**Files:** `party/PartyTabScreen.tsx`, `PartyList.tsx`, `PartyDetail.tsx`, `party.render.test.tsx`

- Party tab sub-tabs: Parties only (Map tab removed; Roster tab removed in 4.1 — leave it until 4.1 lands).
- `PartyList`: one card per party: name, place, state tag, exp/h, wipe streak; `EmptyState` "No party yet · New
  party".
- `PartyDetail`: remove the standing 5-line loss warning; Town button (0.1), Choose map → MapSheet.
- [ ] Tests updated; commit `Simplify the Party tab`.

---

## Phase 4 — Character (parallel with 3 and 5)

### Task 4.1: Character switcher and Roster move

**Files:** Create `apps/mobile/src/screens/character/CharacterSwitcher.tsx` (+render test); modify
`CharacterScreen.tsx` (remove the chip wrap rows), `party/PartyTabScreen.tsx` (remove Roster sub-tab, after 3.4),
`roster/Roster.tsx` (accept `onPick(id)`).

**Interfaces:** `CharacterSwitcher({ characterId, onPick(id: string): void })` — 56 dp row: head sprite, name, job,
levels, `Badge` for unspent points, "Switch" → `Sheet` with `<Roster onPick>` (and Roster's "+ New" and Build plan).
- [ ] Tests: 30-character fixture: header height constant (one row); picking from the sheet changes the shown
  character. Commit `Character switcher opens the roster`.

### Task 4.2: Tabs with badges and the tab-bar badge **[add]**

**Files:** `CharacterScreen.tsx`, `apps/mobile/src/screens/ShellTabBar.tsx`, create `screens/character/points-view.ts` (+test)

**Interfaces:** `unspentPoints(character): { status: number; skill: number }`;
`accountUnspent(state): number` (sum of status+skill over characters). Character sub-tabs use `SegmentedTabs` with
badges (Status = status points, Skills = skill points). ShellTabBar Character item `badge = accountUnspent(state)`
(selector returns a number so it redraws only on change).
- [ ] Tests: sums; badge shown on tab bar. Commit `Badge unspent points`.

### Task 4.3: Attention card, Spend sheet, Build plan link **[add]**

**Files:** Create `screens/character/AttentionCard.tsx`, `SpendSheet.tsx`, `spend.render.test.tsx`; modify
`StatusTab.tsx` (replace 0.4's `StatRaiseButtons` placement with the card + sheet; sheet reuses `StatRaiseButtons`
layout as 44 dp rows).

**Interfaces:** `AttentionCard({ character })` — lines `"81 status points to spend · Spend"` and
`"Build plan: none · Set a plan"` (or plan name · Edit), each with one button. Plan → `Sheet` with
`<BuildPlanEditor characterId>`. `SpendSheet({ characterId, visible, onClose })` — six 44 dp rows (stat, value, next
cost, −/+), ×1/×10, remaining points, derived preview (ATK, MATK, HIT, FLEE, ASPD, HP via existing `use-derived.ts`
on a draft), footer Apply → dispatches the same `raiseStat` commands in order; toast "Raised STR +5".
- [ ] Tests: draft +3 STR then Apply → three `raiseStat` dispatched; Cancel → none; card hidden when 0 points and a
  plan is set. Commit `Spend points in a sheet; build plan beside the points`.

### Task 4.4: One job card

**Files:** `JobChangeCard.tsx`, `jobchange.render.test.tsx`

- With no job chosen: one card, one line per job `"Swordman · Izlude · 2 of 5 done"`; tap expands that job only
  (accordion). Chosen job: its checklist as today. Farm buttons keep 0.3's flow; farm hints list the safest
  (easiest difficulty for the leader) spot first, labelled with difficulty (bug 11).
- [ ] Tests: six collapsed lines; tapping one expands only it. Commit `Collapse the job requirements into one card`.

---

## Phase 5 — Storage (parallel with 3 and 4)

### Task 5.1: One-row navigation and Recent

**Files:** `storage/StorageScreen.tsx`, `FilterBar.tsx`, `storage-rows.ts` (+tests), `storage.render.test.tsx`

- Title bar: purse, `Refine` and `Cards` as two 44 dp icon buttons; `Items | Shop` as `SegmentedTabs variant="segment"`;
  search + sort in one row; categories as one scrolling `Chip` row starting with `Recent`, then All, Usable, Misc, …
  "Items" appears once. Remove the separate Items/Refine/Cards button row.
- `recentItemIds(feed: readonly FeedEntry[]): number[]` from `drop` / `autoSold` events, newest first, unique;
  filter `'recent'` added to `StorageFilter`. Opens on Recent when non-empty, else All.
- [ ] Tests; commit `Storage: one row of navigation, Recent first`.

### Task 5.2: Job hand-in items marked

**Files:** `storage-rows.ts` (+test), `StorageRowItem.tsx`

**Interfaces:** `jobNeeds(state, data): Map<number, { job: string; missing: number }>` from every character's job
goal checklist. Row subline `"Swordman needs 20"`.
- [ ] Tests; commit `Mark job hand-in items in Storage`.

### Task 5.3: Sell loot and selection bar

**Files:** `bulk-sell.ts` (+test), `SellManyBar.tsx`, create `storage/SellLootButton.tsx`, `sell-many.render.test.tsx`

**Interfaces:** `lootPlan(rows: readonly StorageRow[], needs: Map<number, unknown>): SellPlan` — only `etc`/misc
stacks that are not special (`isSpecial`), not cards, not equipment, not in `needs`; uses existing `sellPlan` and
`sellManyCommand`. `SellLootButton` shows `"Sell loot · 1,240 z"`, disabled with reason "Nothing to sell" when the
plan is empty; confirm Popup lists count + total; toast `"Sold 233 items for 2,634 z"`. Manual "Sell many"
becomes a 64 dp bottom bar (count, total, Sell) while the list stays visible; selected job items add a warning line
in the confirm.
- [ ] Tests (Review Focus 4): cards/equipment/job-needed never in `lootPlan`; empty → disabled. Commit
  `One-tap Sell loot and a bottom selection bar`.

**Phases 3–5 end:** Opus whole-branch review; screenshots at 360 × 800 and 450 px for Map sheet, Party, Character,
Storage.

---

## Phase 6 — Welcome back and loading screen

### Task 6.1: Loading screen

**Files:** `apps/mobile/app/_layout.tsx`, create `apps/mobile/src/ui/LoadingScreen.tsx` (+render test)

`LoadingScreen({ text })` — app icon (`assets/icon.png`, 96 dp), "Loading save…" (or the existing "Local save needs
attention" path unchanged), background `colors.screen.b`. Replaces the plain view while `phase !== 'ready'`.
- [ ] Test; commit `Show a loading screen at start-up`.

### Task 6.2: Welcome back sheet

**Files:** `apps/mobile/src/screens/away/AwaySummary.tsx`, `summary-text.ts` (+tests), `away.render.test.tsx`. Do
**not** edit `store/away.ts` / `store/catch-up.ts`.

**Interfaces:** `needsYou(summary, state, data): NeedRow[]` with
`NeedRow = { kind: 'held' | 'restockFailed' | 'jobDone' | 'points'; text: string; tone: 'bad' | 'warn'; action: { label: string; route?: string; command?: Command } }`.
Sheet (`height="full"`): while `away.done === false` a progress line ("Working out 3 h 12 min…"); then "Needs you"
`Strip`s each with one action (Resume dispatches `resumeParty` through `useSendConfirm` if needed; others close
the sheet then `router.push`); then one card per party: tiles base exp, job exp, kills, zeny; level changes; drops
as `ItemIcon` × count (merge same item ids — "Club ×7, Club ×3" → "Club ×10"); footer Continue (primary). Hide
`"Zeny: +0 / −0"` when both zero; with no party hide the "Every party carried on" line in display (bug 9).
- [ ] Tests: held party → "Resume" strip; zero zeny hidden; duplicate drops merged; Continue disabled until done.
  Commit `Welcome back as a sheet with what needs you first`.

---

## Phase 8 — Feel

### Task 8.1: Toasts for commands

**Files:** `TownButton.tsx`, `use-go-here.tsx`, `GoalStrip.tsx`, `SpendSheet.tsx`, `SellLootButton.tsx`,
`JobChangeCard.tsx` (start), `PartyDetail.tsx`, `use-send.tsx`

`useSend().send(command, success)` shows `showToast(success, 'good')` when a success text is given (the green
`NoteLine` is dropped; red refusals stay inline). Every command button above passes a success text
("Mira's party is on its way to Prontera").
- [ ] Tests: send with success → toast store holds the text. Commit `Toast every command`.

### Task 8.2: Motion under Reduce animations

**Files:** `Sheet.tsx`, `Strip.tsx` (slide on text change), `Toast.tsx`, `SegmentedTabs.tsx` (100 ms fade of the
active indicator)

All read `useVisualPreferences().reduceAnimations`; when true, no `Animated`/reanimated values run.
- [ ] Tests: with reduce on, components render without animated styles. Commit `Short UI motion, off under Reduce animations`.

### Task 8.3: Extract sound cues from the client

**Files:** Create `tools/asset-extract/src/sounds.ts` (+test); modify `tools/asset-extract/src/run.ts` (SECTIONS),
`manifest.ts` (`sounds?: { cues: Record<CueName, string> }`), `apps/mobile/scripts/copy-game-assets.mjs`
(copy + generated `sounds: { cues: { levelUp: () => require(...) } }`, opt-out `ROIDLE_NO_SOUNDS=1`),
`apps/mobile/src/data/asset-lookup.ts` (`soundSource(cue)`), `.gitignore` check.

`type CueName = 'levelUp' | 'cardDrop' | 'wipe' | 'jobDone'`. Source: client GRF `data\wav\` files; the implementer
picks the RO effect for each (level up / card get / death / job change) by name from the GRF listing and records
the chosen file names in the section's table with a comment. Encode like music (ffmpeg libopus, `sounds/<cue>.ogg`)
into `assets-out`. Nothing under `assets-out` or `apps/mobile/assets/game` is committed (verify `git status`).
- [ ] Tests: plan maps 4 cues; missing file → reported gap, no throw. Commit `Extract four sound cues from the client`.

### Task 8.4: Play cues

**Files:** Create `apps/mobile/src/audio/cues.ts`, `cue-player.ts` (+`.web.ts`), `use-sound-cues.ts`, `cues.test.ts`;
mount `useSoundCues()` in `app/_layout.tsx`.

**Interfaces:** `cueFor(event: GameEvent, data: GameData): CueName | null` — `levelUp` → levelUp; `drop` of a
card item → cardDrop; `partyWiped` → wipe; `jobChanged` → jobDone. `CueGate` class: `allow(cue, nowMs): boolean`
— one per cue kind per 2,000 ms. `useSoundCues()` subscribes to the feed, skips while `away.done === false`
and when `audioPreferences.sound === false`; plays via `expo-audio` (native) / `HTMLAudioElement` (web) at the
music volume. On Android a short `Vibration.vibrate(20)` for levelUp/jobDone only.
- [ ] Tests (Review Focus 5): 300 levelUp events in one tick → 1 cue; sound off → 0; during catch-up → 0. Commit
  `Play sound cues for level up, card, wipe and job change`.

**Phases 6 + 8 end:** Opus whole-branch review; screenshots; report.

---

## Verification (every phase)

- `pnpm typecheck` and `pnpm test` (use `--maxWorkers=2` if the box is loaded).
- One dev server (`pnpm mobile:web`), fresh browser profile with `--mute-audio`, play a fresh character through the
  changed screens at 360 × 800 and 450 × 800; screenshots in `C:/rAthena/assets-out/ux-*` (git-ignored). Stop the
  server when done.
- Not tested unless stated: Android phone, packaged exe.

## Paused 2026-12-11 (owner restarting PC)

**Where we stopped.** Phases 0–5 are done, reviewed and reported. The code for Phases 6 and 8 is committed but not yet reported to the coordinator. The last commits:
- `c14afb7`: away and audio wave.
- `50c940c`: UI wave.
- `441e2f3`: sprite-sheet lifetime fix (Opus review clean).
- `4b2419d`: UI round 2.
  - `Sheet` `closable={false}` blocks every close.
  - The toast announcement is iOS-only.
  - `partyLabel()` is used everywhere.
- `aacb7a9`: owner request.
  - The Fight view has no jump-to-hit.
  - Melee walks up once and swings next to its monster.
  - Ranged attackers and casters stay home.
  - Zoom is unchanged.
  - Screenshot: `C:/rAthena/assets-out/ux-fight-melee-adjacent-360.png`.

At the pause, typecheck is clean and the full suite has 3776 passed and 40 skipped. The ledger is at `.superpowers/sdd/2026-12-11-ux-overhaul/progress.md`, which git ignores.

**Next, in order:**
1. Run a Sonnet task review of `4b2419d` and `aacb7a9`. Known gap in `aacb7a9`: on the first hit against a new target, the damage number shows about 450 ms before the walker arrives.
2. Recheck in the browser at 360×800 and 450, silently, using a fresh profile:
   - Strip wrap.
   - The "already in" toast.
   - The Town toast.
   - Popup refusals.
   - Toast over a sheet.
   - The level-up cue.
   - The no-jump fight, including a 12-member party.
3. Tick Phases 6 and 8 and the jump line in `Task list.md`, then push. Report Phases 6 and 8 plus the jump fix to the coordinator, with `ux-p68-*` screenshots and the M12 merge note: keep the Phase 2 `live` resets in `game-store.ts`.
4. Run the final Opus whole-branch review, then one fix wave and polish of the parked minors listed in the ledger.
5. Update the PR #1 description (no attribution), then send `worker_done`.
