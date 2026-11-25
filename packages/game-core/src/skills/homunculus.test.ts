import { describe, expect, it } from 'vitest'
import { companionFighters, homunculusCombatant } from '../companions/combatant.ts'
import { homunculusRow, newHomunculus } from '../companions/homunculus.ts'
import { homunculusTurn } from '../companions/homunculus-turn.ts'
import { gameWith, withCharacter } from '../companions/test-kit.ts'
import type { Homunculus } from '../companions/types.ts'
import { loadTestData } from '../data/test-data.ts'
import { advance } from '../engine/advance.ts'
import { openDraft } from '../engine/draft.ts'
import type { Draft } from '../engine/draft.ts'
import { worldOver } from '../engine/fight-world.ts'
import { playerFighter } from '../engine/fighter.ts'
import { addCharacter, debugGame, farmAt, KNIGHT, play } from '../engine/test-kit.ts'
import { hurt } from '../fight/damage.ts'
import { startEncounter } from '../fight/encounter.ts'
import { monsterOf } from '../fight/test-kit.ts'
import type { FightStep } from '../fight/world.ts'
import { createRng } from '../rng.ts'
import type { Combatant, GameState } from '../state/types.ts'
import { endStatus } from '../statuses/engine.ts'
import './all.ts'
import { healAmount } from './acolyte.ts'
import { HOMUNCULUS_SKILL as H } from './homunculus.ts'
import { skillProblem } from './pipeline.ts'
import { skillHandler } from './registry.ts'
import type { SkillContext } from './registry.ts'
import { skippedSkills } from './skip-list.ts'

const data = loadTestData()
const PORING = 1002
const ZOMBIE = 1015
const CONDENSED_RED_POTION = 545

function kind(name: string, change: Partial<Homunculus> = {}): Homunculus {
  const row = homunculusRow(data, name)
  if (row === undefined) throw new Error(`no ${name}`)
  return { ...newHomunculus(row, 0), ...change }
}

type Fight = { draft: Draft; step: FightStep; owner: Combatant; hom: Combatant; monster: Combatant }

/** c1 (an Alchemist) and its homunculus against one monster, over a real draft and world. */
function fight(h: Homunculus, mobId = PORING, seed = 7, change: Partial<GameState['characters'][string]> = {}): Fight {
  const state = withCharacter(gameWith(data), 'c1', { job: 'Alchemist', baseLevel: 50, homunculus: h, ...change })
  const draft = openDraft(state)
  const character = draft.state.characters.c1
  if (character === undefined) throw new Error('no c1')
  const ownerFighter = playerFighter(character, draft.state, data)
  const enc = startEncounter([ownerFighter, ...companionFighters(character, ownerFighter, data)], [monsterOf(data, mobId)], 0, data)
  const step: FightStep = { enc, rng: createRng(seed), data, atMs: 0, partyId: 'p1', events: [], world: worldOver(draft, data) }
  const owner = enc.players.find((p) => p.id === 'c1') as Combatant
  const hom = enc.players.find((p) => p.id === 'c1:hom') as Combatant
  return { draft, step, owner, hom, monster: enc.monsters[0] as Combatant }
}

function ctxOf(f: Fight, skillId: number, level: number, target: Combatant | null = f.monster, caster: Combatant = f.hom): SkillContext {
  const skill = data.skill(skillId)
  if (skill === undefined) throw new Error(`no skill ${skillId}`)
  return { step: f.step, enc: f.step.enc, data, rng: f.step.rng, caster, target, skill, level, nowMs: f.step.atMs, emit: (e) => f.step.events?.push(e) }
}

/** The registered handler's effect, as the pipeline runs it once the cost is paid. */
function use(f: Fight, skillId: number, level: number, target: Combatant | null = f.monster, caster: Combatant = f.hom): void {
  const handler = skillHandler(skillId)
  if (handler === undefined) throw new Error(`no handler ${skillId}`)
  handler.use(ctxOf(f, skillId, level, target, caster))
}

function hurtWith(f: Fight, amount: number): void {
  hurt(f.step, f.hom, f.monster, amount, { sourceId: f.hom.id, amount, kind: 'weapon', ranged: false, skillId: null, blocked: false })
}

