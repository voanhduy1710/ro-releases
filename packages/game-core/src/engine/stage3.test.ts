import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { computeDerived } from '../derive/derived.ts'
import { weightState } from '../derive/weight.ts'
import { approachMs } from '../fight/approach.ts'
import { startEncounter } from '../fight/encounter.ts'
import type { GameEvent } from '../fight/events.ts'
import { deepFreeze, itemId, monsterOf } from '../fight/test-kit.ts'
import { chooseAction } from '../rules/skill-rules.ts'
import { SKILL } from '../skills/ids.ts'
import type { GameState, Party, SkillRule } from '../state/types.ts'
import { STATUS } from '../statuses/buffs.ts'
import { tuning } from '../tuning.ts'
import { advance } from './advance.ts'
import { applyCommand } from './commands.ts'
import { playerFighter } from './fighter.ts'
import { createNewGame } from './new-game.ts'
import { parseSave, serializeSave } from '../save/serialize.ts'
import { addCharacter, characterIn, debugGame, duel, farmAt, play, withCharacter } from './test-kit.ts'
import type { Build } from './test-kit.ts'
import { townOf } from '../world/town.ts'

const data = loadTestData()
const HOUR = 3_600_000
const PORING = 1002
const MANDRAGORA = 1020
const RED_POTION = 501
const ARROW = 1750

const of = <K extends GameEvent['kind']>(events: GameEvent[], kind: K): Extract<GameEvent, { kind: K }>[] =>
  events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === kind && !monsterCast(e))
/** Monsters cast skills too (stage 5 Task 12); these tests follow the character's own casts. */
const monsterCast = (e: GameEvent): boolean =>
  (e.kind === 'skillUsed' || e.kind === 'castStart' || e.kind === 'castCancel') && e.sourceId.startsWith('m')
const rule = (id: string, when: SkillRule['when'], then: SkillRule['then']): SkillRule => ({ id, when, then })
const refusal = (state: GameState, command: Parameters<typeof applyCommand>[2]) => applyCommand(state, data, command).error
const farm = (state: GameState, map: string): GameState => farmAt(state, data, map)

const SWORDMAN: Build = { job: 'Swordman', baseLevel: 50, jobLevel: 1, gear: ['Blade_'], skills: { SM_BASH: 10 } }

describe('new characters and the skill tree', () => {
  it('a new character knows First Aid, and a new account has the plain Arrow unlocked', () => {
    const state = play(createNewGame(1), data, { kind: 'createCharacter', name: 'Aya', gender: 'Female', hair: { style: 1, color: 1 } })
    expect(characterIn(state, 'c1')).toMatchObject({ skills: { [SKILL.NV_FIRSTAID]: 1 }, ammo: null, statuses: {} })
    expect(state.account.unlockedArrows).toEqual([ARROW])
  })

  it('a Swordman with 8 points in Basic Skill is refused Bash, and learns it with 9', () => {
    const { state } = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 20, jobLevel: 12 })
    let learning = state
    for (let n = 0; n < 8; n++) learning = play(learning, data, { kind: 'learnSkill', characterId: 'c1', skillId: SKILL.NV_BASIC })
    expect(refusal(learning, { kind: 'learnSkill', characterId: 'c1', skillId: SKILL.SM_BASH })).toMatchObject({ kind: 'rule', rule: 'not-on-tree' })
    learning = play(learning, data, { kind: 'learnSkill', characterId: 'c1', skillId: SKILL.NV_BASIC })
    learning = play(learning, data, { kind: 'learnSkill', characterId: 'c1', skillId: SKILL.SM_BASH })
    expect(characterIn(learning, 'c1').skills).toMatchObject({ [SKILL.NV_BASIC]: 9, [SKILL.SM_BASH]: 1 })
    // First Aid is a quest skill: skill points cannot buy it, and it does not count as a spent point.
    expect(refusal(learning, { kind: 'learnSkill', characterId: 'c1', skillId: SKILL.NV_FIRSTAID })).toMatchObject({ kind: 'rule' })
  })

  it('resetSkills returns the points and keeps First Aid; resetStats returns the stat points', () => {
    const { state } = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 20, jobLevel: 12, stats: { str: 20, vit: 10 } })
    let learned = state
    for (let n = 0; n < 9; n++) learned = play(learned, data, { kind: 'learnSkill', characterId: 'c1', skillId: SKILL.NV_BASIC })
    learned = play(learned, data, { kind: 'learnSkill', characterId: 'c1', skillId: SKILL.SM_BASH })
    const before = characterIn(learned, 'c1')
    const forgotten = characterIn(play(learned, data, { kind: 'resetSkills', characterId: 'c1' }), 'c1')
    expect(forgotten.skills).toEqual({ [SKILL.NV_FIRSTAID]: 1 })
    expect(forgotten.skillPoints).toBe(before.skillPoints + 10)

    const plain = characterIn(play(learned, data, { kind: 'resetStats', characterId: 'c1' }), 'c1')
    expect(plain.stats).toEqual({ str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 })
    expect(plain.statPoints).toBe(data.statPoints.points[19])
    expect(plain.hp).toBeLessThan(before.hp)
  })
})

