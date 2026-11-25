import { describe, expect, it } from 'vitest'
import { loadTestData } from '../data/test-data.ts'
import { computeDerived } from '../derive/derived.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, characterIn, debugGame, duel, play, withCharacter } from '../engine/test-kit.ts'
import type { Build } from '../engine/test-kit.ts'
import type { GameEvent } from '../fight/events.ts'
import type { GameState, SkillRule } from '../state/types.ts'
import { STATUS } from '../statuses/buffs.ts'
import { SKILL } from './ids.ts'
import { buyPrice, sellPrice } from './merchant.ts'
import { afterCastDelayMs, castMsOf, castTimeMs, skillCost } from './pipeline.ts'
import { hasSkillHandler } from './registry.ts'

const data = loadTestData()
const PORING = 1002
const ZOMBIE = 1015
const GOLEM = 1040
const PUPA = 1008

const skill = (id: number) => {
  const found = data.skill(id)
  if (found === undefined) throw new Error(`no skill ${id}`)
  return found
}
const always = (skillId: number, level: number, id = 'r1'): SkillRule => ({ id, when: { kind: 'always' }, then: { kind: 'skill', skillId, level } })
const of = <K extends GameEvent['kind']>(events: GameEvent[], kind: K): Extract<GameEvent, { kind: K }>[] =>
  events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === kind && !monsterCast(e))
/** Monsters cast skills too (stage 5 Task 12); these tests follow the character's own casts. */
const monsterCast = (e: GameEvent): boolean =>
  (e.kind === 'skillUsed' || e.kind === 'castStart' || e.kind === 'castCancel') && e.sourceId.startsWith('m')

/** A character built by commands, with a rule list. */
function made(build: Build, rules: SkillRule[], seed = 1): GameState {
  const { state } = addCharacter(debugGame(seed), data, build)
  return play(state, data, { kind: 'setSkillRules', characterId: 'c1', rules })
}

describe('skills in this version', () => {
  it('names every skill by the id the data gives it', () => {
    for (const [name, id] of Object.entries(SKILL)) expect(data.skillByName(name)?.id, name).toBe(id)
  })

  it('retains the 37 handlers of stage 3 and Weapon Refine as later job lines are added', () => {
    for (const id of Object.values(SKILL)) expect(hasSkillHandler(id), String(id)).toBe(true)
    expect(Object.values(SKILL)).toHaveLength(37) // 36 + Weapon Refine (stage 6 Task 1)
    const handled = [...Array(3000).keys()].filter((id) => hasSkillHandler(id))
    expect(handled).toEqual(expect.arrayContaining(Object.values(SKILL)))
    // Pick Stone and Back Slide are on the approved skip list; Steal and Hiding arrived with the Thief line.
    for (const name of ['TF_PICKSTONE', 'TF_BACKSLIDING']) expect(hasSkillHandler(data.skillByName(name)?.id ?? -1)).toBe(false)
  })
})