describe('homunculus passives in its fighter (status.cpp:5107-5121)', () => {
  it('Brain Surgery 5: max SP + 5% (40 → 42); Adamantium Skin 5: DEF + 20 and max HP + 10% (320 → 352)', () => {
    expect(homunculusCombatant('c1', kind('Lif', { skills: { [H.HLIF_BRAIN]: 5 } }), data)).toMatchObject({ maxSp: 42 })
    const plain = homunculusCombatant('c1', kind('Amistr'), data) as Combatant
    const skin = homunculusCombatant('c1', kind('Amistr', { skills: { [H.HAMI_SKIN]: 5 } }), data) as Combatant
    expect(skin.def - plain.def).toBe(20)
    expect(skin.maxHp).toBe(352)
  })

  it('Instruction Change 3: STR + 3 and INT + 2 ({1,1,3,4,4}, {1,2,2,4,5})', () => {
    const plain = homunculusCombatant('c1', kind('Vanilmirth'), data) as Combatant
    const taught = homunculusCombatant('c1', kind('Vanilmirth', { skills: { [H.HVAN_INSTRUCT]: 3 } }), data) as Combatant
    expect(taught.stats.str - plain.stats.str).toBe(3)
    expect(taught.stats.int - plain.stats.int).toBe(2)
    expect(taught.atkMax - plain.atkMax).toBe(3)
  })
})

describe('Lif', () => {
  it('Healing Touch 5 heals the owner (36 / 8) × 44 = 176, + 2% a level of Brain Surgery 5 = 193 (skill.cpp:586-601)', () => {
    const f = fight(kind('Lif', { skills: { [H.HLIF_HEAL]: 5, [H.HLIF_BRAIN]: 5 } }))
    f.owner.hp = 1
    expect(healAmount(ctxOf(f, H.HLIF_HEAL, 5, null), f.owner, false)).toBe(193)
    use(f, H.HLIF_HEAL, 5, f.hom)
    expect(f.owner.hp).toBe(1 + 193)
    const plain = fight(kind('Lif'))
    expect(healAmount(ctxOf(plain, H.HLIF_HEAL, 5, null), plain.owner, false)).toBe(176)
  })

  it('in its turn it heals an owner below half HP, taking the Condensed Red Potion from the owner (skill.cpp:3626-3640)', () => {
    const f = fight(kind('Lif', { skills: { [H.HLIF_HEAL]: 1 } }), PORING, 7, { carried: { [CONDENSED_RED_POTION]: 2 } })
    f.owner.hp = Math.trunc(f.owner.maxHp / 3)
    const before = f.owner.hp
    expect(homunculusTurn(f.step, f.hom)).toEqual({ acted: true, skills: true })
    // (1 + 35) / 8 × (4 + 8) = 48
    expect(f.owner.hp).toBe(before + 48)
    expect(f.draft.state.characters.c1?.carried[CONDENSED_RED_POTION]).toBe(1)
    // The 2 s delay holds its skills, not its attacks (skill_delay_attack_enable: yes).
    expect(f.hom.skillReadyAtMs).toBe(2_000)
    expect(f.step.enc.next['c1:hom']).toBeLessThan(2_000)
    // Without a potion, or with the owner above half HP, it attacks.
    const none = fight(kind('Lif', { skills: { [H.HLIF_HEAL]: 1 } }))
    none.owner.hp = 1
    expect(homunculusTurn(none.step, none.hom).acted).toBe(false)
  })

  it('Mental Charge 1: full HP and SP, VIT + 30, INT + 20 with DEF, MDEF and MATK after them; base damage is max MATK', () => {
    const f = fight(kind('Lif', { evolved: true, skills: { [H.HLIF_CHANGE]: 1 } }))
    f.hom.hp = 20
    f.hom.sp = 0
    use(f, H.HLIF_CHANGE, 1, f.hom)
    // VIT 15 → 45, INT 35 → 55: DEF 3 + (9 − 3), MDEF 7 + (11 − 7), MATK max 55 + 11² = 176 (status.cpp:6033-6079)
    expect(f.hom).toMatchObject({ hp: f.hom.maxHp, sp: f.hom.maxSp, def: 9, mdef: 11, matkMax: 176, atkMin: 176, atkMax: 176, baseAtk: 0 })
    expect(f.hom.stats).toMatchObject({ vit: 45, int: 55 })
    // It cannot be started again while it lasts.
    expect(skillProblem(f.draft.state.characters.c1!, f.hom, { kind: 'skill', skillId: H.HLIF_CHANGE, level: 1 }, f.step.enc, data, 0)).not.toBeNull()
    // Running out by itself leaves HP and SP at 10 (status.cpp:13773-13778).
    endStatus(f.step, f.hom, 'Change', 'expired')
    expect(f.hom).toMatchObject({ hp: 10, sp: 10, def: 3, mdef: 7 })
  })
})

