import { applyCommand, createNewGame, SKILL, type Character, type SkillRule } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { getGameData } from '../../data/game-data.ts'
import { buildRule, conditionChoices, conditionSkillChoices, defaultCondition, draftOf, itemChoices, newDraft, skillChoices, statusChoices, targetStatusChoices } from './rule-draft.ts'
import { copiedRules, copyTargets, sameJobLine } from './rule-copy.ts'
import { dropIndex, moveRule, moveRuleTo, nextRuleId, removeRule, replaceRule } from './rule-list.ts'
import { actionTitle, aimText, conditionText, lacksSkill, ruleIcon, ruleText } from './rule-text.ts'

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

  it("keeps an item rule's target and a skill rule's chosen skill through an edit, while the same one stays picked (review L3)", () => {
    const leaf = rule('r10', { kind: 'allyDead' }, { kind: 'item', itemId: 610, target: 'ally' })
    const spell = rule('r11', { kind: 'always' }, { kind: 'skill', skillId: 279, level: 10, selectedSkillId: SKILL.MG_FIREBOLT })
    for (const original of [leaf, spell]) expect(buildRule(draftOf(original), original.id)).toEqual({ rule: original })
    // A changed level keeps the choice; another item or skill drops what belonged to the old one.
    expect(buildRule({ ...draftOf(spell), level: 5 }, 'r11')).toEqual({ rule: { ...spell, then: { ...spell.then, level: 5 } } })
    expect(buildRule({ ...draftOf(leaf), itemId: 501 }, 'r10')).toEqual({ rule: { ...leaf, then: { kind: 'item', itemId: 501 } } })
    expect(buildRule({ ...draftOf(spell), skillId: SKILL.AL_HEAL }, 'r11')).toEqual({ rule: { ...spell, then: { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10 } } })
  })

  it('says what is missing, in words', () => {
    expect(buildRule({ ...newDraft(), action: 'item', itemId: null }, 'r1')).toEqual({ problem: 'Choose which item to use.' })
    expect(buildRule({ ...newDraft(), action: 'skill', skillId: null }, 'r1')).toEqual({ problem: 'Choose which skill to use.' })
  })
})

describe('picker choices', () => {
  const id = (aegis: string): number => data.skillByName(aegis)!.id
  const swordman: Character = { ...made.characters.c1!, job: 'Swordman', skills: { [SKILL.NV_BASIC]: 9, [SKILL.SM_BASH]: 4, [SKILL.SM_SWORD]: 3, [SKILL.SM_ENDURE]: 1 }, carried: { 501: 10 } }

  it('offers learned active skills only, not passive ones', () => {
    const names = skillChoices(swordman, data).map((choice) => choice.name)
    expect(names).toContain('Bash')
    expect(names).not.toContain('Sword Mastery')
    expect(skillChoices(swordman, data).find((choice) => choice.name === 'Bash')).toMatchObject({ learned: 4, aims: ['enemy', 'frontRow', 'backRow'] })
  })

  it('leaves out what no fight can use: Call Homunculus works by itself, Upgrade Weapon in the Storage', () => {
    const creator: Character = { ...swordman, job: 'Creator', skills: { [id('AM_CALLHOMUN')]: 1, [id('WS_WEAPONREFINE')]: 10, [id('AM_DEMONSTRATION')]: 5 } }
    expect(skillChoices(creator, data).map((choice) => choice.name)).toEqual([data.skill(id('AM_DEMONSTRATION'))!.name])
  })

  it('"Own ground effect not down" names only skills that leave one: for the others it would hold for ever', () => {
    const caster: Character = { ...swordman, job: 'High_Priest', skills: { [id('PR_BENEDICTIO')]: 5, [id('CR_SLIMPITCHER')]: 10, [id('AC_SHOWER')]: 10, [id('PR_MAGNUS')]: 10 } }
    expect(conditionSkillChoices('zoneAbsent', caster, data).map((choice) => choice.skillId)).toEqual([id('PR_MAGNUS')])
  })

  it('offers healing items the character carries and buffs its skills give', () => {
    expect(itemChoices(swordman, made, data).map((choice) => choice.name)).toContain('Red Potion')
    expect(statusChoices(swordman, data)).toContain('Endure')
  })
})

