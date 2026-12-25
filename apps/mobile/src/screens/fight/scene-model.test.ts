import type { Encounter, GameEvent } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import type { FeedEntry } from '../../store/feed.ts'
import {
  type Scene,
  type SceneContext,
  DEATH_LINGER_MS,
  MONSTER_DIE_MS,
  NUMBER_LIFE_MS,
  applyEvent,
  dropNumber,
  memberPose,
  emptyScene,
  monsterShown,
  nextWakeMs,
  poseAt,
  pruneScene,
  syncScene
} from './scene-model.ts'

const ctx: SceneContext = {
  mobHp: () => 50,
  mobAttackMs: () => 500,
  mobHurtMs: () => 300,
  swingMs: () => 548,
  attackGroup: () => 'attack2'
}

const start: GameEvent = { kind: 'encounterStart', atMs: 0, partyId: 'p1', map: 'prt_fild08', monsters: [{ id: 'm1', mobId: 1002 }, { id: 'm2', mobId: 1002 }] }
const hit = (over: Partial<Extract<GameEvent, { kind: 'attack' }>> = {}): GameEvent => ({
  kind: 'attack', atMs: 10, partyId: 'p1', sourceId: 'c1', targetId: 'm1', outcome: 'hit', damage: 37, hits: 1, leftHandDamage: 0, targetHp: 13, killed: false, ...over
})

function play(events: GameEvent[], nowMs = 1000): Scene {
  return events.reduce((scene, event) => applyEvent(scene, event, ctx, nowMs), emptyScene('p1'))
}