describe('Amistr', () => {
  it('Castling 5 (100%): a monster going for the owner turns to the homunculus', () => {
    const f = fight(kind('Amistr', { skills: { [H.HAMI_CASTLE]: 5 } }))
    f.monster.targetId = 'c1'
    use(f, H.HAMI_CASTLE, 5, f.hom)
    expect(f.monster.targetId).toBe('c1:hom')
  })

  it('Amistr Bulwark 3: DEF + 6 on the homunculus, VIT + 6 on the owner (2 × level, status.cpp:11679-11686)', () => {
    const f = fight(kind('Amistr', { skills: { [H.HAMI_DEFENCE]: 3 } }))
    const def = f.hom.def
    const vit = f.owner.stats.vit
    use(f, H.HAMI_DEFENCE, 3, f.hom)
    expect(f.hom.def - def).toBe(6)
    expect(f.owner.stats.vit - vit).toBe(6)
  })

  it('Blood Lust 3: + 50% weapon attack; a weapon hit heals 20% of it at 27% (status.cpp:11687-11695)', () => {
    let heals = 0
    for (let seed = 1; seed <= 300; seed++) {
      const f = fight(kind('Amistr', { evolved: true, skills: { [H.HAMI_BLOODLUST]: 3 } }), ZOMBIE, seed)
      use(f, H.HAMI_BLOODLUST, 3, f.hom)
      if (seed === 1) expect(f.hom.statuses.Bloodlust).toMatchObject({ level: 3 })
      f.hom.hp = 1
      // A weapon hit of 100 through the fight's damage rule.
      hurtWith(f, 100)
      if (f.hom.hp > 1) {
        heals++
        expect(f.hom.hp).toBe(21)
      }
    }
    expect(heals).toBeGreaterThan(50)
    expect(heals).toBeLessThan(115)
  })
})

describe('Filir', () => {
  it('Moonlight: 220% at level 1 and 660% at level 5 (100 + 10 + 110 × level), one hit and three hits as the data says', () => {
    const at = (level: number) => {
      const f = fight(kind('Filir', { skills: { [H.HFLI_MOON]: level } }), ZOMBIE, 3)
      Object.assign(f.monster, { def: 0, def2: 0, hp: 1_000_000, maxHp: 1_000_000, flee: 1 })
      f.hom.hit = 9_999
      use(f, H.HFLI_MOON, level)
      const event = f.step.events?.find((e) => e.kind === 'skillDamage')
      return event !== undefined && event.kind === 'skillDamage' ? event : undefined
    }
    const one = at(1)
    const five = at(5)
    expect(one?.hits).toBe(1)
    expect(five?.hits).toBe(3)
    // The same base roll (same seed); Zombie is Undead 1, Neutral 100%.
    expect(Math.abs((five?.damage ?? 0) * 220 - (one?.damage ?? 0) * 660)).toBeLessThan(660 * 3)
  })

  it('Flitting 5: attack motion − 150 ms and + 30% attack; Accelerated Flight 5: flee + 60 (status.cpp:11696-11699, 7647-7648)', () => {
    const f = fight(kind('Filir', { skills: { [H.HFLI_FLEET]: 5, [H.HFLI_SPEED]: 5 } }))
    const motion = f.hom.attackMotionMs
    const flee = f.hom.flee
    use(f, H.HFLI_FLEET, 5, f.hom)
    expect(f.hom.attackMotionMs).toBe(motion - 150)
    expect(f.hom.attackDelayMs).toBe(motion - 150)
    use(f, H.HFLI_SPEED, 5, f.hom)
    expect(f.hom.flee - flee).toBe(60)
  })

  it('S.B.R.44: base damage is its intimacy (battle.cpp:4130-4132); a hit drops intimacy to 1.00; refused below 4.00', () => {
    const f = fight(kind('Filir', { evolved: true, intimacy: 50_000, skills: { [H.HFLI_SBR44]: 1 } }), ZOMBIE)
    Object.assign(f.monster, { def: 0, def2: 0, hp: 1_000_000, maxHp: 1_000_000, flee: 1 })
    f.hom.hit = 9_999
    use(f, H.HFLI_SBR44, 1)
    const event = f.step.events?.find((e) => e.kind === 'skillDamage')
    expect(event).toMatchObject({ kind: 'skillDamage', damage: 50_000 })
    expect(f.draft.state.characters.c1?.homunculus?.intimacy).toBe(100)
    const caster = { ...f.draft.state.characters.c1!, skills: { [H.HFLI_SBR44]: 1 } }
    expect(skillProblem(caster, f.hom, { kind: 'skill', skillId: H.HFLI_SBR44, level: 1 }, f.step.enc, data, 0)).toBe('wrongTarget')
  })
})

