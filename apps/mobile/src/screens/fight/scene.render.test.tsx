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
  const data = { mob: () => ({ aegisName: 'PORING', name: 'Poring', size: 'Small' }) }
  return { gameStore: { getState: () => ({ state }) }, useGame: (selector: (store: unknown) => unknown) => selector({ state, data }) }
})
vi.mock('../../ui/preferences.ts', () => ({ useVisualPreferences: () => ({ reduceAnimations: fixture.reduceAnimations, damageNumbers: fixture.showNumbers }) }))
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
function scene() {
  let result = applyEvent(emptyScene('p1'), { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: party.location, monsters: [{ id: 'm1', mobId: 1002 }] }, ctx, 1000)
  for (const id of ['c1', 'c2']) result = applyEvent(result, { kind: 'attack', atMs: 0, partyId: 'p1', sourceId: id, targetId: 'm1', damage: 10, targetHp: 80, outcome: 'critical', hits: 1, leftHandDamage: 0, killed: false }, ctx, 1000)
  result = applyEvent(result, { kind: 'castStart', atMs: 0, partyId: 'p1', sourceId: 'c3', targetId: 'm1', skillId: 19, level: 1, castMs: 900 }, ctx, 1000)
  return applyEvent(result, { kind: 'skillUsed', atMs: 0, partyId: 'p1', sourceId: 'c3', skillId: 19, level: 1, hp: 25, sp: 5 } as Parameters<typeof applyEvent>[1], ctx, 1000)
}
afterEach(() => { cleanup(); fixture.reduceAnimations = false; fixture.nowMs = 1000; fixture.showNumbers = false; fixture.numbers = [] })

it('shows event HP/SP with state fallback, melee motion, a stationary archer/caster and critical/cast effects', () => {
  render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  const byKey = (key: string) => fixture.sprites.find((sprite) => sprite.key === key)!
  expect(byKey('member-c1').bars).toMatchObject({ hp: 90, sp: 40, maxHp: 100, maxSp: 50 })
  expect(byKey('member-c3').bars).toMatchObject({ hp: 25, sp: 5 })
  expect(byKey('member-c1').motion?.attackAtMs).toBe(1160)
  expect(byKey('member-c1').facing).toBe(4)
  expect(byKey('member-c1').walkFacing).toBe(byKey('member-c1').motion!.targetX < byKey('member-c1').x ? 2 : 6)
  expect(byKey('member-c2').motion).toBeUndefined()
  expect(byKey('member-c3').motion).toBeUndefined()
  expect(byKey('member-c3').effect?.castUntilMs).toBe(1900)
  expect(byKey('monster-m1').effect?.heavy).toBe(true)
  expect(byKey('monster-m1').bars).toMatchObject({ hp: 80, maxHp: 100 })
})

it('names a living monster under its HP bar, one line, clipped to its slot', () => {
  const made = scene()
  // Past the 360 ms walk-in: the monster stands in its slot.
  fixture.nowMs = 1400
  render(<FightScene party={party} width={360} scene={made} wakes={0} drop={() => {}} />)
  const name = screen.getByTestId('monster-name-m1')
  expect(name.textContent).toBe('Poring')
  const bar = fixture.sprites.find((sprite) => sprite.key === 'monster-m1')!
  expect(name.style.width).toBe('180px')
  expect(name.style.top).toBe(`${106 + bar.bars!.top + 4}px`)
})

it('gives each of three monsters a third of the width plus one slot for its name', () => {
  const made = applyEvent(emptyScene('p1'), { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: party.location, monsters: [{ id: 'm1', mobId: 1002 }, { id: 'm2', mobId: 1002 }, { id: 'm3', mobId: 1002 }] }, ctx, 1000)
  fixture.nowMs = 1400
  render(<FightScene party={party} width={360} scene={made} wakes={0} drop={() => {}} />)
  for (const id of ['m1', 'm2', 'm3']) expect(screen.getByTestId(`monster-name-${id}`).style.width).toBe('90px')
})

it("hides a monster's name while it walks in, and shows it once it reaches its slot (phase 2 fix 12)", () => {
  vi.useFakeTimers()
  try {
    render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
    expect(screen.queryByTestId('monster-name-m1')).toBeNull()
    fixture.nowMs = 1360
    act(() => { vi.advanceTimersByTime(400) })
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
  fixture.nowMs = 1200
  fixture.showNumbers = true
  const counter = applyEvent(scene(), { kind: 'attack', atMs: 0, partyId: 'p1', sourceId: 'm1', targetId: 'c1', outcome: 'hit', damage: 10, hits: 1, leftHandDamage: 0, targetHp: 80, killed: false }, ctx, 1200)
  render(<FightScene party={party} width={360} scene={counter} wakes={0} drop={() => {}} />)
  expect(fixture.numbers.find((number) => number.kind === 'taken')).toMatchObject({ x: 144, y: 70.5 })
})

it('drops a finished approach so the member faces the monsters again', () => {
  fixture.nowMs = 5000
  render(<FightScene party={party} width={360} scene={scene()} wakes={0} drop={() => {}} />)
  const member = fixture.sprites.find((sprite) => sprite.key === 'member-c1')!
  expect(member.motion).toBeUndefined()
  expect(member.facing).toBe(4)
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
    fixture.nowMs = 1300
    act(() => { vi.advanceTimersByTime(400) })
    expect(screen.queryByTestId('monster-name-m1')).toBeNull()
    fixture.nowMs = 1400
    act(() => { vi.advanceTimersByTime(100) })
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
