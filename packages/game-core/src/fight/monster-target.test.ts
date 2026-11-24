import type { Mob } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { fleeUnderAttack } from '../combat/hit.ts'
import { loadTestData } from '../data/test-data.ts'
import { createRng } from '../rng.ts'
import { SKILL } from '../skills/ids.ts'
import { beginSkill } from '../skills/pipeline.ts'
import type { Character, Combatant, Encounter } from '../state/types.ts'
import { tuning } from '../tuning.ts'
import { approachMs } from './approach.ts'
import { reportDeath } from './damage.ts'
import { startEncounter } from './encounter.ts'
import type { GameEvent } from './events.ts'
import { focusTarget } from './focus.ts'
import { isFrontLine } from './line.ts'
import { addMonster, forceTarget, hitKindOf, initialTarget, monsterState, onCastStart, onMonsterHit, rollRandomTarget } from './monster-target.ts'
import type { TargetContext } from './monster-target.ts'
import { stepEncounter, takeNextAction } from './step.ts'
import { countAttackers } from './targeting.ts'
import { itemId, monsterOf, playerOf } from './test-kit.ts'
import type { FightStep } from './world.ts'

const data = loadTestData()
const PORING = 1002
const ZOMBIE = 1015
const THIEF_BUG = 1051
const ROCKER = 1052
const VOCAL = 1088
const FIRE_IMP = 1837

const level = { baseLevel: 50, jobLevel: 30, stats: { str: 50, agi: 30, vit: 30, int: 1, dex: 40, luk: 1 } }
const knight = (id = 'c1'): Combatant => ({ ...playerOf(data, 'Knight', { rightHand: { item: itemId(data, 'Claymore') } }, level), id })
const archer = (id = 'c2'): Combatant => ({
  ...playerOf(data, 'Archer', { rightHand: { item: itemId(data, 'Bow') }, ammo: { item: itemId(data, 'Arrow') } }, level),
  id
})
const thief = (id = 'c2'): Combatant => ({ ...playerOf(data, 'Thief', { rightHand: { item: itemId(data, 'Knife') } }, level), id })
const mage = (id = 'c3'): Combatant => ({ ...playerOf(data, 'Mage', { rightHand: { item: itemId(data, 'Rod') } }, level), id })
const stepOf = (enc: Encounter, atMs: number): FightStep => ({ enc, rng: createRng(1), data, atMs, partyId: null, events: [], world: null })
const mob = (id: number): Mob => data.mob(id) as Mob

function ctxOf(enc: Encounter, atMs = enc.startedAtMs, seed = 1): TargetContext {
  return { enc, data, rng: createRng(seed), atMs }
}
const monster = (enc: Encounter, id = 'm1'): Combatant => enc.monsters.find((m) => m.id === id) as Combatant
const player = (enc: Encounter, id: string): Combatant => enc.players.find((p) => p.id === id) as Combatant

describe('the line and the focus', () => {
  it('a reach of 3 cells or less is the front line', () => {
    expect(isFrontLine(knight())).toBe(true)
    expect(archer().attackRangeCells).toBe(5)
    expect(isFrontLine(archer())).toBe(false)
    expect(isFrontLine({ ...knight(), engageRangeCells: 9 })).toBe(false)
  })

  it('the party attacks the monster that started the fight until it dies, then the one with the lowest HP', () => {
    const enc = startEncounter([knight()], [monsterOf(data, ROCKER, 'm1'), monsterOf(data, ROCKER, 'm2'), monsterOf(data, ROCKER, 'm3')], 0, data)
    monster(enc, 'm1').hp = 150
    monster(enc, 'm3').hp = 20
    expect(focusTarget(enc)).toBe('m1')
    monster(enc, 'm1').hp = 0
    expect(focusTarget(enc)).toBe('m3')
    monster(enc, 'm3').hp = 0
    expect(focusTarget(enc)).toBe('m2')
    monster(enc, 'm2').hp = 0
    expect(focusTarget(enc)).toBeNull()
  })
})