describe('Filir exact numbers (L-12)', () => {
  /** A Filir against a Zombie with DEF 0, an exact base attack of 100 + 33 = 133, and a hit that cannot miss. */
  function filir(skillId: number, level: number): Fight {
    const f = fight(kind('Filir', { evolved: true, intimacy: 50_000, skills: { [skillId]: level } }), ZOMBIE, 3)
    Object.assign(f.monster, { def: 0, def2: 0, hp: 10_000_000, maxHp: 10_000_000, flee: 1 })
    Object.assign(f.hom, { atkMin: 100, atkMax: 100, hit: 9_999 })
    return f
  }
  const damageOf = (f: Fight) => f.step.events?.find((e) => e.kind === 'skillDamage')

  it('Moonlight: base 100 + 33 (str 29 + (29 / 10)^2 = 33, status.cpp:2475-2477) x (110 + 110 x level)%, shared among its hits (battle.cpp:4254)', () => {
    // homunculus_moonlight.cpp:11 `base_skillratio += 10 + 110 * skill_lv` on a 100% base. skill_db.yml HFLI_MOON
    // HitCount -1, -2, -2, -2, -3: a negative count shares the total between the hits (battle.cpp:4247-4256).
    const cases = [
      { level: 1, hits: 1, reported: 292 }, // 133 x 220% = 292.6 -> 292
      { level: 2, hits: 2, reported: 438 }, // 133 x 330% = 438.9 -> 438, 219 a hit
      { level: 3, hits: 2, reported: 584 }, // 133 x 440% = 585.2 -> 585, 292 a hit
      { level: 5, hits: 3, reported: 876 } // 133 x 660% = 877.8 -> 877, 292 a hit
    ]
    for (const c of cases) {
      const f = filir(H.HFLI_MOON, c.level)
      expect(f.hom.baseAtk).toBe(33)
      use(f, H.HFLI_MOON, c.level)
      expect(damageOf(f)).toMatchObject({ hits: c.hits, damage: c.reported })
    }
  })

  it('S.B.R.44 above level 1: intimacy x (100 + 100 x (level - 1))%, 50 000 x 3 = 150 000 at level 3 (homunculus_sbr44.cpp:25-27)', () => {
    for (const level of [2, 3, 5]) {
      const f = filir(H.HFLI_SBR44, level)
      use(f, H.HFLI_SBR44, level)
      expect(damageOf(f)).toMatchObject({ hits: 1, damage: 50_000 * level })
      expect(f.draft.state.characters.c1?.homunculus?.intimacy).toBe(100)
    }
  })

  it('S.B.R.44 against DEF: ratio first, then hard DEF as a percentage and DEF2 as a flat part (battle.cpp:4130-4132, 5625)', () => {
    // DEF 50: x (100 - 50) / 100; DEF2 20 (spread (20 / 20)^2 - 1 = 0, so no roll): - 20.
    const three = filir(H.HFLI_SBR44, 3)
    Object.assign(three.monster, { def: 50, def2: 20 })
    use(three, H.HFLI_SBR44, 3)
    expect(damageOf(three)).toMatchObject({ damage: 74_980 }) // 50 000 x 300% = 150 000 x 50% - 20
    const one = filir(H.HFLI_SBR44, 1)
    Object.assign(one.monster, { def: 50, def2: 20 })
    use(one, H.HFLI_SBR44, 1)
    expect(damageOf(one)).toMatchObject({ damage: 24_980 }) // 50 000 x 50% - 20
  })
})

