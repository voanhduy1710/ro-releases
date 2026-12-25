import { describe, expect, it } from 'vitest'
import type { MobSkill } from '@ro-idle/game-data'
import { skillTest } from './testkit.ts'
import { attackPercentOf } from '../statuses/registry.ts'
import { hasSkillHandler } from './registry.ts'
import {
  MOB_SKILL_INTERVAL, conditionHolds, monsterSkillContext, monsterSkillHandler, monsterTurn, removeMonster, tryMonsterLines, useMonsterSkill
} from './monster-ai.ts'
import { hurt, reportDeath } from '../fight/damage.ts'
import { stepEncounter } from '../fight/step.ts'
import { createRng } from '../rng.ts'
import { monsterCombatant } from '../combat/monster.ts'
import type { Combatant } from '../state/types.ts'
import './all.ts'

/** A monster casting at a fixed player: 100 ATK every swing, sure to hit, no defence on either side. */
function arena(mobId = 1002) {
  const f = skillTest({ job: 'Knight', target: mobId })
  Object.assign(f.player, { hp: 100000, maxHp: 100000, sp: 500, maxSp: 500, def: 0, def2: 0, mdef: 0, mdef2: 0, flee: 1, element: 'Neutral', elementLevel: 1 })
  Object.assign(f.monster, { atkMin: 100, atkMax: 100, baseAtk: 0, hit: 1000, matkMin: 100, matkMax: 100 })
  f.step.events = []
  const cast = (name: string, level: number, target: Combatant | null = f.player, params: number[] = []) => {
    const skill = f.step.data.skillByName(name)!
    const ctx = monsterSkillContext(f.step, f.monster, target, skill, level)
    useMonsterSkill(ctx, monsterSkillHandler(skill.id)!, params)
    return f.step.events!.filter((e) => e.kind === 'skillDamage')
  }
  return { ...f, cast }
}

function line(skillId: number, rate: number, extra: Partial<MobSkill> = {}): MobSkill {
  return { skillId, level: 1, state: 'any', rate, castTime: 0, delay: 0, interruptible: true, target: { kind: 'target' }, condition: { kind: 'always' }, params: [], ...extra }
}