describe('initialTarget and the walk to the member', () => {
  it('a Poring (passive) attacked first by the archer goes for the archer and needs 1,600 ms at range 5', () => {
    expect(mob(PORING).behavior.aggressive).toBe(false)
    const enc = startEncounter([knight(), archer()], [monsterOf(data, PORING)], 0, data)
    expect(monster(enc).targetId).toBe('c2')
    expect(approachMs(mob(PORING), 5)).toBe(1_600)
    expect(enc.next.m1).toBe(1_600 + mob(PORING).attackMotion)
    expect(monsterState(ctxOf(enc), monster(enc))).toBe('chase')
    expect(monsterState(ctxOf(enc, 1_600), monster(enc))).toBe('attack')
  })

  it('a monster going for the knight walks nothing while another goes for the archer, and the knight reaches the first at once', () => {
    const enc = startEncounter([knight(), archer()], [monsterOf(data, PORING, 'm1'), monsterOf(data, PORING, 'm2')], 0, data)
    const ctx = ctxOf(enc)
    forceTarget(ctx, monster(enc, 'm2'), 'c1')
    expect(monster(enc, 'm2').approach).toEqual({ fromMs: 0, cells: 1 })
    expect(monsterState(ctx, monster(enc, 'm2'))).toBe('attack')
    expect(monsterState(ctx, monster(enc, 'm1'))).toBe('chase')
  })

  it('a Zombie that joined goes for a front-line member, never the archer', () => {
    expect(mob(ZOMBIE).behavior.aggressive).toBe(true)
    for (let seed = 1; seed <= 20; seed++) {
      const enc = startEncounter([archer('c1'), knight('c2'), { ...knight('c3'), id: 'c3' }], [monsterOf(data, PORING)], 0, data)
      const joined = addMonster(ctxOf(enc, 500, seed), monsterOf(data, ZOMBIE, 'm1'), 500)
      expect(joined.id).toBe('m2')
      expect(['c2', 'c3']).toContain(joined.targetId)
      expect(enc.damageBy.m2).toEqual({})
    }
    // With nobody in the front line it goes for anyone living.
    const backOnly = startEncounter([archer('c1')], [monsterOf(data, PORING)], 0, data)
    expect(initialTarget(monsterOf(data, ZOMBIE), backOnly, createRng(1), 'joined')).toBe('c1')
  })

  it('a joiner walks from its arrival to its target and cannot act before', () => {
    const enc = startEncounter([knight(), archer()], [monsterOf(data, PORING)], 0, data)
    const joined = addMonster(ctxOf(enc, 2_000), monsterOf(data, ZOMBIE, 'm9'), 3_000)
    expect(joined.targetId).toBe('c1')
    expect(enc.next.m9).toBe(3_000 + approachMs(mob(ZOMBIE), 1) + mob(ZOMBIE).attackMotion)
  })
})

