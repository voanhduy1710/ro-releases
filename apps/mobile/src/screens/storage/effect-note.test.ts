import { applyCommand, createNewGame, effectWorks, gearEffects } from '@ro-idle/game-core'
import { gameDataFiles } from '@ro-idle/game-data/bundle'
import type { Item } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { skillChoices } from '../character/rule-draft.ts'
import { effectNote, missingParts, PARTS_IN_A_LIST, pieceNotes } from './effect-note.ts'

const data = getGameData()
const items: readonly Item[] = gameDataFiles['items.json']
const text = (id: number, most?: number): string | null => effectNote(data.item(id), data, most)?.text ?? null

const FAMILIAR = 4020
const SAVAGE_BABE = 4017
const SKELETON_WORKER = 4092
const ICE_FALCHION = 1131
const STUNNER = 1522
const BLADE = 1108

describe('the note on effects that are not in this version', () => {
  it('says nothing works, or which part does not, and is silent when all works', () => {
    expect(text(SAVAGE_BABE)).toBe('Nothing this card does works in this version.')
    expect(text(FAMILIAR)).toBe('Not in this version: Blind on attack.')
    expect(text(SKELETON_WORKER)).toBeNull()
    expect(text(STUNNER)).toBe('Its special effects do not work in this version.')
    expect(text(ICE_FALCHION)).toBe('Not in this version: Freeze on attack; Freeze on yourself on attack; the skill Cold Bolt; casting Cold Bolt on attack.')
    expect(text(BLADE)).toBeNull()
    expect(effectNote(undefined, data)).toBeNull()
  })

  it('calls a drawback a drawback', () => {
    const of = (name: string): string | null => text(items.find((item) => item.name === name)!.id)
    expect(of('Ghostring Card')).toBe('Not in this version: slower HP recovery.')
    expect(of('Sohee Card')).toBe('Not in this version: faster SP recovery.')
    expect(of('The Paper Card')).toBe('Not in this version: losing SP per hit.')
  })

  it('says that recovery stops where it does: from -100 % on', () => {
    const of = (name: string): string | null => text(items.find((item) => item.name === name)!.id)
    expect(of('Samurai Spector Card')).toBe('Not in this version: no HP recovery; losing HP over time.')
    expect(of('High Wizard Card')).toBe('Not in this version: no SP recovery.')
    for (const name of ['Berserk Guitar', 'Spirited Guitar', 'Bloody Roar']) expect(of(name), name).toMatch(/\bno HP(?: or SP)? recovery\b/)
    for (const item of items) for (const effect of item.effects) {
      if (effect.kind !== 'hpRegenPercent' && effect.kind !== 'spRegenPercent') continue
      const stops = typeof effect.percent === 'number' && effect.percent <= -100
      if (stops) expect(text(item.id), item.name).toMatch(/no (?:HP|SP|HP or SP) recovery|Nothing this card does|special effects do not work/)
    }
  })

  it('keeps silent about what a card takes when it comes off', () => {
    const of = (name: string): string | null => text(items.find((item) => item.name === name)!.id)
    for (const name of ['Pitman Card', 'Hill Wind Card', 'Laurell Weinder Card', 'Red Ferus Card', 'Death Word Card']) expect(of(name), name).toBeNull()
  })

  it('names the skills that are not in this version and that an effect would need', () => {
    expect(text(items.find((item) => item.name === 'Veteran Axe')!.id)).toBe(
      'Not in this version: the bonus for Smith Dagger, Smith Sword, Smith Two-handed Sword, Smith Knucklebrace, Smith Spear, Smith Axe or Smith Mace.'
    )
  })

  it('a list names the first parts and counts the rest', () => {
    expect(text(ICE_FALCHION, PARTS_IN_A_LIST)).toBe('Not in this version: Freeze on attack; Freeze on yourself on attack; and 2 more.')
    expect(text(FAMILIAR, PARTS_IN_A_LIST)).toBe(text(FAMILIAR))
  })

  it('a piece tells of itself and of each card in it, the same card once', () => {
    expect(pieceNotes(BLADE, [SAVAGE_BABE, SAVAGE_BABE, FAMILIAR, SKELETON_WORKER], data)).toEqual([
      'Savage Babe Card: nothing it does works in this version.',
      'Familiar Card, not in this version: Blind on attack.'
    ])
    expect(pieceNotes(STUNNER, [], data)).toEqual(['Its special effects do not work in this version.'])
  })

  it('every card, weapon, armour and ammunition has a note exactly when the rules leave something of it out', () => {
    let noted = 0
    for (const item of items.filter((one) => ['Card', 'Weapon', 'Armor', 'Ammo'].includes(one.type))) {
      const { state } = gearEffects(item)
      const note = effectNote(item, data)
      expect(note?.state ?? null, item.name).toBe(state === 'none' || state === 'part' ? state : null)
      if (note === null) continue
      noted++
      // A sentence, with every name filled in: "a skill" and "an item" stand for one the game data does not have.
      expect(note.text, item.name).toMatch(/^[A-Z].*\S\.$/)
      expect(note.text, item.name).not.toMatch(/undefined|null|\ba skill\b|\ban item\b| {2}|: \.|: ;/)
      if (state === 'part') expect(missingParts(item, data).length, item.name).toBeGreaterThan(0)
    }
    expect(noted).toBeGreaterThan(600)
  })
})

describe('a skill lent by gear', () => {
  it('counts as missing for as long as the rule editor offers learned skills only', () => {
    // Ice Falchion lends Cold Bolt. Once `skillChoices` offers it, `effectWorks` has to say that lent skills work.
    const lent = data.item(ICE_FALCHION)!.effects.find((effect) => effect.kind === 'grantSkill')!
    let state = createNewGame(1)
    for (const command of [
      { kind: 'createCharacter', name: 'Ann', gender: 'Female', hair: { style: 1, color: 0 } },
      { kind: 'setDebug', on: true },
      { kind: 'debugGiveItem', itemId: ICE_FALCHION }
    ] as const) state = applyCommand(state, data, command).state
    const pieceId = Object.values(state.account.storage.pieces).find((piece) => piece.itemId === ICE_FALCHION)!.id
    const wearer = { ...state.characters.c1!, job: 'Swordman', baseLevel: 60, equipment: { rightHand: pieceId } }
    const offered = lent.kind === 'grantSkill' && skillChoices(wearer, data).some((choice) => choice.skillId === lent.skillId)
    expect(effectWorks(lent)).toBe(offered)
  })
})
