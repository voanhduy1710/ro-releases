# Owner setup checklist: what only the owner can do before shipping

Everything the game needs from you (accounts, keys, a certificate, a phone) to ship the APK and the Windows exe,
with the exact commands and where each value goes. Work top to bottom; tick each box. Commands run from the
repository root in **Git Bash** unless marked PowerShell.

**Never commit a secret.** Everything secret goes in `secrets/` at the repository root, which is git-ignored.
Check before any commit: `git status --short` must never list `secrets/`. Only two values are public and committed:
the Supabase project URL and its publishable (anon) key.

| File / place | What | Secret? | Read by |
|---|---|---|---|
| `secrets/update-token.txt` | GitHub read-only token for app updates (one line), scoped to `ro-idle-releases` only | yes | `tools/release/build-android.mjs` (APK), `apps/desktop/scripts/build.mjs` (exe) at build time |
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

## 2. Releases repository and update token (APK and exe self-update)

The token is baked into the APK and the exe, and **anyone who has either file can read it out** (`npx asar extract`
on the exe, unzip on the APK). GitHub has no "releases only" permission: *Contents: Read-only* on a repository also
lets the token clone all its code and history. So releases go to a **separate repository that holds no code**, and
the token reaches only that one. The apps and the release script already point there
(`tools/release/shared.mjs` `releaseFeed`: `voanhduy1710/ro-idle-releases`).

- [ ] **Releases repository**: GitHub → *New repository*: name `ro-idle-releases`, **Private**, tick *Add a README*
      (a release needs one commit to hang its tag on). Never push code to it. (Making it public would let the apps
      update with no token at all; then leave `secrets/update-token.txt` out.)
- [ ] **Token**: GitHub → *Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new
      token*. Name `ro-idle-updates`; Resource owner: you; *Only select repositories*: **`ro-idle-releases`** (never
      `ro-mobile-game`); Repository permissions: **Contents: Read-only** (Metadata: Read-only is added by itself).
      Nothing else. Pick an expiry you will remember (the app's update check fails quietly after it; renew and
      rebuild).
- [ ] Save it as the only line of `secrets/update-token.txt`:
      ```sh
      mkdir -p secrets && printf '%s\n' '<paste the token>' > secrets/update-token.txt
      ```
- [ ] Check it reads the releases: `curl -s -H "Authorization: Bearer $(cat secrets/update-token.txt)" https://api.github.com/repos/voanhduy1710/ro-idle-releases/releases | head -5`
      (a JSON list, `[]` when there are no releases yet; not "Bad credentials"). And that it reaches nothing else:
      the same command with `ro-mobile-game` instead must say "Not Found".

Debug builds without this file still work, and a release APK goes without it only with `node tools/release/build-android.mjs --no-update-token`; such builds cannot update themselves ("no update token in this build" in More).
The token ends up inside the APK and the exe; that is why it must be read-only and limited to the releases-only
repository.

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
      `saves`, `save_history`, `get_save` or `upload_save`.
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

- [ ] **Build** (needs `secrets/update-token.txt` for self-update; about 8 minutes with the web export):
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
      who can write releases to `ro-idle-releases` (your GitHub account) could ship code to every PC. With a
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

Releases (in `voanhduy1710/ro-idle-releases`, not the source repository) carry the APK and the three exe files under one tag `v<version>`. The apps only look at the **latest**
release, so every release must carry all four files.

- [ ] Prepare the version (Android side; refuses a dirty tree, runs typecheck, tests, builds the APK):
      ```sh
      node tools/release/release-android.mjs 0.2.0
      ```
      Set the same version in `apps/desktop/package.json` → `"version"` (the exe's update check compares it), then
      build the exe: `pnpm desktop:build`.
- [ ] Review, commit, tag and push (only you push):
      ```sh
      git add apps/mobile/app.json apps/desktop/package.json && git commit -m "Release 0.2.0"
      git tag v0.2.0 && git push && git push origin v0.2.0
      ```
- [ ] Publish the APK to the releases-only repository (writes the release with your notes), then add the exe files to
      the same release:
      ```sh
      node tools/release/release-android.mjs 0.2.0 --publish --notes-file <your reviewed notes.md>
      gh release upload v0.2.0 --repo voanhduy1710/ro-idle-releases apps/desktop/release/RO-Idle-Setup-0.2.0.exe apps/desktop/release/RO-Idle-Setup-0.2.0.exe.blockmap apps/desktop/release/latest.yml
      gh release view v0.2.0 --repo voanhduy1710/ro-idle-releases          # four files listed
      ```
- [ ] **Update round trip** (stage 7 Task 3): install the previous version on the PC and the phone, publish the next
      one, and check that both offer it, install it, and keep the save. Then delete throw-away test releases:
      `gh release delete v0.9.x --cleanup-tag --repo voanhduy1710/ro-idle-releases`.

(The plan's one-command `tools/release/release.mjs <version>` for both apps is not written yet: it waits for the
first real round trip above.)

## 7. Final checks before 1.0.0

- [ ] Phone and exe signed in to the same account; Save online on one, *Load online* offer on the other; then play
      on both without syncing and check the warning before overwrite (plan Task 5, last step).
- [ ] Debug → State hash on the phone and on the exe after one hour of catch-up: the same number.
- [ ] Sign-ups still off in Supabase; `git status` shows nothing under `secrets/`.