describe('applyEvent', () => {
  it('plays every swing in place: melee is marked to stand next to its target, ranged and casters are not (2026-12-11)', () => {
    const scene = play([start, hit()])
    expect(scene.members.c1).toMatchObject({ melee: true, targetId: 'm1' })
    expect(scene.members.c1).not.toHaveProperty('motion')
    const again = applyEvent(scene, hit(), ctx, 1100)
    expect(again.members.c1?.pose).toMatchObject({ startedAtMs: 1100 })
    const ranged = applyEvent(scene, hit(), { ...ctx, staysAtRange: () => true }, 1100)
    expect(ranged.members.c1?.melee).toBe(false)
    expect(scene.monsters[0]?.enteredAtMs).toBe(1000)
  })
  it('keeps a caster home on an instant skill and on a cast, by its class like a basic attack (fix round 1, I1)', () => {
    const caster = { ...ctx, staysAtRange: (id: string) => id === 'c3' }
    const instant: GameEvent = { kind: 'skillDamage', atMs: 10, partyId: 'p1', sourceId: 'c3', targetId: 'm1', skillId: 14, outcome: 'hit', damage: 30, hits: 1, targetHp: 20, killed: false } as GameEvent
    const started = applyEvent(emptyScene('p1'), start, caster, 1000)
    expect(applyEvent(started, instant, caster, 1000).members.c3?.melee).toBe(false)
    const cast: GameEvent = { kind: 'castStart', atMs: 10, partyId: 'p1', sourceId: 'c3', targetId: 'm1', skillId: 14, level: 1, castMs: 700 }
    expect(applyEvent(started, cast, caster, 1000).members.c3?.melee).toBe(false)
    // A melee member's instant skill swings where it stands, next to its monster.
    expect(applyEvent(started, { ...instant, sourceId: 'c1' } as GameEvent, caster, 1000).members.c1?.melee).toBe(true)
  })

  it('remembers who dealt a number, so the screen can hold it while that member walks up (fix round 1)', () => {
    expect(play([start, hit()]).numbers[0]).toMatchObject({ sourceId: 'c1', targetId: 'm1' })
  })

  it('puts the monsters of an encounter on screen at full HP', () => {
    const scene = play([start])
    expect(scene.monsters.map((m) => [m.id, m.hp, m.maxHp])).toEqual([['m1', 50, 50], ['m2', 50, 50]])
  })

  it('makes the character swing for its swing time, flinches the monster and shows the damage', () => {
    const scene = play([start, hit()])
    expect(scene.members.c1?.pose).toMatchObject({ group: 'attack2', startedAtMs: 1000, durationMs: 548, untilMs: 1548 })
    expect(scene.monsters[0]).toMatchObject({ hp: 13, pose: { group: 'hurt', durationMs: 300 } })
    expect(scene.numbers).toEqual([{ id: 1, kind: 'normal', value: 37, targetId: 'm1', sourceId: 'c1', startedAtMs: 1000 }])
  })

  it('shows a critical as a critical number', () => {
    expect(play([start, hit({ outcome: 'critical', damage: 90 })]).numbers[0]).toMatchObject({ kind: 'critical', value: 90 })
  })

  it('shows a perfect dodge as a miss, and a miss does not make the monster flinch', () => {
    const scene = play([start, hit({ outcome: 'perfectDodge', damage: 0, targetHp: 50 })])
    expect(scene.numbers[0]).toMatchObject({ kind: 'miss', targetId: 'm1' })
    expect(scene.monsters[0]?.pose).toBeNull()
  })

  it('makes a monster hurt the character: monster attack, character flinch, red number, lower HP', () => {
    const scene = play([start, hit({ sourceId: 'm1', targetId: 'c1', damage: 9, targetHp: 91 })])
    expect(scene.monsters[0]?.pose).toMatchObject({ group: 'attack', durationMs: 500 })
    expect(scene.members.c1).toMatchObject({ hp: 91, pose: { group: 'hurt' } })
    expect(scene.numbers[0]).toMatchObject({ kind: 'taken', value: 9, targetId: 'c1' })
  })

  it('gives a monster that dies the die action, hides it after the animation and drops it with its last number', () => {
    const killed = play([start, hit({ damage: 13, targetHp: 0, killed: true }), { kind: 'death', atMs: 10, partyId: 'p1', id: 'm1' }])
    const dying = killed.monsters[0]!
    expect(dying).toMatchObject({ hp: 0, pose: { group: 'die' }, removeAtMs: 1000 + MONSTER_DIE_MS })
    expect(monsterShown(dying, 1000 + MONSTER_DIE_MS - 1)).toBe(true)
    expect(monsterShown(dying, 1000 + MONSTER_DIE_MS)).toBe(false)
    expect(pruneScene(killed, 1000 + MONSTER_DIE_MS).monsters.map((m) => m.id)).toEqual(['m1', 'm2'])
    expect(pruneScene(killed, 1000 + MONSTER_DIE_MS + NUMBER_LIFE_MS).monsters.map((m) => m.id)).toEqual(['m2'])
  })

  it('does not make a monster that is killed flinch', () => {
    const scene = play([start, hit({ damage: 13, targetHp: 0, killed: true })])
    expect(scene.monsters[0]?.pose).toBeNull()
  })

  it('keeps a dead character down until the party sets out, and stands the party up for the next fight', () => {
    const dead = play([start, { kind: 'death', atMs: 5, partyId: 'p1', id: 'c1' }])
    expect(dead.members.c1).toMatchObject({ hp: 0 })
    expect(poseAt(dead.members.c1?.pose ?? null, 'idle', 1e9).group).toBe('die')
    expect(applyEvent(dead, start, ctx, 2000).members.c1?.pose).toBeNull()
  })

  it('stands a revived member up with the HP it was given', () => {
    const dead = play([start, { kind: 'death', atMs: 5, partyId: 'p1', id: 'c1' }])
    const up = applyEvent(dead, { kind: 'revived', atMs: 9, partyId: 'p1', sourceId: 'c2', characterId: 'c1', hp: 21, sp: 4 }, ctx, 2000)
    expect(up.members.c1).toMatchObject({ hp: 21, sp: 4, pose: null })
  })

  it('plays a cast for its cast time and does not swing when the skill lands at the end of it', () => {
    const cast = play([start, { kind: 'castStart', atMs: 0, partyId: 'p1', sourceId: 'c1', targetId: 'm1', skillId: 19, level: 1, castMs: 700 }])
    expect(cast.members.c1).toMatchObject({ skillId: 19, pose: { group: 'cast', durationMs: 700, untilMs: 1700 } })
    const landed = applyEvent(cast, { kind: 'skillDamage', atMs: 0, partyId: 'p1', sourceId: 'c1', targetId: 'm1', skillId: 19, outcome: 'hit', damage: 60, hits: 1, targetHp: 0, killed: true }, ctx, 1700)
    expect(landed.members.c1?.pose?.group).toBe('cast')
    expect(landed.numbers[0]).toMatchObject({ kind: 'normal', value: 60 })
  })

  it('swings for a skill with no cast time, and a cancelled cast ends the pose', () => {
    const bash = play([start, { kind: 'skillDamage', atMs: 0, partyId: 'p1', sourceId: 'c1', targetId: 'm1', skillId: 5, outcome: 'hit', damage: 80, hits: 1, targetHp: 0, killed: false }])
    expect(bash.members.c1?.pose?.group).toBe('attack2')
    const cancelled = applyEvent(
      applyEvent(bash, { kind: 'castStart', atMs: 0, partyId: 'p1', sourceId: 'c1', targetId: 'm1', skillId: 19, level: 1, castMs: 700 }, ctx, 1100),
      { kind: 'castCancel', atMs: 0, partyId: 'p1', sourceId: 'c1', skillId: 19 },
      ctx,
      1200
    )
    expect(cancelled.members.c1?.pose).toBeNull()
  })

  it('takes HP and SP from potions, heals and rests, with a green number for what was gained', () => {
    const scene = play([
      { kind: 'itemUsed', atMs: 0, partyId: 'p1', characterId: 'c1', itemId: 501, hpGained: 45, spGained: 0, hp: 80, sp: 10, left: 4 },
      { kind: 'regen', atMs: 0, partyId: 'p1', characterId: 'c1', hpGained: 4, spGained: 1, hp: 84, sp: 11 }
    ])
    expect(scene.members.c1).toMatchObject({ hp: 84, sp: 11 })
    expect(scene.numbers).toEqual([{ id: 1, kind: 'heal', value: 45, targetId: 'c1', startedAtMs: 1000 }])
  })

  it('clears the monsters when the party sets out and forgets event HP when the fight ends', () => {
    const fought = play([start, hit({ sourceId: 'm1', targetId: 'c1', damage: 9, targetHp: 91 })])
    expect(applyEvent(fought, { kind: 'encounterEnd', atMs: 0, partyId: 'p1', result: 'playersWon' }, ctx, 1100).members.c1?.hp).toBeNull()
    const left = applyEvent(fought, { kind: 'travelStarted', atMs: 0, partyId: 'p1', from: 'a', route: ['b'], to: 'town', arriveAtMs: 9, reason: 'restock', zeny: 0 }, ctx, 1100)
    expect(left.monsters).toEqual([])
  })

  it('lets a fallen member lie there a moment after the party sets out for town', () => {
    const dead = play([start, { kind: 'death', atMs: 5, partyId: 'p1', id: 'c1' }])
    const road = applyEvent(dead, { kind: 'travelStarted', atMs: 5, partyId: 'p1', from: 'a', route: ['b'], to: 'town', arriveAtMs: 9, reason: 'death', zeny: 0 }, ctx, 1000)
    expect(poseAt(road.members.c1?.pose ?? null, 'walk', 1000 + DEATH_LINGER_MS - 1).group).toBe('die')
    expect(poseAt(road.members.c1?.pose ?? null, 'walk', 1000 + DEATH_LINGER_MS).group).toBe('walk')
  })

  it('ignores an event kind it does not know', () => {
    const later = { kind: 'bossAppeared', atMs: 0, partyId: 'p1' } as unknown as GameEvent
    const scene = play([start])
    expect(applyEvent(scene, later, ctx, 1000)).toBe(scene)
  })
})

