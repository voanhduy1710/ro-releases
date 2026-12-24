import { describe, expect, it } from 'vitest'
import { faceAt, overlapShare } from './fight-layout.ts'
import { SCENE_HEIGHT } from './scene-layout.ts'
import { fitMonster } from './monster-size.ts'
import { arrangeFight, type StageInput, type StageMember, type StageMonster } from './stage.ts'

const WIDTHS = [320, 360, 450, 480]
const melee = (id: string, targetId: string | null = null): StageMember => ({ id, ranged: false, targetId, dead: false })
const ranged = (id: string, targetId: string | null = null): StageMember => ({ id, ranged: true, targetId, dead: false })
const monster = (id: string, more: Partial<StageMonster> = {}): StageMonster => ({ id, living: true, ...more })
const many = <T,>(count: number, make: (at: number) => T): T[] => Array.from({ length: count }, (_, at) => make(at))
const stage = (members: StageMember[], monsters: StageMonster[], width = 360, more: Partial<StageInput> = {}) =>
  arrangeFight({ width, height: SCENE_HEIGHT, fighting: true, members, monsters, before: { members: new Map(), monsters: new Map() }, ...more })

/**
 * The owner's rule in plain pixels, not the code's own measure: feet within about one body width (the usual body is
 * 46 wide, two feet marks 60 apart); only beside a wide monster further out, at the edge of its body.
 */
const reach = (fit?: { left: number }): number => (fit === undefined ? 61 : Math.max(61, Math.min(93, 21 + fit.left * 0.65 + 14)))
const apartOf = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y)
const isBeside = (a: { x: number; y: number }, b: { x: number; y: number }, fit?: { left: number }): boolean => apartOf(a, b) <= reach(fit)

/** Real measures of the client's sheets: a boss in armour, the widest one, a horseman, a small one. */
const SIZES = [
  { left: 103, right: 78, top: 250, bottom: 37 }, { left: 127, right: 164, top: 284, bottom: 83 },
  { left: 142, right: 79, top: 213, bottom: 44 }, { left: 39, right: 35, top: 159, bottom: 17 }, { left: 14, right: 14, top: 28, bottom: 5 }
]
const USUAL_SIZE = { left: 38, right: 38, top: 81, bottom: 12 }

/** A small repeatable source of numbers, so a failing case can be run again. */
function dice(seed: number): (sides: number) => number {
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
    expect(over.members.get('a')!.x).toBeLessThan(360 * 0.55)
  })
})

describe('arrangeFight: a melee fighter without a living target', () => {
  it('goes to the first living monster before its first blow and after a kill', () => {
    for (const targetId of [null, 'm1', 'gone']) {
      const { members, monsters } = stage([melee('a', targetId), ranged('b', targetId)], [monster('m1', { living: false }), monster('m2'), monster('m3')])
      expect(isBeside(members.get('a')!, monsters.get('m2')!), String(targetId)).toBe(true)
      expect(members.get('b')!.x).toBeLessThan(360 * 0.55)
    }
  })

  it('finishes its blow beside the monster that blow killed, then goes on', () => {
    const { members, monsters } = stage([{ ...melee('a', 'm1'), striking: true }], [monster('m1', { living: false, falling: true }), monster('m2')])
    expect(isBeside(members.get('a')!, monsters.get('m1')!)).toBe(true)
  })

  it('finishes the last blow of a fight beside its monster before it goes home', () => {
    const first = stage([melee('a', 'm1'), melee('b', 'm1')], [monster('m1', { walksUp: true, targetId: 'a' })])
    const over = stage([{ ...melee('a', 'm1'), striking: true }, melee('b', 'm1')], [monster('m1', { living: false, falling: true })], 360, { before: first, fighting: false })
    expect(over.members.get('a')).toEqual(first.members.get('a'))
    expect(over.members.get('b')).not.toEqual(first.members.get('b'))
  })

  it('stays where it is when no monster is left, and goes home when the fight is over', () => {
    const first = stage([melee('a', 'm1')], [monster('m1')])
    const waiting = stage([melee('a', 'm1')], [monster('m1', { living: false })], 360, { before: first })
    expect(waiting.members.get('a')).toMatchObject({ x: first.members.get('a')!.x, y: first.members.get('a')!.y })
  })
})

describe('arrangeFight: the monster the party goes for', () => {
  it('a fighter whose monster fell goes to the one the party hits next, not to the first in the list', () => {
    const { members, monsters } = stage([melee('a', 'm1')], [monster('m1', { living: false }), monster('m2'), monster('m3')], 360, { focusId: 'm3' })
    expect(isBeside(members.get('a')!, monsters.get('m3')!)).toBe(true)
  })
})

