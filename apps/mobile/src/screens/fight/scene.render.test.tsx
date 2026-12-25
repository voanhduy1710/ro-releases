// @vitest-environment happy-dom
import type { Party } from '@ro-idle/game-core'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { SpriteSpec } from '../../render/SpriteCanvas.tsx'
import type { ReactNode } from 'react'
import { applyEvent, emptyScene, type SceneContext } from './scene-model.ts'

const fixture = vi.hoisted(() => ({ sprites: [] as SpriteSpec[], reduceAnimations: false, nowMs: 1000, showNumbers: false, numbers: [] as { kind: string; x: number; y: number }[], minimap: '', parties: {} as Record<string, unknown> }))
vi.mock('../../render/SpriteCanvas.tsx', () => ({ spriteNowMs: () => fixture.nowMs, SpriteCanvas: ({ sprites, children }: { sprites: SpriteSpec[]; children?: ReactNode }) => { fixture.sprites = sprites; return children ?? null } }))
vi.mock('../../render/DamageNumber.tsx', () => ({ DamageNumber: (props: { kind: string; x: number; y: number }) => { fixture.numbers.push(props); return null } }))
vi.mock('../../store/use-game.ts', () => {
  const state = { clockMs: 0, parties: fixture.parties, characters: { c1: { hp: 90, sp: 40 }, c2: { hp: 70, sp: 30 }, c3: { hp: 60, sp: 20 } } }
  const data = { mob: () => ({ aegisName: 'PORING', name: 'Poring', size: 'Small', attackRange: 1, behavior: { canMove: true } }) }
  return { gameStore: { getState: () => ({ state }) }, useGame: (selector: (store: unknown) => unknown) => selector({ state, data }) }
})
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: fixture.reduceAnimations, damageNumbers: fixture.showNumbers }) }))
// c1 fights hand to hand, the others from afar, as in `ctx` below.
vi.mock('./scene-context.ts', () => ({ staysAtRange: (character: { hp: number }) => character.hp !== 90 }))
vi.mock('./maxima.ts', () => ({ maximaOf: () => ({ maxHp: 100, maxSp: 50 }) }))
vi.mock('./sheets.ts', () => ({ bodySheetOf: () => null, headSheetOf: () => null, monsterSheetOf: () => null }))
vi.mock('./use-appearances.ts', () => {
  const appearances = ['c1', 'c2', 'c3'].map((id) => ({ id, job: 'Novice', gender: 'Male', hairStyle: 1, hairColor: 0 }))
  return { useAppearances: () => appearances }
})
vi.mock('./Background.tsx', () => ({ Background: () => null }))
vi.mock('./Minimap.tsx', () => ({ Minimap: ({ map }: { map: string }) => { fixture.minimap = map; return null } }))
import { FightScene } from './FightScene.tsx'

const ctx: SceneContext = { mobHp: () => 100, mobAttackMs: () => 500, mobHurtMs: () => 200, swingMs: () => 400, attackGroup: () => 'attack2', staysAtRange: (id) => id !== 'c1' }
const party = { id: 'p1', members: ['c1', 'c2', 'c3'], location: 'prt_fild08', activity: { kind: 'fighting' } } as Party
/** Sitting at home: whoever fights next walks to its seat first. */
const resting = { ...party, activity: { kind: 'resting' } } as Party
function scene() {
  let result = applyEvent(emptyScene('p1'), { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: party.location, monsters: [{ id: 'm1', mobId: 1002 }] }, ctx, 1000)
  for (const id of ['c1', 'c2']) result = applyEvent(result, { kind: 'attack', atMs: 0, partyId: 'p1', sourceId: id, targetId: 'm1', damage: 10, targetHp: 80, outcome: 'critical', hits: 1, leftHandDamage: 0, killed: false }, ctx, 1000)
  result = applyEvent(result, { kind: 'castStart', atMs: 0, partyId: 'p1', sourceId: 'c3', targetId: 'm1', skillId: 19, level: 1, castMs: 900 }, ctx, 1000)
  return applyEvent(result, { kind: 'skillUsed', atMs: 0, partyId: 'p1', sourceId: 'c3', skillId: 19, level: 1, hp: 25, sp: 5 } as Parameters<typeof applyEvent>[1], ctx, 1000)
}
afterEach(() => { cleanup(); fixture.reduceAnimations = false; fixture.nowMs = 1000; fixture.showNumbers = false; fixture.numbers = [] })