describe('poseAt, nextWakeMs, dropNumber', () => {
  it('shows the event action while it runs and the resting pose after', () => {
    const scene = play([start, hit()])
    const pose = scene.members.c1?.pose ?? null
    expect(poseAt(pose, 'ready', 1100).group).toBe('attack2')
    expect(poseAt(pose, 'ready', 1548).group).toBe('ready')
  })

  it('names the next moment something changes by itself', () => {
    const scene = play([start, hit()])
    expect(nextWakeMs(scene, 1000)).toBe(1300)
    expect(nextWakeMs(emptyScene('p1'), 1000)).toBeNull()
  })

  it('drops a faded number by id', () => {
    const scene = play([start, hit()])
    expect(dropNumber(scene, 1).numbers).toEqual([])
    expect(dropNumber(scene, 99)).toBe(scene)
  })
})

describe('a fall ends when the town heals the member', () => {
  const death: GameEvent = { kind: 'death', atMs: 5, partyId: 'p1', id: 'c1' }
  const regen = (hp: number): GameEvent => ({ kind: 'regen', atMs: 9, partyId: 'p1', characterId: 'c1', hpGained: hp, spGained: 0, hp, sp: 4 })
  const leave = { kind: 'travelStarted', atMs: 9, partyId: 'p1', from: 'prontera', route: ['prt_fild08'], to: 'map', arriveAtMs: 60_000 } as unknown as GameEvent

  it('so it does not lie down once more when its party sets out', () => {
    expect(play([start, death, regen(40)]).members.c1).toMatchObject({ hp: 40, pose: null })
    expect(play([start, death, regen(40), leave]).members.c1?.pose).toBeNull()
    expect(play([start, death, leave]).members.c1?.pose).toMatchObject({ group: 'die', untilMs: 1000 + DEATH_LINGER_MS })
  })

  it('but SP coming back or a swing being played changes nothing', () => {
    expect(play([start, death, regen(0)]).members.c1?.pose?.group).toBe('die')
    expect(play([start, hit(), regen(40)]).members.c1?.pose?.group).toBe('attack2')
  })
})

