import { afterEach, describe, expect, it, vi } from 'vitest'
import { isDevBuild } from './build-kind.ts'

afterEach(() => vi.unstubAllGlobals())

describe('isDevBuild (owner decision L15)', () => {
  it('is false when __DEV__ is not defined (node, vitest) or false (release bundles)', () => {
    expect(isDevBuild()).toBe(false)
    vi.stubGlobal('__DEV__', false)
    expect(isDevBuild()).toBe(false)
  })

  it('is true only when Metro sets __DEV__ to true (expo start, dev client)', () => {
    vi.stubGlobal('__DEV__', true)
    expect(isDevBuild()).toBe(true)
  })
})