it('shows event HP/SP with state fallback, a stationary archer/caster and critical/cast effects', () => {
  render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  expect(byKey('member-c1').bars).toMatchObject({ hp: 90, sp: 40, maxHp: 100, maxSp: 50 })
  expect(byKey('member-c3').bars).toMatchObject({ hp: 25, sp: 5 })
  // The party on the left looks right, the monster on the right looks left and toward the viewer.
  expect(byKey('member-c1').facing).toBe(6)
  expect(byKey('monster-m1').facing).toBe(0)
  for (const id of ['c1', 'c2', 'c3']) expect(byKey(`member-${id}`).x).toBeLessThan(byKey('monster-m1').x)
  expect(byKey('member-c2').motion).toBeUndefined()
  expect(byKey('member-c3').motion).toBeUndefined()
  expect(byKey('member-c3').effect?.castUntilMs).toBe(1900)
  expect(byKey('monster-m1').effect?.heavy).toBe(true)
  expect(byKey('monster-m1').bars).toMatchObject({ hp: 80, maxHp: 100 })
})

it('walks a melee member once to stand next to its monster, then attacks in place; archers and casters keep their seats (2026-12-11)', () => {
  const started = emptyScene('p1')
  const view = render(<FightScene party={resting} width={360} scene={started} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  const home = { x: byKey('member-c1').x, y: byKey('member-c1').y }
  view.rerender(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  const monster = byKey('monster-m1')
  const walker = byKey('member-c1')
  // Its spot is next to the monster, on the party's side of it.
  expect(monster.x - walker.x).toBeGreaterThan(0)
  expect(Math.hypot(walker.x - monster.x, walker.y - monster.y)).toBeLessThanOrEqual(48)
  // It sets out from home at a walking pace, not in a 160 ms dash.
  expect(walker.motion).toMatchObject({ fromX: home.x, fromY: home.y, targetX: walker.x, targetY: walker.y })
  expect(walker.motion!.attackAtMs - walker.motion!.startedAtMs).toBeCloseTo(Math.hypot(walker.x - home.x, walker.y - home.y) / 0.35, -1)
  expect(walker.walkFacing).toBe(walker.motion!.targetX < walker.motion!.fromX ? 2 : 6)
  // The archer and the caster have their seat too, further from the edge of the fight than the fighter.
  const seats = ['c2', 'c3'].map((id) => ({ x: byKey(`member-${id}`).x, y: byKey(`member-${id}`).y }))
  for (const seat of seats) expect(seat.x).toBeLessThanOrEqual(walker.x)
  // Later swings at the same monster: no walk, the attack plays where it stands.
  fixture.nowMs = 3000
  const later = applyEvent(scene(), { kind: 'attack', atMs: 0, partyId: 'p1', sourceId: 'c1', targetId: 'm1', damage: 10, targetHp: 70, outcome: 'hit', hits: 1, leftHandDamage: 0, killed: false }, ctx, 3000)
  view.rerender(<FightScene party={party} width={360} scene={later} wakes={0} drop={() => {}} />)
  expect(byKey('member-c1').motion).toBeUndefined()
  expect({ x: byKey('member-c1').x, y: byKey('member-c1').y }).toEqual({ x: walker.x, y: walker.y })
  expect(byKey('member-c1').group).toBe('attack2')
  expect(['c2', 'c3'].map((id) => ({ x: byKey(`member-${id}`).x, y: byKey(`member-${id}`).y }))).toEqual(seats)
})

const firstHit = (nowMs: number, damage = 10) => applyEvent(
  applyEvent(emptyScene('p1'), { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: party.location, monsters: [{ id: 'm1', mobId: 1002 }] }, ctx, 1000),
  { kind: 'attack', atMs: 0, partyId: 'p1', sourceId: 'c1', targetId: 'm1', damage, targetHp: 100 - damage, outcome: 'hit', hits: 1, leftHandDamage: 0, killed: false }, ctx, nowMs
)

it('plays the first swing on a new target when the walker arrives, not during the walk (fix round 1, I2)', () => {
  vi.useFakeTimers()
  try {
    const started = emptyScene('p1')
    const view = render(<FightScene party={resting} width={360} scene={started} wakes={0} drop={() => {}} />)
    const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
    view.rerender(<FightScene party={party} width={360} scene={firstHit(1000)} wakes={0} drop={() => {}} />)
    // Both walk: the fighter to its place and the monster in from the right. The blow waits for the later one.
    const arrive = Math.max(byKey('member-c1').motion!.untilMs, byKey('monster-m1').motion!.untilMs)
    // The swing began (at 1000) before the walk is over; it starts on arrival instead.
    expect(arrive).toBeGreaterThan(1100)
    expect(byKey('member-c1')).toMatchObject({ group: 'attack2', startedAtMs: arrive })
    fixture.nowMs = arrive - 10
    view.rerender(<FightScene party={party} width={360} scene={firstHit(1000)} wakes={1} drop={() => {}} />)
    expect(byKey('member-c1')).toMatchObject({ group: 'attack2', startedAtMs: arrive })
    // On arrival the picture is made again by itself: the walk is dropped and the swing plays in full.
    fixture.nowMs = arrive + 100
    act(() => { vi.advanceTimersByTime(arrive - 1000 + 100) })
    expect(byKey('member-c1').motion).toBeUndefined()
    expect(byKey('member-c1')).toMatchObject({ group: 'attack2', startedAtMs: arrive })
    fixture.nowMs = arrive + 450
    act(() => { vi.advanceTimersByTime(400) })
    expect(byKey('member-c1').group).toBe('ready')
  } finally {
    vi.useRealTimers()
  }
})

it("holds the first hit's damage number and hit flash until the walker arrives; later hits show at once (fix round 1)", () => {
  vi.useFakeTimers()
  try {
    fixture.showNumbers = true
    const started = emptyScene('p1')
    const view = render(<FightScene party={resting} width={360} scene={started} wakes={0} drop={() => {}} />)
    const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
    fixture.numbers = []
    view.rerender(<FightScene party={party} width={360} scene={firstHit(1000)} wakes={0} drop={() => {}} />)
    // Both walk: the fighter to its place and the monster in from the right. The blow waits for the later one.
    const arrive = Math.max(byKey('member-c1').motion!.untilMs, byKey('monster-m1').motion!.untilMs)
    expect(fixture.numbers).toEqual([])
    expect(byKey('monster-m1').effect?.hitAtMs).toBe(arrive)
    // Bounded to the walk: it shows once the walker is there.
    fixture.nowMs = arrive + 20
    act(() => { vi.advanceTimersByTime(arrive - 1000 + 20) })
    expect(fixture.numbers).not.toHaveLength(0)
    expect(byKey('monster-m1').effect?.hitAtMs).toBe(arrive)
    // A later swing in place: no walk, no hold.
    fixture.numbers = []
    const later = applyEvent(firstHit(1000), { kind: 'attack', atMs: 0, partyId: 'p1', sourceId: 'c1', targetId: 'm1', damage: 10, targetHp: 80, outcome: 'hit', hits: 1, leftHandDamage: 0, killed: false }, ctx, arrive + 600)
    fixture.nowMs = arrive + 600
    view.rerender(<FightScene party={party} width={360} scene={later} wakes={2} drop={() => {}} />)
    expect(fixture.numbers).toHaveLength(2)
    expect(byKey('monster-m1').effect?.hitAtMs).toBe(arrive + 600)
  } finally {
    vi.useRealTimers()
  }
})

it('a melee member that falls mid-walk lies where it was drawn, not at its target spot (fix round 1, m2)', () => {
  const started = emptyScene('p1')
  const view = render(<FightScene party={resting} width={360} scene={started} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  view.rerender(<FightScene party={party} width={360} scene={firstHit(1000)} wakes={0} drop={() => {}} />)
  const motion = byKey('member-c1').motion!
  const midway = (motion.startedAtMs + motion.untilMs) / 2
  fixture.nowMs = midway
  const fallen = applyEvent(firstHit(1000), { kind: 'death', atMs: 0, partyId: 'p1', id: 'c1' }, ctx, midway)
  const without = { ...party, encounter: { players: [{ id: 'c1', hp: 0 }] } } as unknown as Party
  view.rerender(<FightScene party={without} width={360} scene={fallen} wakes={1} drop={() => {}} />)
  const lying = byKey('member-c1')
  expect(lying.group).toBe('die')
  expect(lying.motion).toBeUndefined()
  expect(lying.x).toBeCloseTo((motion.fromX + motion.targetX) / 2, 0)
})

it('keeps a melee member where it fought while the party looks for the next monster, and walks it home to rest', () => {
  const view = render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  const fought = { x: byKey('member-c1').x, y: byKey('member-c1').y }
  fixture.nowMs = 5000
  const killed = applyEvent(scene(), { kind: 'attack', atMs: 0, partyId: 'p1', sourceId: 'c1', targetId: 'm1', damage: 80, targetHp: 0, outcome: 'hit', hits: 1, leftHandDamage: 0, killed: true }, ctx, 3000)
  view.rerender(<FightScene party={party} width={360} scene={killed} wakes={1} drop={() => {}} />)
  expect({ x: byKey('member-c1').x, y: byKey('member-c1').y }).toEqual(fought)
  expect(byKey('member-c1').motion).toBeUndefined()
  view.rerender(<FightScene party={resting} width={360} scene={killed} wakes={2} drop={() => {}} />)
  const home = { x: byKey('member-c1').x, y: byKey('member-c1').y }
  expect(home.x).toBeLessThan(360 * 0.55)
  expect(byKey('member-c1').motion).toMatchObject({ fromX: fought.x, fromY: fought.y, targetX: home.x, targetY: home.y })
})

it('names a living monster under its HP bar, one line, clipped to its slot', () => {
  const made = scene()
  // Past the walk-in: the monster stands in its slot.
  fixture.nowMs = 2000
  render(<FightScene party={party} width={360} scene={made} wakes={0} drop={() => {}} />)
  const name = screen.getByTestId('monster-name-m1')
  expect(name.textContent).toBe('Poring')
  const bar = fixture.sprites.find((sprite) => sprite.key === 'monster-m1')!
  expect(name.style.width).toBe('96px')
  expect(name.style.left).toBe(`${bar.x - 48}px`)
  expect(name.style.top).toBe(`${bar.y + bar.bars!.top + 4}px`)
})

it('keeps the names of monsters at the edge inside the picture', () => {
  const made = applyEvent(emptyScene('p1'), { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: party.location, monsters: [1, 2, 3, 4, 5].map((at) => ({ id: `m${at}`, mobId: 1002 })) }, ctx, 1000)
  fixture.nowMs = 2000
  render(<FightScene party={party} width={320} scene={made} wakes={0} drop={() => {}} />)
  for (let at = 1; at <= 5; at++) {
    const { left, width } = screen.getByTestId(`monster-name-m${at}`).style
    expect(parseFloat(left)).toBeGreaterThanOrEqual(0)
    expect(parseFloat(left) + parseFloat(width)).toBeLessThanOrEqual(320)
  }
})

it("hides a monster's name while it walks in, and shows it once it reaches its slot (phase 2 fix 12)", () => {
  vi.useFakeTimers()
  try {
    render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
    expect(screen.queryByTestId('monster-name-m1')).toBeNull()
    fixture.nowMs = 2000
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.getByTestId('monster-name-m1').textContent).toBe('Poring')
  } finally {
    vi.useRealTimers()
  }
})

it('keeps names with reduce animations on', () => {
  fixture.reduceAnimations = true
  render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  expect(screen.getByTestId('monster-name-m1')).toBeTruthy()
})

it('removes motion and effects and freezes poses with reduce animations', () => {
  fixture.reduceAnimations = true
  render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  for (const sprite of fixture.sprites) {
    expect(sprite.motion).toBeUndefined()
    expect(sprite.effect).toBeUndefined()
    expect(sprite.frame).toBe(0)
    expect(sprite.bars).toBeDefined()
  }
})

it('anchors a counterattack number above the melee member at the hit position, rather than its empty home slot', () => {
  fixture.nowMs = 2000
  fixture.showNumbers = true
  const counter = applyEvent(scene(), { kind: 'attack', atMs: 0, partyId: 'p1', sourceId: 'm1', targetId: 'c1', outcome: 'hit', damage: 10, hits: 1, leftHandDamage: 0, targetHp: 80, killed: false }, ctx, 2000)
  render(<FightScene party={party} width={360} scene={counter} wakes={0} drop={() => {}} />)
  const member = fixture.sprites.find((sprite) => sprite.key === 'member-c1')!
  const taken = fixture.numbers.find((number) => number.kind === 'taken')!
  expect(Math.abs(taken.x - member.x)).toBeLessThanOrEqual(14)
  expect(taken.y).toBeCloseTo(member.y - 59.5)
})

it('drops a finished approach so the member faces its target again', () => {
  fixture.nowMs = 5000
  render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  const member = fixture.sprites.find((sprite) => sprite.key === 'member-c1')!
  expect(member.motion).toBeUndefined()
  expect(member.facing).toBe(6)
})

it('keeps sprite plans and bars when the encounter clock changes without a display event', () => {
  const snapshot = scene()
  const drop = () => {}
  const view = render(<FightScene party={party} width={360} scene={snapshot} wakes={0} drop={drop} />)
  const sprites = fixture.sprites
  const clockOnly = { ...party, members: [...party.members], encounter: { ...party.encounter, nowMs: 9000 } } as Party
  view.rerender(<FightScene party={clockOnly} width={360} scene={snapshot} wakes={0} drop={drop} />)
  expect(fixture.sprites).toBe(sprites)
})

it('re-arms the walk-in timer when it fires before the monster has arrived (phase 2 fix round 2)', () => {
  vi.useFakeTimers()
  try {
    render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
    // The sprite clock lags the timer: still walking when the first timer fires.
    fixture.nowMs = 1100
    act(() => { vi.advanceTimersByTime(600) })
    expect(screen.queryByTestId('monster-name-m1')).toBeNull()
    fixture.nowMs = 2000
    act(() => { vi.advanceTimersByTime(600) })
    expect(screen.getByTestId('monster-name-m1').textContent).toBe('Poring')
  } finally {
    vi.useRealTimers()
  }
})

it('shows on the minimap the map the party has reached on its way, not the one it set out from (phase 2 fix 13)', () => {
  const travelling = { ...party, location: 'prt_fild08', activity: { kind: 'travelling', route: ['prt_fild09', 'prt_fild10'], arriveAtMs: 1, to: 'map' } } as Party
  fixture.parties.p1 = travelling
  try {
    render(<FightScene party={travelling} width={360} scene={emptyScene('p1')} wakes={0} drop={() => {}} />)
    expect(fixture.minimap).toBe('prt_fild09')
  } finally {
    delete fixture.parties.p1
  }
})

it('removes nobody from the picture and moves nobody when reduce animations is on: the party stands home on the left', () => {
  fixture.reduceAnimations = true
  render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  const members = fixture.sprites.filter((sprite) => sprite.key.startsWith('member-'))
  expect(members).toHaveLength(3)
  for (const member of members) expect(member.x).toBeLessThan(360 * 0.55)
})

it('starts a number over a high target inside the picture, not above its top edge', () => {
  fixture.nowMs = 5000
  fixture.showNumbers = true
  render(<FightScene party={party} width={320} scene={scene()} wakes={0} drop={() => {}} />)
  expect(fixture.numbers.length).toBeGreaterThan(0)
  for (const { x, y } of fixture.numbers) {
    expect(y).toBeGreaterThanOrEqual(58)
    expect(x).toBeGreaterThanOrEqual(26)
    expect(x).toBeLessThanOrEqual(294)
  }
})

it('sends a melee member to the first monster as soon as the fight starts, before its first blow', () => {
  const view = render(<FightScene party={resting} width={360} scene={emptyScene('p1')} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  const home = byKey('member-c1').x
  const started = applyEvent(emptyScene('p1'), { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: party.location, monsters: [{ id: 'm1', mobId: 1002 }] }, ctx, 1000)
  view.rerender(<FightScene party={party} width={360} scene={started} wakes={0} drop={() => {}} />)
  expect(byKey('member-c1').motion).toMatchObject({ fromX: home, targetX: byKey('member-c1').x })
  expect(Math.hypot(byKey('member-c1').x - byKey('monster-m1').x, byKey('member-c1').y - byKey('monster-m1').y)).toBeLessThanOrEqual(48)
})

it('a kill with the first blow is struck beside the monster, not from the back', () => {
  const started = applyEvent(emptyScene('p1'), { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: party.location, monsters: [{ id: 'm1', mobId: 1002 }, { id: 'm2', mobId: 1002 }] }, ctx, 1000)
  const view = render(<FightScene party={party} width={360} scene={started} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  fixture.nowMs = 2000
  const hit = applyEvent(started, { kind: 'attack', atMs: 0, partyId: 'p1', sourceId: 'c1', targetId: 'm2', damage: 100, targetHp: 0, outcome: 'hit', hits: 1, leftHandDamage: 0, killed: true }, ctx, 2000)
  const killed = applyEvent(hit, { kind: 'death', atMs: 0, partyId: 'p1', id: 'm2' }, ctx, 2000)
  view.rerender(<FightScene party={party} width={360} scene={killed} wakes={0} drop={() => {}} />)
  expect(Math.hypot(byKey('member-c1').x - byKey('monster-m2').x, byKey('member-c1').y - byKey('monster-m2').y)).toBeLessThanOrEqual(48)
})

it('walks a monster in from beyond the right edge and stops it beside the ranged member it attacks', () => {
  const started = applyEvent(emptyScene('p1'), { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: party.location, monsters: [{ id: 'm1', mobId: 1002 }] }, ctx, 1000)
  const aimed = { ...started, monsters: started.monsters.map((one) => ({ ...one, targetId: 'c2' })) }
  render(<FightScene party={party} width={360} scene={aimed} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  const monster = byKey('monster-m1')
  expect(monster.motion!.fromX).toBeGreaterThan(360)
  expect(monster.motion!.startedAtMs).toBe(1000)
  expect(monster.walkFacing).toBe(0)
  expect(Math.hypot(monster.x - byKey('member-c2').x, monster.y - byKey('member-c2').y)).toBeLessThanOrEqual(80)
  expect(monster.x).toBeGreaterThan(byKey('member-c2').x)
})

it('a melee swing waits for its target too: nobody hits a monster that is still walking in', () => {
  render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  const arrives = byKey('monster-m1').motion!.untilMs
  expect(arrives).toBeGreaterThan(1000)
  expect(byKey('member-c1')).toMatchObject({ group: 'attack2', startedAtMs: arrives })
})

it('a monster that dies on its way falls where it is', () => {
  const view = render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  const { motion } = byKey('monster-m1')
  fixture.nowMs = (motion!.startedAtMs + motion!.untilMs) / 2
  view.rerender(<FightScene party={party} width={360} scene={applyEvent(scene(), { kind: 'death', atMs: 0, partyId: 'p1', id: 'm1' }, ctx, fixture.nowMs)} wakes={0} drop={() => {}} />)
  expect(byKey('monster-m1').motion).toBeUndefined()
  expect(byKey('monster-m1').x).toBeCloseTo((motion!.fromX + motion!.targetX) / 2, 0)
})

it('a fight the party was called away from leaves no monster standing in town', () => {
  for (const kind of ['restocking', 'idle', 'travelling']) {
    const away = { ...party, activity: { kind } } as Party
    render(<FightScene party={away} width={360} scene={scene()} wakes={0} drop={() => {}} />)
    expect(fixture.sprites.map((one) => one.key), kind).toEqual(['member-c1', 'member-c2', 'member-c3'])
    cleanup()
  }
})

it('nobody walks from kill to kill: the monster the party goes for next steps up to it (review of 2026-12-24)', () => {
  const start = (id: string, nowMs: number) => ({ ...applyEvent(emptyScene('p1'), { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: party.location, monsters: [{ id: 'm1', mobId: 1002 }, { id: 'm2', mobId: 1002 }, { id: 'm3', mobId: 1002 }] }, ctx, nowMs), focusId: id })
  const view = render(<FightScene party={party} width={360} scene={start('m1', 1000)} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  const stand = byKey('member-c1')
  fixture.nowMs = 4000
  const killed = { ...applyEvent(start('m1', 1000), { kind: 'death', atMs: 0, partyId: 'p1', id: 'm1' }, ctx, 4000), focusId: 'm3' }
  view.rerender(<FightScene party={party} width={360} scene={killed} wakes={0} drop={() => {}} />)
  expect(byKey('member-c1')).toMatchObject({ x: stand.x, y: stand.y })
  expect(byKey('member-c1').motion).toBeUndefined()
  expect(byKey('monster-m3').motion).toBeDefined()
  expect(Math.hypot(stand.x - byKey('monster-m3').x, stand.y - byKey('monster-m3').y)).toBeLessThanOrEqual(48)
})

const death = (id: string): Parameters<typeof applyEvent>[1] => ({ kind: 'death', atMs: 0, partyId: 'p1', id })
const spriteOf = (id: string) => fixture.sprites.find((sprite) => sprite.key === `member-${id}`)!
/** A party in which c2 has the given HP in its running fight. */
const withFighter = (hp: number) => ({ ...party, encounter: { players: [{ id: 'c1', hp: 90 }, { id: 'c2', hp }, { id: 'c3', hp: 60 }] } }) as unknown as Party
afterEach(() => { for (const id of Object.keys(fixture.parties)) delete fixture.parties[id] })

it.each([false, true])('a member who is down lies there with an empty bar although no event of its fall was seen (reduce animations: %s)', (reduce) => {
  fixture.reduceAnimations = reduce
  const standing = render(<FightScene party={withFighter(70)} width={360} scene={emptyScene('p1')} wakes={0} drop={() => {}} />)
  const upright = spriteOf('c2')
  expect(upright.group).toBe('idle')
  standing.unmount()
  render(<FightScene party={withFighter(0)} width={360} scene={emptyScene('p1')} wakes={0} drop={() => {}} />)
  expect(spriteOf('c2')).toMatchObject({ group: 'die', bars: { hp: 0 } })
  // Lifted like any fallen member, and the others stay on their feet.
  expect(spriteOf('c2').y).toBeLessThan(upright.y)
  expect(['c1', 'c3'].map((id) => spriteOf(id).group)).toEqual(['idle', 'idle'])
})

it('stays down when the next fight begins without it, and gets up when the game says so', () => {
  const fight = scene()
  const view = render(<FightScene party={withFighter(0)} width={360} scene={fight} wakes={0} drop={() => {}} />)
  expect(spriteOf('c2')).toMatchObject({ group: 'die', bars: { hp: 0 } })
  const fallen = applyEvent(fight, death('c2'), ctx, 1000)
  view.rerender(<FightScene party={withFighter(70)} width={360} scene={fallen} wakes={0} drop={() => {}} />)
  expect(spriteOf('c2').group).not.toBe('die')
  expect(spriteOf('c2').bars).toMatchObject({ hp: 70 })
})

it('goes by the party the store holds now, not by the one it was last given', () => {
  // Encounter updates alone do not hand it a new party (samePicture), so its own can be an old one.
  fixture.parties.p1 = withFighter(0)
  render(<FightScene party={withFighter(70)} width={360} scene={emptyScene('p1')} wakes={0} drop={() => {}} />)
  expect(spriteOf('c2').group).toBe('die')
})
