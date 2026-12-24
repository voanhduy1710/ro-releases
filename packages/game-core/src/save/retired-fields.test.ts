import { expect, it } from 'vitest'
import { createNewGame } from '../engine/new-game.ts'
import { packText } from './pack.ts'
import { parseSave, serializeSave } from './serialize.ts'
import { CURRENT_SAVE_VERSION } from './migrate.ts'

it.each([{ balanceMs: 21_600_000, earnCarry: 17 }, 'obsolete value', null])('loads old v4 bank fields and drops them: %j', (timeBank) => {
  const state = createNewGame(19)
  const old = { ...state, account: { ...state.account, timeBank }, settings: { ...state.settings, bankZenyPercent: 70 } }
  const parsed = parseSave(packText(JSON.stringify(old)))
  expect(parsed).toEqual({ state })
  if ('state' in parsed) {
    expect(parsed.state.version).toBe(CURRENT_SAVE_VERSION)
    expect(serializeSave(parsed.state)).toBe(serializeSave(state))
    expect(parseSave(serializeSave(parsed.state))).toEqual(parsed)
  }
})

