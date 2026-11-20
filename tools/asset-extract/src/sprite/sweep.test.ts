import { describe, expect, it } from 'vitest'
import { GrfSet } from '../grf/grf-set.ts'
import { formatVersion } from '../manifest.ts'
import { ClientNames } from '../names.ts'
import { archiveNames, clientAvailable, clientDir } from '../paths.ts'
import { wantedMonsters } from '../wanted.ts'
import { decodeAct } from './act.ts'
import { decodeSpr } from './spr.ts'

describe.skipIf(!clientAvailable)('every Pre-Renewal monster sprite in the client', () => {
  it('decodes, whatever its SPR / ACT version', () => {
    const grf = GrfSet.open(clientDir, archiveNames)
    try {
      const names = new ClientNames(grf)
      const failures: string[] = []
      const versions = new Set<string>()
      const decoded = new Set<string>()
      for (const monster of wantedMonsters(undefined).entries) {
        const resolved = names.monster(monster)
        if ('reason' in resolved || decoded.has(resolved.path)) continue
        decoded.add(resolved.path)
        try {
          const spr = decodeSpr(grf.read(`${resolved.path}.spr`))
          const act = decodeAct(grf.read(`${resolved.path}.act`))
          versions.add(formatVersion('SPR', spr.version)).add(formatVersion('ACT', act.version))
          if (spr.frames.some((frame) => frame.rgba.length !== frame.width * frame.height * 4)) {
            failures.push(`${monster.aegisName}: a frame has the wrong number of pixels`)
          }
          if (act.actions.some((action) => !(action.delayMs > 0))) {
            failures.push(`${monster.aegisName}: an action has no delay`)
          }
        } catch (error) {
          failures.push(`${monster.aegisName}: ${(error as Error).message}`)
        }
      }
      console.log(`${decoded.size} monster sprites decoded; versions met: ${[...versions].sort().join(', ')}`)
      expect(failures).toEqual([])
      expect(decoded.size).toBeGreaterThan(500)
    } finally {
      grf.close()
    }
  })
})
