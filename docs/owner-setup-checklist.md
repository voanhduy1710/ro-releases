# Owner setup checklist: what only the owner can do before shipping

Everything the game needs from you (accounts, keys, a certificate, a phone) to ship the APK and the Windows exe,
with the exact commands and where each value goes. Work top to bottom; tick each box. Commands run from the
repository root in **Git Bash** unless marked PowerShell.

**Never commit a secret.** Everything secret goes in `secrets/` at the repository root, which is git-ignored.
Check before any commit: `git status --short` must never list `secrets/`. Only two values are public and committed:
the Supabase project URL and its publishable (anon) key.

| File / place | What | Secret? | Read by |
|---|---|---|---|
| `secrets/ro-idle-release.keystore` | Android signing key | yes, back it up | `build-android.mjs` |
| `secrets/android-signing.env` | keystore path, alias and passwords | yes, back it up | `build-android.mjs` |
| `secrets/android-signing.sha256` | the key's fingerprint, to check every APK | no, but keep with the key | `build-android.mjs` |
| `secrets/supabase-service-role.txt` | Supabase service role key (one line), this PC only | **yes, very** | `tools/online-test/rls.test.ts` only |
| `secrets/code-signing.pfx` + its password | Windows code-signing certificate (optional) | yes | electron-builder through `CSC_LINK` / `CSC_KEY_PASSWORD` |
| `apps/mobile/app.json` → `expo.extra.supabaseUrl`, `expo.extra.supabaseAnonKey` | Supabase URL and publishable key | no (committed) | the app |
| `gh auth login` (GitHub CLI's own store) | your GitHub login, to publish releases | yes (never in the repo) | `gh release create` |

---

## 1. Tools on this PC

- [ ] **Node 22+ and pnpm**: `node --version` (22 or newer), `pnpm --version`. Then `pnpm install`.
- [ ] **GitHub CLI**: install from <https://cli.github.com>, then `gh auth login` (GitHub.com, HTTPS, log in with a
      browser). Check: `gh auth status`. This login publishes releases; it never goes into the app.
- [ ] **Supabase CLI** (for the database): `npm install -g supabase` or `scoop install supabase`
      (PowerShell). Check: `supabase --version`.
- [ ] The game data and client art are already extracted on this PC (`pnpm data:import`, `pnpm assets:extract`);
      both stay out of git.

## 2. Public releases and self-update (APK and exe)

The owner made the repository public and renamed it to **`voanhduy1710/ro-releases`** (2026-11-30).
All app feeds and release tools point there. `voanhduy1710/ro-idle-releases` is retired.
No read-only update token is required for development builds, release builds, update checks or downloads.

- [ ] Verify public access: `curl -s https://api.github.com/repos/voanhduy1710/ro-releases/releases`
      returns a JSON list (`[]` before the first release).
- [ ] Check More → Check for updates on the installed APK and exe.
- [ ] Keep `gh auth login` configured for publishing. This owner's write credential never goes in the apps.

Unauthenticated GitHub API checks are limited to 60 requests/hour. Rate-limit responses show retry advice.
No build takes a token: anyone can unpack the public APK or exe. If you made the old read-only update token,
delete `secrets/update-token.txt`, revoke the token on GitHub, and do not publish an APK or exe built while that
file existed (it carries the token).

## 3. Supabase: online save

Full detail and the reasons are in [docs/online-save.md](online-save.md); the steps:

- [ ] **Project**: <https://supabase.com> → *New project*: name `ro-idle`, region **Southeast Asia (Singapore)**,
      free plan, a database password you keep in your password manager (the app never needs it).
- [ ] **Public values into the app**: *Project Settings → API*:
      - *Project URL* `https://<20 letters>.supabase.co` → `apps/mobile/app.json` → `expo.extra.supabaseUrl`
      - *Publishable key* (or legacy *anon public*) → `expo.extra.supabaseAnonKey`
      Never put the *service role* / *secret* key in app.json. Commit app.json with these two values.
- [ ] **Service role key (only for the access-rule test)**: same page → *service_role* (or a *secret* key) →
      ```sh
      printf '%s\n' '<paste the service role key>' > secrets/supabase-service-role.txt
      ```
