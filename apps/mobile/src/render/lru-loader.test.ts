import { describe, expect, it } from 'vitest'
import { createLruLoader } from './lru-loader.ts'

function setup(max: number, failing: number[] = []) {
  const loads: number[] = []
  const disposed: string[] = []
  const loader = createLruLoader<number, string>({
    max,
    load: async (key) => {
      loads.push(key)
      return failing.includes(key) ? null : `image ${key}`
    },
    dispose: (value) => disposed.push(value)
  })
  /** Lets every pending load finish. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
  return { loader, loads, disposed, settle }
}

describe('createLruLoader', () => {
  it('loads a value once however often it is asked for', async () => {
    const { loader, loads, settle } = setup(4)
    expect(loader.get(1)).toBeNull()
    expect(loader.state(1)).toBe('loading')
    loader.get(1)
    await settle()
    expect(loader.get(1)).toBe('image 1')
    expect(loader.get(1)).toBe('image 1')
    expect(loads).toEqual([1])
  })

  it('tells listeners when a load finishes', async () => {
    const { loader, settle } = setup(4)
    let calls = 0
    const stop = loader.subscribe(() => (calls += 1))
    loader.get(1)
    await settle()
    expect(calls).toBe(1)
    expect(loader.version()).toBe(1)
    stop()
    loader.get(2)
    await settle()
    expect(calls).toBe(1)
  })

  it('frees the value unused for longest when over the limit', async () => {
    const { loader, disposed, settle } = setup(2)
    loader.get(1)
    loader.get(2)
    await settle()
    loader.get(1) // 2 is now the oldest
    loader.get(3)
    await settle()
    expect(disposed).toEqual(['image 2'])
    expect(loader.loadedCount()).toBe(2)
  })

  it('never frees a value that is in use, and frees it at the next load once released', async () => {
    const { loader, disposed, settle } = setup(1)
    loader.retain(1)
    loader.retain(2)
    await settle()
    expect(disposed).toEqual([])
    expect(loader.loadedCount()).toBe(2)
    loader.release(1)
    loader.retain(1) // released and taken again at once, as a re-rendering screen does: must survive
    loader.release(1)
    expect(disposed).toEqual([])
    loader.get(3)
    await settle()
    expect(disposed).toEqual(['image 1'])
    expect(loader.get(2)).toBe('image 2')
  })

  it('remembers a failed load instead of trying again', async () => {
    const { loader, loads, settle } = setup(2, [9])
    loader.get(9)
    await settle()
    expect(loader.get(9)).toBeNull()
    expect(loader.state(9)).toBe('failed')
    expect(loads).toEqual([9])
  })
})
