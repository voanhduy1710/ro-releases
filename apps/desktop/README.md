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

### Packaging (stage 7 Task 3): the installer

```sh
pnpm desktop:build                  # web export + check + shell build + electron-builder (NSIS, x64, publish never)
node tools/release/build-desktop.mjs --skip-web-export    # same, reusing apps/mobile/dist
```

Output in `apps/desktop/release/` (git-ignored): `RO-Idle-Setup-<version>.exe`, its `.blockmap`, `latest.yml` and
`win-unpacked/RO Idle.exe`. Settings in `electron-builder.config.cjs`:

- One-click NSIS installer, per user (no administrator prompt), unsigned (SmartScreen: *More info → Run anyway*).
  Uninstalling keeps the save in `%APPDATA%\RO Idle\save\`.
- Electron fuses: `RunAsNode` off and `EnableNodeCliInspectArguments` off (Chromium and Electron read `--inspect`,
  `--remote-debugging-port` and `--user-data-dir` themselves, before any app code runs, so the `resolveOptions`
  guard cannot stop them); also `NODE_OPTIONS` ignored, cookie encryption on, app loaded only from `app.asar`,
  no extra `file://` privileges.
- Packaged files: `package.json` and `dist/` without `*.map`. electron-updater is bundled into `dist/main.js`
  (with a `createRequire` banner for its CommonJS `require` calls), so the app needs no `node_modules`.
- The web export goes in as `resources/dist` (extraResources), which `main.ts` serves when packaged.
- Icon: `build/icon.ico`, a placeholder made by `node scripts/make-icon.mjs` (no game art).

Self-update (`src/updater.ts`, electron-updater, `autoDownload: false`): the feed is the private releases-only GitHub
repository `voanhduy1710/ro-idle-releases` (no code; the token can be read out of the exe, so it must reach nothing
else) with a read-only token that `scripts/build.mjs` reads from
`secrets/update-token.txt` (git-ignored) at build time and writes into `dist/main.js`. A build without that file
works normally and its updater only says `failed: "no update token in this build"`. A development run (not
packaged) says "updates are checked only by the installed exe". The page asks for the first check when it has
loaded, the shell checks again every 6 hours, and More's button checks now. *Update* in the popup downloads, saves
the game, then quits into the silent installer, which starts the new version.

Not done here (needs the owner): the token file, a code-signing certificate, and the GitHub release round trip
(`tools/release/release.mjs`, stage 7 Task 3/6).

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

### Devtools in the packaged exe

A packaged exe refuses to start (exit code 3, before any window or save is touched) when it is given
`--remote-debugging-port`, `--remote-debugging-pipe`, `--inspect`, `--auto-open-devtools-for-tabs` or another switch
in `src/devtools-guard.ts` (with any prefix Chromium takes: `--`, `-` or Windows `/`; also `--ignore-certificate-errors`,
`--proxy-server`, `--no-sandbox`, `--disable-web-security` and similar), and its window has devtools off. Chromium may open the debugging port before app code
runs, which is why it exits instead of only removing the switch. To make a build that keeps them (for a play-test
driven over the debugging port), build with the env var set; never ship that build:

```sh
RO_IDLE_ALLOW_DEVTOOLS=1 pnpm desktop:build            # devtools build
pnpm desktop:build                                      # normal build (devtools off)
pnpm --filter @ro-idle/desktop check:devtools           # proves it on release/win-unpacked: every switch refused, port never answers
pnpm --filter @ro-idle/desktop check:devtools -- --expect=allowed   # for a devtools build: the port answers
```

An unpackaged run (`pnpm --filter @ro-idle/desktop start`, the smoke script) is development and keeps devtools.
