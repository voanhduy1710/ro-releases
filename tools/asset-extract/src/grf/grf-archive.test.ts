import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { clientAvailable, clientDir, skipMessage } from '../paths.ts'
import { GrfArchive, normalizeName } from './grf-archive.ts'

if (!clientAvailable) console.warn(skipMessage)

describe('normalizeName', () => {
  it('ignores case and slash direction', () => {
    expect(normalizeName('Data/Sprite\\ANUBIS.spr')).toBe('data\\sprite\\anubis.spr')
  })
})

describe.skipIf(!clientAvailable)('GrfArchive on data.grf', () => {
  const grf = clientAvailable ? GrfArchive.open(join(clientDir, 'data.grf')) : undefined
  afterAll(() => grf?.close())

  it('lists 97,395 files', () => {
    expect(grf!.list()).toHaveLength(97_395)
  })

  it('reads an entry stored past the 2 GB mark byte-exact', () => {
    expect(grf!.entry('data\\prontera.gat')?.offset).toBe(2_596_646_474)
    const data = grf!.read('data/prontera.gat')
    expect(data.length).toBe(2_446_094)
    // A .gat file is a 14-byte header (magic, version, width, height) plus 20 bytes per cell.
    expect(data.toString('latin1', 0, 4)).toBe('GRAT')
    const width = data.readUInt32LE(6)
    const height = data.readUInt32LE(10)
    expect(14 + width * height * 20).toBe(data.length)
  })

  it('finds names with Korean path parts, in any case and slash direction', () => {
    expect(grf!.has('data\\sprite\\몬스터\\anubis.spr')).toBe(true)
    const spr = grf!.read('data/sprite/몬스터/ANUBIS.SPR')
    expect(spr.length).toBe(469_445)
    expect(spr.toString('latin1', 0, 2)).toBe('SP')
  })

  it('throws a clear error for a missing file', () => {
    expect(grf!.has('data\\no-such-file.xyz')).toBe(false)
    expect(() => grf!.read('data\\no-such-file.xyz')).toThrow(/not found/)
  })
})
