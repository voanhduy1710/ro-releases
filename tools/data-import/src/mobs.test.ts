import { beforeAll, describe, expect, it } from 'vitest'
import type { Mob, MobSkillSet } from '@ro-idle/game-data'
import { importMobSkills } from './mob-skills.ts'
import { importMobs } from './mobs.ts'
import { itemIndex, mobIndex, skillIndex } from './names.ts'
import { openReference } from './reference.ts'
import { Report } from './report.ts'

const ref = openReference()
const report = new Report()
let mobs: Mob[]
let skillSets: MobSkillSet[]

beforeAll(() => {
  mobs = importMobs(ref, report, itemIndex(ref))
  skillSets = importMobSkills(ref, report, mobIndex(ref), skillIndex(ref))
}, 120_000)

describe('monsters', () => {
  it('imports every Pre-Renewal monster', () => {
    expect(mobs).toHaveLength(1004)
    expect(new Set(mobs.map((m) => m.id)).size).toBe(1004)
    expect(new Set(mobs.map((m) => m.aegisName)).size).toBe(1004)
  })

  it('imports Anubis as the reference has it', () => {
    const anubis = mobs.find((m) => m.aegisName === 'ANUBIS')
    expect(anubis).toMatchObject({
      id: 1098,
      name: 'Anubis',
      level: 75,
      hp: 38000,
      baseExp: 28000,
      jobExp: 22000,
      size: 'Large',
      race: 'Demihuman',
      element: 'Undead',
      elementLevel: 2,
      attackMin: 530,
      attackMax: 1697,
      class: 'Normal',
      isMvp: false
    })
    // AI type 21: aggressive, switches targets, senses casting.
    expect(anubis?.behavior).toMatchObject({ aggressive: true, canMove: true, assist: false, castSensorChase: true })

    const items = itemIndex(ref)
    expect(anubis?.drops).toHaveLength(8)
    expect(anubis?.drops.find((d) => d.itemId === items.id('Anubis_Card'))).toEqual({
      itemId: 4138,
      rate: 1,
      stealProtected: true
    })
    expect(anubis?.drops.find((d) => d.itemId === items.id('Sacred_Masque'))?.rate).toBe(4365)
  })

  it('gives bosses their class immunities and MVPs their drops', () => {
    const baphomet = mobs.find((m) => m.aegisName === 'BAPHOMET')
    expect(baphomet?.class).toBe('Boss')
    expect(baphomet?.isMvp).toBe(true)
    expect(baphomet?.immunities).toMatchObject({ statusEffects: true, knockback: true })
    expect(baphomet?.detector).toBe(true)
    expect(baphomet?.mvpDrops.length).toBeGreaterThan(0)
    expect(baphomet?.mvpExp).toBeGreaterThan(0)
  })

  it('resolves every drop to an item', () => {
    expect(report.ofKind('mob-drop-unknown-item')).toEqual([])
  })
})

describe('monster skills', () => {
  it('imports the 20 skill lines of Anubis with typed conditions', () => {
    const anubis = skillSets.find((s) => s.mobId === 1098)
    expect(anubis?.skills).toHaveLength(20)

    const heal = skillIndex(ref).id('AL_HEAL')
    const heals = anubis?.skills.filter((s) => s.skillId === heal) ?? []
    expect(heals).toHaveLength(3)
    for (const line of heals) {
      expect(line.level).toBe(5)
      expect(line.target).toEqual({ kind: 'self' })
      expect(line.condition).toEqual({ kind: 'hpBelow', percent: 20 })
    }
    expect(heals.map((h) => h.state).sort()).toEqual(['attack', 'chase', 'idle'])
    expect(heals.find((h) => h.state === 'attack')).toMatchObject({ rate: 5000, castTime: 500, delay: 5000 })
  })

  it('keeps conditions that name a skill or a status as typed values', () => {
    const anubis = skillSets.find((s) => s.mobId === 1098)
    const firewall = skillIndex(ref).id('MG_FIREWALL')
    expect(anubis?.skills.some((s) => s.condition.kind === 'skillUsedOnIt' && s.condition.skillId === firewall)).toBe(true)

    const all = skillSets.flatMap((s) => s.skills)
    expect(all.some((s) => s.condition.kind === 'hasStatus' && s.condition.status === 'hiding')).toBe(true)
    expect(all.some((s) => s.target.kind === 'area')).toBe(true)
  })

  it('only refers to monsters and skills that exist', () => {
    const ids = new Set(mobs.map((m) => m.id))
    expect(skillSets.every((s) => ids.has(s.mobId))).toBe(true)
    expect(report.ofKind('mob-skill-unknown-mob')).toEqual([])
    expect(report.ofKind('mob-skill-unknown-skill')).toEqual([])
  })
})
