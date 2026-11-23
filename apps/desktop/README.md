# @ro-idle/desktop

Electron shell, Node half. The tested pure modules (`app-protocol`, `save-files`, `window-state`, `ipc`, `quit-flow`)
run under vitest; `main.ts` and `preload.ts` have not been run yet.

## Before the first run

Nothing builds `dist/main.js` or `dist/preload.js` yet (stage 7 Task 3 must add that):

- `dist/preload.js` must be bundled to a single CommonJS file (all local imports inlined, `electron` left external).
  The window uses `sandbox: true`, and a sandboxed preload can only `require` Electron built-ins; it cannot load
  ES modules or other local files. Without this the preload fails and `window.roidle` is missing.
- `dist/main.js` must be built from `src/main.ts` (ESM is fine for main, `package.json` has `"type": "module"`;
  main uses `import.meta.dirname`, so keep it next to `preload.js`).
- The web export of `apps/mobile` (stage 7 Task 1) must exist at `apps/mobile/dist`, or be packaged as `resources/dist`.