describe('onMonsterHit (mob_can_changetarget)', () => {
  /** The knight and the thief stand next to a monster that is attacking the knight. */
  function attackingKnight(mobId: number): { enc: Encounter; ctx: TargetContext } {
    const enc = startEncounter([knight('c1'), thief('c2')], [monsterOf(data, mobId)], 0, data)
    monster(enc).targetId = 'c1'
    const ctx = ctxOf(enc, 1_000)
    expect(monsterState(ctx, monster(enc))).toBe('attack')
    return { enc, ctx }
  }

  it('a Thief Bug (changeTargetMelee) attacking the knight turns to the thief who hits it with a normal attack', () => {
    expect(mob(THIEF_BUG).behavior.changeTargetMelee).toBe(true)
    const { enc, ctx } = attackingKnight(THIEF_BUG)
    expect(hitKindOf(player(enc, 'c2'), monster(enc), data)).toBe('normalMelee')
    onMonsterHit(ctx, monster(enc), 'c2', 'normalMelee')
    expect(monster(enc).targetId).toBe('c2')
  })

  it('one without the flag (Rocker) does not turn', () => {
    expect(mob(ROCKER).behavior.changeTargetMelee).toBe(false)
    const { enc, ctx } = attackingKnight(ROCKER)
    onMonsterHit(ctx, monster(enc), 'c2', 'normalMelee')
    expect(monster(enc).targetId).toBe('c1')
  })

  it('a Bash (a skill, not a normal attack) does not turn the Thief Bug', () => {
    const { enc, ctx } = attackingKnight(THIEF_BUG)
    onMonsterHit(ctx, monster(enc), 'c2', 'other')
    expect(monster(enc).targetId).toBe('c1')
  })

  it('an arrow from beyond its reach is not a normal attacked event', () => {
    const enc = startEncounter([knight('c1'), archer('c2')], [monsterOf(data, THIEF_BUG)], 0, data)
    expect(hitKindOf(player(enc, 'c2'), monster(enc), data)).toBe('other')
  })

  it('Provoke turns anything, and the provoked monster keeps to the provoker until it dies', () => {
    const { enc, ctx } = attackingKnight(ROCKER)
    forceTarget(ctx, monster(enc), 'c2')
    expect(monster(enc)).toMatchObject({ targetId: 'c2', provokedBy: 'c2' })
    const bug = attackingKnight(THIEF_BUG)
    forceTarget(bug.ctx, monster(bug.enc), 'c2')
    onMonsterHit(bug.ctx, monster(bug.enc), 'c1', 'normalMelee')
    expect(monster(bug.enc).targetId).toBe('c2')
  })

  it('while walking only changeTargetChase turns it: a Zombie turns to whoever hits it, a Rocker does not', () => {
    const enc = startEncounter([knight('c1'), archer('c2')], [monsterOf(data, ZOMBIE, 'm1'), monsterOf(data, ROCKER, 'm2')], 0, data)
    const ctx = ctxOf(enc, 100)
    expect(monster(enc, 'm1').targetId).toBe('c2')
    expect(monsterState(ctx, monster(enc, 'm1'))).toBe('chase')
    onMonsterHit(ctx, monster(enc, 'm1'), 'c1', 'other')
    onMonsterHit(ctx, monster(enc, 'm2'), 'c1', 'other')
    expect(monster(enc, 'm1').targetId).toBe('c1')
    expect(monster(enc, 'm2').targetId).toBe('c2')
  })

  it('a turn starts the walk again from the new target\'s reach', () => {
    const enc = startEncounter([knight('c1'), archer('c2')], [monsterOf(data, PORING)], 0, data)
    forceTarget(ctxOf(enc), monster(enc), 'c1')
    const at = 10_000
    enc.next.m1 = at + 100
    delete monster(enc).provokedBy
    monster(enc).targetId = 'c1'
    forceTarget(ctxOf(enc, at), monster(enc), 'c2')
    expect(monster(enc).approach).toEqual({ fromMs: at, cells: 5 })
    expect(enc.next.m1).toBe(at + 1_600 + mob(PORING).attackMotion)
  })

  it('a cast sensor turns an idle or chasing monster to the caster only with its flag', () => {
    const enc = startEncounter([knight('c1'), archer('c2')], [monsterOf(data, ZOMBIE)], 0, data)
    onCastStart(ctxOf(enc, 100), monster(enc), 'c1')
    expect(mob(ZOMBIE).behavior.castSensorChase).toBe(false)
    expect(monster(enc).targetId).toBe('c2')
  })

  it('a Vocal (castSensorIdle and castSensorChase) turns to a member who starts a timed cast on it, not to an instant one (unit.cpp:2490)', () => {
    expect(mob(VOCAL).behavior).toMatchObject({ castSensorIdle: true, castSensorChase: true })
    const firebolt = { kind: 'skill' as const, skillId: SKILL.MG_FIREBOLT, level: 3 }
    const bash = { kind: 'skill' as const, skillId: SKILL.SM_BASH, level: 5 }
    // beginSkill checks the skill is known (stage 5 `skillProblem`): a character who knows both, nothing else.
    const nobody = { skills: { [SKILL.MG_FIREBOLT]: 10, [SKILL.SM_BASH]: 10 }, statuses: {} } as unknown as Character
    // Chasing the archer: the mage's Fire Bolt (a cast that takes time) turns it.
    const chase = startEncounter([knight('c1'), archer('c2'), mage('c3')], [monsterOf(data, VOCAL)], 0, data)
    expect(monster(chase).targetId).toBe('c2')
    expect(monsterState(ctxOf(chase, 100), monster(chase))).toBe('chase')
    beginSkill(stepOf(chase, 100), player(chase, 'c3'), nobody, firebolt)
    expect(player(chase, 'c3').casting?.skillId).toBe(SKILL.MG_FIREBOLT)
    expect(monster(chase).targetId).toBe('c3')
    // Bash has no cast time: no cast sensor event.
    const instant = startEncounter([knight('c1'), archer('c2')], [monsterOf(data, VOCAL)], 0, data)
    expect(data.skill(SKILL.SM_BASH)?.castTime[4]).toBe(0)
    beginSkill(stepOf(instant, 100), player(instant, 'c1'), nobody, bash)
    expect(monster(instant).targetId).toBe('c2')
    // Idle (it lost its target): the timed cast turns it too.
    const idle = startEncounter([knight('c1'), mage('c3')], [monsterOf(data, VOCAL)], 0, data)
    monster(idle).targetId = null
    beginSkill(stepOf(idle, 100), player(idle, 'c3'), nobody, firebolt)
    expect(monster(idle).targetId).toBe('c3')
  })

  it('with tuning.provokeForcesTarget false, Provoke turns a monster only where the change-target rule allows', () => {
    const tunable = tuning as { provokeForcesTarget: boolean }
    tunable.provokeForcesTarget = false
    try {
      // A Rocker attacking the knight has no flag that lets anything but a normal attack turn it.
      const { enc, ctx } = attackingKnight(ROCKER)
      forceTarget(ctx, monster(enc), 'c2')
      expect(monster(enc).targetId).toBe('c1')
      expect(monster(enc).provokedBy).toBeUndefined()
      // A walking Zombie (changeTargetChase) turns to the provoker, but is not held by it.
      const walking = startEncounter([knight('c1'), archer('c2')], [monsterOf(data, ZOMBIE)], 0, data)
      forceTarget(ctxOf(walking, 100), monster(walking), 'c1')
      expect(monster(walking).targetId).toBe('c1')
      expect(monster(walking).provokedBy).toBeUndefined()
    } finally {
      tunable.provokeForcesTarget = true
    }
  })
})

