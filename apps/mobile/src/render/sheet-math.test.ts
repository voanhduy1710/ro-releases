import type { SheetAction, SheetFrame, SheetJson } from '@ro-idle/game-data'
import { describe, expect, it } from 'vitest'
import { haveRealSheets, readSheet, skipReason } from './real-sheets.ts'
import {
  actionLengthMs,
  defaultMode,
  frameIndexAt,
  headOffset,
  hitFrameMs,
  isStill,
  layerMatrix,
  pickAction
} from './sheet-math.ts'

function must(sheet: SheetJson, group: string, facing: number): SheetAction {
  const action = pickAction(sheet, group, facing)
  if (!action) throw new Error(`${sheet.name} has no ${group} facing ${facing}`)
  return action
}

describe('layerMatrix', () => {
  it('fills in the defaults a short layer leaves off', () => {
    expect(layerMatrix([0, -1, -24])).toEqual({
      x: -1,
      y: -24,
      mirror: false,
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 0,
      tint: [1, 1, 1, 1]
    })
  })

  it('reads mirror, scale, rotation and tint', () => {
    const placed = layerMatrix([8, 11, -13, 1, 0.63, 0.5, 90, 'ff80001e'])
    expect(placed).toMatchObject({ mirror: true, scaleX: 0.63, scaleY: 0.5, rotationDeg: 90 })
    expect(placed.tint[0]).toBe(1)
    expect(placed.tint[1]).toBeCloseTo(128 / 255)
    expect(placed.tint[2]).toBe(0)
    expect(placed.tint[3]).toBeCloseTo(30 / 255)
  })
})

describe('headOffset', () => {
  it('is body anchor minus head anchor', () => {
    const body: SheetFrame = { layers: [], anchors: [[1, -56]] }
    const head: SheetFrame = { layers: [], anchors: [[0, -60]] }
    expect(headOffset(body, head)).toEqual({ x: 1, y: 4 })
  })

  it('is null when a frame has no anchor', () => {
    expect(headOffset({ layers: [] }, { layers: [], anchors: [[0, 0]] })).toBeNull()
  })
})

describe('frame timing', () => {
  const twelve: SheetAction = {
    group: 'attack',
    directions: [0],
    delayMs: 62.5,
    frames: Array.from({ length: 12 }, () => ({ layers: [] }))
  }

  it('stretches an action to the given duration', () => {
    expect(frameIndexAt(twelve, 300, 'once', 600)).toBe(6)
    expect(frameIndexAt(twelve, 599, 'once', 600)).toBe(11)
    expect(frameIndexAt(twelve, 600, 'loop', 600)).toBe(0)
  })

  it('shows frame 0 before the start, and when the clock went backwards', () => {
    expect(frameIndexAt(twelve, -500, 'loop')).toBe(0)
    expect(frameIndexAt(twelve, -500, 'once')).toBe(0)
  })

  it('survives a zero delay and a zero duration', () => {
    expect(frameIndexAt({ ...twelve, delayMs: 0 }, 100, 'once')).toBe(11)
    expect(frameIndexAt(twelve, 100, 'loop', 0)).toBe(0)
  })

  it('uses the middle of the action when no frame is marked as the hit', () => {
    const sheet = { sounds: ['step.wav'] } as SheetJson
    expect(hitFrameMs(sheet, twelve)).toBe(375)
    expect(hitFrameMs(sheet, twelve, 600)).toBe(300)
  })

  it('loops idle and walk, plays attack and die once', () => {
    expect(defaultMode('idle')).toBe('loop')
    expect(defaultMode('walk')).toBe('loop')
    expect(defaultMode('attack')).toBe('once')
    expect(defaultMode('die')).toBe('once')
  })
})

describe.skipIf(!haveRealSheets)(`real sheets (${haveRealSheets ? 'found' : skipReason})`, () => {
  const anubis = haveRealSheets ? readSheet('monsters/ANUBIS') : (null as never)
  const swordman = haveRealSheets ? readSheet('players/Swordman_m') : (null as never)

  it('finds an action by group and facing, and null for one the sheet lacks', () => {
    expect(must(anubis, 'attack', 0).frames).toHaveLength(12)
    expect(pickAction(anubis, 'extra9', 0)).toBeNull()
    expect(pickAction(anubis, 'idle', 3)).toBeNull()
  })

  it('loops idle and holds the last frame of die', () => {
    expect(frameIndexAt(must(anubis, 'idle', 0), 62.5 * 7 + 10, 'loop')).toBe(0)
    expect(frameIndexAt(must(anubis, 'die', 0), 99999, 'once')).toBe(22)
  })

  it('times the hit from the frame marked atk', () => {
    const attack = must(anubis, 'attack', 0)
    expect(hitFrameMs(anubis, attack)).toBe(62.5 * 8)
    expect(hitFrameMs(anubis, attack, 600)).toBe(400)
    expect(actionLengthMs(attack)).toBe(750)
  })

  it('joins the Swordman body to a head', () => {
    const bodyFrame = must(swordman, 'idle', 0).frames[0]!
    expect(headOffset(bodyFrame, { layers: [], anchors: [[0, -60]] })).toEqual({ x: 1, y: 4 })
  })

  it('treats a player idle as a still picture, a monster idle as an animation', () => {
    expect(isStill(swordman, 'idle')).toBe(true)
    expect(isStill(swordman, 'sit')).toBe(true)
    expect(isStill(swordman, 'attack1')).toBe(false)
    expect(isStill(anubis, 'idle')).toBe(false)
  })
})
