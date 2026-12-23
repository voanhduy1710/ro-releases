import { createRequire } from 'node:module'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
const require = createRequire(import.meta.url)

/**
 * The web build (browser and exe) must hold every page in its first bundle. A page fetched on its first opening waits
 * behind React's Suspense, and React retries it at a low priority that never expires. The game loop changes the store
 * every frame, which restarts that retry each time: on a busy PC the page stayed empty until the window was resized.
 */
describe('pages of the app', () => {
  it.each(['web', 'android'])('are all part of the first bundle on %s', (platform) => {
    const { getConfig } = require('expo/config')
    const fromExpo = createRequire(require.resolve('expo/package.json'))
    // The function the bundler itself asks, so a new default in Expo shows up here.
    const { getAsyncRoutesFromExpoConfig } = fromExpo('@expo/cli/build/src/start/server/middleware/metroOptions.js')
    const { exp } = getConfig(path.join(import.meta.dirname, '..'), { skipSDKVersionRequirement: true })
    expect(getAsyncRoutesFromExpoConfig(exp, 'production', platform)).toBe(false)
    expect(getAsyncRoutesFromExpoConfig(exp, 'development', platform)).toBe(false)
  })
})