describe('cost, cast time and delay, from the data', () => {
  it('Bash costs 8 SP up to level 5 and 15 from level 6', () => {
    expect(skillCost(skill(SKILL.SM_BASH), 5).sp).toBe(8)
    expect(skillCost(skill(SKILL.SM_BASH), 10).sp).toBe(15)
  })

  it('Fire Bolt level 5: 20 SP, 3,500 ms cast, 1,800 ms delay; DEX 30 casts it in 2,800 ms', () => {
    const bolt = skill(SKILL.MG_FIREBOLT)
    expect(skillCost(bolt, 5)).toEqual({ sp: 20, hp: 0, zeny: 0 })
    expect(bolt.castTime[4]).toBe(3500)
    expect(bolt.afterCastDelay[4]).toBe(1800)
    // 3,500 × (150 − 30) / 150
    expect(castTimeMs(bolt, 5, 30)).toBe(2800)
    // 3,500 × 149 / 150 = 3,476.67, cut off
    expect(castTimeMs(bolt, 5, 1)).toBe(3476)
    expect(castTimeMs(bolt, 5, 150)).toBe(0)
    expect(castTimeMs(bolt, 5, 180)).toBe(0)
  })

  it('First Aid costs 3 SP, Mammonite level 10 costs 5 SP and 1,000 zeny, Increase AGI 15 HP', () => {
    expect(skillCost(skill(SKILL.NV_FIRSTAID), 1)).toEqual({ sp: 3, hp: 0, zeny: 0 })
    expect(skillCost(skill(SKILL.MC_MAMMONITE), 10)).toEqual({ sp: 5, hp: 0, zeny: 1000 })
    expect(skillCost(skill(SKILL.AL_INCAGI), 1).hp).toBe(15)
  })

  it('a fighter with no cast or delay gear gets the plain numbers', () => {
    const state = made({ job: 'Mage', baseLevel: 50, jobLevel: 1, stats: { dex: 30 } }, [])
    const mage = playerFighter(characterIn(state, 'c1'), state, data)
    expect(mage.stats.dex).toBe(30)
    expect(castMsOf(mage, skill(SKILL.MG_FIREBOLT), 5)).toBe(2800)
    expect(afterCastDelayMs(mage, skill(SKILL.MG_FIREBOLT), 5)).toBe(1800)
  })
})