- [ ] **Apply the database migration**:
      ```sh
      supabase login                                   # once; opens the browser
      supabase link --project-ref <the 20 letters>     # asks for the database password
      supabase db push                                 # applies supabase/migrations/*_saves.sql
      ```
- [ ] **Your login**: dashboard → *Authentication → Users → Add user → Create new user*: your email + a password,
      tick *Auto Confirm User*. You type them once on the phone and once in the exe (More → Online save → Sign in).
- [ ] **Sign-ups off**: *Authentication → Sign In / Providers*: turn off *Allow new users to sign up*; under *Email*
      turn off *Confirm email*.
- [ ] **Check the access rules against the real project** (creates and deletes three throw-away users):
      ```sh
      ONLINE_TEST=1 npx vitest run tools/online-test
      ```
      PowerShell: `$env:ONLINE_TEST='1'; npx vitest run tools/online-test`. All must pass.
- [ ] **Security advisor**: dashboard → *Advisors → Security Advisor*: no warning about
      `ragnarok_saves`, `ragnarok_save_history`, `ragnarok_get_save` or `ragnarok_upload_save`.
- [ ] Optional afterwards: delete `secrets/supabase-service-role.txt`; the test then skips itself.

Free-plan note: a project idle for about a week is paused. The game keeps working offline; resume it in the
dashboard (*Restore project*).

## 4. Android: SDK, JDK, signing key, phone

- [ ] **JDK 17** (the build refuses any other): e.g. Temurin 17 from <https://adoptium.net>. Check:
      `java -version` → `version "17…"`. If several JDKs are installed, set `JAVA_HOME` to the 17 one.
- [ ] **Android SDK**: install Android Studio → *SDK Manager*: Android SDK Platform (the latest stable),
      *Android SDK Build-Tools*, *Android SDK Platform-Tools*, *Android SDK Command-line Tools*.
- [ ] **Environment** (PowerShell, then open a new terminal):
      ```powershell
      setx ANDROID_HOME "$env:LOCALAPPDATA\Android\Sdk"
      setx PATH "$env:PATH;$env:LOCALAPPDATA\Android\Sdk\platform-tools"
      ```
      Check: `adb --version`.
