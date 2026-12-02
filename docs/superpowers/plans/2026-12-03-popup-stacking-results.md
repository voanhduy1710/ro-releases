# Popup confirmation stacking — 2026-12-03

Branch: `cntt-atino/fix-lose-fight-confirm`, based on `69d77d7`.
Fix: `005d66c` — Keep popup confirmations above their opener.

## Root cause

`MapDetailPopup.tsx:47` renders `useSendConfirm().popup` before the map's own
`Popup`. The warning text comes from `lossText`; it is a `SendConfirm`, not a
`MoveConfirm`. Both modal components used to mount even while invisible.

Installed React Native Web 0.21.4 `Modal/ModalPortal.js` appends a div to
`document.body` when the component mounts, including when `visible` is false.
`ModalAnimation.js` gives every modal the same z-index, 9999. Changing visibility
does not move the portal. The earlier confirm therefore paints behind the map
detail portal even though its own content has the higher logical priority.
Changing the inner window's z-index or reordering just this caller would leave
the shared mounting problem in place.

RN Web also makes the modal active for focus/Escape only in `onShow`, called
after its 250 ms fade. Opening the warning and pressing Escape during that fade
can close the map underneath it. This was observed during the browser check.

Native Android differs: `Libraries/Modal/Modal.js` returns null for an invisible
modal, and `ReactModalHostView.kt` presents a native `ComponentDialog` on show.
It has no pre-existing web portal whose DOM position fixes paint order.
Electron uses the web bundle and the same RN Web implementation.

## Fix and coverage

The shared `ui/Popup.tsx` returns null while hidden on web; each opening now
creates a portal after the already visible popups. Web popups use no animation
so keyboard activation immediately matches the visible order. Native `Modal`
still receives the original visibility and fade props; native presentation,
Android back handling and dismissal animations are preserved.

The real RN Web render tests reproduce an earlier-mounted sibling confirm
(map) and a confirm rendered inside its parent (roster). They check actual body
portal order, the active dialog, Cancel, reopen, Escape closing only the warning,
and retaining/closing the original picker. The sibling portal assertion failed
before the fix; active-dialog assertions also failed with the web fade retained.

Other callers all use this shared Popup: `CharacterSheet` renders `MoveConfirm`
inside its popup; storage's `PieceDetail` and `AutoSellRules`, and roster Delete,
replace the frame's content in the same Popup rather than keeping two open.
They need no caller-specific stacking workaround.

## Browser checks

`pnpm mobile:web -- --port 8137`, Orca browser, 360 × 800 CSS pixels.
An isolated browser save was seeded through the development store with two
test characters; the game step was paused at a real live encounter for stable
screenshots. No owner's native save was used. Generated game data was copied
from the main checkout; ignored assets-out was linked to the existing extracted
assets, then the normal assets:copy ran.

- Map detail → Go here: warning above map; `elementFromPoint` at the centers of
  Cancel/Send resolves inside those buttons. Cancel/Escape leave the map open
  and target unchanged; reopen and Send updates target to `moc_fild01`, removes
  both dialogs. Repeated after the final keyboard fix with Popup Bob.
- Roster → character sheet → No party: warning above sheet; Cancel/Move centers
  unobstructed. Escape returns to sheet without moving; reopen/Move leaves the
  character with no party and removes the warning.
- Roster → Delete: empty name disables Delete; exact typed name enables it;
  Delete removes the test character and dialog.
- Storage → Auto-sell rules → Add: Cancel/Add buttons unobstructed; Cancel
  preserves zero rules and returns to the editor; reopen/Add creates 3 rules.
- Storage → +7 Knife → Sell: warning/buttons unobstructed; Cancel keeps the
  piece and returns to detail; reopen/Sell removes the piece and dialog.

Screenshots, visually inspected, all in `C:/rAthena/assets-out/`:

- `popup-map-loss.png`
- `popup-roster-loss.png`
- `popup-delete-character.png`
- `popup-storage-auto-sell.png`
- `popup-storage-sell.png`

Metro was stopped after the checks; port 8137 has zero listening connections.
Initial reload interrupted a CanvasKit WASM streaming request (fallback logged);
the app rendered successfully afterward. No popup runtime errors were observed.

## Validation and limits

- `pnpm install`: passed.
- `pnpm typecheck`: passed for all seven projects after generated data/art setup.
- Initial full reference suite: 313 files passed, 3,333 tests passed, 40 skipped.
- Final `RO_REFERENCE_DIR=C:/rAthena/reference pnpm test -- --maxWorkers=4`:
  exit 0; 313 files passed, 3,333 tests passed, 40 skipped (348.71 s).
  Logs: `C:/rAthena/assets-out/popup-tests-final.log` and `popup-typecheck.log`.
- Focused final stacking regressions: 2 passed.
- `git diff --check`: passed. `packages/game-core` and `tools/release` untouched;
  no save schema, checksum pins or game rules changed.
- Phone/emulator and packaged exe were not run. Native compatibility is checked
  by the unchanged native branch and source trace; Electron shares the checked
  web branch. Claude review remains; no merge or push.

Shared execution plan: `C:/rAthena/.tasks/ro-popup-stacking.md`. The installed
task-plan skill describes Agent Ops reporting, but no report command is configured
and it supplies no `task-sync.mjs` command; no Workboard refresh is claimed.

## Review (Claude)

Ready; no code change. Web popups now open and close without the fade (accepted:
the fade is what delayed Escape ownership). Hidden popups never kept children
mounted, so no state is lost. Focus returns to the opening button on close.
Limit: two nested popups becoming visible in the very same commit would give
Escape to the outer one; no current screen does that.

Checked after merging main: typecheck passed; 317 files, 3,363 tests passed,
40 skipped. 360 px web: `review-popup-map-loss.png`,
`review-popup-roster-loss.png` in `C:/rAthena/assets-out/`. Phone not run.