describe('using skills in a fight', () => {
  it('First Aid takes 3 SP and gives 5 HP', () => {
    let state = made({ job: 'Novice', baseLevel: 1, jobLevel: 1 }, [always(SKILL.NV_FIRSTAID, 1)])
    const full = playerFighter(characterIn(state, 'c1'), state, data)
    state = withCharacter(state, { hp: 20 })
    const { events } = duel(state, data, PORING, 2_000)
    const used = of(events, 'skillUsed')[0]
    const healed = of(events, 'heal')[0]
    expect(used).toMatchObject({ sourceId: 'c1', targetId: 'c1', skillId: SKILL.NV_FIRSTAID, hp: 20, sp: full.maxSp - 3 })
    expect(healed).toMatchObject({ targetId: 'c1', amount: 5, hp: 25 })
  })

  it('Heal level 10 from a level 50 character with INT 30 heals 840', () => {
    // (50 + 30) / 8 = 10, × (4 + 8 × 10) = 840
    let state = made({ job: 'Acolyte', baseLevel: 50, jobLevel: 1, stats: { int: 30 }, skills: { AL_HEAL: 10 } }, [always(SKILL.AL_HEAL, 10)])
    expect(computeDerived(characterIn(state, 'c1'), state, data).stats.int).toBe(30)
    state = withCharacter(state, { hp: 1 })
    const { events } = duel(state, data, PORING, 2_000)
    // The Acolyte has 802 HP at most (795 × 1.01), so the 840 fill it from 1.
    expect(of(events, 'heal')[0]).toMatchObject({ amount: 840, hp: 802 })
    expect(of(events, 'skillUsed')[0]?.sp).toBe(playerFighter(characterIn(state, 'c1'), state, data).maxSp - 40)
  })

  it('Heal aimed at the enemy hurts Undead and cannot be used on anything else', () => {
    const rule: SkillRule = { id: 'r1', when: { kind: 'always' }, then: { kind: 'skill', skillId: SKILL.AL_HEAL, level: 10, target: 'enemy' } }
    const state = made({ job: 'Acolyte', baseLevel: 50, jobLevel: 1, stats: { int: 30 }, skills: { AL_HEAL: 10 } }, [rule])
    // Half of 840 is 420; Holy on Undead level 1 is 150%: 630. The Zombie has 534 HP.
    const undead = duel(state, data, ZOMBIE, 5_000)
    expect(of(undead.events, 'skillDamage')[0]).toMatchObject({ targetId: 'm1', outcome: 'hit', damage: 630, targetHp: 0, killed: true })
    expect(undead.result).toBe('playersWon')
    const living = duel(state, data, PORING, 5_000)
    expect(of(living.events, 'skillUsed')).toEqual([])
    expect(of(living.events, 'attack').some((e) => e.sourceId === 'c1')).toBe(true)
  })

  it('Mammonite level 10 throws 1,000 zeny and is not used with 999', () => {
    const merchant = made({ job: 'Merchant', baseLevel: 50, jobLevel: 1, skills: { MC_MAMMONITE: 10 } }, [always(SKILL.MC_MAMMONITE, 10)])
    const withZeny = (zeny: number): GameState => ({ ...merchant, account: { ...merchant.account, zeny } })

    const poor = duel(withZeny(999), data, GOLEM, 10_000)
    expect(of(poor.events, 'skillUsed')).toEqual([])
    expect(poor.state.account.zeny).toBe(999)
    expect(of(poor.events, 'attack').some((e) => e.sourceId === 'c1')).toBe(true)

    const rich = duel(withZeny(2_500), data, GOLEM, 10_000)
    expect(of(rich.events, 'skillUsed')).toHaveLength(2)
    expect(rich.state.account.zeny).toBe(500)
  })

  it('a Fire Bolt lands when its cast ends, takes its SP then, and is followed by its delay', () => {
    // INT 1, so that the Zombie survives many bolts; it starts 9 cells away and walks 400 ms a cell.
    const state = made({ job: 'Mage', baseLevel: 50, jobLevel: 1, stats: { dex: 30 }, skills: { MG_FIREBOLT: 5 } }, [always(SKILL.MG_FIREBOLT, 5)])
    const mage = playerFighter(characterIn(state, 'c1'), state, data)
    const { events, encounter } = duel(state, data, ZOMBIE, 3_000 + mage.attackMotionMs)
    const casts = of(events, 'castStart')
    const used = of(events, 'skillUsed')
    expect(encounter.engageCells).toBe(9)
    expect(casts[0]).toMatchObject({ atMs: mage.attackMotionMs, sourceId: 'c1', targetId: 'm1', skillId: SKILL.MG_FIREBOLT, level: 5, castMs: 2800 })
    expect(used[0]).toMatchObject({ atMs: mage.attackMotionMs + 2800, sp: mage.maxSp - 20 })
    // Five hits of Fire on Undead.
    expect(of(events, 'skillDamage')[0]).toMatchObject({ hits: 5, outcome: 'hit', skillId: SKILL.MG_FIREBOLT })
    // The Zombie needs (9 − 1) × 400 ms to arrive and 912 ms to swing: it has not attacked yet.
    expect(of(events, 'attack')).toEqual([])
    // The next cast begins when the 1,800 ms delay is over.
    const later = duel(state, data, ZOMBIE, 2 * 2800 + 1800 + mage.attackMotionMs)
    expect(of(later.events, 'castStart')[1]?.atMs).toBe(mage.attackMotionMs + 2800 + 1800)
  })

  it('a hit breaks a cast: nothing is paid and the caster starts again at once', () => {
    const state = made({ job: 'Mage', baseLevel: 50, jobLevel: 1, stats: { dex: 1 }, skills: { MG_FIREBOLT: 10 } }, [always(SKILL.MG_FIREBOLT, 10)])
    const mage = playerFighter(characterIn(state, 'c1'), state, data)
    const { events, encounter } = duel(state, data, ZOMBIE, 60_000)
    const cancels = of(events, 'castCancel')
    expect(cancels.length).toBeGreaterThan(3)
    for (const cancel of cancels) {
      // A blow or one of the Zombie's own skills (stage 5 Task 12).
      const blow = events.find((e) => (e.kind === 'attack' || e.kind === 'skillDamage') && e.atMs === cancel.atMs && e.targetId === 'c1')
      expect(blow).toMatchObject({ sourceId: 'm1' })
      expect(of(events, 'castStart').some((cast) => cast.atMs === cancel.atMs)).toBe(true)
    }
    // SP went only to the bolts that landed: 30 each.
    const fighter = encounter.players[0]
    expect(mage.maxSp - (fighter?.sp ?? 0)).toBe(30 * of(events, 'skillUsed').length)
  })

  it('Bash follows Bash after one swing plus 100 ms, and takes 15 SP each time', () => {
    const state = made({ job: 'Swordman', baseLevel: 50, jobLevel: 1, skills: { SM_BASH: 10 } }, [always(SKILL.SM_BASH, 10)])
    const swordman = playerFighter(characterIn(state, 'c1'), state, data)
    const { events } = duel(state, data, GOLEM, 10_000)
    const used = of(events, 'skillUsed')
    const affordable = Math.floor(swordman.maxSp / 15)
    expect(used).toHaveLength(affordable)
    expect(used[0]?.atMs).toBe(swordman.attackMotionMs)
    expect((used[1]?.atMs ?? 0) - (used[0]?.atMs ?? 0)).toBe(swordman.attackMotionMs + 100)
    expect(used.map((e) => e.sp)).toEqual(used.map((_, n) => swordman.maxSp - 15 * (n + 1)))
    // With the SP gone the list falls through to normal attacks, the first one attack delay after the last Bash began.
    const lastBash = used.at(-1)?.atMs ?? 0
    const firstAttack = of(events, 'attack').find((e) => e.sourceId === 'c1')
    expect(firstAttack?.atMs).toBe(lastBash + swordman.attackDelayMs)
  })

  it('Provoke lowers the defences of the monster, raises its attack, and is not repeated while it lasts', () => {
    const state = made({ job: 'Swordman', baseLevel: 50, jobLevel: 1, skills: { SM_PROVOKE: 10 } }, [always(SKILL.SM_PROVOKE, 10)])
    const { events, encounter } = duel(state, data, GOLEM, 20_000)
    // Chance 70 + 30 + 50 − 25: certain. The Golem has DEF 40 and VIT 25; level 10 takes 55% of each: 40 − 22, 25 − 13.
    expect(of(events, 'statusStart')).toEqual([expect.objectContaining({ id: 'm1', status: STATUS.provoke, level: 10, endsAtMs: expect.any(Number) })])
    expect(of(events, 'skillUsed')).toHaveLength(1)
    expect(encounter.monsters[0]).toMatchObject({ def: 18, def2: 12 })
    // After its 30 seconds a monster is its old self until it is provoked again. A Pupa never fights back, and a
    // bare-handed Swordman needs minutes to break it.
    const long = duel(state, data, PUPA, 60_000)
    expect(of(long.events, 'statusEnd')[0]).toMatchObject({ id: 'm1', status: STATUS.provoke })
    expect(of(long.events, 'statusStart').length).toBeGreaterThan(1)
  })

  it('Endure ends after 7 hits by the monster', () => {
    const rule: SkillRule = { id: 'r1', when: { kind: 'selfLacksStatus', status: STATUS.endure }, then: { kind: 'skill', skillId: SKILL.SM_ENDURE, level: 10 } }
    const state = made({ job: 'Swordman', baseLevel: 50, jobLevel: 1, stats: { vit: 50 }, skills: { SM_ENDURE: 10 } }, [rule])
    const { events } = duel(state, data, GOLEM, 30_000)
    const began = of(events, 'statusStart')[0]
    const ended = of(events, 'statusEnd')[0]
    expect(began).toMatchObject({ id: 'c1', status: STATUS.endure, level: 10 })
    expect(ended).toMatchObject({ id: 'c1', status: STATUS.endure })
    const hitsBetween = of(events, 'attack').filter(
      (e) => e.targetId === 'c1' && e.damage > 0 && e.atMs >= (began?.atMs ?? 0) && e.atMs <= (ended?.atMs ?? 0)
    )
    expect(hitsBetween).toHaveLength(7)
    // The skill cannot be used again for 10 seconds, although the rule asks for it at once.
    expect((of(events, 'skillUsed')[1]?.atMs ?? 0) - (of(events, 'skillUsed')[0]?.atMs ?? 0)).toBeGreaterThanOrEqual(10_000)
  })

  it('Magnum Break hits, asks HP but takes only SP (skill.cpp:3537-3540, :9627), and leaves its fire bonus for 10 seconds', () => {
    const state = made({ job: 'Swordman', baseLevel: 50, jobLevel: 1, skills: { SM_MAGNUM: 10 } }, [always(SKILL.SM_MAGNUM, 10)])
    const swordman = playerFighter(characterIn(state, 'c1'), state, data)
    const { events } = duel(state, data, GOLEM, 1_000)
    const used = of(events, 'skillUsed')[0]
    expect(used).toMatchObject({ skillId: SKILL.SM_MAGNUM, hp: swordman.maxHp, sp: swordman.maxSp - 30 })
    expect(of(events, 'skillDamage')[0]).toMatchObject({ targetId: 'm1' })
    expect(of(events, 'statusStart')[0]).toMatchObject({ id: 'c1', status: STATUS.weaponElement, endsAtMs: (used?.atMs ?? 0) + 10_000 })
  })

  it('Double Strafe needs a bow and arrows', () => {
    const rules = [always(SKILL.AC_DOUBLE, 10)]
    const build: Build = { job: 'Archer', baseLevel: 50, jobLevel: 1, stats: { dex: 50 }, gear: ['Bow'], skills: { AC_DOUBLE: 10 } }
    const armed = duel(made({ ...build, ammo: 'Arrow' }, rules), data, GOLEM, 3_000)
    expect(of(armed.events, 'skillDamage')[0]).toMatchObject({ skillId: SKILL.AC_DOUBLE, hits: 2 })
    // Without arrows the archer can do nothing at all.
    const empty = duel(made(build, rules), data, GOLEM, 3_000)
    expect(empty.events.filter((e) => 'sourceId' in e && e.sourceId === 'c1')).toEqual([])
  })
})

