import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { addCharacter, characterIn, debugGame, play } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import { playerFighter } from '../engine/fighter.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import type { Combatant, Encounter, GameState, RuleCondition, SkillRule } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { conditionProblem, GROUP_DEPTH, GROUP_SIZE } from './conditions.ts'
import { ruleSupplies } from './rule-supplies.ts'
import { aimedAction, chooseTurn, engageRangeCells, ruleHolds, skillRulesProblem, usesSkills } from './skill-rules.ts'

const data = loadTestData()
const PORING = 1002 // Plant, Water, Medium, Normal
const BAPHOMET = 1039 // Demon, Dark, Large, Boss
const HEAL = 28
const BLESSING = 34
const BASH = 5
const rule = (id: string, when: RuleCondition, then: SkillRule['then'], enabled?: boolean): SkillRule =>
  enabled === undefined ? { id, when, then } : { id, enabled, when, then }

const PRIEST: Build = { job: 'Priest', baseLevel: 60, jobLevel: 40, stats: { int: 60, dex: 30 } }
const KNIGHT: Build = { job: 'Knight', baseLevel: 60, jobLevel: 40, stats: { str: 60, vit: 30 } }

function partyOf(...builds: Build[]): GameState {
  let state = debugGame()
  for (const build of builds) {
    const added = addCharacter(state, data, build)
    state = added.state
    if (added.id !== 'c1') state = play(state, data, { kind: 'assignToParty', characterId: added.id, partyId: 'p1' })
  }
  const c1 = characterIn(state, 'c1')
  return { ...state, characters: { ...state.characters, c1: { ...c1, skills: { ...c1.skills, [HEAL]: 10, [BLESSING]: 10, [BASH]: 10 } } } }
}

function fightOf(state: GameState, mobId = PORING): Encounter {
  const players: Combatant[] = (state.parties.p1?.members ?? []).map((id) => playerFighter(characterIn(state, id), state, data))
  return startEncounter(players, [monsterOf(data, mobId, 'm1')], state.clockMs, data)
}

/** The fight a little after its start, the monster arrived. */
function later(enc: Encounter, ms = tuning.ruleFightStartMs + 5_000): Encounter {
  return { ...enc, nowMs: enc.startedAtMs + ms }
}

describe('stage 5 rule conditions about the target', () => {
  const state = partyOf(PRIEST)
  const poring = later(fightOf(state, PORING))
  const baphomet = later(fightOf(state, BAPHOMET))
  const self = (enc: Encounter) => enc.players[0]!
  const holdsOn = (enc: Encounter, when: RuleCondition) => ruleHolds(when, self(enc), enc, data)

  it('targetIsBoss: a Boss-class monster (mob_db Class: Boss) and not a normal one', () => {
    expect(data.mob(BAPHOMET)!.class).toBe('Boss')
    expect(holdsOn(baphomet, { kind: 'targetIsBoss' })).toBe(true)
    expect(holdsOn(poring, { kind: 'targetIsBoss' })).toBe(false)
  })

  it('targetRaceIs, targetElementIs, targetSizeIs read the focus monster', () => {
    const mob = data.mob(PORING)!
    expect(holdsOn(poring, { kind: 'targetRaceIs', race: mob.race })).toBe(true)
    expect(holdsOn(poring, { kind: 'targetRaceIs', race: 'Dragon' })).toBe(false)
    expect(holdsOn(poring, { kind: 'targetElementIs', element: mob.element })).toBe(true)
    expect(holdsOn(poring, { kind: 'targetElementIs', element: 'Ghost' })).toBe(false)
    expect(holdsOn(baphomet, { kind: 'targetSizeIs', size: 'Large' })).toBe(true)
    expect(holdsOn(poring, { kind: 'targetSizeIs', size: 'Large' })).toBe(false)
  })

  it('targetHasStatus and targetLacksStatus, by status name in any case', () => {
    const enc = later(fightOf(state, PORING))
    expect(holdsOn(enc, { kind: 'targetLacksStatus', status: 'Bleeding' })).toBe(true)
    expect(holdsOn(enc, { kind: 'targetHasStatus', status: 'Bleeding' })).toBe(false)
    const monster = enc.monsters[0]!
    monster.statuses = { ...monster.statuses, Bleeding: { endsAtMs: enc.nowMs + 10_000, level: 1 } }
    expect(holdsOn(enc, { kind: 'targetHasStatus', status: 'bleeding' })).toBe(true)
    expect(holdsOn(enc, { kind: 'targetLacksStatus', status: 'Bleeding' })).toBe(false)
  })

  it('targetCasting holds while the focus monster casts', () => {
    const enc = later(fightOf(state, PORING))
    expect(holdsOn(enc, { kind: 'targetCasting' })).toBe(false)
    enc.monsters[0]!.casting = { skillId: 1, level: 1, targetId: 'c1' } as unknown as NonNullable<Combatant['casting']>
    expect(holdsOn(enc, { kind: 'targetCasting' })).toBe(true)
  })

  it('no target condition holds with the monster dead or between fights', () => {
    const enc = later(fightOf(state, BAPHOMET))
    enc.monsters[0]!.hp = 0
    expect(holdsOn(enc, { kind: 'targetIsBoss' })).toBe(false)
    expect(holdsOn(enc, { kind: 'targetLacksStatus', status: 'Bleeding' })).toBe(false)
    expect(ruleHolds({ kind: 'targetLacksStatus', status: 'Bleeding' }, self(poring), null, data)).toBe(false)
  })
})