describe('arrows', () => {
  const archer = addCharacter(debugGame(), data, { job: 'Archer', baseLevel: 20, jobLevel: 10, gear: ['Bow'] }).state
  const fighterOf = (state: GameState) => playerFighter(characterIn(state, 'c1'), state, data)

  it('equipAmmo of the Arrow with a bow lets the archer shoot, weighs nothing and uses nothing up', () => {
    expect(fighterOf(archer).outOfAmmo).toBe(true)
    const loaded = play(archer, data, { kind: 'equipAmmo', characterId: 'c1', itemId: ARROW })
    expect(characterIn(loaded, 'c1').ammo).toBe(ARROW)
    expect(fighterOf(loaded)).toMatchObject({ arrowAtk: 25 })
    expect(fighterOf(loaded).outOfAmmo).toBeUndefined()
    const weight = (state: GameState) => computeDerived(characterIn(state, 'c1'), state, data).weightCarried
    expect(weight(loaded)).toBe(weight(archer))

    const { state: after, events } = advance(farm(loaded, 'prt_fild08'), data, HOUR)
    expect(of(events, 'encounterEnd').filter((e) => e.result === 'playersWon').length).toBeGreaterThan(100)
    expect(characterIn(after, 'c1').ammo).toBe(ARROW)
  })

  it('is refused for an arrow that is not unlocked, and without a bow in hand', () => {
    const silver = itemId(data, 'Silver_Arrow')
    expect(refusal(archer, { kind: 'equipAmmo', characterId: 'c1', itemId: silver })).toMatchObject({ kind: 'rule', rule: 'notUnlocked' })
    const unlocked = play(archer, data, { kind: 'debugUnlockArrow', itemId: silver })
    expect(characterIn(play(unlocked, data, { kind: 'equipAmmo', characterId: 'c1', itemId: silver }), 'c1').ammo).toBe(silver)

    const swordman = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 20, jobLevel: 10, gear: ['Blade_'] }).state
    expect(refusal(swordman, { kind: 'equipAmmo', characterId: 'c1', itemId: ARROW })).toMatchObject({ kind: 'rule', rule: 'wrongAmmo' })
    expect(refusal(archer, { kind: 'equipAmmo', characterId: 'c1', itemId: 999_999 })).toMatchObject({ kind: 'unknownItem' })
  })

  it('taking the bow off puts the arrows away; equipAmmo null does it by hand', () => {
    const loaded = play(archer, data, { kind: 'equipAmmo', characterId: 'c1', itemId: ARROW })
    expect(characterIn(play(loaded, data, { kind: 'unequip', characterId: 'c1', slot: 'rightHand' }), 'c1').ammo).toBeNull()
    expect(characterIn(play(loaded, data, { kind: 'equipAmmo', characterId: 'c1', itemId: null }), 'c1').ammo).toBeNull()
  })
})

describe('carrying items and weight', () => {
  const { state: base } = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 50, jobLevel: 1 })
  const stocked = play(base, data, { kind: 'debugGiveItem', itemId: RED_POTION, amount: 500 })
  const carry = (amount: number) => play(stocked, data, { kind: 'carryItem', characterId: 'c1', itemId: RED_POTION, amount })
  const stateOf = (state: GameState) => weightState(computeDerived(characterIn(state, 'c1'), state, data))

  it('moves items between the storage and the character', () => {
    const loaded = carry(30)
    expect(characterIn(loaded, 'c1').carried).toEqual({ [RED_POTION]: 30 })
    expect(loaded.account.storage.stacks[RED_POTION]).toBe(470)
    const back = play(loaded, data, { kind: 'carryItem', characterId: 'c1', itemId: RED_POTION, amount: 0 })
    expect(characterIn(back, 'c1').carried).toEqual({})
    expect(back.account.storage.stacks[RED_POTION]).toBe(500)
    expect(refusal(base, { kind: 'carryItem', characterId: 'c1', itemId: RED_POTION, amount: 1 })).toMatchObject({ kind: 'notEnoughInStorage', have: 0 })
  })

  it('knows the 50% and 90% limits, and refuses a load past 100%', () => {
    // A level 50 Swordman with STR 1 carries 28,000 + 300 = 28,300; the starter kit it wears weighs 500, a Red Potion 70.
    expect(computeDerived(characterIn(base, 'c1'), base, data).weightLimit).toBe(28_300)
    expect(stateOf(carry(194))).toBe('ok') // 14,080
    expect(stateOf(carry(196))).toBe('over50') // 14,220 of 14,150
    expect(stateOf(carry(356))).toBe('over50') // 25,420
    expect(stateOf(carry(357))).toBe('over90') // 25,490 of 25,470
    expect(playerFighter(characterIn(carry(364), 'c1'), carry(364), data).overweight).toBe(true)
    expect(stateOf(carry(397))).toBe('over90') // 28,290
    expect(refusal(stocked, { kind: 'carryItem', characterId: 'c1', itemId: RED_POTION, amount: 398 })).toMatchObject({ kind: 'rule', rule: 'overweight' })
  })

  it('at 90% the character does not attack until potions have made it lighter', () => {
    const heavy = play(carry(364), data, {
      kind: 'setSkillRules',
      characterId: 'c1',
      rules: [rule('r1', { kind: 'selfHpBelow', percent: 100 }, { kind: 'item', itemId: RED_POTION })]
    })
    const { events } = duel(heavy, data, PORING, 60_000)
    const firstPotion = of(events, 'itemUsed')[0]
    const firstAttack = of(events, 'attack').find((e) => e.sourceId === 'c1')
    expect(firstPotion).toBeDefined()
    expect(firstAttack?.atMs).toBeGreaterThanOrEqual(firstPotion?.atMs ?? Infinity)
    expect(of(events, 'attack').filter((e) => e.sourceId === 'c1' && e.atMs < (firstPotion?.atMs ?? 0))).toEqual([])
  })
})

