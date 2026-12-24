import { describe, expect, it } from 'vitest'
import { haveRealSheets, readSheet } from '../../render/real-sheets.ts'
import { extentOf, fitMonster } from './monster-size.ts'

describe('monster size', () => {
  it('has a middling size for a monster without a sheet', () => {
    expect(extentOf(null)).toEqual(extentOf(null))
    expect(extentOf(null).top).toBeGreaterThan(40)
  })

  it.skipIf(!haveRealSheets)('reads how far a monster reaches from its own sheet', () => {
    const poring = extentOf(readSheet('monsters/PORING'))
    const abyss = extentOf(readSheet('monsters/KNIGHT_OF_ABYSS'))
    expect(poring.top).toBeLessThan(60)
    expect(abyss.top).toBeGreaterThan(200)
    // Too tall for the scene with its bar and name: drawn smaller as a whole, only as much as needed.
    expect(fitMonster(abyss, 360).scale).toBeLessThan(1)
    expect(fitMonster(abyss, 360).scale).toBeGreaterThan(0.75)
  })
})
