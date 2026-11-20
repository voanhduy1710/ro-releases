import { afterAll, describe, expect, it } from 'vitest'
import { GrfSet } from './grf/grf-set.ts'
import { ClientNames } from './names.ts'
import { archiveNames, clientAvailable, clientDir } from './paths.ts'

describe.skipIf(!clientAvailable)('ClientNames', () => {
  const grf = clientAvailable ? GrfSet.open(clientDir, archiveNames) : undefined
  const names = grf && new ClientNames(grf)
  afterAll(() => grf?.close())

  it("reads the client's compiled Lua tables", () => {
    expect(names!.problems).toEqual([])
  })

  it('finds a monster sprite through the table, by id or by name alone', () => {
    const expected = { path: 'data\\sprite\\몬스터\\anubis', via: 'client table' }
    expect(names!.monster({ id: 1098, aegisName: 'ANUBIS' })).toEqual(expected)
    expect(names!.monster({ aegisName: 'ANUBIS' })).toEqual(expected)
  })

  it('uses the table when the internal name differs from the sprite name', () => {
    // rAthena calls monster 1002 PORING; a wrong internal name must not matter when the id is known.
    expect(names!.monster({ id: 1002, aegisName: 'NOT_THE_SPRITE_NAME' })).toEqual({
      path: 'data\\sprite\\몬스터\\poring',
      via: 'client table'
    })
  })

  it('says why a monster has no sprite', () => {
    expect(names!.monster({ aegisName: 'NO_SUCH_MOB' })).toEqual({
      reason: "not in the client's table and no sprite carries the internal name"
    })
    // The Emperium is a 3D model in the client.
    expect(names!.monster({ id: 1288, aegisName: 'EMPELIUM' })).toMatchObject({ reason: /3D model/ })
  })

  it('finds an item icon whose file name is Korean', () => {
    // Item 501 is the Red Potion.
    expect(names!.itemIcon({ id: 501, aegisName: 'Red_Potion' })).toEqual({
      path: 'data\\texture\\유저인터페이스\\item\\빨간포션.bmp',
      via: 'client table'
    })
    expect(names!.itemIcon({ aegisName: 'No_Such_Item' })).toMatchObject({ reason: /not in the client/ })
  })
})