describe('the rule list', () => {
  const { state: base } = addCharacter(debugGame(), data, { ...SWORDMAN, carried: { Red_Potion: 1 } })
  const rules = [
    rule('potion', { kind: 'selfHpBelow', percent: 30 }, { kind: 'item', itemId: RED_POTION }),
    rule('bash', { kind: 'always' }, { kind: 'skill', skillId: SKILL.SM_BASH, level: 10 })
  ]
  const ruled = play(base, data, { kind: 'setSkillRules', characterId: 'c1', rules })
  const full = playerFighter(characterIn(ruled, 'c1'), ruled, data)
  const hurt = { ...full, hp: Math.floor(full.maxHp / 5) }
  const fightOf = (fighter = hurt) => startEncounter([fighter], [monsterOf(data, PORING)], 0, data)
  const choose = (state: GameState, fighter = hurt) => chooseAction(characterIn(state, 'c1'), fighter, fightOf(fighter), data)

  it('uses the first rule that holds and is possible', () => {
    // HP at 20% and one Red Potion: the potion.
    expect(choose(ruled)).toEqual({ kind: 'item', itemId: RED_POTION })
    // No potion: Bash.
    expect(choose(withCharacter(ruled, { carried: {} }))).toEqual({ kind: 'skill', skillId: SKILL.SM_BASH, level: 10 })
    // No potion and 5 SP: a normal attack.
    expect(choose(withCharacter(ruled, { carried: {} }), { ...hurt, sp: 5 })).toEqual({ kind: 'attack' })
    // At full HP the potion rule does not hold.
    expect(choose(ruled, full)).toEqual({ kind: 'skill', skillId: SKILL.SM_BASH, level: 10 })
    // A skill above the learned level, and a skill that was never learned, are skipped.
    expect(choose(withCharacter(ruled, { carried: {}, skills: { [SKILL.SM_BASH]: 9 } }))).toEqual({ kind: 'attack' })
  })

  it('ignores a sit rule during a fight and follows it between fights', () => {
    const sitFirst = withCharacter(ruled, { skillRules: [rule('sit', { kind: 'always' }, { kind: 'sit' }), ...rules] })
    expect(choose(sitFirst)).toEqual({ kind: 'item', itemId: RED_POTION })
    const character = characterIn(sitFirst, 'c1')
    expect(chooseAction(character, hurt, null, data)).toEqual({ kind: 'sit' })
    // Nothing to regain: no sitting. And between fights nothing but sitting is possible.
    expect(chooseAction(character, full, null, data)).toEqual({ kind: 'attack' })
    expect(chooseAction(characterIn(ruled, 'c1'), hurt, null, data)).toEqual({ kind: 'attack' })
  })

  it('counts monsters, SP and missing statuses', () => {
    const when = (condition: SkillRule['when'], fighter = full) =>
      chooseAction({ ...characterIn(ruled, 'c1'), skillRules: [rule('r', condition, { kind: 'skill', skillId: SKILL.SM_BASH, level: 1 })] }, fighter, fightOf(fighter), data).kind
    expect(when({ kind: 'monstersAtLeast', count: 1 })).toBe('skill')
    expect(when({ kind: 'monstersAtLeast', count: 2 })).toBe('attack')
    expect(when({ kind: 'selfSpAtLeast', percent: 100 })).toBe('skill')
    expect(when({ kind: 'selfSpAtLeast', percent: 100 }, { ...full, sp: full.maxSp - 1 })).toBe('attack')
    expect(when({ kind: 'selfSpBelow', percent: 50 }, { ...full, sp: 8 })).toBe('skill')
    expect(when({ kind: 'selfLacksStatus', status: STATUS.endure })).toBe('skill')
    expect(when({ kind: 'selfLacksStatus', status: STATUS.endure }, { ...full, statuses: { [STATUS.endure]: { endsAtMs: 9, level: 1 } } })).toBe('attack')
  })

  it('setSkillRules refuses a list that is not well formed', () => {
    const bad = (list: unknown) => refusal(base, { kind: 'setSkillRules', characterId: 'c1', rules: list as SkillRule[] })
    expect(bad('rules')).toMatchObject({ kind: 'invalidInput', field: 'rules' })
    expect(bad([rules[0], rules[0]])).toMatchObject({ kind: 'invalidInput' })
    expect(bad([{ id: 'x', when: { kind: 'never' }, then: { kind: 'attack' } }])).toMatchObject({ kind: 'invalidInput' })
    expect(bad([{ id: 'x', when: { kind: 'selfHpBelow', percent: '30' }, then: { kind: 'attack' } }])).toMatchObject({ kind: 'invalidInput' })
    expect(bad([{ id: 'x', when: { kind: 'always' }, then: { kind: 'skill', skillId: 5 } }])).toMatchObject({ kind: 'invalidInput' })
    expect(bad(Array.from({ length: tuning.maxSkillRules + 1 }, (_, n) => rule(`r${n}`, { kind: 'always' }, { kind: 'attack' })))).toMatchObject({ kind: 'invalidInput' })
    expect(refusal(base, { kind: 'setSkillRules', characterId: 'nobody', rules: [] })).toMatchObject({ kind: 'unknownCharacter' })
  })

  it('drinks potions in a fight: each heals 45 to 65 raised by VIT, and the stock goes down', () => {
    const { state: stocked } = addCharacter(debugGame(), data, { ...SWORDMAN, stats: { vit: 50 }, carried: { Red_Potion: 5 } })
    const thirsty = withCharacter(play(stocked, data, { kind: 'setSkillRules', characterId: 'c1', rules }), { hp: 100 })
    const { events, state } = duel(thirsty, data, PORING, 5_000)
    const drunk = of(events, 'itemUsed')
    // Three on the first turn (the limit of one turn), then the rest while HP is under 30%.
    expect(drunk.slice(0, 3).map((e) => e.atMs)).toEqual([drunk[0]?.atMs, drunk[0]?.atMs, drunk[0]?.atMs])
    expect(drunk.map((e) => e.left)).toEqual([4, 3, 2, 1, 0].slice(0, drunk.length))
    // VIT 50 gives 100 + 2 × 50 = 200%: 90 to 130 a potion.
    for (const potion of drunk) {
      expect(potion.hpGained).toBeGreaterThanOrEqual(90)
      expect(potion.hpGained).toBeLessThanOrEqual(130)
    }
    expect(characterIn(state, 'c1').carried[RED_POTION] ?? 0).toBe(5 - drunk.length)
  })
})

