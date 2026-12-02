import { expect, it } from 'vitest'
import { loadTestData } from './data/test-data.ts'
import { addCharacter, debugGame, play } from './engine/test-kit.ts'
import { applyCommand } from './engine/commands.ts'
import { parseSave, serializeSave } from './save/serialize.ts'
const data = loadTestData()
function start() { return addCharacter(debugGame(92), data, { job: 'Knight', baseLevel: 99, jobLevel: 50, gear: ['Claymore', 'Cotton_Shirt'] }).state }
it('restores exact pieces and rules without changing refine/cards, and old saves and new fields round-trip', () => {
  const old = start()
  expect(parseSave(serializeSave(old))).toEqual({ state: old })
  let s = play(old, data, { kind: 'saveLoadout', characterId: 'c1', name: 'Farm', includeRules: true })
  const wanted = structuredClone(s.characters.c1!.equipment)
  const pieces = structuredClone(s.account.storage.pieces)
  s = play(s, data, { kind: 'unequip', characterId: 'c1', slot: 'rightHand' }, { kind: 'applyLoadout', characterId: 'c1', name: 'Farm' }, { kind: 'saveParty', partyId: 'p1', name: 'Team' })
  expect(s.characters.c1!.equipment).toEqual(wanted)
  expect(s.account.storage.pieces).toEqual(pieces)
  expect(parseSave(serializeSave(s))).toEqual({ state: s })
})
it('reports missing and changed pieces, equips the rest and never substitutes another copy', () => {
  let s = play(start(), data, { kind: 'saveLoadout', characterId: 'c1', name: 'Farm' })
  const c = s.characters.c1!, weapon = c.equipment.rightHand!, armor = c.equipment.armor!
  s = { ...s, account: { ...s.account, storage: { ...s.account.storage, pieces: { ...s.account.storage.pieces, [weapon]: { ...s.account.storage.pieces[weapon]!, refine: 1 } } } } }
  const result = applyCommand(s, data, { kind: 'applyLoadout', characterId: 'c1', name: 'Farm' })
  expect(result.error).toBeNull()
  expect(result.notices?.join(' ')).toContain(weapon)
  expect(result.state.characters.c1!.equipment.rightHand).toBeUndefined()
  expect(result.state.characters.c1!.equipment.armor).toBe(armor)
  expect(result.state.account.storage.pieces[weapon]!.refine).toBe(1)
})
it('does not steal worn pieces and retains job/level restrictions', () => {
  let s = play(start(), data, { kind: 'saveLoadout', characterId: 'c1', name: 'Farm' })
  const weapon = s.characters.c1!.equipment.rightHand!
  const second = addCharacter(s, data, { job: 'Knight', baseLevel: 99, jobLevel: 50 })
  s = play(second.state, data, { kind: 'unequip', characterId: 'c1', slot: 'rightHand' }, { kind: 'equip', characterId: second.id, pieceId: weapon })
  const refused = applyCommand(s, data, { kind: 'applyLoadout', characterId: 'c1', name: 'Farm' })
  expect(refused.notices?.join(' ')).toContain('wearing')
  expect(refused.state.characters[second.id]!.equipment.rightHand).toBe(weapon)
  s = { ...s, characters: { ...s.characters, c1: { ...s.characters.c1!, job: 'Novice', baseLevel: 1 } } }
  expect(applyCommand(s, data, { kind: 'applyLoadout', characterId: 'c1', name: 'Farm' }).state.characters.c1!.equipment.rightHand).toBeUndefined()
})
it('applies saved party membership through normal assign rules, loadouts and missing-character reporting', () => {
  let s = play(start(), data, { kind: 'saveLoadout', characterId: 'c1', name: 'Farm' }, { kind: 'saveParty', partyId: 'p1', name: 'Team' })
  s = addCharacter(s, data, { job: 'Novice', baseLevel: 1, jobLevel: 1 }).state
  const result = applyCommand(s, data, { kind: 'applySavedParty', partyId: 'p2', name: 'Team' })
  expect(result.error).toBeNull()
  expect(result.state.characters.c1!.partyId).toBe('p2')
  expect(result.state.parties.p1).toBeUndefined()
  expect(result.state.parties.p2!.members).toEqual(['c2', 'c1'])
  expect(result.state.characters.c1!.currentLoadout).toBe('Farm')
  const bad = structuredClone(s)
  bad.characters.c1!.loadouts![0]!.equipment.rightHand!.refine = -1
  expect(parseSave(serializeSave(bad))).toHaveProperty('error', 'invalid')
})
