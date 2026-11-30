import { expect, it } from 'vitest'
import { importShops } from './shops.ts'
import { Report } from './report.ts'
import type { NpcEntry } from './npc-script.ts'

it('imports yes/no/default discount flags and retains them on duplicates', () => {
  const entry = (name: string, parameters: string, type = 'shop', option = ''): NpcEntry => ({ name, parameters, type, option, position: 'prontera,1,1,0', file: 'test', line: 1, body: '' })
  const shops = importShops([entry('yes', '1,yes'), entry('no', '1,no'), entry('default', '1'), entry('copy', '1', 'duplicate', 'no')], new Report(), [])
  expect(shops.map(s => [s.id, s.discount])).toEqual([['yes', true], ['no', false], ['default', true], ['copy', false]])
})