describe('after a fight', () => {
  it('a won fight leaves the HP and SP the fighter had, and nothing heals on the way to the next', () => {
    const { state: base } = addCharacter(debugGame(), data, SWORDMAN)
    const ruled = play(base, data, { kind: 'setSkillRules', characterId: 'c1', rules: [rule('bash', { kind: 'always' }, { kind: 'skill', skillId: SKILL.SM_BASH, level: 10 })] })
    const start = farm(ruled, 'pay_dun00')
    const { state, events } = advance(start, data, 60_000)
    const used = of(events, 'skillUsed')
    const max = playerFighter(characterIn(start, 'c1'), start, data)
    expect(used.length).toBe(Math.floor(max.maxSp / 15))
    // Bash took all the SP in the first fights, and it never came back.
    expect(characterIn(state, 'c1').sp).toBe(max.maxSp - 15 * used.length)
    expect(characterIn(state, 'c1').hp).toBeLessThan(max.maxHp)
  })

  it('Blessing cast in one fight is still on the character in the next, and gone after its time', () => {
    const blessing = rule('bless', { kind: 'selfLacksStatus', status: STATUS.blessing }, { kind: 'skill', skillId: SKILL.AL_BLESSING, level: 1 })
    const { state: base } = addCharacter(debugGame(), data, { job: 'Acolyte', baseLevel: 50, jobLevel: 1, stats: { str: 40, int: 30 }, gear: ['Mace'], skills: { AL_BLESSING: 1 } })
    const start = farm(play(base, data, { kind: 'setSkillRules', characterId: 'c1', rules: [blessing] }), 'prt_fild08')
    const plainStr = computeDerived(characterIn(start, 'c1'), start, data).stats.str

    const first = advance(start, data, 30_000)
    const cast = of(first.events, 'statusStart')
    expect(cast).toHaveLength(1)
    const castAt = cast[0]?.atMs ?? 0
    expect(cast[0]).toMatchObject({ id: 'c1', status: STATUS.blessing, level: 1, endsAtMs: castAt + 60_000 })
    // Several fights have begun since, and the one cast still holds.
    expect(of(first.events, 'encounterStart').filter((e) => e.atMs > castAt).length).toBeGreaterThan(2)
    const blessed = characterIn(first.state, 'c1')
    expect(blessed.statuses).toEqual({ [STATUS.blessing]: { endsAtMs: castAt + 60_000, level: 1, sourceId: 'c1', vals: [], nextTickAtMs: null } })
    expect(computeDerived(blessed, first.state, data).stats.str).toBe(plainStr + 1)

    // It runs out 60 seconds after the cast, and the rule casts it again in the fight after that.
    const second = advance(first.state, data, 60_000)
    const again = of(second.events, 'statusStart')
    expect(of(second.events, 'statusEnd').length + again.length).toBeGreaterThan(0)
    expect(again[0]?.atMs).toBeGreaterThanOrEqual(castAt + 60_000)
    expect(again).toHaveLength(1)
  })
})

