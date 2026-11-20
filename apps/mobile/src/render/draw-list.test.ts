import { describe, expect, it } from 'vitest'
import { compileSprite, planSprite } from './draw-list.ts'
import { haveRealSheets, readSheet, skipReason } from './real-sheets.ts'

describe('planSprite without art', () => {
  it('gives the placeholder with the name when there is no sheet', () => {
    expect(planSprite({ sheet: null, label: 'Emperium', group: 'idle', facing: 0 })).toEqual({
      kind: 'placeholder',
      label: 'Emperium'
    })
  })
})

describe.skipIf(!haveRealSheets)(`real sheets (${haveRealSheets ? 'found' : skipReason})`, () => {
  const anubis = haveRealSheets ? readSheet('monsters/ANUBIS') : (null as never)
  const swordman = haveRealSheets ? readSheet('players/Swordman_m') : (null as never)
  const head = haveRealSheets ? readSheet('players/head_1_m') : (null as never)

  it('centres a plain layer on its position', () => {
    const compiled = compileSprite(anubis, 'idle', 0)!
    expect(compiled.frames).toHaveLength(7)
    const [x, y, width, height] = anubis.sprites[0]!
    expect(compiled.frames[0]).toEqual([
      {
        from: 'body',
        src: { x, y, width, height },
        dst: { x: -width / 2, y: -height / 2, width, height },
        x: -11,
        y: -77,
        rotationDeg: 0,
        scaleX: 1,
        scaleY: 1,
        tint: [1, 1, 1, 1]
      }
    ])
  })

  it('mirrors through a negative horizontal scale', () => {
    const op = compileSprite(anubis, 'idle', 7)!.frames[0]![0]!
    expect(op).toMatchObject({ x: 11, y: -77, scaleX: -1, scaleY: 1 })
  })

  it('keeps scale and alpha of the glow layers', () => {
    const glow = compileSprite(anubis, 'walk', 0)!.frames[0]![1]!
    expect(glow).toMatchObject({ x: -10, y: -13, scaleX: 0.63, scaleY: 0.63 })
    expect(glow.tint[3]).toBeCloseTo(0x1e / 255)
    const mirrored = compileSprite(anubis, 'walk', 7)!.frames[0]![1]!
    expect(mirrored.scaleX).toBe(-0.63)
  })

  it('draws the head after the body, moved by the two anchors', () => {
    const frame = compileSprite(swordman, 'attack1', 4, head)!.frames[0]!
    expect(frame.map((op) => op.from)).toEqual(['body', 'head'])
    // Body anchor (-11, -74) minus head anchor (-11, -74) is (0, 0); the head layer itself sits at (0, -68), mirrored.
    expect(frame[1]).toMatchObject({ x: 0, y: -68, scaleX: -1 })
  })

  it('moves the head when the anchors differ (hurt, front view)', () => {
    // Body anchor (13, -63) minus head anchor (13, -73) is (0, 10); the head layer sits at (-1, -68).
    const frame = compileSprite(swordman, 'hurt', 0, head)!.frames[0]!
    expect(frame[1]).toMatchObject({ from: 'head', x: -1, y: -58 })
  })

  it('shows only frame 0 of a player idle and sit', () => {
    expect(compileSprite(swordman, 'idle', 4, head)!.frames).toHaveLength(1)
    expect(compileSprite(swordman, 'sit', 4, head)!.frames).toHaveLength(1)
    expect(compileSprite(swordman, 'attack1', 4, head)!.frames).toHaveLength(5)
  })

  it('draws a body alone when no head is given', () => {
    expect(compileSprite(swordman, 'idle', 4)!.frames[0]!.every((op) => op.from === 'body')).toBe(true)
  })

  it('never points outside the sheet, for every action of the tested sheets', () => {
    for (const sheet of [anubis, swordman, readSheet('monsters/PORING')]) {
      for (const action of sheet.actions) {
        for (const facing of action.directions) {
          for (const frame of compileSprite(sheet, action.group, facing, head)!.frames) {
            for (const op of frame) {
              const owner = op.from === 'head' ? head : sheet
              expect(op.src.x + op.src.width).toBeLessThanOrEqual(owner.width)
              expect(op.src.y + op.src.height).toBeLessThanOrEqual(owner.height)
            }
          }
        }
      }
    }
  })

  it('falls back to idle for an action the sheet lacks, and to the placeholder for a facing it lacks', () => {
    const fallback = planSprite({ sheet: anubis, label: 'Anubis', group: 'extra9', facing: 0 })
    expect(fallback).toMatchObject({ kind: 'sprite', compiled: { mode: 'loop' } })
    expect(planSprite({ sheet: anubis, label: 'Anubis', group: 'idle', facing: 3 })).toEqual({
      kind: 'placeholder',
      label: 'Anubis'
    })
  })
})