describe('Review fix 1: only a blow that connects turns a monster (battle.cpp:345-362: dmg_lv > ATK_BLOCK)', () => {
  /**
   * The attacker swings once at the monster, which goes for `targetId`; its Hit is lowered so that about half of
   * the seeds miss. The monster has HP enough to live through the blow.
   */
  function swing(players: Combatant[], mobId: number, targetId: string, attackerId: string, atMs: number, seed: number) {
    const enc = startEncounter(players, [monsterOf(data, mobId)], 0, data)
    monster(enc).targetId = targetId
    monster(enc).hp = 1_000_000
    player(enc, attackerId).hit = monster(enc).flee - 30
    enc.next = { [attackerId]: atMs }
    const events: GameEvent[] = []
    takeNextAction(enc, createRng(seed), data, events)
    const blow = events.find((e) => e.kind === 'attack' && e.sourceId === attackerId)
    if (blow?.kind !== 'attack') throw new Error('no blow')
    return { target: monster(enc).targetId, outcome: blow.outcome }
  }

  it('a Thief Bug attacking the knight keeps the knight when the thief misses, and turns to the thief when it lands', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const { target, outcome } = swing([knight('c1'), thief('c2')], THIEF_BUG, 'c1', 'c2', 1_000, seed)
      seen.add(outcome)
      expect(target).toBe(outcome === 'miss' ? 'c1' : 'c2')
    }
    expect(seen.has('miss') && seen.has('hit')).toBe(true)
  })

  it('a walking Zombie does not turn to a knight whose blow missed', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const { target, outcome } = swing([knight('c1'), archer('c2')], ZOMBIE, 'c2', 'c1', 100, seed)
      seen.add(outcome)
      expect(target).toBe(outcome === 'miss' ? 'c2' : 'c1')
    }
    expect(seen.has('miss') && seen.has('hit')).toBe(true)
  })
})

describe('Review fix 3: a random target only among the members within its reach (mob.cpp:1275-1281)', () => {
  it('a melee Fire Imp attacking the knight never picks the archer out of its reach', () => {
    expect(mob(FIRE_IMP)).toMatchObject({ attackRange: 1, behavior: { randomTarget: true } })
    for (let seed = 1; seed <= 30; seed++) {
      const enc = startEncounter([knight('c1'), archer('c2')], [monsterOf(data, FIRE_IMP)], 0, data)
      forceTarget(ctxOf(enc), monster(enc), 'c1')
      delete monster(enc).provokedBy
      rollRandomTarget(ctxOf(enc, 0, seed), monster(enc))
      expect(monster(enc).targetId).toBe('c1')
    }
  })

  it('between two knights next to it, it picks either', () => {
    const picked = new Set<string>()
    for (let seed = 1; seed <= 30; seed++) {
      const enc = startEncounter([knight('c1'), knight('c2'), archer('c3')], [monsterOf(data, FIRE_IMP)], 0, data)
      forceTarget(ctxOf(enc), monster(enc), 'c1')
      delete monster(enc).provokedBy
      rollRandomTarget(ctxOf(enc, 0, seed), monster(enc))
      picked.add(monster(enc).targetId ?? '')
    }
    expect([...picked].sort()).toEqual(['c1', 'c2'])
  })

  it('with no target at all it rolls nothing', () => {
    const enc = startEncounter([knight('c1'), knight('c2')], [monsterOf(data, FIRE_IMP)], 0, data)
    monster(enc).targetId = null
    const ctx = ctxOf(enc)
    const before = ctx.rng.state()
    rollRandomTarget(ctx, monster(enc))
    expect(ctx.rng.state()).toBe(before)
    expect(monster(enc).targetId).toBeNull()
  })
})

