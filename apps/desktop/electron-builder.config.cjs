// electron-builder settings for the Windows exe (stage 7 Task 3). Build with `pnpm desktop:build` from the repo
// root (web export, shell build, then `electron-builder --win nsis --publish never` with this file).
// Output in apps/desktop/release/: RO-Idle-Setup-<version>.exe, its .blockmap, latest.yml, and win-unpacked/.
const path = require('node:path')

// Review M2: the publisher check for signed builds (builder-signing.cjs). It lives in its own file because
// electron-builder rejects any key on this object that is not a configuration option.
const { signing } = require('./builder-signing.cjs')

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.voanhduy.roidle',
  productName: 'RO Idle',
  // The packaged app is the shell's bundled output only (electron-updater is bundled into dist/main.js), no maps.
  files: ['package.json', 'dist/**/*', '!dist/**/*.map'],
  // The web export of apps/mobile, read by main.ts from resources/dist.
  extraResources: [{ from: path.join(__dirname, '../mobile/dist'), to: 'dist', filter: ['**/*', '!**/*.map', '!**/*.txt'] }],
  directories: { output: 'release', buildResources: 'build' },
  // Every dependency is bundled by esbuild; nothing native to rebuild.
  npmRebuild: false,
  // Chromium/Electron read --inspect and friends before any app code runs, so turn them off in the exe itself
  // (apps/desktop/README.md, "For stage 7 Task 3").
  electronFuses: {
    runAsNode: false,
    enableNodeCliInspectArguments: false,
    enableNodeOptionsEnvironmentVariable: false,
    enableCookieEncryption: true,
    onlyLoadAppFromAsar: true,
    // With onlyLoadAppFromAsar: the exe refuses an app.asar that was changed after the build (Windows, Electron >= 30).
    enableEmbeddedAsarIntegrityValidation: true,
    grantFileProtocolExtraPrivileges: false
  },
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: 'build/icon.ico',
    ...signing(process.env)
  },
  nsis: {
    // One click, for this Windows user only: no administrator prompt.
    oneClick: true,
    perMachine: false,
    artifactName: 'RO-Idle-Setup-${version}.${ext}',
    shortcutName: 'RO Idle',
    uninstallDisplayName: 'RO Idle',
    // The save lives in %APPDATA%\RO Idle\save: uninstalling must never delete it.
    deleteAppDataOnUninstall: false
  },
  // The releases-only repository (no code, review M1); the exe reads it with the read-only token baked in by
  // scripts/build.mjs, which can be read out of the exe, so it must reach nothing else.
  publish: { provider: 'github', owner: 'voanhduy1710', repo: 'ro-idle-releases', private: true, releaseType: 'release' }
}