describe('sitting (the owner rule: 10 seconds, then 4% of the maximum every second)', () => {
  /** A Swordman at 1 HP and 0 SP whose party sat down at t = 0. */
  function sitting(build: Build = { job: 'Swordman', baseLevel: 50, jobLevel: 1 }): GameState {
    const { state } = addCharacter(debugGame(), data, build)
    const farming = withCharacter(farm(state, 'prt_fild08'), { hp: 1, sp: 0 })
    const party = farming.parties.p1 as Party
    const resting: Party = { ...party, activity: { kind: 'resting', sinceMs: 0, nextTickAtMs: 11_000 } }
    return deepFreeze({ ...farming, parties: { p1: resting } })
  }
  const at = (state: GameState, ms: number) => advance(state, data, ms)
  const maxOf = (state: GameState) => playerFighter(characterIn(state, 'c1'), state, data)

  it('nothing for 10 seconds, then full and standing at 35 seconds', () => {
    const start = sitting()
    const max = maxOf(start)
    expect(characterIn(at(start, 10_000).state, 'c1')).toMatchObject({ hp: 1, sp: 0 })
    // The first tick, at 11 seconds: 4% of 1,190 HP is 47 (47.6), of 111 SP it is 4 (4.44).
    expect([max.maxHp, max.maxSp]).toEqual([1190, 111])
    expect(characterIn(at(start, 11_000).state, 'c1')).toMatchObject({ hp: 48, sp: 4 })
    // After 24 ticks 96% has come back: 1 + 1,142 (1,142.4) HP and 106 (106.56) SP.
    const almost = at(start, 34_999)
    expect(characterIn(almost.state, 'c1')).toMatchObject({ hp: 1143, sp: 106 })
    expect(almost.state.parties.p1?.activity.kind).toBe('resting')

    const rested = at(start, 35_000)
    expect(characterIn(rested.state, 'c1')).toMatchObject({ hp: max.maxHp, sp: max.maxSp })
    expect(of(rested.events, 'regen')).toHaveLength(25)
    expect(of(rested.events, 'stood')).toEqual([{ kind: 'stood', atMs: 35_000, partyId: 'p1', characterId: 'c1', hp: max.maxHp, sp: max.maxSp }])
    // Standing up, the party looks for the next monster: 3,820 ms on prt_fild08.
    expect(rested.state.parties.p1?.activity).toEqual({ kind: 'fighting', nextEncounterAtMs: 38_820 })
  })

  it('Increase HP Recovery 10 makes it 6%: HP is full at 27 seconds', () => {
    const start = sitting({ job: 'Swordman', baseLevel: 50, jobLevel: 1, skills: { SM_RECOVERY: 10 } })
    const max = maxOf(start)
    // 16 ticks of 6% are 96%; the 17th fills it.
    expect(characterIn(at(start, 26_000).state, 'c1').hp).toBeLessThan(max.maxHp)
    const after = characterIn(at(start, 27_000).state, 'c1')
    expect(after.hp).toBe(max.maxHp)
    // SP still comes at 4%: 17 ticks are 68% of 111 = 75 (75.48). The party goes on sitting for it.
    expect(after.sp).toBe(75)
    expect(at(start, 27_000).state.parties.p1?.activity.kind).toBe('resting')
  })

  it('at 50% of the weight limit nothing regenerates, and nobody sits for nothing', () => {
    const { state } = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 50, jobLevel: 1, carried: { Red_Potion: 203 } })
    const heavy = sitting()
    const loaded = deepFreeze({ ...heavy, characters: { c1: { ...characterIn(heavy, 'c1'), carried: characterIn(state, 'c1').carried } } })
    expect(of(at(loaded, 60_000).events, 'regen')).toEqual([])
    // The rest ends at its first tick, since there is nothing to wait for, and the character is as it sat down.
    const after = at(loaded, 11_000)
    expect(of(after.events, 'stood')).toEqual([{ kind: 'stood', atMs: 11_000, partyId: 'p1', characterId: 'c1', hp: 1, sp: 0 }])
    expect(characterIn(after.state, 'c1')).toMatchObject({ hp: 1, sp: 0 })
  })

  it('a pool with no regeneration share (Berserk) is not waited for: the rest ends at its first tick (L1)', () => {
    const sat = sitting()
    const berserk = deepFreeze(withCharacter(sat, { statuses: { Berserk: { level: 1, endsAtMs: 3_600_000 } } }))
    const after = at(berserk, 11_000)
    expect(of(after.events, 'stood')).toEqual([{ kind: 'stood', atMs: 11_000, partyId: 'p1', characterId: 'c1', hp: 1, sp: 0 }])
    expect(after.state.parties.p1?.activity.kind).toBe('fighting')
  })

  it('a party sits down after a fight when a rule says so, and stands up full', () => {
    // Level 50 (was 30): with the monster skills of stage 5 on top of the joiners of stage 4, a level 30 Swordman
    // wipes too often on pay_dun00 to sit twice in ten minutes.
    const { state: base } = addCharacter(debugGame(), data, SWORDMAN)
    const rules = [
      rule('sit', { kind: 'selfSpBelow', percent: 20 }, { kind: 'sit' }),
      rule('bash', { kind: 'always' }, { kind: 'skill', skillId: SKILL.SM_BASH, level: 10 })
    ]
    const start = farm(play(base, data, { kind: 'setSkillRules', characterId: 'c1', rules }), 'pay_dun00')
    const { events } = advance(start, data, 600_000)
    const sat = of(events, 'sat')
    const stood = of(events, 'stood')
    expect(sat.length).toBeGreaterThan(1)
    expect(stood.length).toBeGreaterThanOrEqual(sat.length - 1)
    // Stage 4 Task 3: on pay_dun00 aggressive monsters may wander into a rest; the party stands up at once to fight
    // them (a fight starts at the very moment it stands). Every other rest ends full.
    const starts = of(events, 'encounterStart')
    const ambushed = (atMs: number): boolean => starts.some((e) => e.atMs === atMs)
    const max = playerFighter(characterIn(start, 'c1'), start, data)
    // It sat with too little SP for the rule, and stood up at most 35 seconds later with all of it.
    expect((sat[0]?.sp ?? 99) * 100).toBeLessThan(20 * max.maxSp)
    const full = stood.filter((e) => !ambushed(e.atMs))
    expect(full.length).toBeGreaterThan(0)
    // A level up moves the maximum: each rest is compared with the maximum at the levels it ended at.
    for (const e of full) {
      const levels = of(events, 'levelUp').filter((up) => up.atMs <= e.atMs).at(-1)
      const then = levels === undefined ? start : withCharacter(start, { baseLevel: levels.baseLevel, jobLevel: levels.jobLevel })
      const top = playerFighter(characterIn(then, 'c1'), then, data)
      expect(e).toMatchObject({ hp: top.maxHp, sp: top.maxSp })
    }
    for (const [n, e] of stood.entries()) expect(e.atMs - (sat[n]?.atMs ?? 0)).toBeLessThanOrEqual(35_000)
    // No fight begins while the party sits, except one that interrupts the rest.
    for (const [n, e] of sat.entries()) {
      const until = stood[n]?.atMs ?? Infinity
      expect(starts.filter((f) => f.atMs > e.atMs && f.atMs < until)).toEqual([])
    }
  })
})

