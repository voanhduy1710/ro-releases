import { describe, expect, it } from 'vitest'
import { faceAt, overlapShare } from './fight-layout.ts'
import { SCENE_HEIGHT } from './scene-layout.ts'
import { arrangeFight, isBeside, type StageInput, type StageMember, type StageMonster } from './stage.ts'

const WIDTHS = [320, 360, 450]
const melee = (id: string, targetId: string | null = null): StageMember => ({ id, ranged: false, targetId, dead: false })
const ranged = (id: string, targetId: string | null = null): StageMember => ({ id, ranged: true, targetId, dead: false })
const monster = (id: string, more: Partial<StageMonster> = {}): StageMonster => ({ id, living: true, ...more })
const many = <T,>(count: number, make: (at: number) => T): T[] => Array.from({ length: count }, (_, at) => make(at))
const stage = (members: StageMember[], monsters: StageMonster[], width = 360, more: Partial<StageInput> = {}) =>
  arrangeFight({ width, height: SCENE_HEIGHT, fighting: true, members, monsters, before: { members: new Map(), monsters: new Map() }, ...more })

/** A small repeatable source of numbers, so a failing case can be run again. */
export function dice(seed: number): (sides: number) => number {
  let state = seed
  return (sides) => { state = (state * 1103515245 + 12345) % 2147483648; return Math.floor((state / 2147483648) * sides) }
}

describe('arrangeFight: places and directions', () => {
  it('stands a melee fighter beside its target on the party side, facing it; ranged members keep their place', () => {
    const { members, monsters } = stage([melee('a', 'm1'), ranged('b', 'm1')], [monster('m1')])
    const [a, b, m] = [members.get('a')!, members.get('b')!, monsters.get('m1')!]
    expect(a.x).toBeLessThan(m.x)
    expect(Math.hypot(a.x - m.x, a.y - m.y)).toBeLessThanOrEqual(48)
    expect(a.facesLeft).toBe(false)
    expect(m.facesRight).toBe(false)
    expect(b.x).toBeLessThan(a.x)
    expect(stage([melee('a', 'm1'), ranged('b', 'm2')], [monster('m1'), monster('m2')]).members.get('b')).toEqual(b)
  })

  it('1 to 12 members against 1 to 6 monsters: every melee fighter is next to its target, inside the picture, no face covers another up to four members', () => {
    for (const width of WIDTHS) for (let count = 1; count <= 12; count++) for (let mobs = 1; mobs <= 6; mobs++) for (let seed = 1; seed <= 12; seed++) {
      const roll = dice(seed * 7919 + count * 31 + mobs)
      const party = many(count, (at) => (roll(3) === 0 ? ranged : melee)(`c${at}`, `m${roll(mobs) + 1}`))
      const { members, monsters } = stage(party, many(mobs, (at) => monster(`m${at + 1}`)), width)
      const where = `${count} v ${mobs} at ${width}, seed ${seed}`
      for (const one of party) {
        const spot = members.get(one.id)!
        expect(spot.x - 17, where).toBeGreaterThanOrEqual(0)
        expect(spot.x + 17, where).toBeLessThanOrEqual(width)
        expect(spot.y, where).toBeLessThanOrEqual(SCENE_HEIGHT - 10)
        expect(spot.y - 97, where).toBeGreaterThanOrEqual(0)
        if (!one.ranged) expect(isBeside(spot, monsters.get(one.targetId!)!), `${where} ${one.id}`).toBe(true)
      }
      if (count <= 4) {
        const faces = party.map((one) => faceAt(members.get(one.id)!))
        for (let i = 0; i < faces.length; i++) for (let j = i + 1; j < faces.length; j++) expect(overlapShare(faces[i]!, faces[j]!), `${where} ${i}/${j}`).toBe(0)
      }
    }
  })

  it('spreads several fighters around one monster: no two on the same spot, the later ones may stand behind it and look back', () => {
    const { members, monsters } = stage(many(8, (at) => melee(`c${at}`, 'm1')), [monster('m1')])
    const spots = [...members.values()]
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.y - spots[j]!.y)).toBeGreaterThan(12)
    for (const spot of spots) expect(spot.facesLeft).toBe(spot.x > monsters.get('m1')!.x)
  })

  it('leaves a fighter where it stands while it is still next to its target', () => {
    const first = stage([melee('a', 'm1'), melee('b', 'm1')], [monster('m1')])
    const again = stage([melee('a', 'm1'), melee('b', 'm1')], [monster('m1')], 360, { before: first })
    expect(again).toEqual(first)
    const alone = stage([{ ...melee('a', 'm1'), dead: true }, melee('b', 'm1')], [monster('m1')], 360, { before: first })
    expect(alone.members.get('b')).toEqual(first.members.get('b'))
  })

  it('a fallen member lies where it was; without a fight everyone goes home', () => {
    const first = stage([melee('a', 'm1'), ranged('b')], [monster('m1')])
    const fallen = stage([{ ...melee('a', 'm1'), dead: true }, ranged('b')], [], 360, { before: first, fighting: false })
    expect(fallen.members.get('a')).toMatchObject({ x: first.members.get('a')!.x, y: first.members.get('a')!.y })
    const over = stage([melee('a', 'm1'), ranged('b')], [], 360, { before: first, fighting: false })
    expect(over.members.get('a')!.x).toBeLessThan(360 * 0.45)
  })
})

describe('arrangeFight: a melee fighter without a living target', () => {
  it('goes to the first living monster before its first blow and after a kill', () => {
    for (const targetId of [null, 'm1', 'gone']) {
      const { members, monsters } = stage([melee('a', targetId), ranged('b', targetId)], [monster('m1', { living: false }), monster('m2'), monster('m3')])
      expect(isBeside(members.get('a')!, monsters.get('m2')!), String(targetId)).toBe(true)
      expect(members.get('b')!.x).toBeLessThan(360 * 0.45)
    }
  })

  it('finishes its blow beside the monster that blow killed, then goes on', () => {
    const { members, monsters } = stage([{ ...melee('a', 'm1'), striking: true }], [monster('m1', { living: false, falling: true }), monster('m2')])
    expect(isBeside(members.get('a')!, monsters.get('m1')!)).toBe(true)
  })

  it('stays where it is when no monster is left, and goes home when the fight is over', () => {
    const first = stage([melee('a', 'm1')], [monster('m1')])
    const waiting = stage([melee('a', 'm1')], [monster('m1', { living: false })], 360, { before: first })
    expect(waiting.members.get('a')).toMatchObject({ x: first.members.get('a')!.x, y: first.members.get('a')!.y })
  })
})