describe('monster skill handlers (reference values)', () => {
  it('NPC_FIREATTACK is 100% at level 1 and 300% at level 3 (fireattributeattack.cpp:13-15)', () => {
    expect(arena().cast('NPC_FIREATTACK', 1).map((e) => e.damage)).toEqual([100])
    expect(arena().cast('NPC_FIREATTACK', 3).map((e) => e.damage)).toEqual([300])
  })
  it('NPC_DARKCROSS is 135% at level 1 (crossofdarkness.cpp:16-18)', () => {
    expect(arena().cast('NPC_DARKCROSS', 1).reduce((sum, e) => sum + e.damage, 0)).toBe(134)
  })
  it('NPC_COMBOATTACK is 125% at level 1, NPC_PIERCINGATT 75%', () => {
    expect(arena().cast('NPC_COMBOATTACK', 1).reduce((sum, e) => sum + e.damage, 0)).toBe(124)
    expect(arena().cast('NPC_PIERCINGATT', 1).map((e) => e.damage)).toEqual([75])
  })
  it('NPC_FIREBREATH hits every enemy at 200% at level 2', () => {
    const f = arena()
    expect(f.cast('NPC_FIREBREATH', 2).map((e) => e.damage)).toEqual([200])
  })
  it('NPC_STUNATTACK stuns at 20% per level (level 5: always, before resistance)', () => {
    const f = arena()
    Object.assign(f.player, { stats: { ...f.player.stats, vit: 0, luk: 0 }, level: 1 })
    f.cast('NPC_STUNATTACK', 5)
    expect(Object.keys(f.player.statuses)).toContain('Stun')
  })
  it('NPC_BLOODDRAIN heals the caster by the damage dealt (suckingblood.cpp:17-24)', () => {
    const f = arena()
    Object.assign(f.monster, { hp: 10, maxHp: 1000 })
    f.cast('NPC_BLOODDRAIN', 1)
    expect(f.monster.hp).toBe(110)
  })
  it('NPC_DARKBREATH takes 10% of the target HP at level 1 when it lands (battle.cpp:5927-5928)', () => {
    for (let seed = 1; seed < 10; seed++) {
      const f = arena()
      f.step.rng = createRng(seed)
      const hits = f.cast('NPC_DARKBREATH', 1)
      if (hits.length > 0) { expect(hits[0]!.damage).toBe(10000); return }
    }
    throw new Error('never landed')
  })
  it('NPC_SELFDESTRUCTION deals the caster HP and kills it, with its reward kept', () => {
    const f = arena()
    f.monster.hp = 777
    expect(f.cast('NPC_SELFDESTRUCTION', 1, f.monster).map((e) => e.damage)).toEqual([777])
    expect(f.monster.hp).toBe(0)
    expect(f.enc.monsters).toContain(f.monster)
    expect(f.step.events!.some((e) => e.kind === 'death' && e.id === f.monster.id)).toBe(true)
  })
  it('NPC_POWERUP raises ATK by 200% and hit by 100%', () => {
    const f = arena()
    f.cast('NPC_POWERUP', 1, f.monster)
    expect(attackPercentOf(f.monster)).toBe(300)
    expect(f.monster.hit).toBe(monsterCombatant(f.step.data.mob(1002)!, 'x').hit * 2)
  })
  it('NPC_DEFENDER divides ranged weapon damage by 8 and leaves melee alone', () => {
    const f = arena()
    f.cast('NPC_DEFENDER', 1, f.monster)
    Object.assign(f.monster, { hp: 1000, maxHp: 1000 })
    const before = f.monster.hp
    hurt(f.step, f.player, f.monster, 800, { sourceId: f.player.id, amount: 800, kind: 'weapon', ranged: true, skillId: null, blocked: false })
    expect(before - f.monster.hp).toBe(100)
    hurt(f.step, f.player, f.monster, 80, { sourceId: f.player.id, amount: 80, kind: 'weapon', ranged: false, skillId: null, blocked: false })
    expect(before - f.monster.hp).toBe(180)
  })
  it('NPC_CHANGEFIRE gives the caster a fire element', () => {
    const f = arena()
    f.cast('NPC_CHANGEFIRE', 1, f.monster)
    expect(f.monster.element).toBe('Fire')
  })
  it('NPC_WIDESILENCE silences every enemy', () => {
    const f = arena()
    Object.assign(f.player, { stats: { ...f.player.stats, vit: 0, int: 0, luk: 0 }, level: 1 })
    f.cast('NPC_WIDESILENCE', 5, f.monster)
    expect(Object.keys(f.player.statuses)).toContain('Silence')
  })
  it('NPC_SUMMONSLAVE brings level-many slaves of its list with the caster as master', () => {
    const f = arena(1039)
    f.cast('NPC_SUMMONSLAVE', 2, f.monster, [1101])
    const slaves = f.enc.monsters.filter((m) => m.masterId === f.monster.id)
    expect(slaves.map((m) => m.mobId)).toEqual([1101, 1101])
    expect(f.step.events!.filter((e) => e.kind === 'monsterJoined')).toHaveLength(2)
  })
  it('slaves a player never touched leave with their master; touched ones die', () => {
    const f = arena(1039)
    f.cast('NPC_SUMMONSLAVE', 2, f.monster, [1101])
    const [a, b] = f.enc.monsters.filter((m) => m.masterId === f.monster.id)
    hurt(f.step, f.player, a!, 1)
    hurt(f.step, f.player, f.monster, f.monster.hp)
    f.monster.hp = 0
    reportDeath(f.step, f.monster)
    expect(a!.hp).toBe(0)
    expect(f.enc.monsters).toContain(a)
    expect(f.enc.monsters).not.toContain(b)
  })
  it('NPC_SUMMONMONSTER summons without a master; NPC_METAMORPHOSIS changes the caster at full HP', () => {
    const f = arena(1002)
    f.cast('NPC_SUMMONMONSTER', 1, f.monster, [1113])
    expect(f.enc.monsters.at(-1)).toMatchObject({ mobId: 1113 })
    expect(f.enc.monsters.at(-1)!.masterId).toBeUndefined()
    f.monster.hp = 1
    f.cast('NPC_METAMORPHOSIS', 1, f.monster, [1113])
    expect(f.monster.mobId).toBe(1113)
    expect(f.monster.hp).toBe(f.monster.maxHp)
  })
  it('review fixes: Lick takes 100 SP (lick.cpp:13); Dark Blessing leaves 1 HP and keeps SP (darkblessing.cpp:13, status.cpp:11483)', () => {
    const f = arena()
    f.player.sp = 150
    f.cast('NPC_LICK', 1)
    expect(f.player.sp).toBe(50)
    const g = arena()
    Object.assign(g.player, { stats: { ...g.player.stats, vit: 0, luk: 0, int: 0 }, level: 1 })
    g.cast('NPC_DARKBLESSING', 10)
    expect(g.player.hp).toBe(1)
    expect(g.player.sp).toBeGreaterThan(1)
  })
  it('NPC_ALLHEAL heals a monster fully and clears its damage log; a magic-immune player is skipped (fullheal.cpp:12-24)', () => {
    const f = arena()
    f.monster.hp = 1
    f.enc.damageBy[f.monster.id] = { [f.player.id]: 50 }
    f.cast('NPC_ALLHEAL', 1, f.monster)
    expect(f.monster.hp).toBe(f.monster.maxHp)
    expect(f.enc.damageBy[f.monster.id]).toEqual({})
    f.player.hp = 10
    f.player.bonuses = { untranslated: [], main: { totals: { magicImmunityPercent: 50 }, keyed: {} } } as never
    f.cast('NPC_ALLHEAL', 1, f.player)
    expect(f.player.hp).toBe(10)
  })
  it('a summon never reuses the id of a monster that left', () => {
    const f = arena(1039)
    f.cast('NPC_SUMMONMONSTER', 1, f.monster, [1113])
    const first = f.enc.monsters.at(-1)!
    removeMonster(f.step, first, 'teleport')
    f.cast('NPC_SUMMONMONSTER', 1, f.monster, [1113])
    expect(f.enc.monsters.at(-1)!.id).not.toBe(first.id)
  })
  it('NPC_EMOTION only shows the emotion', () => {
    const f = arena()
    f.cast('NPC_EMOTION', 1, f.monster, [19])
    expect(f.step.events!.find((e) => e.kind === 'emotion')).toMatchObject({ emotion: 19, sourceId: f.monster.id })
  })
  it('a teleport line removes an ordinary monster with no exp and is ignored by an MVP', () => {
    const f = arena(1002)
    f.cast('AL_TELEPORT', 1, f.monster)
    expect(f.enc.monsters).not.toContain(f.monster)
    expect(f.step.events!.some((e) => e.kind === 'monsterLeft')).toBe(true)
    const g = arena(1039)
    g.cast('AL_TELEPORT', 1, g.monster)
    expect(g.enc.monsters).toContain(g.monster)
  })
  // skill_get_lv (skill.cpp:161-173, skills/level.ts): the import stores 13 levels, extrapolated above them.
  it('a level-11 cast of a 10-level skill reads the reference level-11 values (Fire Bolt: 11 hits)', () => {
    const f = arena()
    expect(f.cast('MG_FIREBOLT', 11).map((e) => e.hits)).toEqual([11])
  })
  it('NPC_* skills are monster-only: players never get them', () => {
    expect(hasSkillHandler(186)).toBe(false)
    expect(hasSkillHandler(26)).toBe(false)
    expect(monsterSkillHandler(186)).toBeDefined()
  })
})