describe('one hour with a rule list, potions and sitting', () => {
  it('gives the same state in 1 call and in 3,600', () => {
    const { state: base } = addCharacter(debugGame(5), data, { ...SWORDMAN, baseLevel: 30, stats: { str: 30, agi: 20, dex: 15 }, carried: { Red_Potion: 40 } })
    const rules = [
      rule('potion', { kind: 'selfHpBelow', percent: 40 }, { kind: 'item', itemId: RED_POTION }),
      rule('sit', { kind: 'selfSpBelow', percent: 15 }, { kind: 'sit' }),
      rule('bash', { kind: 'always' }, { kind: 'skill', skillId: SKILL.SM_BASH, level: 10 })
    ]
    const start = deepFreeze(farm(play(base, data, { kind: 'setSkillRules', characterId: 'c1', rules }), 'pay_dun00'))
    const whole = advance(start, data, HOUR)
    for (const kind of ['skillUsed', 'itemUsed', 'sat', 'regen', 'stood'] as const) expect(of(whole.events, kind).length, kind).toBeGreaterThan(0)

    let sliced = start
    const events: GameEvent[] = []
    for (let n = 0; n < 3_600; n++) {
      const step = advance(sliced, data, 1_000)
      sliced = step.state
      events.push(...step.events)
    }
    expect(sliced).toEqual(whole.state)
    expect(events).toEqual(whole.events)
    expect(advance(start, data, HOUR, undefined, { collectEvents: false }).state).toEqual(whole.state)
  })
})