describe('stage 5 rule drafts: condition lists, All / Any, the switch', () => {
  it('an empty list is "always", one condition is itself, more are a group of the chosen mode', () => {
    const base = { ...newDraft(), action: 'attack' as const }
    expect(buildRule(base, 'r1')).toEqual({ rule: { id: 'r1', when: { kind: 'always' }, then: { kind: 'attack' } } })
    const boss = { kind: 'targetIsBoss' } as const
    const start = { kind: 'fightStart' } as const
    expect(buildRule({ ...base, conditions: [boss] }, 'r1')).toMatchObject({ rule: { when: boss } })
    expect(buildRule({ ...base, conditions: [boss, start] }, 'r1')).toMatchObject({ rule: { when: { kind: 'all', conditions: [boss, start] } } })
    expect(buildRule({ ...base, mode: 'any', conditions: [boss, start] }, 'r1')).toMatchObject({ rule: { when: { kind: 'any', conditions: [boss, start] } } })
  })

  it('reads groups, nested groups and a switched-off rule back unchanged', () => {
    const nested = rule('r5', { kind: 'any', conditions: [{ kind: 'allyDead' }, { kind: 'all', conditions: [{ kind: 'targetIsBoss' }, { kind: 'fightStart' }] }] }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10, target: 'ally' })
    const off: SkillRule = { ...bash, enabled: false }
    for (const original of [nested, off]) expect(buildRule(draftOf(original), original.id)).toEqual({ rule: original })
  })

  it('every condition the editor offers makes a rule setSkillRules accepts', () => {
    const monk: Character = { ...made.characters.c1!, job: 'Monk', skills: { 261: 5, 263: 10, 272: 5 } }
    const rules: SkillRule[] = []
    for (const choice of conditionChoices(monk, data)) {
      const built = buildRule({ ...newDraft(), action: 'sit', conditions: [defaultCondition(choice.kind, monk, data)] }, `r${rules.length + 1}`)
      if ('problem' in built) throw new Error(built.problem)
      rules.push(built.rule)
    }
    expect(rules.length).toBeGreaterThan(15)
    const result = applyCommand(made, data, { kind: 'setSkillRules', characterId: 'c1', rules })
    expect('error' in result ? result.error : null).toBeNull()
  })

  it('offers sphere and combo conditions only to who can use them', () => {
    const kinds = (character: Character) => conditionChoices(character, data).map((choice) => choice.kind)
    expect(kinds(made.characters.c1!)).not.toContain('spheresAtLeast')
    const monk: Character = { ...made.characters.c1!, job: 'Monk', skills: { 261: 5, 263: 10, 272: 5 } }
    expect(kinds(monk)).toEqual(expect.arrayContaining(['spheresAtLeast', 'inCombo']))
    expect(targetStatusChoices(made.characters.c1!, data)).toContain('Bleeding')
  })
})

describe('stage 5 rule rows', () => {
  it('reads like the mockup: "When all of: …", the action title and the aim chip', () => {
    const both = rule('r6', { kind: 'all', conditions: [{ kind: 'targetIsBoss' }, { kind: 'targetLacksStatus', status: 'Bleeding' }] }, { kind: 'skill', skillId: SKILL.SM_BASH, level: 5 })
    expect(conditionText(both.when, data)).toBe('When all of: the target is a boss · the target lacks Bleeding')
    expect(actionTitle(both.then, data)).toBe('Bash Lv 5')
    expect(aimText(both, data)).toBe('focus')
    const heal = rule('r7', { kind: 'allyHpBelow', percent: 50 }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10 })
    expect(aimText(heal, data)).toBe('lowest-HP ally')
    expect(aimText(rule('r8', { kind: 'allyDead' }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 1, target: 'ally' }), data)).toBe('dead ally')
    expect(aimText(rule('r9', { kind: 'always' }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 1, target: 'self' }), data)).toBe('self')
    expect(aimText(sit, data)).toBeNull()
    expect(lacksSkill(bash, made.characters.c1!)).toBe(true)
  })

  it('counts a skill copied with Plagiarism as known, up to the Plagiarism level (review L4)', () => {
    const plagiarism = data.skillByName('RG_PLAGIARISM')!.id
    const rogue = (level: number): Character => ({ ...made.characters.c1!, skills: { [plagiarism]: level }, copiedSkill: { skillId: SKILL.SM_BASH, level: 10 } })
    expect(lacksSkill(bash, rogue(10))).toBe(false)
    expect(lacksSkill(bash, rogue(5))).toBe(true)
  })

  it('drops a dragged row where its middle lands', () => {
    const rows = [{ y: 0, height: 60 }, { y: 60, height: 60 }, { y: 120, height: 60 }]
    expect(dropIndex(rows, 0, 70)).toBe(1)
    expect(dropIndex(rows, 0, 130)).toBe(2)
    expect(dropIndex(rows, 2, -500)).toBe(0)
    expect(dropIndex(rows, 1, 5)).toBe(1)
    expect(dropIndex([undefined, rows[1]], 0, 100)).toBe(0)
    expect(moveRuleTo([potion, sit, bash], 0, 2).map((one) => one.id)).toEqual(['r2', 'r3', 'r1'])
  })
})