describe('monster skill lines (mobskill_use)', () => {
  it('Anubis (1098) casts Heal 5 on itself under 20% HP, 836 HP, and not above', () => {
    const f = arena(1098)
    f.monster.hp = Math.trunc(f.monster.maxHp * 19 / 100)
    let healed = false
    for (let i = 0; i < 200 && !healed; i++) {
      f.step.atMs += MOB_SKILL_INTERVAL; f.enc.nowMs = f.step.atMs
      monsterTurn(f.step, f.monster)
      const used = f.step.events!.find((e) => e.kind === 'skillUsed' && e.skillId === 28)
      if (f.monster.casting?.skillId === 28) { expect(f.monster.casting).toMatchObject({ level: 5, targetId: f.monster.id }); continue }
      if (used !== undefined) {
        healed = true
        expect(f.step.events!.find((e) => e.kind === 'heal')).toMatchObject({ targetId: f.monster.id, amount: 836 })
      }
      f.monster.hp = Math.min(f.monster.hp, Math.trunc(f.monster.maxHp * 19 / 100))
      delete f.monster.casting
    }
    expect(healed).toBe(true)
    const g = arena(1098)
    for (let i = 0; i < 200; i++) { g.step.atMs += MOB_SKILL_INTERVAL; monsterTurn(g.step, g.monster); delete g.monster.casting }
    expect(g.step.events!.some((e) => (e.kind === 'skillUsed' || e.kind === 'castStart') && e.skillId === 28)).toBe(false)
  })
  it('a rate-2,000 line fires about 20% of 10,000 tries', () => {
    const f = arena()
    f.step.rng = createRng(12345)
    let fired = 0
    for (let i = 0; i < 10000; i++) {
      if (tryMonsterLines(f.step, f.monster, [line(186, 2000)], null)) fired++
      delete f.monster.casting
      f.player.hp = f.player.maxHp
    }
    expect(Math.abs(fired - 2000)).toBeLessThanOrEqual(100)
  })
  it('a rude-attacked line never fires', () => {
    const f = arena()
    for (let i = 0; i < 50; i++) hurt(f.step, f.player, f.monster, 1)
    expect(conditionHolds(f.step, f.monster, { kind: 'rudeAttacked' }, null)).toBeNull()
    expect(tryMonsterLines(f.step, f.monster, [line(26, 10000, { condition: { kind: 'rudeAttacked' }, target: { kind: 'self' } })], null)).toBe(false)
  })
  it('a line waits while its delay runs', () => {
    const f = arena()
    f.monster.skillDelays = { 0: 5000 }
    f.step.atMs = 4999
    expect(tryMonsterLines(f.step, f.monster, [line(186, 10000)], null)).toBe(false)
    f.step.atMs = 5000
    expect(tryMonsterLines(f.step, f.monster, [line(186, 10000)], null)).toBe(true)
  })
  it('a ranged hit fires a rangedAttacked line as an event cast', () => {
    const f = arena()
    const lines = [line(186, 10000, { condition: { kind: 'rangedAttacked' } })]
    expect(tryMonsterLines(f.step, f.monster, lines, { kind: 'hit', range: 'melee', damage: 5 })).toBe(false)
    expect(tryMonsterLines(f.step, f.monster, lines, { kind: 'hit', range: 'ranged', damage: 5 })).toBe(true)
    expect(f.monster.casting).toMatchObject({ skillId: 186, interruptible: true })
  })
  it('hpBelow is "at most" the percentage (mob.cpp:4336-4338)', () => {
    const f = arena()
    f.monster.hp = Math.trunc(f.monster.maxHp / 5)
    expect(conditionHolds(f.step, f.monster, { kind: 'hpBelow', percent: 20 }, null)).not.toBeNull()
  })
  it('fights with monster skills run to an end deterministically', () => {
    const data = arena().step.data
    const f = arena(1098)
    const run = () => stepEncounter(f.enc, 600_000, createRng(3), data, { world: f.step.world! })
    expect(run().result).toBe(run().result)
  })
})