describe('a save taken in the middle of a cast', () => {
  it('reads back equal and plays on exactly as the original', () => {
    const { state: base } = addCharacter(debugGame(3), data, {
      job: 'Mage',
      baseLevel: 40,
      jobLevel: 1,
      stats: { int: 50, dex: 20 },
      gear: ['Rod'],
      skills: { MG_FIREBOLT: 5, MG_SRECOVERY: 5 }
    })
    const rules = [
      rule('sit', { kind: 'selfSpBelow', percent: 20 }, { kind: 'sit' }),
      rule('bolt', { kind: 'always' }, { kind: 'skill', skillId: SKILL.MG_FIREBOLT, level: 5 })
    ]
    let state = farm(play(base, data, { kind: 'setSkillRules', characterId: 'c1', rules }), 'pay_dun00')
    state = advance(state, data, 120_000).state
    while (state.parties.p1?.encounter?.players[0]?.casting === undefined) state = advance(state, data, 100).state
    expect(state.parties.p1.encounter.players[0]).toMatchObject({ casting: { skillId: SKILL.MG_FIREBOLT, level: 5, targetId: 'm1' }, engageRangeCells: 9 })

    const read = parseSave(serializeSave(state))
    expect(read).toEqual({ state })
    if ('error' in read) return
    expect(advance(read.state, data, 600_000)).toEqual(advance(state, data, 600_000))
  })
})

describe('death (the penalty of stage 2, through advance)', () => {
  /** A weak character that will die in the Sphinx; the state is taken right after its first death. */
  function firstDeath(build: Build, exp: { baseExp: number; jobExp: number }): { before: GameState; after: GameState; events: GameEvent[] } {
    const { state } = addCharacter(debugGame(), data, build)
    const before = farm(withCharacter(state, exp), 'in_sphinx4')
    let after = before
    const events: GameEvent[] = []
    while (!events.some((e) => e.kind === 'encounterEnd' && e.result === 'playersDead')) {
      const step = advance(after, data, 100)
      after = step.state
      events.push(...step.events)
      if (after.clockMs > HOUR) throw new Error('the character did not die')
    }
    return { before, after, events }
  }

  it('takes 1% of what the level needs: 999,999 of base level 98 and 3 of job level 9, in one event', () => {
    // Base level 98 needs 99,999,998: 1% is 999,999 (999,999.98). Job level 9 of a Swordman needs 336: 1% is 3 (3.36).
    const { after, events } = firstDeath({ job: 'Swordman', baseLevel: 98, jobLevel: 9 }, { baseExp: 50_000_000, jobExp: 100 })
    expect(of(events, 'expLoss')).toEqual([{ kind: 'expLoss', atMs: expect.any(Number), characterId: 'c1', base: 999_999, job: 3 }])
    expect(of(events, 'exp')).toEqual([])
    expect(characterIn(after, 'c1')).toMatchObject({ baseExp: 49_000_001, jobExp: 97 })
  })

  it('never takes more than is there: 2 job exp become 0', () => {
    const { after, events } = firstDeath({ job: 'Swordman', baseLevel: 98, jobLevel: 9 }, { baseExp: 5, jobExp: 2 })
    expect(of(events, 'expLoss')[0]).toMatchObject({ base: 5, job: 2 })
    expect(characterIn(after, 'c1')).toMatchObject({ baseExp: 0, jobExp: 0 })
  })

  it('takes nothing from a Novice; the dead are in town at once (a wipe), and stand up there with full HP and without their buffs', () => {
    const { state } = addCharacter(debugGame(), data, { job: 'Novice', baseLevel: 9, jobLevel: 9 })
    const buffed = withCharacter(state, { baseExp: 50, jobExp: 5, statuses: { [STATUS.blessing]: { endsAtMs: HOUR, level: 10 } } })
    let after = farm(buffed, 'in_sphinx4')
    const events: GameEvent[] = []
    while (!events.some((e) => e.kind === 'encounterEnd' && e.result === 'playersDead')) {
      const step = advance(after, data, 100)
      after = step.state
      events.push(...step.events)
    }
    expect(of(events, 'expLoss')).toEqual([])
    expect(characterIn(after, 'c1')).toMatchObject({ baseExp: 50, jobExp: 5, hp: 0 })
    // Stage 4 Task 4: a wipe puts the party in its town at once, being served; the town heals (design 6.4).
    const wiped = of(events, 'partyWiped')
    expect(wiped).toHaveLength(1)
    expect(after.parties.p1).toMatchObject({ location: townOf(data, 'in_sphinx4'), wipeStreak: 1 })
    expect(after.parties.p1?.activity).toEqual({ kind: 'restocking', doneAtMs: (wiped[0]?.atMs ?? 0) + tuning.townServiceMs })
    expect(characterIn(after, 'c1').hp).toBe(0)
    after = advance(after, data, tuning.townServiceMs).state
    const novice = characterIn(after, 'c1')
    expect(novice).toMatchObject({ baseExp: 50, jobExp: 5, statuses: {} })
    expect(novice.hp).toBe(playerFighter(novice, after, data).maxHp)
    expect(after.parties.p1?.activity).toMatchObject({ kind: 'travelling', to: 'map' })
  })

  it('keeps an unexpired NoRemoveOnDead status through town service, while expired ones stay gone', () => {
    const { after: dead } = firstDeath({ job: 'Novice', baseLevel: 9, jobLevel: 9 }, {baseExp:0,jobExp:0})
    let after = withCharacter(dead, {statuses:{
      Endure:{endsAtMs:HOUR,level:1,hitsLeft:7},
      Blessing:{endsAtMs:HOUR,level:1}
    }})
    while (after.parties.p1?.activity.kind === 'travelling') after = advance(after,data,1000).state
    const expired = withCharacter(after,{statuses:{Endure:{endsAtMs:after.clockMs,level:1,hitsLeft:7}}})
    const revived = advance(after,data,tuning.townServiceMs).state
    expect(characterIn(revived,'c1').statuses).toEqual({Endure:{endsAtMs:HOUR,level:1,hitsLeft:7}})
    expect(characterIn(advance(expired,data,tuning.townServiceMs).state,'c1').statuses).toEqual({})
  })
})

