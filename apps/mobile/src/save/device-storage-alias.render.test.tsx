// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

describe('vitest device-storage alias', () => {
  it('resolves the web build for a relative import from inside save/', async () => {
    const appSave = await import('./SaveProofLines.tsx')
    expect(appSave).toBeTruthy()
  })
})
