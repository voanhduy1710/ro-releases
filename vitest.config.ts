import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: [
      'packages/*/src/**/*.test.ts',
      'tools/*/src/**/*.test.ts',
      // App tests are plain TypeScript run in Node; anything that needs React Native stays out of them.
      'apps/*/{src,plugins}/**/*.test.ts'
    ],
    testTimeout: 120_000
  }
})
