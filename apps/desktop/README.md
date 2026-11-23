# @ro-idle/desktop

The Electron shell (Windows exe) around the web export of `apps/mobile`. The pure modules (`app-protocol`,
`save-files`, `window-state`, `ipc`, `quit-flow`, `cli-options`) and the build output are tested under vitest;
`main.ts`, `preload.ts` and `smoke.ts` are checked by really running Electron with the smoke script below.

## How to build and run

One-time setup. pnpm does not run Electron's install script (it is not in `allowBuilds`), so download the Electron
binary once by running that script yourself, from the repo root:

```sh
pnpm install
pnpm --filter @ro-idle/desktop exec node -e "require('child_process').execFileSync(process.execPath, [require.resolve('electron/install.js')], { stdio: 'inherit' })"
```

(Equivalent: `node node_modules/.pnpm/electron@<version>*/node_modules/electron/install.js`. Check with
`pnpm --filter @ro-idle/desktop exec electron --version`. Repeat after Electron is upgraded.)

Build and run, from the repo root:

```sh
pnpm mobile:export:web                      # apps/mobile/dist (about 6 minutes; CI=1 avoids prompts)
pnpm --filter @ro-idle/desktop build        # src/main.ts -> dist/main.js (ESM), src/preload.ts -> dist/preload.js (one CJS file)
pnpm --filter @ro-idle/desktop start        # build + electron . (serves apps/mobile/dist as app://game/)
```

`dist/preload.js` must stay a single CommonJS file that only requires `electron`: the window uses `sandbox: true`,
and a sandboxed preload cannot load ES modules or local files (without that `window.roidle` is missing).
`src/build.test.ts` builds into a temp folder and checks this.

Flags for `electron .` (all optional). **Development only: a packaged build ignores every flag below and the env
var** (`resolveOptions` returns the defaults without parsing argv or env; `smoke.ts` is only loaded when unpackaged).

| Flag | Meaning |
|---|---|
| `--web-dist=<folder>` (or env `RO_IDLE_WEB_DIST`) | Dev only. Folder served as `app://game/`. Default: `../mobile/dist` (a packaged build always serves `resources/dist`). |
| `--user-data-dir=<folder>` | Dev only. Replaces the user-data folder (saves, `window-state.json`, single-instance lock). |
| `--smoke` | Dev only. Run the checks below, write `<user-data>/smoke-result.json` and `smoke.png`, then quit. |
| `--smoke-wait=<selector>` | Dev only. Element that must have children before the checks run (default `#root`). |
| `--smoke-wasm=<path>` | Dev only. `.wasm` file fetched to check its content type (default `canvaskit.wasm`). |
| `--smoke-hold-ms=<n>` / `--smoke-timeout-ms=<n>` | Dev only. Keep the window open after the checks / give up (exit 2) after this long. |

### For stage 7 Task 3 (packaging)

- Set the Electron fuses `RunAsNode` off and `EnableNodeCliInspectArguments` off: Chromium and Electron read
  `--inspect`, `--remote-debugging-port` and `--user-data-dir` themselves, before any app code runs, so the
  `resolveOptions` guard cannot stop them.
- Exclude `dist/*.map` from the packaged files.
- The packaged build reads the web export from `resources/dist` (extraResources).

### Smoke test (no human needed)

```sh
pnpm --filter @ro-idle/desktop smoke                                    # throw-away page dev/hello
pnpm --filter @ro-idle/desktop smoke -- --web-dist=../mobile/dist       # the real web export
# options: --out=<folder> (default: a new temp folder)  --no-second-instance
```

`scripts/smoke.mjs` starts Electron with a fresh user-data folder, starts a second copy while the first is open,
and prints PASS/FAIL per check (exit code 1 on any FAIL):

- the page loads over `app://game/` and the wait selector rendered; no load or preload error;
- `window.roidle` exists with exactly `appVersion, notify, onBeforeQuit, save, update`, and `appVersion` is set;
- the `.wasm` file is served as `application/wasm` and is valid; a missing file answers 404;
- `save.write` / `read` / `remove` round-trip 100 KB through IPC; a bad save name is refused;
- the content area is portrait 9:16, `window-state.json` is saved 9:16, no menu bar, title "RO Idle";
  rerun with the same `--out` and it also checks the window came back where it was;
- the second copy exits by itself (code 0, logs "single-instance lock refused") and the first focuses its window;
- quitting runs the quit flow and exits within 3 s (with dev/hello also: the page's `onBeforeQuit` handler ran,
  no console error). With the real app it lists console errors and the page text.

`dev/hello` is a throw-away page (an `index.html` and an 8-byte `tiny.wasm`) to prove the protocol and window
without the web export.
