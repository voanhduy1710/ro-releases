import { describe, expect, it } from 'vitest'
import { isNewer } from './compare-versions.ts'

describe('release versions', () => {
  it.each([
    ['0.2.0', '0.1.9', true], ['0.10.0', '0.9.0', true], ['1.0.0', '0.99.99', true],
    ['0.1.0', '0.1.0', false], ['0.1.0', '0.2.0', false], ['0.2.0-beta', '0.1.0', false],
    ['v0.2.0', '0.1.0', false], ['0.2.0', 'unknown', false], ['01.2.0', '0.1.0', false],
    ['999999999999999999999.0.0', '1.0.0', false]
  ])('%s newer than %s: %s', (candidate, installed, expected) => {
    expect(isNewer(candidate, installed)).toBe(expected)
  })
})