describe('Vanilmirth', () => {
  it('Caprice 3: one of the four bolts at random, dealt as that bolt at level 3 (3 hits)', () => {
    const names = new Set<number>()
    for (let seed = 1; seed <= 20; seed++) {
      const f = fight(kind('Vanilmirth', { skills: { [H.HVAN_CAPRICE]: 3 } }), ZOMBIE, seed)
      use(f, H.HVAN_CAPRICE, 3)
      const event = f.step.events?.find((e) => e.kind === 'skillDamage')
      if (event?.kind !== 'skillDamage') throw new Error('no damage')
      expect(event.hits).toBe(3)
      names.add(event.skillId)
    }
    const bolts = ['MG_COLDBOLT', 'MG_FIREBOLT', 'MG_LIGHTNINGBOLT', 'WZ_EARTHSPIKE'].map((n) => data.skillByName(n)?.id)
    expect([...names].sort()).toEqual([...bolts].sort())
  })

  it('Chaotic Blessings 1: 1-20 heals itself, 21-50 the owner, else a monster going for the owner (Heal of level 1)', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const f = fight(kind('Vanilmirth', { skills: { [H.HVAN_CHAOTIC]: 1 } }), ZOMBIE, seed)
      f.monster.targetId = 'c1'
      for (const fighter of [f.hom, f.owner, f.monster]) fighter.hp = 1
      const roll = createRng(seed).int(1, 100)
      use(f, H.HVAN_CHAOTIC, 1, f.hom)
      const healed = [f.hom, f.owner, f.monster].filter((fighter) => fighter.hp > 1)
      expect(healed).toHaveLength(1)
      const expected = roll <= 20 ? f.hom : roll <= 50 ? f.owner : f.monster
      expect(healed[0]).toBe(expected)
      // (level + INT) / 8 × 12, Vanilmirth level 1 INT 11: 1 × 12
      expect(expected.hp).toBe(1 + 12)
      seen.add(expected.id)
    }
    expect([...seen].sort()).toEqual(['c1', 'c1:hom', 'm1'])
  })

  it.each([2, 3, 4, 5])('Chaotic Blessings %i: the table of chances picks the target, then a Heal of level 1 to the skill level', (level) => {
    // homunculus_benedictionofchaos.cpp:18-32: itself 20/50/25/50/34, the owner up to 50/60/75/54/67 (+30/+10/+50/+4/+33).
    const self = [20, 50, 25, 50, 34][level - 1] as number
    const owner = [50, 60, 75, 54, 67][level - 1] as number
    const seen = new Set<string>()
    for (let seed = 1; seed <= 300; seed++) {
      const f = fight(kind('Vanilmirth', { skills: { [H.HVAN_CHAOTIC]: level } }), ZOMBIE, seed)
      f.monster.targetId = 'c1'
      for (const fighter of [f.hom, f.owner, f.monster]) fighter.hp = 1
      // The reference's draws: the roll, one monster out of those going for the owner (battle.cpp:126, one draw even
      // for a single monster), then the level of the Heal (cpp:52, rnd_value(1, skill_lv)).
      const rng = createRng(seed)
      const roll = rng.int(1, 100)
      const expected = roll <= self ? f.hom : roll <= owner ? f.owner : f.monster
      if (expected === f.monster) rng.int(0, 0)
      const healLevel = rng.int(1, level)
      // skill.cpp:586-596 (non-renewal): (caster level + INT) / 8 x (4 + 8 x heal level).
      const heal = Math.trunc((f.hom.level + f.hom.stats.int) / 8) * (4 + 8 * healLevel)
      use(f, H.HVAN_CHAOTIC, level, f.hom)
      const healed = [f.hom, f.owner, f.monster].filter((fighter) => fighter.hp > 1)
      expect(healed).toEqual([expected])
      expect(expected.hp).toBe(1 + heal)
      seen.add(expected.id)
    }
    expect([...seen].sort()).toEqual(['c1', 'c1:hom', 'm1'])
  }, 60_000)

  it('Self-Destruction 1: every monster takes max HP × 100% as misc damage, intimacy 1.00, the homunculus dies', () => {
    const f = fight(kind('Vanilmirth', { evolved: true, intimacy: 50_000, skills: { [H.HVAN_EXPLOSION]: 1 } }), ZOMBIE)
    const hp = f.monster.hp
    use(f, H.HVAN_EXPLOSION, 1, f.hom)
    expect(hp - f.monster.hp).toBe(f.hom.maxHp)
    expect(f.hom.hp).toBe(0)
    expect(f.draft.state.characters.c1?.homunculus?.intimacy).toBe(100)
    // Below 450.00 it is refused (skill.cpp:1016-1020, homunc.conf hvan_explosion_intimate).
    const low = fight(kind('Vanilmirth', { evolved: true, intimacy: 44_999, skills: { [H.HVAN_EXPLOSION]: 1 } }), ZOMBIE)
    const caster = { ...low.draft.state.characters.c1!, skills: { [H.HVAN_EXPLOSION]: 1 } }
    expect(skillProblem(caster, low.hom, { kind: 'skill', skillId: H.HVAN_EXPLOSION, level: 1 }, low.step.enc, data, 0)).toBe('wrongTarget')
  })

  it('Urgent Escape is on the skip list (walking speed only)', () => {
    expect(skippedSkills.HLIF_AVOID?.group).toBe('travel')
  })
})

