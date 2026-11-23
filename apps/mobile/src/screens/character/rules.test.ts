import { applyCommand, createNewGame, SKILL, type Character, type SkillRule } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { buildRule, defaultNumber, draftOf, itemChoices, newDraft, skillChoices, statusChoices } from './rule-draft.ts'
import { moveRule, nextRuleId, removeRule, replaceRule } from './rule-list.ts'
import { ruleIcon, ruleText } from './rule-text.ts'

const data = getGameData()
const made = applyCommand(createNewGame(1), data, { kind: 'createCharacter', name: 'Aldric', gender: 'Male', hair: { style: 1, color: 0 } }).state

const rule = (id: string, when: SkillRule['when'], then: SkillRule['then']): SkillRule => ({ id, when, then })
const potion = rule('r1', { kind: 'selfHpBelow', percent: 30 }, { kind: 'item', itemId: 501 })
const sit = rule('r2', { kind: 'selfSpBelow', percent: 20 }, { kind: 'sit' })
const bash = rule('r3', { kind: 'monstersAtLeast', count: 1 }, { kind: 'skill', skillId: SKILL.SM_BASH, level: 10 })

describe('ruleText', () => {
  it('reads like the mockup', () => {
    expect(ruleText(potion, data)).toBe('When own HP is under 30%: use Red Potion')
    expect(ruleText(sit, data)).toBe('When own SP is under 20%: sit and rest')
    expect(ruleText(bash, data)).toBe('When 1 or more monsters: use Bash')
  })

  it('names a lower skill level, the aim, a missing buff and an always rule', () => {
    expect(ruleText(rule('a', { kind: 'always' }, { kind: 'skill', skillId: SKILL.SM_BASH, level: 3 }), data)).toBe('Always: use Bash Lv 3')
    expect(ruleText(rule('a', { kind: 'selfLacksStatus', status: 'IncreaseAgi' }, { kind: 'skill', skillId: SKILL.SM_BASH, level: 10, target: 'enemy' }), data)).toBe(
      'When not under Increase Agi: use Bash on the enemy'
    )
    expect(ruleText(rule('a', { kind: 'selfSpAtLeast', percent: 40 }, { kind: 'attack' }), data)).toBe('When own SP is at least 40%: attack normally')
  })

  it('picks an icon: the item, the skill, or Basic Skill for sitting', () => {
    expect(ruleIcon(potion, data)).toEqual({ kind: 'item', itemId: 501, name: 'Red Potion' })
    expect(ruleIcon(bash, data)).toMatchObject({ kind: 'skill', aegisName: 'SM_BASH' })
    expect(ruleIcon(sit, data)).toMatchObject({ kind: 'skill', aegisName: 'NV_BASIC' })
  })
})

describe('rule list edits', () => {
  const list = [potion, sit, bash]
  it('moves a rule up or down and leaves the ends alone', () => {
    expect(moveRule(list, 1, -1).map((one) => one.id)).toEqual(['r2', 'r1', 'r3'])
    expect(moveRule(list, 1, 1).map((one) => one.id)).toEqual(['r1', 'r3', 'r2'])
    expect(moveRule(list, 0, -1)).toEqual(list)
    expect(moveRule(list, 2, 1)).toEqual(list)
  })

  it('removes and replaces by id, and makes ids that are not in use', () => {
    expect(removeRule(list, 'r2').map((one) => one.id)).toEqual(['r1', 'r3'])
    const changed = rule('r2', { kind: 'always' }, { kind: 'sit' })
    expect(replaceRule(list, changed)[1]).toBe(changed)
    expect(nextRuleId(list)).toBe('r4')
    expect(nextRuleId([])).toBe('r1')
  })
})

describe('rule drafts', () => {
  it('builds each kind of rule and reads it back into the editor', () => {
    for (const original of [potion, sit, bash, rule('r9', { kind: 'selfLacksStatus', status: 'Blessing' }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 3, target: 'enemy' })]) {
      expect(buildRule(draftOf(original), original.id)).toEqual({ rule: original })
    }
  })

  it('says what is missing, in words', () => {
    expect(buildRule({ ...newDraft(), action: 'item', itemId: null }, 'r1')).toEqual({ problem: 'Choose which item to use.' })
    expect(buildRule({ ...newDraft(), action: 'skill', skillId: null }, 'r1')).toEqual({ problem: 'Choose which skill to use.' })
    expect(buildRule({ ...newDraft(), condition: 'selfLacksStatus' }, 'r1')).toEqual({ problem: 'Choose which buff the character must lack.' })
    expect(buildRule({ ...newDraft(), action: 'sit', number: 150 }, 'r1')).toEqual({ problem: 'Enter a percentage from 1 to 100.' })
    expect(defaultNumber('monstersAtLeast')).toBe(1)
  })
})

describe('picker choices', () => {
  const swordman: Character = { ...made.characters.c1!, job: 'Swordman', skills: { [SKILL.NV_BASIC]: 9, [SKILL.SM_BASH]: 4, [SKILL.SM_SWORD]: 3, [SKILL.SM_ENDURE]: 1 }, carried: { 501: 10 } }

  it('offers learned active skills only, not passive ones', () => {
    const names = skillChoices(swordman, data).map((choice) => choice.name)
    expect(names).toContain('Bash')
    expect(names).not.toContain('Sword Mastery')
    expect(skillChoices(swordman, data).find((choice) => choice.name === 'Bash')).toMatchObject({ learned: 4, askAim: false })
  })

  it('offers healing items the character carries and buffs its skills give', () => {
    expect(itemChoices(swordman, made, data).map((choice) => choice.name)).toContain('Red Potion')
    expect(statusChoices(swordman, data)).toContain('Endure')
  })
})