describe('memberPose: the pose of a member who is down or up', () => {
  const member = (events: GameEvent[]) => play([start, ...events]).members.c1
  const death: GameEvent = { kind: 'death', atMs: 5, partyId: 'p1', id: 'c1' }
  const groupOf = (one: ReturnType<typeof member>, down: boolean, nowMs = 1000) => poseAt(memberPose(one, down), 'idle', nowMs).group

  it('lays down whoever is down, also without an event of the fall or with an old pose still playing', () => {
    expect(groupOf(undefined, true)).toBe('die')
    expect(groupOf(member([]), true)).toBe('die')
    expect(groupOf(member([hit()]), true)).toBe('die')
    expect(groupOf(undefined, true, 1e9)).toBe('die')
  })

  it('keeps the moment of a fall that was seen, and is the same object every time', () => {
    expect(memberPose(member([death]), true)).toMatchObject({ group: 'die', startedAtMs: 1000 })
    expect(memberPose(undefined, true)).toBe(memberPose(undefined, true))
  })

  it('stands up whoever is up, also when the scene missed it; a swing goes on', () => {
    expect(groupOf(member([death]), false)).toBe('idle')
    expect(groupOf(member([hit()]), false)).toBe('attack2')
    expect(memberPose(undefined, false)).toBeNull()
  })

  it('still lets one that fell lie a moment before the party sets out', () => {
    const leaving = member([death, { kind: 'travelStarted', atMs: 6, partyId: 'p1', from: 'prt_fild08', route: ['prontera'], to: 'town', arriveAtMs: 60_000 } as unknown as GameEvent])
    expect(groupOf(leaving, false, 1000 + DEATH_LINGER_MS - 1)).toBe('die')
    expect(groupOf(leaving, false, 1000 + DEATH_LINGER_MS)).toBe('idle')
  })
})