describe('stage 5 rule conditions about the fight and the caster', () => {
  const state = partyOf(PRIEST)

  it('fightStart holds for the first ruleFightStartMs of the fight only', () => {
    const enc = fightOf(state)
    const me = enc.players[0]!
    expect(ruleHolds({ kind: 'fightStart' }, me, enc, data)).toBe(true)
    expect(ruleHolds({ kind: 'fightStart' }, me, { ...enc, nowMs: enc.startedAtMs + tuning.ruleFightStartMs - 1 }, data)).toBe(true)
    expect(ruleHolds({ kind: 'fightStart' }, me, { ...enc, nowMs: enc.startedAtMs + tuning.ruleFightStartMs }, data)).toBe(false)
    expect(ruleHolds({ kind: 'fightStart' }, me, null, data)).toBe(false)
  })

  it('spheresAtLeast counts the caster\'s spirit spheres', () => {
    const enc = fightOf(state)
    const me = enc.players[0]!
    me.spheres = 3
    expect(ruleHolds({ kind: 'spheresAtLeast', count: 3 }, me, enc, data)).toBe(true)
    expect(ruleHolds({ kind: 'spheresAtLeast', count: 4 }, me, enc, data)).toBe(false)
  })

  it('inCombo holds while the Combo window names that skill', () => {
    const enc = fightOf(state)
    const me = enc.players[0]!
    expect(ruleHolds({ kind: 'inCombo', skillId: 263 }, me, enc, data)).toBe(false)
    me.statuses = { ...me.statuses, Combo: { endsAtMs: enc.nowMs + 1_000, level: 1, vals: [263] } as Combatant['statuses'][string] }
    expect(ruleHolds({ kind: 'inCombo', skillId: 263 }, me, enc, data)).toBe(true)
    expect(ruleHolds({ kind: 'inCombo', skillId: 272 }, me, enc, data)).toBe(false)
  })

  it('zoneAbsent holds until the caster\'s own zone of that skill is down, and again once it ran out', () => {
    const enc = fightOf(state)
    const me = enc.players[0]!
    const SANCTUARY = 70
    expect(ruleHolds({ kind: 'zoneAbsent', skillId: SANCTUARY }, me, enc, data)).toBe(true)
    const zone = { id: 'z1', skillId: SANCTUARY, level: 1, ownerId: me.id, side: 'party' as const, covers: 'all' as const, targetId: null, row: null, endsAtMs: enc.nowMs + 5_000, tickMs: null, nextTickAtMs: null, hitsLeft: null }
    enc.zones = [zone]
    expect(ruleHolds({ kind: 'zoneAbsent', skillId: SANCTUARY }, me, enc, data)).toBe(false)
    expect(ruleHolds({ kind: 'zoneAbsent', skillId: SANCTUARY }, me, { ...enc, nowMs: enc.nowMs + 5_000 }, data)).toBe(true)
    // Somebody else's Sanctuary does not count.
    enc.zones = [{ ...zone, ownerId: 'c9' }]
    expect(ruleHolds({ kind: 'zoneAbsent', skillId: SANCTUARY }, me, enc, data)).toBe(true)
  })

  it('partnerAvailable needs a Bard/Dancer pair; a Priest never has one', () => {
    const enc = fightOf(state)
    expect(ruleHolds({ kind: 'partnerAvailable', skillId: 306 }, enc.players[0]!, enc, data)).toBe(false)
    expect(ruleHolds({ kind: 'partnerAvailable', skillId: 306 }, enc.players[0]!, enc, null)).toBe(false)
  })
})

