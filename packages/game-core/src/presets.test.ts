import { expect, it } from 'vitest'
import { loadTestData } from './data/test-data.ts'
import { addCharacter, debugGame, play } from './engine/test-kit.ts'
import { applyCommand } from './engine/commands.ts'
import { refineInfo } from './gear/refine.ts'
import { presetRuleChanges } from './presets.ts'
import type { SkillRule } from './state/types.ts'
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
it('a piece improved since stays the same piece; one that is gone is reported and never replaced by another copy', () => {
  let s = play(start(), data, { kind: 'saveLoadout', characterId: 'c1', name: 'Farm' })
  const { rightHand: weapon, armor } = s.characters.c1!.equipment as { rightHand: string; armor: string }
  const pieces = s.account.storage.pieces
  // Another Cotton Shirt, just like the saved one: it must not be put on in its place.
  s = { ...s, account: { ...s.account, storage: { ...s.account.storage, pieces: { ...pieces, [weapon]: { ...pieces[weapon]!, refine: 7, cards: [4035] }, i99: { ...pieces[armor]!, id: 'i99' } } } } }
  const improved = applyCommand(s, data, { kind: 'applyLoadout', characterId: 'c1', name: 'Farm' })
  expect(improved.error).toBeNull()
  expect(improved.notices).toEqual([])
  expect(improved.state.characters.c1!.equipment).toEqual(s.characters.c1!.equipment)
  expect(improved.state.account.storage.pieces[weapon]).toEqual({ ...pieces[weapon]!, refine: 7, cards: [4035] })
  s = play(s, data, { kind: 'unequip', characterId: 'c1', slot: 'armor' })
  const { [armor]: _sold, ...left } = s.account.storage.pieces
  s = { ...s, account: { ...s.account, storage: { ...s.account.storage, pieces: left } } }
  const gone = applyCommand(s, data, { kind: 'applyLoadout', characterId: 'c1', name: 'Farm' })
  expect(gone.notices).toEqual([`Missing: Cotton Shirt +0 (${armor}).`])
  expect(gone.state.characters.c1!.equipment.armor).toBeUndefined()
  expect(gone.state.characters.c1!.equipment.rightHand).toBe(weapon)
})
it('real refining and a real card keep the piece, so the set still finds it', () => {
  let s = addCharacter(debugGame(5), data, { job: 'Knight', baseLevel: 99, jobLevel: 50, gear: ['Slayer_'] }).state
  const weapon = s.characters.c1!.equipment.rightHand!
  const ore = refineInfo(s.account.storage.pieces[weapon]!, data)!.oreItemId
  s = play(s, data, { kind: 'debugGiveItem', itemId: ore, amount: 4 }, { kind: 'debugGiveItem', itemId: 4035, amount: 1 }, { kind: 'saveLoadout', characterId: 'c1', name: 'Farm' })
  s = { ...s, account: { ...s.account, zeny: 1_000_000 } }
  s = play(s, data, { kind: 'refine', pieceId: weapon, times: 4, stopAtSafeLimit: true }, { kind: 'slotCard', pieceId: weapon, cardItemId: 4035 })
  expect(s.account.storage.pieces[weapon]!.refine).toBeGreaterThan(0)
  const result = applyCommand(s, data, { kind: 'applyLoadout', characterId: 'c1', name: 'Farm' })
  expect(result.notices).toEqual([])
  expect(result.state.characters.c1!.equipment.rightHand).toBe(weapon)
})
const rule = (id: string, percent: number): SkillRule => ({ id, when: { kind: 'selfHpBelow', percent }, then: { kind: 'item', itemId: 501 } })
it('tells whose rules would be replaced, and keeps the rules of now when told to', () => {
  let s = play(start(), data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('a', 50)] }, { kind: 'saveLoadout', characterId: 'c1', name: 'Rules', includeRules: true }, { kind: 'saveLoadout', characterId: 'c1', name: 'Gear' })
  const apply = { kind: 'applyLoadout', characterId: 'c1', name: 'Rules' } as const
  expect(presetRuleChanges(s, data, apply)).toEqual([])
  // The same rule with its fields in another order is the same rule.
  const { id, when, then } = s.characters.c1!.skillRules[0]!
  expect(presetRuleChanges({ ...s, characters: { ...s.characters, c1: { ...s.characters.c1!, skillRules: [{ then, when, id }] } } }, data, apply)).toEqual([])
  s = play(s, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('a', 50), rule('b', 20)] })
  const now = s.characters.c1!.skillRules
  expect(presetRuleChanges(s, data, apply)).toEqual(['c1'])
  expect(presetRuleChanges(s, data, { ...apply, name: 'Gear' })).toEqual([])
  expect(presetRuleChanges(s, data, { ...apply, name: 'Nothing' })).toEqual([])
  expect(play(s, data, { ...apply, keepRules: true }).characters.c1!.skillRules).toEqual(now)
  expect(play(s, data, { ...apply, keepRules: true }).characters.c1!.currentLoadout).toBe('Rules')
  expect(play(s, data, apply).characters.c1!.skillRules).toEqual([rule('a', 50)])
  // A saved party: one answer for all members; only those who would get other rules are named.
  s = addCharacter(s, data, { job: 'Novice', baseLevel: 1, jobLevel: 1 }).state
  s = play(s, data, { kind: 'saveLoadout', characterId: 'c2', name: 'Same', includeRules: true }, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' }, { kind: 'saveParty', partyId: 'p1', name: 'Team', loadouts: { c1: 'Rules', c2: 'Same' } })
  const team = { kind: 'applySavedParty', partyId: 'p1', name: 'Team' } as const
  expect(presetRuleChanges(s, data, team)).toEqual(['c1'])
  expect(play(s, data, { ...team, keepRules: true }).characters.c1!.skillRules).toEqual(now)
  expect(play(s, data, team).characters.c1!.skillRules).toEqual([rule('a', 50)])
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