describe('buffs in the numbers of a character', () => {
  const LASTING = { endsAtMs: 60_000, level: 10 }
  const derivedWith = (build: Build, statuses: string[]) => {
    const { state } = addCharacter(debugGame(), data, build)
    const buffed = withCharacter(state, { statuses: Object.fromEntries(statuses.map((name) => [name, LASTING])) })
    return computeDerived(characterIn(buffed, 'c1'), buffed, data)
  }
  const archer: Build = { job: 'Archer', baseLevel: 50, jobLevel: 1, stats: { agi: 30, dex: 40, vit: 20 } }

  it('Blessing adds its level to STR, INT and DEX; Increase AGI adds 2 + level', () => {
    const plain = derivedWith(archer, [])
    const blessed = derivedWith(archer, [STATUS.blessing, STATUS.increaseAgi])
    expect(blessed.stats).toEqual({ ...plain.stats, str: plain.stats.str + 10, int: plain.stats.int + 10, dex: 50, agi: 42 })
    expect(blessed.hit).toBe(plain.hit + 10)
    expect(blessed.flee).toBe(plain.flee + 12)
    expect(blessed.attackDelayMs).toBeLessThan(plain.attackDelayMs)
  })

  it('Improve Concentration adds 12% of AGI and DEX at level 10, before the other buffs', () => {
    // 30 × 12 / 100 = 3 (3.6);  40 × 12 / 100 = 4 (4.8)
    expect(derivedWith(archer, [STATUS.concentrate]).stats).toMatchObject({ agi: 33, dex: 44 })
    // The percentage is of the stat without Blessing and Increase AGI: 33 + 12, 44 + 10.
    expect(derivedWith(archer, [STATUS.blessing, STATUS.increaseAgi, STATUS.concentrate]).stats).toMatchObject({ agi: 45, dex: 54 })
    // Owl's Eye is part of the stat: (40 + 10) × 12 / 100 = 6.
    expect(derivedWith({ ...archer, skills: { AC_OWL: 10 } }, [STATUS.concentrate]).stats.dex).toBe(56)
  })

  it('Angelus adds 5% of soft defence per level; Endure adds its level to magic defence', () => {
    const plain = derivedWith(archer, [])
    expect(plain.def2).toBe(20)
    expect(derivedWith(archer, [STATUS.angelus]).def2).toBe(30)
    expect(derivedWith(archer, [STATUS.endure]).mdef).toBe(plain.mdef + 10)
  })
})