describe('"All of these" and "Any of these" groups', () => {
  it('all holds only when every inner condition does; any when one does', () => {
    const state = partyOf(PRIEST)
    const enc = later(fightOf(state, BAPHOMET))
    const me = enc.players[0]!
    const boss: RuleCondition = { kind: 'targetIsBoss' }
    const small: RuleCondition = { kind: 'targetSizeIs', size: 'Small' }
    expect(ruleHolds({ kind: 'all', conditions: [boss, small] }, me, enc, data)).toBe(false)
    expect(ruleHolds({ kind: 'any', conditions: [boss, small] }, me, enc, data)).toBe(true)
    expect(ruleHolds({ kind: 'all', conditions: [boss, { kind: 'any', conditions: [small, { kind: 'always' }] }] }, me, enc, data)).toBe(true)
  })

  it('an "all" group aims at an ally meeting every ally condition, not the lowest one who fails another (review R1)', () => {
    let state = partyOf(PRIEST, KNIGHT, KNIGHT)
    const when: RuleCondition = { kind: 'all', conditions: [{ kind: 'allyHpBelow', percent: 50 }, { kind: 'allyLacksStatus', status: 'Blessing' }] }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('b', when, { kind: 'skill', skillId: BLESSING, level: 10 })] })
    const enc = later(fightOf(state))
    const [me, low, other] = enc.players as [Combatant, Combatant, Combatant]
    // c2 is lowest but already blessed; c3 is under half and lacks it.
    low.hp = 1
    low.statuses = { Blessing: { level: 10, endsAtMs: enc.nowMs + 60_000 } }
    other.hp = Math.trunc(other.maxHp / 3)
    expect(chooseTurn(characterIn(state, 'c1'), me, enc, data)).toEqual({ action: { kind: 'skill', skillId: BLESSING, level: 10, target: 'ally' }, allyId: other.id })
    // Nobody meets both: the rule does not apply.
    other.statuses = { Blessing: { level: 10, endsAtMs: enc.nowMs + 60_000 } }
    expect(chooseTurn(characterIn(state, 'c1'), me, enc, data).action).toEqual({ kind: 'attack' })
  })

  it('an "any" group takes its ally only from a branch that holds (review L1)', () => {
    let state = partyOf(PRIEST, KNIGHT, KNIGHT)
    // First branch: an ally under 50% and a boss target (Poring is not a boss); second: an ally lacking Blessing.
    const when: RuleCondition = { kind: 'any', conditions: [{ kind: 'all', conditions: [{ kind: 'allyHpBelow', percent: 50 }, { kind: 'targetIsBoss' }] }, { kind: 'allyLacksStatus', status: 'Blessing' }] }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('b', when, { kind: 'skill', skillId: BLESSING, level: 10 })] })
    const enc = later(fightOf(state))
    const [me, low, other] = enc.players as [Combatant, Combatant, Combatant]
    const blessed = { Blessing: { level: 10, endsAtMs: enc.nowMs + 60_000 } }
    me.statuses = blessed
    low.hp = 1
    low.statuses = blessed
    expect(chooseTurn(characterIn(state, 'c1'), me, enc, data).allyId).toBe(other.id)
  })

  it('an "any" group passes over a holding branch that is not about allies to aim through a later ally branch', () => {
    let state = partyOf(PRIEST, KNIGHT)
    const when: RuleCondition = { kind: 'any', conditions: [{ kind: 'monstersAtLeast', count: 1 }, { kind: 'allyLacksStatus', status: 'Blessing' }] }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('b', when, { kind: 'skill', skillId: BLESSING, level: 10, target: 'ally' })] })
    const enc = later(fightOf(state))
    const [me, other] = enc.players as [Combatant, Combatant]
    // The caster is the lowest share but already blessed: the ally branch aims at the Knight, not the lowest-HP fallback.
    me.hp = 1
    me.statuses = { Blessing: { level: 10, endsAtMs: enc.nowMs + 60_000 } }
    expect(chooseTurn(characterIn(state, 'c1'), me, enc, data).allyId).toBe(other.id)
  })

  it('an "all" group with an ally condition aims at the ally it finds', () => {
    let state = partyOf(PRIEST, KNIGHT)
    const when: RuleCondition = { kind: 'all', conditions: [{ kind: 'allyHpBelow', percent: 50 }, { kind: 'monstersAtLeast', count: 1 }] }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('h', when, { kind: 'skill', skillId: HEAL, level: 10 })] })
    const enc = later(fightOf(state))
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data).action).toEqual({ kind: 'attack' })
    enc.players[1]!.hp = 1
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data)).toEqual({ action: { kind: 'skill', skillId: HEAL, level: 10, target: 'ally' }, allyId: 'c2' })
  })

  it('an "any" group whose ally condition finds nobody still holds through its other condition', () => {
    let state = partyOf(PRIEST, KNIGHT)
    const when: RuleCondition = { kind: 'any', conditions: [{ kind: 'allyDead' }, { kind: 'fightStart' }] }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('b', when, { kind: 'skill', skillId: BLESSING, level: 10 })] })
    const enc = fightOf(state)
    const turn = chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data)
    expect(turn.action).toMatchObject({ kind: 'skill', skillId: BLESSING })
    // Past the start and nobody dead: neither holds.
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, later(enc), data).action).toEqual({ kind: 'attack' })
  })

  it('an "any" group of ally conditions only fails when none finds an ally', () => {
    let state = partyOf(PRIEST, KNIGHT)
    const when: RuleCondition = { kind: 'any', conditions: [{ kind: 'allyDead' }, { kind: 'allyHpBelow', percent: 50 }] }
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('h', when, { kind: 'skill', skillId: HEAL, level: 10 })] })
    const enc = later(fightOf(state))
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data).action).toEqual({ kind: 'attack' })
    enc.players[1]!.hp = 1
    expect(chooseTurn(characterIn(state, 'c1'), enc.players[0]!, enc, data).allyId).toBe('c2')
  })
})