describe('free time for ranged attackers', () => {
  const poring = data.mob(PORING)
  const mandragora = data.mob(MANDRAGORA)
  if (poring === undefined || mandragora === undefined) throw new Error('test monsters are missing')

  it('a Poring needs 1,600 ms to reach a bow of range 5, and no time to reach a sword', () => {
    // (5 − 1) cells × 400 ms
    expect(approachMs(poring, 5)).toBe(1600)
    expect(approachMs(poring, 1)).toBe(0)
    // Never from farther away than the edge of the screen: (14 − 1) × 400.
    expect(approachMs(poring, 30)).toBe(5200)
    // A Mandragora cannot move and reaches 4 cells.
    expect(approachMs(mandragora, 4)).toBe(0)
    expect(approachMs(mandragora, 5)).toBe(Infinity)
  })

  const ARCHER: Build = { job: 'Archer', baseLevel: 20, jobLevel: 10, stats: { agi: 20, dex: 30 }, gear: ['Bow'], ammo: 'Arrow' }

  it('the first blow of the monster comes that much later', () => {
    const { state } = addCharacter(debugGame(), data, ARCHER)
    const archer = playerFighter(characterIn(state, 'c1'), state, data)
    const enc = startEncounter([archer], [monsterOf(data, PORING)], 1_000, data)
    expect(enc.engageCells).toBe(5)
    // The archer shoots after one swing; the Poring walks 1,600 ms and then needs its 672 ms swing.
    expect(enc.next).toEqual({ c1: 1_000 + archer.attackMotionMs, m1: 1_000 + 1_600 + 672 })
    // A swordsman is next to the monster from the start.
    const { state: melee } = addCharacter(debugGame(), data, { job: 'Swordman', baseLevel: 20, jobLevel: 10, gear: ['Blade_'] })
    const close = startEncounter([playerFighter(characterIn(melee, 'c1'), melee, data)], [monsterOf(data, PORING)], 1_000, data)
    expect(close.engageCells).toBeUndefined()
    expect(close.next.m1).toBe(1_000 + 672)
  })

  it('a monster that cannot move never attacks someone out of its reach', () => {
    const { state } = addCharacter(debugGame(), data, ARCHER)
    const { events, result } = duel(state, data, MANDRAGORA, 300_000)
    expect(result).toBe('playersWon')
    expect(of(events, 'attack').filter((e) => e.sourceId === 'm1')).toEqual([])
  })

  it('a swordsman who opens with Provoke from 9 cells waits for the monster before he strikes', () => {
    const { state: base } = addCharacter(debugGame(), data, { ...SWORDMAN, skills: { SM_PROVOKE: 10 } })
    const state = play(base, data, {
      kind: 'setSkillRules',
      characterId: 'c1',
      rules: [rule('provoke', { kind: 'always' }, { kind: 'skill', skillId: SKILL.SM_PROVOKE, level: 10 })]
    })
    const { events, encounter } = duel(state, data, PORING, 5_000)
    expect(of(events, 'skillUsed')[0]).toMatchObject({ skillId: SKILL.SM_PROVOKE })
    // The Poring arrives after (9 − 1) × 400 ms; no sword reaches it before.
    const firstBlow = of(events, 'attack').find((e) => e.sourceId === 'c1')
    expect(firstBlow?.atMs).toBe(3_200)
    expect(encounter.startedAtMs).toBe(0)
  })

  it('an archer kills more per hour with the free hits than without them', () => {
    const { state } = addCharacter(debugGame(), data, ARCHER)
    const start = farm(state, 'prt_fild08')
    const killsIn = (): number => of(advance(start, data, 2 * HOUR).events, 'death').filter((e) => e.id !== 'c1').length
    const withFreeTime = killsIn()
    // The approach switched off: every fight starts at close quarters.
    const tunable = tuning as { engageMaxCells: number }
    const usual = tunable.engageMaxCells
    tunable.engageMaxCells = 0
    try {
      expect(withFreeTime).toBeGreaterThan(killsIn())
    } finally {
      tunable.engageMaxCells = usual
    }
  })
})