/** A Wizard first in the list and the tank last, with the monster on the tank. */
function tankLast() {
  const f = arena()
  f.enc.players.push({ ...structuredClone(f.player), id: 'tank' })
  f.monster.targetId = 'tank'
  const tank = f.enc.players[1]!
  /** Whom one try of a line goes at; undefined when it does not begin. */
  const aimedAt = (target: MobSkill['target'], extra: Partial<MobSkill> = {}) => {
    delete f.monster.casting
    const begun = tryMonsterLines(f.step, f.monster, [line(19, 10000, { castTime: 1000, target, ...extra })], null)
    return begun ? (f.monster as Combatant).casting?.targetId : undefined
  }
  return { ...f, tank, aimedAt }
}

describe('whom a monster\'s skill line goes at (mob.cpp:4391-4478)', () => {
  it('"target" is the one the monster fights, wherever the tank stands in the list (md->target_id)', () => {
    const f = tankLast()
    expect(f.aimedAt({ kind: 'target' })).toBe('tank')
    f.monster.targetId = f.player.id
    expect(f.aimedAt({ kind: 'target' })).toBe(f.player.id)
  })
  it('"around the target" is around the one the monster fights, "around itself" is the monster', () => {
    const f = tankLast()
    expect(f.aimedAt({ kind: 'area', around: 'target', radius: 1 })).toBe('tank')
    expect(f.aimedAt({ kind: 'area', around: 'self', radius: 1 }, { skillId: 28 })).toBe(f.monster.id)
  })
  it('while the target is hidden the line goes at the first one the monster can see, as its attacks do', () => {
    const f = tankLast()
    f.tank.statuses = { Hiding: { sinceMs: 0, untilMs: 1e9, level: 10 } } as unknown as Combatant['statuses']
    expect(f.aimedAt({ kind: 'target' })).toBe(f.player.id)
    f.tank.statuses = {}
    expect(f.aimedAt({ kind: 'target' })).toBe('tank')
  })
  it('a monster that lost its target aims at nobody until it has a new one (mob.cpp:4463-4468)', () => {
    const f = tankLast()
    f.tank.hp = 0
    expect(f.aimedAt({ kind: 'target' })).toBeUndefined()
    f.monster.targetId = null
    expect(f.aimedAt({ kind: 'target' })).toBeUndefined()
    f.monster.targetId = f.player.id
    expect(f.aimedAt({ kind: 'target' })).toBe(f.player.id)
  })
  it('a monster of a fight begun before stage 4 keeps the first living player', () => {
    const f = tankLast()
    delete f.monster.targetId
    expect(f.aimedAt({ kind: 'target' })).toBe(f.player.id)
  })
  it('self, friend and master lines do not look at the monster\'s target', () => {
    const f = tankLast()
    const boss = { ...structuredClone(f.monster), id: 'boss' }
    f.enc.monsters.push(boss)
    expect(f.aimedAt({ kind: 'self' }, { skillId: 28 })).toBe(f.monster.id)
    expect(f.aimedAt({ kind: 'master' }, { skillId: 28 })).toBe(f.monster.id)
    f.monster.masterId = 'boss'
    expect(f.aimedAt({ kind: 'master' }, { skillId: 28 })).toBe('boss')
    boss.hp = 1
    expect(f.aimedAt({ kind: 'friend' }, { skillId: 28, condition: { kind: 'friendHpBelow', percent: 50 } })).toBe('boss')
  })
  it('a random line goes at every member in turn, not only at the one the monster fights (battle_getenemy)', () => {
    const f = tankLast()
    const seen = new Set<string | undefined>()
    for (let i = 0; i < 60; i++) seen.add(f.aimedAt({ kind: 'randomEnemy' }))
    expect([...seen].sort()).toEqual([f.player.id, 'tank'].sort())
  })
})

