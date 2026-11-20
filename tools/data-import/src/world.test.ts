import { deflateSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import { openMapCache } from './map-cache.ts'
import { buildNameIndex, mobIndex } from './names.ts'
import { listNpcFiles, readNpcFile } from './npc-script.ts'
import { ImportError, openReference } from './reference.ts'
import { Report } from './report.ts'
import { fixtureReference } from './test-fixture.ts'
import { importWorld, type World } from './world.ts'

const ref = openReference()
const report = new Report()
let world: World

beforeAll(() => {
  // Shops are checked for structure only here, so the item list can stay empty; items.test.ts covers items.
  world = importWorld(ref, report, mobIndex(ref), [])
}, 120_000)

/** Maps reachable from `start` by following warps of the given kinds (breadth-first). */
function reachable(start: string, kinds: string[]): Map<string, number> {
  const next = new Map<string, string[]>()
  for (const warp of world.warps) {
    if (!kinds.includes(warp.via)) continue
    next.set(warp.fromMap, [...(next.get(warp.fromMap) ?? []), warp.toMap])
  }
  const distance = new Map([[start, 0]])
  const queue = [start]
  for (const map of queue) {
    for (const to of next.get(map) ?? []) {
      if (distance.has(to)) continue
      distance.set(to, (distance.get(map) ?? 0) + 1)
      queue.push(to)
    }
  }
  return distance
}

describe('spawns', () => {
  const total = (map: string, mobId: number): number =>
    world.spawns.filter((s) => s.map === map && s.mobId === mobId).reduce((sum, s) => sum + s.count, 0)

  it('puts 15 Anubis in in_sphinx4 and 10 in in_sphinx5', () => {
    expect(total('in_sphinx4', 1098)).toBe(15)
    expect(total('in_sphinx5', 1098)).toBe(10)
  })

  it('reads respawn delays and the boss flag', () => {
    const mimic = world.spawns.find((s) => s.map === 'in_sphinx3' && s.mobId === 1191)
    expect(mimic).toMatchObject({ count: 5, respawnMs: 600000, respawnVarianceMs: 300000, boss: false })
    const bosses = world.spawns.filter((s) => s.boss)
    expect(bosses.length).toBeGreaterThan(30)
    expect(bosses.every((s) => s.respawnMs > 0)).toBe(true)
  })

  it('only spawns monsters and maps that exist, or says so in the report', () => {
    const mobs = mobIndex(ref)
    const maps = new Set(world.maps.map((m) => m.name))
    expect(world.spawns.every((s) => mobs.id(s.mobId) !== null)).toBe(true)
    expect(world.spawns.every((s) => maps.has(s.map))).toBe(true)

    const missing = new Set(report.ofKind('map-missing-from-cache').map((e) => e.id))
    for (const spawn of world.spawns) {
      const map = world.maps.find((m) => m.name === spawn.map)
      if (map?.walkableCells === null) expect(missing.has(spawn.map)).toBe(true)
    }
  })
})

describe('maps', () => {
  it('knows the size and walkable area of prontera', () => {
    const prontera = world.maps.find((m) => m.name === 'prontera')
    expect(prontera).toMatchObject({ width: 312, height: 392 })
    expect(prontera?.walkableCells).toBeGreaterThan(0)
    expect(prontera?.walkableCells).toBeLessThan(312 * 392)
    expect(prontera?.flags).toContain('town')
  })

  it('has every map once', () => {
    expect(new Set(world.maps.map((m) => m.name)).size).toBe(world.maps.length)
    expect(world.maps.length).toBeGreaterThan(800)
  })
})

describe('warps', () => {
  it('connects prontera to in_sphinx4 through walk-in warp points', () => {
    const distance = reachable('prontera', ['portal'])
    expect(distance.has('in_sphinx4')).toBe(true)
    expect(distance.get('prt_fild08')).toBe(1)
  })

  it('also records warps done by NPCs', () => {
    expect(world.warps.some((w) => w.via === 'npc')).toBe(true)
    expect(reachable('prontera', ['portal', 'npc']).size).toBeGreaterThan(reachable('prontera', ['portal']).size)
  })
})

describe('script file list', () => {
  it('reads only Pre-Renewal and shared files, each once', () => {
    const files = listNpcFiles(ref)
    expect(files.length).toBeGreaterThan(300)
    expect(new Set(files).size).toBe(files.length)
    expect(files.some((f) => f.startsWith('npc/re/'))).toBe(false)
    expect(files).toContain('npc/pre-re/mobs/dungeons/in_sphinx.txt')
  })

  it('skips commented-out lines and reads code blocks as one definition', () => {
    const fixture = fixtureReference({
      'npc/pre-re/scripts_main.conf': 'npc: npc/a.txt\n//npc: npc/off.txt\nimport: npc/more.conf\n',
      'npc/more.conf': 'npc: npc/b.txt // trailing comment\n',
      'npc/a.txt': [
        '// a comment line',
        'town,10,10,4\tscript\tGuide#1\t100,{',
        '\tmes "braces in text } do not close the block";',
        '\tif (x) { warp "field",5,5; }',
        '}',
        'town,20,20,0\twarp\tout\t1,1,field,30,30',
        ''
      ].join('\n'),
      'npc/b.txt': 'field,0,0\tmonster\tPoring\t1002,5\n'
    })
    expect(listNpcFiles(fixture)).toEqual(['npc/a.txt', 'npc/b.txt'])
    const entries = readNpcFile(fixture, 'npc/a.txt')
    expect(entries.map((e) => [e.type, e.name, e.line])).toEqual([
      ['script', 'Guide#1', 2],
      ['warp', 'out', 6]
    ])
    expect(entries[0]?.body).toContain('warp "field",5,5;')
  })
})

describe('a map with spawns but no map cache entry (Review Focus 3)', () => {
  /** A map cache holding one 3 x 2 map with four walkable cells. */
  function cacheWith(name: string): Buffer {
    const cells = deflateSync(Buffer.from([0, 0, 1, 3, 5, 0]))
    const header = Buffer.alloc(8 + 12 + 8)
    header.writeUInt32LE(header.length + cells.length, 0)
    header.writeUInt16LE(1, 4)
    header.write(name, 8, 'latin1')
    header.writeInt16LE(3, 20)
    header.writeInt16LE(2, 22)
    header.writeInt32LE(cells.length, 24)
    return Buffer.concat([header, cells])
  }

  const fixture = (): ReturnType<typeof fixtureReference> =>
    fixtureReference({
      'npc/pre-re/scripts_main.conf': 'npc: npc/mobs.txt\n',
      'npc/mobs.txt': 'cached,0,0\tmonster\tPoring\t1002,5\nuncached,0,0\tmonster\tPoring\t1002,7\n',
      'conf/maps_athena.conf': 'map: cached\nmap: uncached\nmap: empty\n//map: disabled\n',
      'db/map_cache.dat': cacheWith('cached'),
      'db/pre-re/map_cache.dat': cacheWith('empty')
    })

  it('imports the map with walkableCells null and lists it in the report', () => {
    const fixtureReport = new Report()
    const mobs = buildNameIndex([{ id: 1002, aegisName: 'PORING' }])
    const imported = importWorld(fixture(), fixtureReport, mobs, [])

    expect(imported.spawns.map((s) => [s.map, s.count])).toEqual([
      ['cached', 5],
      ['uncached', 7]
    ])
    expect(imported.maps).toEqual([
      { name: 'cached', width: 3, height: 2, walkableCells: 4, flags: [] },
      { name: 'uncached', width: null, height: null, walkableCells: null, flags: [] },
      // The reverse case: in the cache, no spawns. Imported like any other map.
      { name: 'empty', width: 3, height: 2, walkableCells: 4, flags: [] }
    ])
    expect(fixtureReport.ofKind('map-missing-from-cache').map((e) => e.id)).toEqual(['uncached'])
  })

  it('stops on a damaged map cache and names the file', () => {
    const broken = fixtureReference({ 'db/map_cache.dat': cacheWith('cached').subarray(0, 20) })
    expect(() => openMapCache(broken)).toThrowError(ImportError)
    expect(() => openMapCache(broken)).toThrowError(/db\/map_cache\.dat/)
  })
})
