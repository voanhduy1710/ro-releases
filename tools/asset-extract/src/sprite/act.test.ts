import { describe, expect, it } from 'vitest'
import { GrfSet } from '../grf/grf-set.ts'
import { archiveNames, clientAvailable, clientDir } from '../paths.ts'
import { decodeAct } from './act.ts'

/** Builds a one-action, one-frame, one-layer file in the given version (0x200 … 0x205). */
function buildAct(version: number): Buffer {
  const parts: Buffer[] = []
  const int32 = (...values: number[]): void => {
    const buffer = Buffer.alloc(values.length * 4)
    values.forEach((value, index) => buffer.writeInt32LE(value, index * 4))
    parts.push(buffer)
  }
  const float = (value: number): void => {
    const buffer = Buffer.alloc(4)
    buffer.writeFloatLE(value)
    parts.push(buffer)
  }

  parts.push(Buffer.from('AC'), Buffer.from([version & 0xff, version >> 8]), Buffer.from([1, 0]), Buffer.alloc(10))
  int32(1) // frames in the action
  parts.push(Buffer.alloc(32))
  int32(2) // layers
  // Layer 1: x, y, sprite, mirror, colour, scale(s), rotation, type, (size)
  int32(-11, -77, 3, 1)
  parts.push(Buffer.from([10, 20, 30, 40]))
  float(1.5)
  if (version >= 0x204) float(0.5)
  int32(90, 1)
  if (version >= 0x205) int32(64, 64)
  // Layer 2: an empty slot (sprite −1), which the decoder leaves out.
  int32(0, 0, -1, 0)
  parts.push(Buffer.from([255, 255, 255, 255]))
  float(1)
  if (version >= 0x204) float(1)
  int32(0, 0)
  if (version >= 0x205) int32(0, 0)
  int32(0) // event of the frame
  if (version >= 0x203) {
    int32(1) // anchors
    int32(0, 4, -56, 0)
  }
  if (version >= 0x201) {
    int32(1)
    const name = Buffer.alloc(40)
    name.write('hit.wav')
    parts.push(name)
  }
  if (version >= 0x202) float(6)
  return Buffer.concat(parts)
}

describe('decodeAct', () => {
  it.each([0x200, 0x201, 0x202, 0x203, 0x204, 0x205])('reads version 0x%s', (version) => {
    const act = decodeAct(buildAct(version))
    expect(act.version).toBe(version)
    expect(act.actions).toHaveLength(1)
    const frame = act.actions[0]!.frames[0]!
    expect(frame.layers).toEqual([
      {
        x: -11,
        y: -77,
        sprite: 3,
        trueColour: true,
        mirror: true,
        color: [10, 20, 30, 40],
        scaleX: 1.5,
        scaleY: version >= 0x204 ? 0.5 : 1.5,
        rotation: 90
      }
    ])
    expect(frame.event).toBe(0)
    expect(frame.anchors).toEqual(version >= 0x203 ? [{ x: 4, y: -56, attribute: 0 }] : [])
    expect(act.events).toEqual(version >= 0x201 ? ['hit.wav'] : [])
    // Delays are stored in units of 25 ms; older versions have none and play at 4 units.
    expect(act.actions[0]!.delayMs).toBe(version >= 0x202 ? 150 : 100)
  })

  it('rejects files that are not animations', () => {
    expect(() => decodeAct(Buffer.from('SP0102'))).toThrow(/not an ACT/)
  })

  it.skipIf(!clientAvailable)('decodes Anubis: five action groups × eight directions, all with a delay', () => {
    const grf = GrfSet.open(clientDir, archiveNames)
    try {
      const act = decodeAct(grf.read('data\\sprite\\몬스터\\anubis.act'))
      expect(act.version).toBe(0x205)
      expect(act.actions).toHaveLength(5 * 8)
      for (const action of act.actions) {
        expect(action.delayMs).toBeGreaterThan(0)
        expect(action.frames.length).toBeGreaterThan(0)
      }
      // The attack group (actions 16–23) marks the frame on which the hit lands.
      const hitFrames = act.actions[16]!.frames.filter((frame) => act.events[frame.event] === 'atk')
      expect(hitFrames).toHaveLength(1)
    } finally {
      grf.close()
    }
  })
})
