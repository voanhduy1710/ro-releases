import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { archiveNames, clientAvailable, clientDir } from '../paths.ts'
import { GrfArchive, normalizeName } from './grf-archive.ts'
import { GrfSet } from './grf-set.ts'

describe.skipIf(!clientAvailable)('GrfSet over rdata.grf and data.grf', () => {
  const rdata = clientAvailable ? GrfArchive.open(join(clientDir, archiveNames[0])) : undefined
  const data = clientAvailable ? GrfArchive.open(join(clientDir, archiveNames[1])) : undefined
  const set = new GrfSet(clientAvailable ? [rdata!, data!] : [])
  afterAll(() => set.close())

  /** A file present in both archives whose content differs, so the test can tell which archive answered. */
  function findConflict(): string {
    const inData = new Set(data!.list().map(normalizeName))
    for (const name of rdata!.list()) {
      if (!inData.has(normalizeName(name))) continue
      if (rdata!.entry(name)!.realSize !== data!.entry(name)!.realSize) return name
    }
    throw new Error('no file differs between rdata.grf and data.grf')
  }

  it('lets rdata.grf win when both archives have a file', () => {
    const name = findConflict()
    expect(set.source(name)).toBe(rdata)
    expect(set.read(name.toUpperCase().replaceAll('\\', '/')).length).toBe(rdata!.entry(name)!.realSize)
  })

  it('falls back to data.grf for files only it has', () => {
    const name = 'data\\sprite\\몬스터\\anubis.spr'
    expect(rdata!.has(name)).toBe(false)
    expect(set.read(name).length).toBe(469_445)
  })

  it('lists each file once', () => {
    const names = set.list()
    expect(new Set(names.map(normalizeName)).size).toBe(names.length)
    expect(names.length).toBeGreaterThan(97_395)
  })
})

describe.skipIf(!clientAvailable)('optional fallback archives', () => {
  it('ignores a missing optional archive while keeping the standard archives required', () => {
    const set = GrfSet.open(clientDir, archiveNames, ['missing-optional-archive.grf'])
    try {
      expect(set.has('data\\sprite\\몬스터\\poring.spr')).toBe(true)
    } finally { set.close() }
  })

  it.skipIf(!existsSync(join(clientDir, 'Trinity.grf')))('uses Trinity only for names absent from standard archives', () => {
    const standard = GrfSet.open(clientDir, archiveNames)
    const fallback = GrfArchive.open(join(clientDir, 'Trinity.grf'))
    const combined = GrfSet.open(clientDir, archiveNames, ['Trinity.grf'])
    try {
      const shared = fallback.list().find((name) => standard.has(name))!
      // Trinity also contains a corrupt non-art entry; use one of its actual recovered sprite files.
      const unique = 'data\\sprite\\몬스터\\aguardian90_8.gr2.spr'
      expect(shared).toBeDefined()
      expect(unique).toBeDefined()
      expect(combined.source(shared)?.path).toBe(standard.source(shared)?.path)
      expect(combined.read(shared)).toEqual(standard.read(shared))
      expect(combined.source(unique)?.path).toBe(fallback.path)
      expect(combined.read(unique)).toEqual(fallback.read(unique))
    } finally { standard.close(); fallback.close(); combined.close() }
  })
})
