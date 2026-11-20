import { describe, expect, it } from 'vitest'
import { createLoopStats } from './loop-stats.ts'

describe('loop stats', () => {
  it('reports frames, engine time and events per second since the last reading', () => {
    const stats = createLoopStats(0)
    for (let frame = 0; frame < 30; frame++) stats.frame(frame === 7 ? 3 : 0.1, frame % 10 === 0 ? 2 : 0)
    const reading = stats.read(500)
    expect(reading.fps).toBe(60)
    expect(reading.engineMs).toBeCloseTo((29 * 0.1 + 3) / 30)
    expect(reading.engineMsMax).toBe(3)
    expect(reading.eventsPerSecond).toBe(12)
  })

  it('starts again after a reading', () => {
    const stats = createLoopStats(0)
    stats.frame(5, 5)
    stats.read(1_000)
    expect(stats.read(2_000)).toEqual({ fps: 0, engineMs: 0, engineMsMax: 0, eventsPerSecond: 0 })
  })
})