describe('a switched-off rule', () => {
  it('is passed over by the fight, the range and the "uses skills" check, and kept in the list', () => {
    let state = partyOf(KNIGHT)
    const rules = [rule('off', { kind: 'always' }, { kind: 'skill', skillId: BASH, level: 10 }, false)]
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules })
    const knight = characterIn(state, 'c1')
    expect(knight.skillRules).toEqual(rules)
    const enc = later(fightOf(state))
    expect(chooseTurn(knight, enc.players[0]!, enc, data).action).toEqual({ kind: 'attack' })
    expect(usesSkills(knight)).toBe(false)
    expect(engageRangeCells(knight, enc.players[0]!, data)).toBe(enc.players[0]!.attackRangeCells)
    const on = { ...knight, skillRules: [{ ...rules[0]!, enabled: true }] }
    expect(chooseTurn(on, enc.players[0]!, enc, data).action).toMatchObject({ kind: 'skill', skillId: BASH })
  })

  it('uses up nothing: its items are not in the restock list', () => {
    const knight = characterIn(partyOf(KNIGHT), 'c1')
    const potion = rule('p', { kind: 'selfHpBelow', percent: 30 }, { kind: 'item', itemId: 501 })
    expect(ruleSupplies({ ...knight, skillRules: [potion] }, data)).toEqual([501])
    expect(ruleSupplies({ ...knight, skillRules: [{ ...potion, enabled: false }] }, data)).toEqual([])
  })
})