describe('the death of a member, and the Flee and defence penalties', () => {
  it('the monsters lose their target: an aggressive one takes a front-liner at once, a passive one waits until hit', () => {
    const enc = startEncounter([knight('c1'), archer('c2')], [monsterOf(data, ZOMBIE, 'm1'), monsterOf(data, ROCKER, 'm2')], 0, data)
    player(enc, 'c2').hp = 0
    reportDeath(stepOf(enc, 500), player(enc, 'c2'))
    expect(monster(enc, 'm1').targetId).toBe('c1')
    expect(monster(enc, 'm2').targetId).toBeNull()
    expect(monsterState(ctxOf(enc, 500), monster(enc, 'm2'))).toBe('idle')
    onMonsterHit(ctxOf(enc, 600), monster(enc, 'm2'), 'c1', 'other')
    expect(monster(enc, 'm2').targetId).toBe('c1')
    // Nobody goes for the dead archer again.
    expect(player(enc, 'c2').attackersCount).toBe(0)
  })

  it('the penalties are fed with the number of monsters attacking that member: those still walking do not count (unit.cpp:2944)', () => {
    const rockers = [1, 2, 3].map((n) => monsterOf(data, ROCKER, `m${n}`))
    const enc = startEncounter([knight('c1'), archer('c2')], rockers, 0, data)
    // All three go for the archer, 5 cells away; none has arrived yet.
    expect(enc.monsters.map((m) => m.targetId)).toEqual(['c2', 'c2', 'c2'])
    expect(player(enc, 'c2').attackersCount).toBe(0)
    const walk = approachMs(mob(ROCKER), 5)
    expect(walk).toBeGreaterThan(0)
    // m2 and m3 set out later: at the end of m1's walk only m1 attacks the archer, and Flee is not lowered.
    monster(enc, 'm2').approach = { fromMs: 1_000, cells: 5 }
    monster(enc, 'm3').approach = { fromMs: 1_000, cells: 5 }
    countAttackers(enc, data, walk)
    expect(player(enc, 'c2').attackersCount).toBe(1)
    expect(fleeUnderAttack(player(enc, 'c2'))).toBe(player(enc, 'c2').flee)
    // All three have arrived: Flee is lowered from the third attacker on (formula notes).
    countAttackers(enc, data, 1_000 + walk)
    expect(player(enc, 'c2').attackersCount).toBe(3)
    expect(fleeUnderAttack(player(enc, 'c2'))).toBeLessThan(player(enc, 'c2').flee)
    // Provoke takes m1 to the knight, next to it: the counts follow.
    forceTarget(ctxOf(enc, 1_000 + walk), monster(enc, 'm1'), 'c1')
    expect(player(enc, 'c2').attackersCount).toBe(2)
    expect(player(enc, 'c1').attackersCount).toBe(1)
  })

  it('the fight recounts when a walk ends: by the Rockers\' first blows the archer counts all three', () => {
    const rockers = [1, 2, 3].map((n) => ({ ...monsterOf(data, ROCKER, `m${n}`), hp: 1_000_000 }))
    const enc = startEncounter([knight('c1'), archer('c2')], rockers, 0, data)
    const firstBlow = approachMs(mob(ROCKER), 5) + mob(ROCKER).attackMotion
    const { encounter, events } = stepEncounter(enc, firstBlow, createRng(1), data)
    expect(events.some((e) => e.kind === 'attack' && e.sourceId === 'm1' && e.targetId === 'c2')).toBe(true)
    expect(player(encounter, 'c2').attackersCount).toBe(3)
  })

  it('a whole fight of a two-member party: the monster swaps to whoever hit it last, and the fight is won', () => {
    // With its own HP it dies in 3 blows, before it could swap; here it lives a while.
    const enc = startEncounter([knight('c1'), thief('c2')], [{ ...monsterOf(data, THIEF_BUG), hp: 3_000 }], 0, data)
    // Both fight from one cell; the thief's first blow lands first, so the Thief Bug goes for it first.
    expect(monster(enc).targetId).toBe('c2')
    const { events, result } = stepEncounter(enc, 60_000, createRng(3), data)
    expect(result).toBe('playersWon')
    // Each of its blows goes at the member whose normal attack last connected with it (changeTargetMelee).
    let current = 'c2'
    const targets = new Set<string>()
    for (const e of events) {
      if (e.kind !== 'attack') continue
      if (e.sourceId === 'm1') {
        expect(e.targetId).toBe(current)
        targets.add(e.targetId)
      } else if (e.outcome !== 'miss' && !e.killed) {
        current = e.sourceId
      }
    }
    // It did swap: it attacked both.
    expect([...targets].sort()).toEqual(['c1', 'c2'])
  })
})