describe('every monster line with a handler runs from a monster caster', () => {
  it('casts each skill and level used in mob_skill_db without a refusal or a handler failure', () => {
    const data = arena().step.data
    const seen = new Map<string, { mobId: number; line: MobSkill }>()
    for (let mobId = 1001; mobId < 4000; mobId++) {
      if (data.mob(mobId) === undefined) continue
      for (const entry of data.mobSkills(mobId)) {
        if (monsterSkillHandler(entry.skillId) === undefined) continue
        const key = `${entry.skillId}/${entry.level}`
        if (!seen.has(key)) seen.set(key, { mobId, line: entry })
      }
    }
    expect(seen.size).toBeGreaterThan(100)
    const failed: string[] = []
    for (const [key, { mobId, line: entry }] of seen) {
      const f = arena(mobId)
      const self = ['self', 'friend', 'master'].includes(entry.target.kind)
      const skill = data.skill(entry.skillId)!
      try {
        if (monsterSkillHandler(skill.id)!.usableOn?.(f.monster, self ? f.monster : f.player, f.enc, entry.level) === false) failed.push(`${skill.aegisName} ${key}: refused`)
        const ctx = monsterSkillContext(f.step, f.monster, self ? f.monster : f.player, skill, entry.level)
        useMonsterSkill(ctx, monsterSkillHandler(skill.id)!, entry.params)
        if (f.step.events!.some((e) => e.kind === 'engineWarning')) failed.push(`${skill.aegisName} ${key} (mob ${mobId}): warning`)
      } catch (error) {
        failed.push(`${skill.aegisName} ${key} (mob ${mobId}): ${String(error)}`)
      }
    }
    expect(failed).toEqual([])
  })
})
