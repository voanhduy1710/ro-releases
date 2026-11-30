/**
 * Whether this is a development build. `__DEV__` is a global that Metro defines: true under `expo start` and in
 * the dev client, false in the production bundles (`expo export --platform web` for the exe, and the release
 * variant of the Android build, where the React Native gradle plugin bundles with `--dev false`). In a release
 * bundle Metro inlines it as `false`, so code behind `isDevBuild()` is dropped. Outside Metro (vitest, node) it
 * is undefined, which counts as "not dev".
 */
declare const __DEV__: boolean | undefined

export function isDevBuild(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true
}
