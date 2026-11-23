import { farmableMaps, towns } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from './game-data.ts'
import { readableMapName } from './map-name-table.ts'

describe('readableMapName', () => {
  it.each([
    ['prt_fild08', 'Prontera Field 08'],
    ['pay_dun00', 'Payon Cave F1'],
    ['pay_dun04', 'Payon Cave F5'],
    ['in_sphinx4', 'Sphinx F4'],
    ['moc_pryd03', 'Pyramid F3'],
    ['prt_sewb1', 'Prontera Culvert B1'],
    ['iz_dun00', 'Byalan Dungeon F1'],
    ['gef_fild10', 'Geffen Field 10'],
    ['mjolnir_02', 'Mjolnir Field 02'],
    ['tha_t05', 'Thanatos Tower F5'],
    ['pvp_n_8-3', 'PvP Arena 3'],
    ['new_1-3', 'Training Ground 1'],
    ['beach_dun', 'Beach Dungeon'],
    ['beach_dun2', 'Beach Dungeon F2'],
    ['gl_church', 'Glast Heim Church'],
    ['prontera', 'Prontera']
  ])('%s reads %s', (code, name) => {
    expect(readableMapName(code)).toBe(name)
  })

  it('has nothing for an unknown code and does not trip on inherited names', () => {
    expect(readableMapName('no_such_map')).toBeNull()
    expect(readableMapName('constructor')).toBeNull()
  })

  it('covers every farmable map and every town', () => {
    const data = getGameData()
    const missing = [...farmableMaps(data).map((map) => map.name), ...towns(data)].filter((code) => readableMapName(code) === null)
    expect(missing).toEqual([])
  })
})
