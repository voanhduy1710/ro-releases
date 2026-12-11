import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: { alias: [
    // Tests resolve the web build of the device storage (as the bundler does for the browser), not the expo-file-system one.
    { find: /^(.*\/save\/device-storage)$/, replacement: '$1.web.ts' },
    { find: /^react-native$/, replacement: fileURLToPath(new URL('./apps/mobile/node_modules/react-native-web/dist/index.js', import.meta.url)) }] },
  esbuild: { jsx: 'automatic' },
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'tools/*/src/**/*.test.ts',
      // Stage 7: the access-rule test against the real Supabase project; it skips itself without the owner's keys.
      'tools/online-test/*.test.ts',
      // App tests are plain TypeScript run in Node; anything that needs React Native stays out of them.
      'apps/*/{src,plugins}/**/*.test.ts',
      'apps/mobile/src/**/*.render.test.tsx',
      'apps/mobile/scripts/*.test.mjs'
    ],
    setupFiles: ['./vitest.setup.ts'],
    testTimeout: 120_000
  }
})