- [ ] **Signing key, once in the game's life** (refuses to overwrite existing files):
      ```sh
      node tools/release/make-keystore.mjs
      ```
      It writes `secrets/ro-idle-release.keystore`, `secrets/android-signing.env` (random password inside) and
      `secrets/android-signing.sha256`. **Back up all three** (password manager or an encrypted USB stick).
      Losing them means the installed app can never be updated; you would have to uninstall it (and lose the
      phone's save unless it was saved online or exported first).
- [ ] **Dry run, then the real build**:
      ```sh
      node tools/release/build-android.mjs --dry-run
      node tools/release/build-android.mjs            # prebuild + Gradle assembleRelease, checks the signature
      ```
      The APK is under `apps/mobile/android/app/build/outputs/apk/release/`.
- [ ] **Phone**: *Settings → About phone →* tap *Build number* 7 times; *Developer options → USB debugging* on.
      Plug in, accept the prompt, then `adb devices` (shows the phone) and
      `adb install -r apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
      When the app later updates itself, Android asks once to allow installs from this app: allow it.
- [ ] On the phone: Debug → Self-test, and fill the Hermes column of the table in [docs/dev-setup.md](dev-setup.md).

## 5. Windows exe: build, optional code signing

- [ ] **Build** (public self-update needs no token; about 8 minutes with the web export):
      ```sh
      pnpm desktop:build
      pnpm --filter @ro-idle/desktop smoke                                  # all PASS (dev shell on the web build)
      pnpm --filter @ro-idle/desktop check:devtools                       # all PASS: no debugger can attach
      ```
      Output in `apps/desktop/release/`: `RO-Idle-Setup-<version>.exe`, `RO-Idle-Setup-<version>.exe.blockmap`,
      `latest.yml`. The installed game keeps its save in `%APPDATA%\RO Idle\save\` (uninstalling keeps it).
- [ ] **Code signing (optional, but the only real check on exe updates)**. Without it, the first install shows
      *Windows protected your PC*: click *More info → Run anyway*; later self-updates install silently. An unsigned
      exe checks a downloaded update only against the sha512 in `latest.yml`, which comes from the same release: anyone
      who can write releases to `ro-releases` (your GitHub account) could ship code to every PC. With a
      certificate and `ROIDLE_WIN_PUBLISHER`, the exe refuses an update not signed by you. (The APK is safe either
      way: Android installs an update only if it is signed with the same key as the installed app.) To remove the warning you need a Windows
      code-signing certificate (OV or EV, from a certificate authority, or Azure Trusted Signing); this costs money
      every year. With a `.pfx` file:
      ```sh
      cp <your certificate>.pfx secrets/code-signing.pfx
      export CSC_LINK="$PWD/secrets/code-signing.pfx"
      export CSC_KEY_PASSWORD='<the certificate password>'     # in this terminal only; never in a file in git
      export ROIDLE_WIN_PUBLISHER='<the certificate subject CN, e.g. your name>'   # updates must be signed by it
      pnpm desktop:build                                        # electron-builder signs the exe and the installer
      ```
      Check: right-click the setup exe → *Properties → Digital Signatures* shows your name, exactly as in
      `ROIDLE_WIN_PUBLISHER`. Once a signed version is installed, every later release must be signed by the same
      publisher, or the installed exe refuses it. (An EV certificate on a
      hardware token or Azure Trusted Signing needs electron-builder's `win.signtoolOptions` /
      `win.azureSignOptions` in `apps/desktop/electron-builder.config.cjs` instead; ask the builder.)

## 6. GitHub release (both apps, one tag)

Releases in public `voanhduy1710/ro-releases` carry the APK and the three exe files under one tag `v<version>`. The apps only look at the **latest**
release, so every release must carry all four files.

- [ ] Prepare both apps (refuses a dirty tree, runs typecheck/tests, builds APK + exe and creates a local version commit):
      ```sh
      node tools/release/release.mjs 0.2.0 --dry-run
      node tools/release/release.mjs 0.2.0
      ```
      It keeps all three version files equal and collects the four assets under `release-out/0.2.0/`.
      Builds reuse the owned short-path cache `C:\rob` (override with `--build-dir`); signing inputs under its
      `secrets/` are removed immediately after Android. Keep the cache for faster later builds; do not remove its
      dependencies or generated native folder between releases. Each step prints start time and duration.
      Tests always run unless `--skip-tests-if-green` finds a complete reference-suite pass recorded by
      `node tools/release/test-green.mjs` on the exact current main SHA. Typecheck always runs. See
      [the cache and recovery details](dev-setup.md#one-command-release-apk--exe).
- [ ] Review the version commit, then tag and push (only you push):
      ```sh
      git tag v0.2.0 && git push && git push origin v0.2.0
      ```
- [ ] Publish all four assets to the public repository with reviewed release notes:
      ```sh
      node tools/release/release.mjs 0.2.0 --publish --notes-file <your reviewed notes.md>
      gh release view v0.2.0 --repo voanhduy1710/ro-releases          # four files listed
      ```
- [ ] **Update round trip** (stage 7 Task 3): install the previous version on the PC and the phone, publish the next
      one, and check that both offer it, install it, and keep the save. Then delete throw-away test releases:
      `gh release delete v0.9.x --cleanup-tag --repo voanhduy1710/ro-releases`.

The one-command `node tools/release/release.mjs <version>` prepares both apps; use `--dry-run` to inspect its
steps. Publication requires explicit `--publish --notes-file <reviewed-notes>` and the owner's GitHub login.

## 7. Final checks before 1.0.0

- [ ] Phone and exe signed in to the same account; Save online on one, *Load online* offer on the other; then play
      on both without syncing and check the warning before overwrite (plan Task 5, last step).
- [ ] Debug → State hash on the phone and on the exe after one hour of catch-up: the same number.
- [ ] Sign-ups still off in Supabase; `git status` shows nothing under `secrets/`.