describe('whom a rule without a set target aims a support skill at', () => {
  const heal = (when: RuleCondition) => aimedAction(rule('h', when, { kind: 'skill', skillId: HEAL, level: 10 }), data)
  it('an ally when the rule holds only through an ally, else the skill own default', () => {
    expect(heal({ kind: 'allyHpBelow', percent: 50 })).toMatchObject({ target: 'ally' })
    expect(heal({ kind: 'all', conditions: [{ kind: 'targetIsBoss' }, { kind: 'allyHpBelow', percent: 50 }] })).toMatchObject({ target: 'ally' })
    expect(heal({ kind: 'any', conditions: [{ kind: 'allyDead' }, { kind: 'allyHpBelow', percent: 50 }] })).toMatchObject({ target: 'ally' })
    // "Own HP under 30% or an ally's under 50%" may hold through the caster alone: not forced at an ally.
    expect(heal({ kind: 'any', conditions: [{ kind: 'selfHpBelow', percent: 30 }, { kind: 'allyHpBelow', percent: 50 }] })).not.toHaveProperty('target')
    expect(heal({ kind: 'selfHpBelow', percent: 30 })).not.toHaveProperty('target')
  })
})

describe('checking rule lists from outside', () => {
  const at = (when: unknown, extra: Record<string, unknown> = {}) => skillRulesProblem([{ id: 'r', when, then: { kind: 'attack' }, ...extra }])

  it('accepts every new condition and a nested group', () => {
    const conditions: RuleCondition[] = [
      { kind: 'targetIsBoss' }, { kind: 'targetCasting' }, { kind: 'fightStart' },
      { kind: 'targetRaceIs', race: 'Demon' }, { kind: 'targetElementIs', element: 'Undead' }, { kind: 'targetSizeIs', size: 'Large' },
      { kind: 'targetHasStatus', status: 'Bleeding' }, { kind: 'targetLacksStatus', status: 'LexAeterna' },
      { kind: 'spheresAtLeast', count: 5 }, { kind: 'inCombo', skillId: 263 }, { kind: 'zoneAbsent', skillId: 70 }, { kind: 'partnerAvailable', skillId: 306 },
      { kind: 'any', conditions: [{ kind: 'all', conditions: [{ kind: 'always' }] }, { kind: 'allyDead' }] }
    ]
    for (const when of conditions) expect(at(when), when.kind).toBeNull()
  })

  it('refuses a bad value, an empty or oversized group, too deep a nesting and a non-boolean switch', () => {
    expect(at({ kind: 'targetRaceIs', race: 'Robot' })).toBe('Rule 1 names a race this version does not know.')
    expect(at({ kind: 'spheresAtLeast', count: 1.5 })).toBe('Rule 1 has a count that is not a whole number.')
    expect(at({ kind: 'inCombo' })).toBe('Rule 1 must name a skill.')
    expect(at({ kind: 'all', conditions: [] })).toBe(`Rule 1 has a group that is not 1 to ${GROUP_SIZE} conditions.`)
    expect(at({ kind: 'any', conditions: Array.from({ length: GROUP_SIZE + 1 }, () => ({ kind: 'always' })) })).toMatch(/group/)
    let deep: RuleCondition = { kind: 'always' }
    for (let i = 0; i <= GROUP_DEPTH; i++) deep = { kind: 'all', conditions: [deep] }
    expect(at(deep)).toBe(`Rule 1 nests groups more than ${GROUP_DEPTH} deep.`)
    expect(at({ kind: 'always' }, { enabled: 'yes' })).toBe('Rule 1: enabled must be a boolean.')
    expect(at({ kind: 'wish' })).toBe('Rule 1 has no condition this version knows.')
    for (const kind of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(at({ kind })).toBe('Rule 1 has no condition this version knows.')
    expect(conditionProblem({ kind: 'selfHpBelow', percent: 30 })).toBeNull()
  })

  it('refuses a cyclic group without overflowing the stack', () => {
    const cyclic: { kind: 'all'; conditions: unknown[] } = { kind: 'all', conditions: [] }
    cyclic.conditions.push(cyclic)
    expect(at(cyclic)).toMatch(/nests groups/)
  })
})

describe('a rule list with groups and switched-off rules survives save and load', () => {
  it('round-trips through serializeSave / parseSave unchanged', () => {
    let state = partyOf(PRIEST)
    const rules: SkillRule[] = [
      rule('a', { kind: 'any', conditions: [{ kind: 'allyHpBelow', percent: 40 }, { kind: 'all', conditions: [{ kind: 'targetIsBoss' }, { kind: 'fightStart' }] }] }, { kind: 'skill', skillId: HEAL, level: 10, target: 'ally' }),
      rule('b', { kind: 'targetLacksStatus', status: 'Blessing' }, { kind: 'skill', skillId: BLESSING, level: 10 }, false)
    ]
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules })
    const loaded = parseSave(serializeSave(state))
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(loaded.state.characters.c1!.skillRules).toEqual(rules)
  })
})

