import { describe, expect, it } from 'vitest'
import { allLooks, defaultLookSettings, resolveLook } from './theme.ts'

describe('look setting', () => {
  it('defaults to faithful windows for the fight and flat panels for lists', () => {
    expect(resolveLook(defaultLookSettings, 'fight')).toBe('a')
    expect(resolveLook(defaultLookSettings, 'lists')).toBe('b')
  })

  it('flips both surfaces with one setting', () => {
    expect(resolveLook(allLooks('a'), 'lists')).toBe('a')
    expect(resolveLook(allLooks('b'), 'fight')).toBe('b')
  })
})