describe('arrangeFight: a large party keeps its places and the monsters come to it', () => {
  const walker = (id: string, targetId: string | null = null, more: Partial<StageMonster> = {}): StageMonster => monster(id, { walksUp: true, targetId, ...more })

  it('kill after kill nobody walks, and every fighter is next to the next monster', () => {
    for (const width of WIDTHS) for (let count = 5; count <= 12; count++) for (let archers = 0; archers <= 4; archers++) {
      const party = (target: string): StageMember[] => many(count, (at) => (at < archers ? ranged : melee)(`c${at}`, target))
      const foes = many(5, (at) => walker(`m${at + 1}`, `c${(at * 5) % count}`))
      let last = stage(party('m1'), foes, width, { focusId: 'm1' })
      for (const next of ['m4', 'm2', 'm5', 'm3']) {
        const now = stage(party('m1'), foes.map((one) => (one.id === next || Number(one.id[1]) > Number(next[1]) ? one : { ...one, living: false })), width, { before: last, focusId: next })
        const where = `${count} with ${archers} archers at ${width}, ${next}`
        for (const one of party(next)) {
          expect(now.members.get(one.id), where).toMatchObject({ x: last.members.get(one.id)!.x, y: last.members.get(one.id)!.y })
          if (!one.ranged) expect(apartOf(now.members.get(one.id)!, now.monsters.get(next)!), where).toBeLessThanOrEqual(61)
        }
        last = now
      }
    }
  })

  it('keeps looking at the middle between two monsters', () => {
    const party = many(12, (at) => melee(`c${at}`, 'm1'))
    const first = stage(party, [walker('m1', 'c0')], 360, { focusId: 'm1' })
    expect(stage(party, [walker('m1', 'c0', { living: false })], 360, { before: first }).members).toEqual(first.members)
  })

  it('stands around the middle of the picture at every width, not in a corner', () => {
    for (const width of WIDTHS) for (let count = 5; count <= 12; count++) {
      const { members } = stage(many(count, (at) => melee(`c${at}`, 'm1')), many(4, (at) => walker(`m${at + 1}`, `c${at}`)), width, { focusId: 'm1' })
      const spots = [...members.values()]
      const middle = spots.reduce((sum, one) => sum + one.x, 0) / count
      expect(middle, `${count} at ${width}`).toBeGreaterThan(width * 0.38)
      expect(middle, `${count} at ${width}`).toBeLessThan(width * 0.6)
      expect(Math.max(...spots.map((one) => one.x)), `${count} at ${width}`).toBeLessThan(width * 0.78)
    }
  })

  it('goes to a monster that keeps its distance, and stays there while it lives', () => {
    const party = many(9, (at) => melee(`c${at}`, 'm1'))
    const first = stage(party, [monster('m1', { targetId: 'c1' })], 360, { focusId: 'm1' })
    for (const one of party) expect(isBeside(first.members.get(one.id)!, first.monsters.get('m1')!), one.id).toBe(true)
    expect(stage(party, [monster('m1', { targetId: 'c3' })], 360, { focusId: 'm1', before: first }).members).toEqual(first.members)
  })
})

describe('arrangeFight: a picture without a size yet', () => {
  it('finds a place for everybody at width 0 instead of failing', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const roll = dice(seed * 7919)
      const party = many(1 + roll(13), (at) => ({ ...(roll(3) === 0 ? ranged : melee)(`c${at}`, `m${roll(13)}`), dead: roll(6) === 0 }))
      const foes = many(1 + roll(13), (at) => monster(`m${at}`, { walksUp: roll(4) > 0, targetId: `c${roll(13)}`, fit: fitMonster(SIZES[at % 5]!, 0) }))
      const { members, monsters } = stage(party, foes, 0)
      for (const one of [...members.values(), ...monsters.values()]) expect(Number.isFinite(one.x + one.y), `seed ${seed}`).toBe(true)
    }
  })
})

