import type { ActAction, ActAnchor, ActData, ActFrame, ActLayer } from './types.ts'

/** The file stores delays in units of 25 ms; versions before 2.2 have no delay table and use 4 units. */
const DELAY_UNIT_MS = 25
const DEFAULT_DELAY_UNITS = 4
const EVENT_NAME_BYTES = 40

/**
 * Decodes a .act file.
 *
 * Layout: `AC`, version (minor byte, major byte), uint16 action count, 10 unused bytes, the actions, then from
 * version 2.1 the event (sound) names and from version 2.2 one float delay per action.
 */
export function decodeAct(file: Buffer): ActData {
  if (file.toString('latin1', 0, 2) !== 'AC') throw new Error('not an ACT file')
  const version = file.readUInt8(3) * 256 + file.readUInt8(2)
  if (version < 0x200 || version > 0x205) throw new Error(`ACT version 0x${version.toString(16)} is not supported`)

  const actionCount = file.readUInt16LE(4)
  let position = 16

  const readLayer = (): ActLayer | null => {
    const x = file.readInt32LE(position)
    const y = file.readInt32LE(position + 4)
    const index = file.readInt32LE(position + 8)
    const mirror = file.readUInt32LE(position + 12) !== 0
    const color: ActLayer['color'] = [
      file.readUInt8(position + 16),
      file.readUInt8(position + 17),
      file.readUInt8(position + 18),
      file.readUInt8(position + 19)
    ]
    const scaleX = file.readFloatLE(position + 20)
    position += 24
    let scaleY = scaleX
    if (version >= 0x204) {
      scaleY = file.readFloatLE(position)
      position += 4
    }
    const rotation = file.readInt32LE(position)
    const trueColour = file.readInt32LE(position + 4) === 1
    position += 8
    // Version 2.5 repeats the image size here; the .spr file already has it.
    if (version >= 0x205) position += 8
    if (index < 0) return null
    return { x, y, sprite: index, trueColour, mirror, color, scaleX, scaleY, rotation }
  }

  const readFrame = (): ActFrame => {
    // Two unused rectangles (attack range and fit range).
    position += 32
    const layerCount = file.readUInt32LE(position)
    position += 4
    const layers: ActLayer[] = []
    for (let index = 0; index < layerCount; index++) {
      const layer = readLayer()
      if (layer) layers.push(layer)
    }
    const event = file.readInt32LE(position)
    position += 4
    const anchors: ActAnchor[] = []
    if (version >= 0x203) {
      const anchorCount = file.readUInt32LE(position)
      position += 4
      for (let index = 0; index < anchorCount; index++) {
        anchors.push({
          x: file.readInt32LE(position + 4),
          y: file.readInt32LE(position + 8),
          attribute: file.readInt32LE(position + 12)
        })
        position += 16
      }
    }
    return { layers, event, anchors }
  }

  const actions: ActAction[] = []
  for (let action = 0; action < actionCount; action++) {
    const frameCount = file.readUInt32LE(position)
    position += 4
    const frames: ActFrame[] = []
    for (let frame = 0; frame < frameCount; frame++) frames.push(readFrame())
    actions.push({ frames, delayMs: DEFAULT_DELAY_UNITS * DELAY_UNIT_MS })
  }

  const events: string[] = []
  if (version >= 0x201) {
    const eventCount = file.readUInt32LE(position)
    position += 4
    for (let index = 0; index < eventCount; index++) {
      const raw = file.subarray(position, position + EVENT_NAME_BYTES)
      const end = raw.indexOf(0)
      events.push(raw.toString('latin1', 0, end < 0 ? raw.length : end))
      position += EVENT_NAME_BYTES
    }
  }

  if (version >= 0x202) {
    for (const action of actions) {
      action.delayMs = file.readFloatLE(position) * DELAY_UNIT_MS
      position += 4
    }
  }

  return { version, actions, events }
}