describe('setSkillRules copies conditions field by field', () => {
  it('drops unknown fields at every group depth', () => {
    let state = partyOf(PRIEST, KNIGHT)
    const when = { kind: 'all', junk: 1, conditions: [{ kind: 'allyHpBelow', percent: 50, junk: () => 0 }, { kind: 'any', conditions: [{ kind: 'targetSizeIs', size: 'Large', x: 'y' }] }] } as unknown as RuleCondition
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('h', when, { kind: 'skill', skillId: HEAL, level: 10 })] })
    expect(characterIn(state, 'c1').skillRules[0]!.when).toEqual({ kind: 'all', conditions: [{ kind: 'allyHpBelow', percent: 50 }, { kind: 'any', conditions: [{ kind: 'targetSizeIs', size: 'Large' }] }] })
  })
  it('keeps only the fields of each kind: a stray known field on a plain kind, a cyclic value and action extras are dropped (review R2)', () => {
    let state = partyOf(PRIEST, KNIGHT)
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    const rules = [
      { id: 'a', when: { kind: 'always', percent: 'x' }, then: { kind: 'attack', skillId: 5 } },
      { id: 'b', when: { kind: 'selfHpBelow', percent: 30, status: cyclic }, then: { kind: 'skill', skillId: HEAL, level: 10, target: 'self', itemId: 501, extra: cyclic } },
      { id: 'c', enabled: false, when: { kind: 'inCombo', skillId: 272, count: 3 }, then: { kind: 'item', itemId: 501, target: 'ally', level: 2 } }
    ] as unknown as SkillRule[]
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules })
    expect(characterIn(state, 'c1').skillRules).toEqual([
      { id: 'a', when: { kind: 'always' }, then: { kind: 'attack' } },
      { id: 'b', when: { kind: 'selfHpBelow', percent: 30 }, then: { kind: 'skill', skillId: HEAL, level: 10, target: 'self' } },
      { id: 'c', enabled: false, when: { kind: 'inCombo', skillId: 272 }, then: { kind: 'item', itemId: 501, target: 'ally' } }
    ])
    // The save writes and loads again, which a cyclic value would have broken.
    const loaded = parseSave(serializeSave(state))
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(loaded.state.characters.c1!.skillRules).toEqual(characterIn(state, 'c1').skillRules)
  })
  it('still loads an older save whose rules carry stray fields (written before the copy)', () => {
    let state = partyOf(PRIEST)
    state = play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('a', { kind: 'selfHpBelow', percent: 30 }, { kind: 'skill', skillId: HEAL, level: 10 })] })
    // As an older setSkillRules stored it: the condition and action carry fields of other kinds.
    const c1 = state.characters.c1!
    const odd = { ...c1, skillRules: c1.skillRules.map((r) => ({ ...r, when: { ...r.when, status: 'Blessing', junk: [1, 2] }, then: { ...r.then, itemId: 501 } })) } as typeof c1
    const loaded = parseSave(serializeSave({ ...state, characters: { ...state.characters, c1: odd } }))
    if ('error' in loaded) throw new Error(loaded.detail)
    expect(loaded.state.characters.c1!.skillRules[0]!.when).toMatchObject({ kind: 'selfHpBelow', percent: 30 })
  })
})

