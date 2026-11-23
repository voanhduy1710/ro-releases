import { beforeAll, describe, expect, it } from 'vitest'
import { importKafraWarps, KAFRA_FUNCTIONS_FILE } from './kafra.ts'
import { readAllNpcEntries, type NpcEntry } from './npc-script.ts'
import { openReference } from './reference.ts'
import { Report } from './report.ts'
import { fixtureReference } from './test-fixture.ts'

const ref = openReference()
const report = new Report()
let edges: ReturnType<typeof importKafraWarps>

beforeAll(() => {
  edges = importKafraWarps(ref, readAllNpcEntries(ref), report)
}, 120_000)

const from = (map: string) => edges.filter((w) => w.fromMap === map)

describe('Kafra edges of the reference', () => {
  it('lists the prices of Prontera in the order of its table', () => {
    expect(from('prontera').map((w) => [w.toMap, w.price])).toEqual([
      ['izlude', 600], ['geffen', 1200], ['payon', 1200], ['morocc', 1200], ['gef_fild10', 1700], ['alberta', 1800]
    ])
    expect(from('prontera').every((w) => w.via === 'kafra')).toBe(true)
  })

  it('maps the destination names to their cells, Pre-Renewal Izlude included', () => {
    const to = (map: string, dest: string) => from(map).find((w) => w.toMap === dest)
    expect(to('prontera', 'izlude')).toMatchObject({ toX: 91, toY: 105 })
    expect(to('aldebaran', 'mjolnir_02')).toMatchObject({ toX: 99, toY: 351, price: 1700 })
    expect(to('morocc', 'cmd_fild07')).toMatchObject({ toX: 127, toY: 134, price: 1200 })
    expect(to('aldebaran', 'yuno')).toMatchObject({ price: 1200 })
    expect(to('yuno', 'aldebaran')).toMatchObject({ toX: 168, toY: 112 })
  })

  it('gives edges only to towns with a loaded Kafra, from the Kafra NPC position', () => {
    expect(from('job3_rune01')).toEqual([])
    expect(from('izlude').map((w) => w.toMap)).toEqual(['geffen', 'payon', 'morocc', 'aldebaran'])
    expect(from('prontera')[0]).toMatchObject({ fromX: 152, fromY: 326 })
    expect(report.ofKind('kafra-town-not-loaded').map((e) => e.id)).toEqual(['job3_rune01'])
  })

  it('reports Kafras that call the table on a map that has none', () => {
    expect(report.ofKind('kafra-map-without-table').map((e) => e.id)).toContain('pay_arche')
    expect(report.ofKind('kafra-destination-unknown')).toEqual([])
    expect(edges.length).toBeGreaterThan(30)
  })
})

describe('Kafra edges from a small script', () => {
  const functions = `function\tscript\tF_KafSet\t{
\t.@map$ = strnpcinfo(4);
\tif (.@map$ == "a") {
\t\tsetarray @wrpP[0], 100, 200, 300;
\t\tsetarray @wrpD$[0], "B", "C", "Nowhere";
\t} else if (.@map$ == "b") {
\t\tsetarray @wrpD$[0], "A";
\t}
}
function\tscript\tF_KafTele\t{
\tif (@wrpD$[.@j] == "B") warp "map_b", 1, 2;
\telse if (@wrpD$[.@j] == "C") {
\t\tif (checkre(0) == true)
\t\t\twarp "map_c", 5, 5;
\t\telse
\t\t\twarp "map_c", 7, 8;
\t}
}
`
  const entry = (over: Partial<NpcEntry>): NpcEntry => ({ file: 'x', line: 1, position: 'a,10,20,0', type: 'script', option: '', name: 'Kafra::k', parameters: '', body: 'callfunc "F_KafSet";', ...over })

  it('reads tables, takes the Pre-Renewal cell, and reports what it cannot read', () => {
    const small = new Report()
    const warps = importKafraWarps(fixtureReference({ [KAFRA_FUNCTIONS_FILE]: functions }), [entry({})], small)
    expect(warps).toEqual([
      { fromMap: 'a', fromX: 10, fromY: 20, toMap: 'map_b', toX: 1, toY: 2, via: 'kafra', price: 100 },
      { fromMap: 'a', fromX: 10, fromY: 20, toMap: 'map_c', toX: 7, toY: 8, via: 'kafra', price: 200 }
    ])
    expect(small.ofKind('kafra-destination-unknown').map((e) => e.id)).toEqual(['Nowhere'])
    expect(small.ofKind('kafra-table-unreadable').map((e) => e.id)).toEqual(['b'])
  })

  it('follows duplicates of a script and says nothing is imported when the file is missing', () => {
    const dup = entry({ type: 'duplicate', option: 'k', body: '', name: 'K2', position: 'a,1,1,0' })
    expect(importKafraWarps(fixtureReference({ [KAFRA_FUNCTIONS_FILE]: functions }), [entry({ position: '-' }), dup], new Report())).toHaveLength(2)
    const none = new Report()
    expect(importKafraWarps(fixtureReference({}), [], none)).toEqual([])
    expect(none.ofKind('kafra-file-missing')).toHaveLength(1)
  })
})