describe('Resurrect Homunculus (homunculusresurrection.cpp:13-23)', () => {
  it('stands a dead homunculus up with 20 × level % of its max HP and brings it into the fight; refused while it lives', () => {
    const dead = kind('Lif', { alive: false, hp: 0, sp: 7 })
    const f = fight(dead, PORING, 7, { skills: { 247: 3 } })
    expect(f.hom).toBeUndefined()
    f.owner.sp = 100
    const character = f.draft.state.characters.c1!
    expect(skillProblem(character, f.owner, { kind: 'skill', skillId: 247, level: 3 }, f.step.enc, data, 0)).toBeNull()
    use(f, 247, 3, f.owner, f.owner)
    expect(f.draft.state.characters.c1?.homunculus).toMatchObject({ alive: true, hp: 90, sp: 7 })
    expect(f.step.companionsChanged).toBe(true)
    f.step.world?.companions?.(f.step)
    expect(f.step.enc.players.map((p) => p.id)).toEqual(['c1', 'c1:hom'])
    expect(skillProblem(f.draft.state.characters.c1!, f.owner, { kind: 'skill', skillId: 247, level: 3 }, f.step.enc, data, 0)).toBe('wrongTarget')
  })
})

describe('a homunculus casting in whole fights', () => {
  /** Two Knights on prt_fild08: c1 with a Filir (Moonlight 3, Flitting 1), c2 with a Lif (Healing Touch 3) and potions. */
  function party(): GameState {
    let state = debugGame(5)
    state = addCharacter(state, data, { ...KNIGHT, name: 'K1' }).state
    state = addCharacter(state, data, { ...KNIGHT, name: 'K2' }).state
    state = play(state, data, { kind: 'assignToParty', characterId: 'c2', partyId: 'p1' })
    state = withCharacter(state, 'c1', { homunculus: kind('Filir', { level: 10, skills: { [H.HFLI_MOON]: 3, [H.HFLI_FLEET]: 1 } }) })
    const c2 = state.characters.c2!
    state = withCharacter(state, 'c2', { homunculus: kind('Lif', { level: 10, skills: { [H.HLIF_HEAL]: 3 } }), carried: { ...c2.carried, [CONDENSED_RED_POTION]: 30 } })
    return farmAt(state, data, 'pay_dun00')
  }

  it('uses its skills; the same state and seed give the same result', () => {
    const start = party()
    const run = advance(start, data, 20 * 60_000)
    const used = run.events.filter((e) => e.kind === 'skillUsed' && e.sourceId === 'c1:hom')
    expect(used.length).toBeGreaterThan(0)
    expect(advance(start, data, 20 * 60_000)).toEqual(run)
  })

  it('1 hour in one call equals 60 calls of a minute and 500 calls of 7.2 s', () => {
    const start = party()
    const once = advance(start, data, 3_600_000, undefined, { collectEvents: false }).state
    let minutes = start
    for (let n = 0; n < 60; n++) minutes = advance(minutes, data, 60_000, undefined, { collectEvents: false }).state
    expect(minutes).toEqual(once)
    let odd = start
    for (let n = 0; n < 500; n++) odd = advance(odd, data, 7_200, undefined, { collectEvents: false }).state
    expect(odd).toEqual(once)
  })

  it('in the background: 1 hour in one call equals 60 calls of a minute', () => {
    const start = advance(party(), data, 60_000).state
    const once = advance(start, data, 3_600_000, [], { collectEvents: false }).state
    let minutes = start
    for (let n = 0; n < 60; n++) minutes = advance(minutes, data, 60_000, [], { collectEvents: false }).state
    expect(minutes).toEqual(once)
  })
})