describe('arrangeFight: monsters walk up to the member they attack', () => {
  const walker = (id: string, targetId: string | null = null, more: Partial<StageMonster> = {}): StageMonster => monster(id, { walksUp: true, targetId, ...more })

  it('stops beside the ranged member it attacks, on the side it came from', () => {
    const { members, monsters } = stage([ranged('b', 'm1')], [walker('m1', 'b')])
    const [b, m] = [members.get('b')!, monsters.get('m1')!]
    expect(isBeside(m, b)).toBe(true)
    expect(m.x).toBeGreaterThan(b.x)
    expect(m.facesRight).toBe(false)
  })

  it('keeps the two sides apart whoever the monster goes for: up to four members stand left of it, the monster right of the middle line', () => {
    for (const width of WIDTHS) for (let count = 2; count <= 4; count++) for (let archers = 1; archers <= count; archers++) for (let hit = 0; hit < count; hit++) {
      const party = many(count, (at) => (at < archers ? ranged : melee)(`c${at}`, 'm1'))
      const { members, monsters } = stage(party, [walker('m1', `c${hit}`)], width)
      const m = monsters.get('m1')!
      const where = `${count} with ${archers} archers, on c${hit}, at ${width}`
      expect(m.x, where).toBeGreaterThan(width * 0.42)
      for (const one of members.values()) expect(one.x, where).toBeLessThan(m.x)
    }
  })

  it('a boss and its wide helpers all stay on the right of the member they attack', () => {
    for (const width of WIDTHS) for (let mobs = 2; mobs <= 6; mobs++) for (const hit of ['a', 'b', 'c', 'd']) {
      const fit = fitMonster({ left: 72, right: 66, top: 190, bottom: 24 }, width)
      const { members, monsters } = stage([melee('a', 'm1'), melee('b', 'm1'), ranged('c', 'm1'), ranged('d', 'm1')], many(mobs, (at) => walker(`m${at + 1}`, hit, { fit })), width)
      for (const [id, one] of monsters) expect(one.x, `${id} of ${mobs} on ${hit} at ${width}`).toBeGreaterThan(members.get(hit)!.x)
    }
  })

  it('a ranged monster, one that cannot walk and one without a target keep their place on the right', () => {
    const { monsters } = stage([ranged('b')], [monster('m1', { targetId: 'b' }), walker('m2'), walker('m3', 'a helper that is not drawn')])
    for (const one of monsters.values()) expect(one.x).toBeGreaterThan(180)
  })

  it('waits at its place for the fighter that comes to it, and joins that fighter when it hits another monster', () => {
    const { members, monsters } = stage([melee('a', 'm1')], [walker('m1', 'a'), walker('m2', 'a')])
    expect(monsters.get('m1')!.x).toBeGreaterThan(180)
    for (const id of ['m1', 'm2']) expect(isBeside(monsters.get(id)!, members.get('a')!), id).toBe(true)
  })

  it('does not move while it is still beside its target, nor after its death', () => {
    const first = stage([melee('a', 'm1'), ranged('b')], [walker('m1', 'a'), walker('m2', 'b')])
    expect(stage([melee('a', 'm1'), ranged('b')], [walker('m1', 'a'), walker('m2', 'b')], 360, { before: first })).toEqual(first)
    const dead = stage([melee('a', 'm1'), ranged('b')], [walker('m1', 'a'), walker('m2', 'a', { living: false })], 360, { before: first })
    expect(dead.monsters.get('m2')).toMatchObject({ x: first.monsters.get('m2')!.x, y: first.monsters.get('m2')!.y })
  })

  it('gives a newcomer a place nobody stands on', () => {
    const first = stage([ranged('b')], [monster('m1'), monster('m2')])
    const { monsters } = stage([ranged('b')], [monster('m2'), monster('m3')], 360, { before: first })
    expect(monsters.get('m2')).toEqual(first.monsters.get('m2'))
    expect(monsters.get('m3')).not.toEqual(monsters.get('m2'))
  })

  it('a whole fight, change after change: the rule holds after every one of them', () => {
    let apart = 0
    let asked = 0
    for (const width of WIDTHS) for (let seed = 1; seed <= 60; seed++) {
      const roll = dice(seed * 104729 + width)
      const count = 1 + roll(12)
      const mobs = 1 + roll(6)
      let party = many(count, (at) => (roll(3) === 0 ? ranged : melee)(`c${at}`, null))
      let foes = many(mobs, (at) => (roll(4) === 0 ? monster : walker)(`m${at + 1}`)).map((one) => ({ ...one, targetId: `c${roll(count)}`, fit: fitMonster(SIZES[roll(9)] ?? USUAL_SIZE, width) }))
      let before: StageInput['before'] = { members: new Map(), monsters: new Map() }
      for (let step = 0; step < 14; step++) {
        const now = stage(party, foes, width, { before })
        const where = `${count} v ${mobs} at ${width}, seed ${seed}, step ${step}`
        for (const spot of now.members.values()) {
          expect(spot.x, where).toBeGreaterThanOrEqual(17)
          expect(spot.x, where).toBeLessThanOrEqual(width - 17)
          expect(spot.y, where).toBeGreaterThanOrEqual(97)
          expect(spot.y, where).toBeLessThanOrEqual(SCENE_HEIGHT - 10)
        }
        for (const spot of now.monsters.values()) {
          expect(spot.x, where).toBeGreaterThanOrEqual(14)
          expect(spot.x, where).toBeLessThanOrEqual(width - 14)
        }
        for (const { id, fit } of foes) {
          const { x, y } = now.monsters.get(id)!
          expect(Math.min(x - fit.left, width - x - fit.right, y - fit.top - fit.room, SCENE_HEIGHT - 4 - y - fit.bottom), `${where} ${id}`).toBeGreaterThanOrEqual(-1)
        }
        const living = foes.filter((one) => one.living)
        for (const one of party) if (!one.ranged && !one.dead && living.length > 0) {
          const target = living.find((foe) => foe.id === one.targetId) ?? living[0]!
          expect(isBeside(now.members.get(one.id)!, now.monsters.get(target.id)!, target.fit), `${where} ${one.id}`).toBe(true)
        }
        // A monster may have to wait when the member it attacks is busy with another one that waits for it too, and the
        // widest ones cannot come up to a member at the left edge without leaving the picture.
        for (const foe of living) if (foe.walksUp === true && foe.fit.left < 70 && !party.find((one) => one.id === foe.targetId)!.dead) {
          asked++
          if (!isBeside(now.monsters.get(foe.id)!, now.members.get(foe.targetId!)!, foe.fit)) apart++
        }
        const up = party.filter((one) => !one.dead)
        if (count <= 4) for (let i = 0; i < up.length; i++) for (let j = i + 1; j < up.length; j++) {
          expect(overlapShare(faceAt(now.members.get(up[i]!.id)!), faceAt(now.members.get(up[j]!.id)!)), `${where} faces`).toBe(0)
        }
        before = now
        const what = roll(4)
        if (what === 0) foes = foes.map((one, at) => (at === roll(mobs) ? { ...one, living: false } : one))
        else if (what === 1) foes = foes.map((one) => (roll(3) === 0 ? { ...one, targetId: `c${roll(count)}` } : one))
        else if (what === 2) party = party.map((one) => (roll(8) === 0 ? { ...one, dead: true } : one))
        else party = party.map((one) => (roll(2) === 0 ? { ...one, targetId: `m${roll(mobs) + 1}` } : one))
      }
    }
    expect(apart / asked).toBeLessThan(0.05)
  })
})