describe('copying a rule list (owner: same job line only; missing skills arrive switched off)', () => {
  const base = made.characters.c1!
  const priest: Character = { ...base, id: 'c1', name: 'Mira', job: 'High_Priest', skills: { [SKILL.AL_HEAL]: 10 }, skillRules: [rule('r1', { kind: 'allyHpBelow', percent: 50 }, { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10 }), bash] }
  const acolyte: Character = { ...base, id: 'c2', name: 'Tobin', job: 'Priest', skills: { [SKILL.AL_HEAL]: 5 }, skillRules: [] }
  const knight: Character = { ...base, id: 'c3', name: 'Aldric', job: 'Lord_Knight', skills: {}, skillRules: [potion] }

  it('offers the same first-job line and not another', () => {
    expect(sameJobLine(priest, acolyte, data)).toBe(true)
    expect(sameJobLine(priest, knight, data)).toBe(false)
    const lines = copyTargets(priest, [priest, knight, acolyte], data)
    expect(lines.map((line) => [line.character.name, line.offered, line.note])).toEqual([
      ['Tobin', true, '2 rules use skills Tobin has not learned; copied switched off'],
      ['Aldric', false, 'another job line: not offered']
    ])
  })

  it('switches off the rules whose skill the target lacks at that level and keeps the rest', () => {
    expect(copiedRules(priest, acolyte).map((one) => one.enabled)).toEqual([false, false])
    const full = copiedRules(priest, { ...acolyte, skills: { [SKILL.AL_HEAL]: 10, [SKILL.SM_BASH]: 10 } })
    expect(full).toEqual(priest.skillRules)
  })
})

describe('Tank / Front row / Back row aims (stage 5 Task 13)', () => {
  const heal = (pick: 'tank' | 'frontRow' | 'backRow', target: 'ally' | 'enemy' = 'ally'): SkillRule => ({
    id: 'r1',
    when: { kind: 'always' },
    then: { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10, target, pick }
  })
  it('a loaded pick survives an edit and a row keeps its side', () => {
    for (const original of [heal('tank'), heal('frontRow'), heal('backRow', 'enemy')]) expect(buildRule(draftOf(original), 'r1')).toEqual({ rule: original })
    expect(draftOf(heal('backRow', 'enemy'))).toMatchObject({ aim: 'backRow', rowAt: 'enemy' })
  })
  it('the row chip and the rule line name the pick', () => {
    expect(aimText(heal('tank'), data)).toBe('tank')
    expect(aimText(heal('frontRow'), data)).toBe('front row')
    expect(ruleText(heal('backRow', 'enemy'), data)).toContain("on the back row's monsters")
    expect(ruleText(heal('tank'), data)).toContain('on the tank')
  })
  it('the engine accepts a rule the editor builds with a pick', () => {
    const built = buildRule({ ...newDraft(), action: 'skill', skillId: SKILL.AL_HEAL, level: 1, aim: 'frontRow', rowAt: 'ally' }, 'r1')
    expect(built).toEqual({ rule: { id: 'r1', when: { kind: 'always' }, then: { kind: 'skill', skillId: SKILL.AL_HEAL, level: 1, target: 'ally', pick: 'frontRow' } } })
    expect(applyCommand(made, data, { kind: 'setSkillRules', characterId: 'c1', rules: [(built as { rule: SkillRule }).rule] }).error).toBeNull()
  })
})