describe('syncScene', () => {
  const entry = (seq: number, event: GameEvent): FeedEntry => ({ seq, atMs: event.atMs, event })
  const encounter = {
    monsters: [{ id: 'm3', mobId: 1002, hp: 20 }],
    players: [{ id: 'c1', hp: 70, sp: 5 }]
  } as unknown as Encounter

  it('does not replay old events on the first look: it starts from the fight in progress', () => {
    const scene = syncScene(emptyScene('p1'), [entry(7, start), entry(8, hit())], 'p1', encounter, ctx, 1000)
    expect(scene.lastSeq).toBe(8)
    expect(scene.numbers).toEqual([])
    expect(scene.monsters.map((m) => [m.id, m.hp])).toEqual([['m3', 20]])
    expect(scene.members.c1).toMatchObject({ hp: 70, sp: 5 })
  })

  it('plays only the events it has not seen', () => {
    const first = syncScene(emptyScene('p1'), [entry(1, start)], 'p1', null, ctx, 1000)
    const second = syncScene(first, [entry(1, start), entry(2, hit())], 'p1', null, ctx, 1100)
    expect(second.numbers).toHaveLength(1)
    expect(syncScene(second, [entry(1, start), entry(2, hit())], 'p1', null, ctx, 1200)).toBe(second)
  })

  it('takes the scene anew from the game when the feed was emptied (time away, the app opened)', () => {
    const before = syncScene(emptyScene('p1'), [entry(1, start), entry(2, hit())], 'p1', { ...encounter, monsters: [] }, ctx, 1000)
    const away = syncScene({ ...before, monsters: play([start]).monsters }, [], 'p1', null, ctx, 2000)
    expect(away).toMatchObject({ lastSeq: 2, monsters: [], members: {}, numbers: [] })
    expect(syncScene(before, [], 'p1', encounter, ctx, 2000).monsters.map((m) => m.id)).toEqual(['m3'])
    // The next event follows on: nothing is skipped and nothing counts as missed.
    expect(syncScene(away, [entry(3, start)], 'p1', null, ctx, 2100).monsters).toHaveLength(2)
  })

  it('starts over when events were dropped in between (time away) or the party changed', () => {
    const first = syncScene(emptyScene('p1'), [entry(1, start)], 'p1', null, ctx, 1000)
    expect(syncScene(first, [entry(40, hit())], 'p1', null, ctx, 1100).numbers).toEqual([])
    expect(syncScene(first, [entry(2, hit())], 'p2', null, ctx, 1100).partyId).toBe('p2')
  })
})

describe('monsters and whom they go for', () => {
  const joined: GameEvent = { kind: 'monsterJoined', atMs: 20, partyId: 'p1', combatantId: 'm3', mobId: 1002, arrivesAtMs: 900, why: 'assist' }

  it('shows a monster that joins the fight: it comes in like the others', () => {
    const scene = play([start, joined], 1000)
    expect(scene.monsters.map((one) => one.id)).toEqual(['m1', 'm2', 'm3'])
    expect(scene.monsters[2]).toMatchObject({ mobId: 1002, hp: 50, maxHp: 50, enteredAtMs: 1000 })
    expect(applyEvent(scene, joined, ctx, 1100).monsters).toHaveLength(3)
  })

  it('knows the target of each monster from the running fight, before its first blow', () => {
    const encounter = { nowMs: 0, next: { m1: 2100 }, players: [], monsters: [{ id: 'm1', mobId: 1002, hp: 50, targetId: 'c2' }, { id: 'm2', mobId: 1002, hp: 50 }] } as unknown as Encounter
    const feed = [start].map((event, at): FeedEntry => ({ seq: at + 1, event }) as FeedEntry)
    const scene = syncScene({ ...emptyScene('p1'), lastSeq: 0 }, feed, 'p1', encounter, ctx, 1000)
    expect(scene.monsters[0]).toMatchObject({ targetId: 'c2', walkMs: 1600 })
    expect(scene.monsters[1]?.targetId ?? null).toBeNull()
    expect(syncScene(emptyScene('p1'), feed, 'p1', encounter, ctx, 1000).monsters[0]).toMatchObject({ targetId: 'c2' })
  })

  it('a blow of a monster names its target too', () => {
    expect(play([start, hit({ sourceId: 'm1', targetId: 'c1' })]).monsters[0]?.targetId).toBe('c1')
  })
})