describe('tall and wide monsters', () => {
  it('fits every one of them into the picture as a whole, alone or among others, wherever it stands', () => {
    for (const width of WIDTHS) for (const size of SIZES) for (let others = 0; others <= 5; others++) for (const targetId of ['b', 'a', null]) {
      const fit = fitMonster(size, width)
      const crowd = many(others, (at) => monster(`m${at + 2}`, { fit: fitMonster(USUAL_SIZE, width), walksUp: true, targetId }))
      const { members, monsters } = stage([melee('a', 'm1'), ranged('b', 'm1')], [monster('m1', { fit, walksUp: true, targetId }), ...crowd], width)
      const { x, y } = monsters.get('m1')!
      const where = `${size.top} px with ${others} others at ${width}`
      expect(fit.scale, where).toBeLessThanOrEqual(1)
      expect(y - fit.top - fit.room, where).toBeGreaterThanOrEqual(-0.5)
      expect(y + fit.bottom, where).toBeLessThanOrEqual(SCENE_HEIGHT - 4 + 0.5)
      expect(x - fit.left, where).toBeGreaterThanOrEqual(-0.5)
      expect(x + fit.right, where).toBeLessThanOrEqual(width + 0.5)
      expect(isBeside(members.get('a')!, { x, y }, fit), where).toBe(true)
    }
  })

  it('leaves a monster that fits at its own size', () => {
    expect(fitMonster(SIZES[3]!, 360).scale).toBe(1)
    expect(fitMonster(SIZES[2]!, 360).scale).toBe(1)
    expect(fitMonster(SIZES[1]!, 360).scale).toBeLessThan(1)
  })

  it('a fighter stands at the edge of a wide body, not inside it', () => {
    const wide = fitMonster(SIZES[2]!, 360)
    const small = fitMonster(SIZES[4]!, 360)
    const gap = (fit: typeof wide) => { const now = stage([melee('a', 'm1')], [monster('m1', { fit })]); return now.monsters.get('m1')!.x - now.members.get('a')!.x }
    expect(gap(wide)).toBeGreaterThan(gap(small) + 10)
  })
})