describe('passive skills', () => {
  const derivedOf = (build: Build) => {
    const { state } = addCharacter(debugGame(), data, build)
    return computeDerived(characterIn(state, 'c1'), state, data)
  }

  it("Owl's Eye 10 adds 10 DEX and changes the remembered fighter", () => {
    const { state } = addCharacter(debugGame(), data, { job: 'Archer', baseLevel: 50, jobLevel: 1, stats: { dex: 40 } })
    const before = playerFighter(characterIn(state, 'c1'), state, data)
    const trained = play(state, data, { kind: 'debugSetSkill', characterId: 'c1', skillId: SKILL.AC_OWL, level: 10 })
    const after = playerFighter(characterIn(trained, 'c1'), trained, data)
    expect(computeDerived(characterIn(trained, 'c1'), trained, data).stats.dex).toBe(50)
    expect([before.stats.dex, after.stats.dex]).toEqual([40, 50])
    expect(after.hit).toBe(before.hit + 10)
  })

  it("Vulture's Eye 10 adds 10 HIT, and 10 cells of reach with a bow only", () => {
    const base: Build = { job: 'Archer', baseLevel: 50, jobLevel: 1 }
    const plain = derivedOf({ ...base, gear: ['Bow'] })
    const eyed = derivedOf({ ...base, gear: ['Bow'], skills: { AC_VULTURE: 10 } })
    expect([plain.attackRangeCells, eyed.attackRangeCells]).toEqual([5, 15])
    expect(eyed.hit).toBe(plain.hit + 10)
    expect(derivedOf({ ...base, skills: { AC_VULTURE: 10 } }).attackRangeCells).toBe(1)
  })

  it('Improve Dodge 10 adds 30 FLEE to a Thief and 40 to an Assassin', () => {
    const thief = (job: string, skills: Record<string, number>) => derivedOf({ job, baseLevel: 50, jobLevel: 1, skills }).flee
    expect(thief('Thief', { TF_MISS: 10 }) - thief('Thief', {})).toBe(30)
    expect(thief('Assassin', { TF_MISS: 10 }) - thief('Assassin', {})).toBe(40)
  })

  it('Enlarge Weight Limit 10 adds 2,000 to the weight shown (20,000 in the data)', () => {
    const merchant = (skills: Record<string, number>) => derivedOf({ job: 'Merchant', baseLevel: 50, jobLevel: 1, skills }).weightLimit
    expect(merchant({ MC_INCCARRY: 10 }) - merchant({})).toBe(20_000)
  })

  it('Discount and Overcharge move prices by 5 + 2 per level percent, 24 at level 10', () => {
    // A Red Potion costs 50: 50 × 93 / 100 = 46 (46.5);  50 × 76 / 100 = 38
    expect([buyPrice(50, 0), buyPrice(50, 1), buyPrice(50, 10)]).toEqual([50, 46, 38])
    // A Jellopy sells for 3: 3 × 107 / 100 = 3 (3.21);  3 × 124 / 100 = 3 (3.72);  1,000 × 124 / 100 = 1,240
    expect([sellPrice(3, 1), sellPrice(3, 10), sellPrice(1000, 10)]).toEqual([3, 3, 1240])
    expect(buyPrice(1, 10)).toBe(1)
  })
})
