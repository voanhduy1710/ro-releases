# RO Idle

An idle game inspired by Ragnarok Online, for Android and Windows.

Your parties farm maps while you are away. When you come back, you collect what they earned. The rules and numbers
follow rAthena, so fights, drops and stats match real RO as closely as possible.

This is an unofficial fan project for personal use. It is free and makes no money. It is not affiliated with
Gravity Co., Ltd. or with the rAthena project.

## Install

Download the latest build from the [Releases page](https://github.com/voanhduy1710/ro-releases/releases):

- Android: the `RO-Idle-<version>.apk` file. Allow installs from unknown sources when Android asks.
- Windows: the `RO-Idle-Setup-<version>.exe` installer.

Both apps check this same public repository for new versions and offer the update in the app. No account or token
is needed.

## Licensing and art

- Game data (monsters, items, skills, formulas) is generated from [rAthena](https://github.com/rathena/rathena),
  which is licensed under GPL-3.0. Anything derived from it is subject to that license.
- Ragnarok Online art, sprites and sounds belong to Gravity Co., Ltd. They are not in this repository. To build the
  game with art, you extract it from your own RO client (see below).
- Generated data and extracted art are git-ignored. Do not commit them.

## Build it yourself

You need Node 22 or newer and pnpm (the repo pins `pnpm@11.19.0`).

1. Install dependencies:

   ```
   pnpm install
   ```

2. Get the rAthena reference. Clone https://github.com/rathena/rathena into a folder and point `RO_REFERENCE_DIR`
   at it. Without it, a `reference/` folder in the repo root is used (git-ignored).

3. Generate the game data from the reference:

   ```
   pnpm data:import
   ```

4. Extract art from your own RO client. Point `RO_CLIENT_DIR` at the client folder (for example
   `F:/ro-client`). Output goes to `assets-out/`:

   ```
   pnpm assets:extract all
   ```

   See `tools/asset-extract/README.md` for the other commands.

5. Run or build:

   ```
   pnpm mobile:web          # run the app in a browser to check it
   pnpm desktop:build       # Windows exe
   pnpm mobile:android      # run on an Android device or emulator
   ```

   Signed Android releases use `node tools/release/build-android.mjs`. They need JDK 17, the Android SDK and
   your own signing key. See `docs/dev-setup.md`. Build Android from a short path (such as `C:\ro`) because of the
   Windows path length limit. `node tools/release/release.mjs <version>` builds the APK and the exe together.

6. Check the code:

   ```
   pnpm typecheck
   pnpm test
   ```

   Some data-import tests need the rAthena reference folder.

## Repository layout

- `packages/game-core`: the rules engine (pure and deterministic).
- `packages/game-data`: generated game data.
- `apps/mobile`: the Expo / React Native app (also runs on the web).
- `apps/desktop`: the Electron shell that makes the Windows exe.
- `tools/`: data import, asset extract, simulator and release scripts.
- `docs/`: design notes and developer setup.
