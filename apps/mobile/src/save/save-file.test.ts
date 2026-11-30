import { CURRENT_SAVE_VERSION, createNewGame, serializeSave, type GameState } from '@ro-idle/game-core'
import { describe, expect, it } from 'vitest'
import { wrapSave } from './envelope.ts'
import { createFakeStorage, type FakeStorage, type Fault } from './fake-storage.ts'
import { SAVE_FILES, SAVES_PER_BACKUP, createSaveFile, type LoadOutcome } from './save-file.ts'

/** A small game that can be told apart by its number. */
const game = (n: number): GameState => ({ ...createNewGame(1), clockMs: n })
const numberOf = (outcome: LoadOutcome): number | string => (outcome.kind === 'loaded' ? outcome.state.clockMs : outcome.kind)
/** What a fresh start of the app would load, with the storage working. */
const restart = (fake: FakeStorage): Promise<LoadOutcome> => {
  fake.setFaults(() => null)
  return createSaveFile(fake.storage, '0.1.0').load()
}
const FAULTS: Fault[] = ['refuse', 'torn', 'silent']
/** A newer game's save file: an envelope this build can read around a save version it cannot. */
const newerFile = (): string => {
  const newer = { ...createNewGame(1), version: CURRENT_SAVE_VERSION + 1 } as unknown as GameState
  return wrapSave(serializeSave(newer), 5_000, '9.0.0')
}

describe('save and load', () => {
  it('a first start finds no save', async () => {
    expect(await restart(createFakeStorage())).toEqual({ kind: 'none' })
  })

  it('loads the state that was saved, with the time it was saved at', async () => {
    const fake = createFakeStorage()
    const state = game(7)
    const text = await createSaveFile(fake.storage, '0.1.0').write(state, 1_000_000)
    expect(text).toBe(serializeSave(state))
    const loaded = await restart(fake)
    expect(loaded).toMatchObject({ kind: 'loaded', savedAtWallMs: 1_000_000, from: 'current', passedOver: [] })
    expect(loaded.kind === 'loaded' && loaded.state).toEqual(state)
    expect(JSON.parse(fake.files.get('current') ?? '')).toMatchObject({ format: 1, appVersion: '0.1.0', saveVersion: CURRENT_SAVE_VERSION, save: text })
  })

  it('keeps the save before as `previous`', async () => {
    const fake = createFakeStorage()
    const file = createSaveFile(fake.storage, '0.1.0')
    await file.write(game(1), 1)
    await file.write(game(2), 2)
    expect(fake.files.get('previous')).toBe(wrapSave(serializeSave(game(1)), 1, '0.1.0'))
    expect(fake.files.get('current')).toBe(wrapSave(serializeSave(game(2)), 2, '0.1.0'))
  })

  it('shifts the backups on the first save after a start and then every tenth save', async () => {
    const fake = createFakeStorage()
    let file = createSaveFile(fake.storage, '0.1.0')
    const saved = (name: string): number | undefined => {
      const text = fake.files.get(name)
      return text === undefined ? undefined : (JSON.parse(text) as { savedAtWallMs: number }).savedAtWallMs
    }
    for (let n = 1; n <= 2 * SAVES_PER_BACKUP + 2; n++) await file.write(game(n), n)
    // Saves 1 to 22: the shifts came before saves 11 and 21, each moving the save two back into `backup-1`.
    expect([saved('current'), saved('previous'), saved('backup-1'), saved('backup-2'), saved('backup-3')]).toEqual([22, 21, 19, 9, undefined])

    file = createSaveFile(fake.storage, '0.1.0')
    await file.load()
    await file.write(game(23), 23)
    expect([saved('current'), saved('previous'), saved('backup-1'), saved('backup-2'), saved('backup-3')]).toEqual([23, 22, 21, 19, 9])
  })
})

describe('a game that would not load again is never saved (F2)', () => {
  const unloadable: [string, (state: GameState) => GameState][] = [
    ['NaN', (state) => ({ ...state, rngState: Number.NaN })],
    ['Infinity', (state) => ({ ...state, rngState: Number.POSITIVE_INFINITY })],
    ['undefined', (state) => ({ ...state, characters: undefined }) as unknown as GameState]
  ]

  for (const [what, spoil] of unloadable) {
    it(`a game holding ${what} in a checked field is refused before anything is written`, async () => {
      const fake = createFakeStorage()
      const file = createSaveFile(fake.storage, '0.1.0')
      for (let n = 1; n <= 2 * SAVES_PER_BACKUP + 2; n++) await file.write(game(n), n)
      const filesBefore = new Map(fake.files)
      const callsBefore = fake.calls.length
      // Many times over: enough bad saves to push every copy out if any of them got written.
      for (let n = 1; n <= 4 * SAVES_PER_BACKUP; n++) {
        await expect(file.write(spoil(game(100 + n)), 100 + n)).rejects.toThrow(/would not load/)
      }
      expect(fake.calls.slice(callsBefore).filter((call) => call.kind !== 'read')).toEqual([])
      expect(fake.files).toEqual(filesBefore)
      expect(numberOf(await restart(fake))).toBe(2 * SAVES_PER_BACKUP + 2)
    })
  }

  it('saving goes on as before once the game can be saved again, and loading picks the newest good save', async () => {
    const fake = createFakeStorage()
    const file = createSaveFile(fake.storage, '0.1.0')
    for (let n = 1; n <= 30; n++) {
      const state = n % 3 === 0 ? game(n) : { ...game(n), rngState: Number.NaN }
      await file.write(state, n).catch(() => undefined)
    }
    // The good saves were 3, 6, … 30: `current`, `previous` and the backups hold only those.
    expect(numberOf(await restart(fake))).toBe(30)
    for (const name of ['current', 'previous', ...SAVE_FILES.backups]) {
      const text = fake.files.get(name)
      if (text === undefined) continue
      expect((JSON.parse(text) as { savedAtWallMs: number }).savedAtWallMs % 3, name).toBe(0)
    }
    fake.files.delete('current')
    fake.files.delete('current.tmp')
    expect(numberOf(await restart(fake))).toBe(27)
  })
})

describe('a write that goes wrong (Review Focus 3)', () => {
  it('a write that fails after the temporary file leaves the old save loading', async () => {
    const fake = createFakeStorage()
    const file = createSaveFile(fake.storage, '0.1.0')
    await file.write(game(1), 1)
    // The temporary file is written and read back; the move of `current` after it fails.
    fake.setFaults((call) => (call.kind === 'move' ? 'refuse' : null))
    await expect(file.write(game(2), 2)).rejects.toThrow('move')
    expect(numberOf(await restart(fake))).toBe(1)
  })

  it('whatever single call fails, and however, a restart loads the old save or the new one', async () => {
    // Enough saves first that the failing one also shifts the backups.
    const before = SAVES_PER_BACKUP + 1
    const callsOfOneSave = 12
    for (const fault of FAULTS) {
      for (let failing = 0; failing < callsOfOneSave; failing++) {
        const fake = createFakeStorage()
        const file = createSaveFile(fake.storage, '0.1.0')
        for (let n = 1; n < before; n++) await file.write(game(n), n)
        const first = fake.calls.length
        fake.setFaults((call) => (call.index === first + failing ? fault : null))
        const reported = await file.write(game(before), before).then(
          () => 'saved',
          () => 'failed'
        )
        const loaded = numberOf(await restart(fake))
        const where = `${fault} at call ${failing} (${fake.calls[first + failing]?.kind} ${fake.calls[first + failing]?.name})`
        if (reported === 'saved') expect(loaded, where).toBe(before)
        else expect([before - 1, before], where).toContain(loaded)

        // And the game goes on: the next save works and is the one loaded.
        await file.write(game(before + 1), before + 1)
        expect(numberOf(await restart(fake)), where).toBe(before + 1)
      }
    }
  })

  it('through 3,000 saves with random faults and restarts, no save reported as done is ever lost', async () => {
    // Small fixed random sources, so a failure can be run again.
    for (const firstSeed of [1, 12345, 987654321]) {
      let seed = firstSeed
      const random = (): number => {
        seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
        return seed / 0x1_0000_0000
      }
      const fake = createFakeStorage()
      let file = createSaveFile(fake.storage, '0.1.0')
      let lastSaved = 0
      for (let n = 1; n <= 1_000; n++) {
        // Writes and moves fail in every way. A read may fail, but does not hand back wrong text: a storage
        // that lies when read cannot be told from a broken file.
        fake.setFaults((call) => {
          if (random() >= 0.15) return null
          return call.kind === 'read' ? 'refuse' : (FAULTS[Math.floor(random() * 3)] ?? null)
        })
        if (random() < 0.1) {
          // The app is killed and started again; even reading fails now and then.
          file = createSaveFile(fake.storage, '0.1.0')
          await file.load()
        }
        await file.write(game(n), n).then(
          () => (lastSaved = n),
          () => undefined
        )
        if (lastSaved === 0) continue
        const loaded = numberOf(await restart(fake))
        expect(typeof loaded, `seed ${firstSeed}, after save ${n}: ${loaded}`).toBe('number')
        expect(loaded as number, `seed ${firstSeed}, after save ${n}`).toBeGreaterThanOrEqual(lastSaved)
      }
      expect(lastSaved).toBeGreaterThan(900)
    }
  })

  it('a main file that would not open at the start is kept: copied aside before the first save, and moved on as usual (F7)', async () => {
    const fake = createFakeStorage()
    let file = createSaveFile(fake.storage, '0.1.0')
    await file.write(game(1), 1)
    await file.write(game(2), 2)
    const newest = fake.files.get('current')
    fake.setFaults((call) => (call.kind === 'read' && call.name !== 'previous' ? 'refuse' : null))
    file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.load()).toMatchObject({ kind: 'loaded', from: 'previous' })
    fake.setFaults(() => null)
    await file.write(game(3), 3)
    expect(fake.files.get('set-aside-1-current')).toBe(newest)
    expect(fake.files.get('previous')).toBe(newest)
    // Long after `previous` and the backups have moved past it, the newer game is still there.
    for (let n = 4; n <= 4 * SAVES_PER_BACKUP; n++) await file.write(game(n), n)
    expect(fake.files.get('set-aside-1-current')).toBe(newest)
    expect([...fake.files.keys()].filter((name) => name.startsWith('set-aside'))).toEqual(['set-aside-1-current'])
  })

  it('a copy aside that fails stops the save before anything changes; the next save makes it (F7)', async () => {
    const fake = createFakeStorage()
    let file = createSaveFile(fake.storage, '0.1.0')
    await file.write(game(1), 1)
    await file.write(game(2), 2)
    const newest = fake.files.get('current')
    fake.setFaults((call) => (call.kind === 'read' && call.name === 'current' ? 'refuse' : null))
    file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.load()).toMatchObject({ kind: 'loaded', from: 'current.tmp' })
    // `current.tmp` holds the same save as `current`: a start from it needs no copy.
    fake.files.delete('current.tmp')
    file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.load()).toMatchObject({ kind: 'loaded', from: 'previous' })
    const filesBefore = new Map(fake.files)
    fake.setFaults((call) => (call.kind === 'write' && call.name.startsWith('set-aside') ? 'torn' : null))
    await expect(file.write(game(3), 3)).rejects.toThrow('set-aside-1-current')
    expect(new Map([...fake.files].filter(([name]) => !name.startsWith('set-aside')))).toEqual(filesBefore)
    fake.setFaults(() => null)
    await file.write(game(4), 4)
    // The torn copy is written over by the whole one: a retry does not push the older set-aside files on again.
    expect(fake.files.get('set-aside-1-current')).toBe(newest)
    expect(fake.files.has('set-aside-2-current')).toBe(false)
    expect(numberOf(await restart(fake))).toBe(4)
  })

  it('a copy aside that keeps failing gives way after three saves: the game is saved without it, and that is logged', async () => {
    const fake = createFakeStorage()
    let file = createSaveFile(fake.storage, '0.1.0')
    await file.write(game(1), 1)
    await file.write(game(2), 2)
    fake.files.delete('current.tmp')
    fake.setFaults((call) => (call.kind === 'read' && call.name === 'current' ? 'refuse' : null))
    const log: string[] = []
    file = createSaveFile(fake.storage, '0.1.0', (line) => void log.push(line))
    expect(await file.load()).toMatchObject({ from: 'previous' })
    fake.setFaults((call) => (call.kind === 'write' && call.name.startsWith('set-aside') ? 'refuse' : null))
    for (let n = 3; n <= 5; n++) await expect(file.write(game(n), n)).rejects.toThrow('set-aside-1-current')
    expect(log).toEqual([])
    await file.write(game(6), 6)
    expect(log).toEqual([expect.stringMatching(/^could not copy current aside .*; saved without it$/)])
    // The newer game was not copied, but it still moved on as usual.
    expect(fake.files.get('previous')).toBe(wrapSave(serializeSave(game(2)), 2, '0.1.0'))
    fake.setFaults(() => null)
    expect(numberOf(await restart(fake))).toBe(6)
  })

  it('a start from `current` or `current.tmp` copies nothing aside', async () => {
    const fake = createFakeStorage()
    let file = createSaveFile(fake.storage, '0.1.0')
    await file.write(game(1), 1)
    await file.write(game(2), 2)
    file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.load()).toMatchObject({ from: 'current' })
    await file.write(game(3), 3)
    fake.setFaults((call) => (call.kind === 'read' && call.name === 'current' ? 'refuse' : null))
    file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.load()).toMatchObject({ from: 'current.tmp' })
    fake.setFaults(() => null)
    await file.write(game(4), 4)
    expect([...fake.files.keys()].filter((name) => name.startsWith('set-aside'))).toEqual([])
  })
})

describe('a save file that cannot be used', () => {
  const twoSaves = async (): Promise<FakeStorage> => {
    const fake = createFakeStorage()
    const file = createSaveFile(fake.storage, '0.1.0')
    await file.write(game(1), 1)
    await file.write(game(2), 2)
    // What a finished save leaves beside `current`; without it the fallbacks below are what is tested.
    fake.files.delete('current.tmp')
    return fake
  }
  const cut = (fake: FakeStorage, name: string): void => {
    const text = fake.files.get(name) ?? ''
    fake.files.set(name, text.slice(0, text.length / 2))
  }

  it('a cut-off `current` falls back to `previous` and says so', async () => {
    const fake = await twoSaves()
    cut(fake, 'current')
    const loaded = await restart(fake)
    expect(loaded).toMatchObject({ kind: 'loaded', from: 'previous', savedAtWallMs: 1, passedOver: [{ file: 'current', why: 'damaged' }] })
  })

  it('one changed character in `current` is caught by the checksum', async () => {
    const fake = await twoSaves()
    const text = fake.files.get('current') ?? ''
    const at = text.indexOf('H4sI') + 40
    fake.files.set('current', text.slice(0, at) + (text[at] === 'A' ? 'B' : 'A') + text.slice(at + 1))
    expect(await restart(fake)).toMatchObject({ from: 'previous', passedOver: [{ file: 'current', why: 'damaged', detail: expect.stringContaining('checksum') }] })
  })

  it('with `current` and `previous` both broken, the newest backup that works is loaded', async () => {
    const fake = await twoSaves()
    fake.files.set('backup-1', 'not a save')
    fake.files.set('backup-2', wrapSave(serializeSave(game(0)), 0, '0.1.0'))
    cut(fake, 'current')
    cut(fake, 'previous')
    const loaded = await restart(fake)
    expect(loaded).toMatchObject({ kind: 'loaded', from: 'backup-2' })
    expect(loaded.kind === 'loaded' && loaded.passedOver.map((passed) => passed.file)).toEqual(['current', 'previous', 'backup-1'])
  })

  it('a file that cannot even be read is passed over like a broken one', async () => {
    const fake = await twoSaves()
    fake.setFaults((call) => (call.kind === 'read' && call.name === 'current' ? 'refuse' : null))
    const loaded = await createSaveFile(fake.storage, '0.1.0').load()
    expect(loaded).toMatchObject({ kind: 'loaded', from: 'previous', passedOver: [{ file: 'current', why: 'unreadable' }] })
  })

  it('a whole envelope around a save the rules refuse is passed over as invalid', async () => {
    const fake = await twoSaves()
    const broken = { ...game(3), characters: 'none' } as unknown as GameState
    fake.files.set('current', wrapSave(serializeSave(broken), 3, '0.1.0'))
    expect(await restart(fake)).toMatchObject({ from: 'previous', passedOver: [{ file: 'current', why: 'invalid' }] })
  })

  it('the broken main file is set aside by the next save, not written over', async () => {
    const fake = await twoSaves()
    cut(fake, 'current')
    const broken = fake.files.get('current')
    const file = createSaveFile(fake.storage, '0.1.0')
    await file.load()
    await file.write(game(3), 3)
    expect(fake.files.get('set-aside-1-current')).toBe(broken)
    // The save that was loaded stays where it is: the broken file did not push it out.
    expect(fake.files.get('previous')).toBe(wrapSave(serializeSave(game(1)), 1, '0.1.0'))
    expect(numberOf(await restart(fake))).toBe(3)
  })

  it('a whole main file the rules refuse, found at a write, is set aside and not moved on to `previous`', async () => {
    const fake = await twoSaves()
    const invalid = wrapSave(serializeSave({ ...game(3), characters: 'none' } as unknown as GameState), 3, '0.1.0')
    fake.files.set('current', invalid)
    // No load first: the file is judged by the write itself, as after a write that stopped half-way.
    await createSaveFile(fake.storage, '0.1.0').write(game(4), 4)
    expect(fake.files.get('previous')).toBe(wrapSave(serializeSave(game(1)), 1, '0.1.0'))
    expect(fake.files.get('set-aside-1-current')).toBe(invalid)
    expect(numberOf(await restart(fake))).toBe(4)
  })

  it('a whole temporary file the rules refuse is not made the main file, nor moved on to `previous`', async () => {
    const fake = await twoSaves()
    const invalid = wrapSave(serializeSave({ ...game(3), characters: 'none' } as unknown as GameState), 3, '0.1.0')
    fake.files.set('current', invalid)
    fake.files.set('current.tmp', invalid)
    const file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.load()).toMatchObject({ kind: 'loaded', from: 'previous' })
    await file.write(game(4), 4)
    expect(fake.files.get('set-aside-1-current')).toBe(invalid)
    expect(fake.files.get('previous')).toBe(wrapSave(serializeSave(game(1)), 1, '0.1.0'))
    expect([...fake.files.values()].filter((text) => text === invalid)).toHaveLength(1)
  })

  it('when the app died between the two halves of a save, the temporary file is the save', async () => {
    const fake = await twoSaves()
    fake.files.set('current.tmp', wrapSave(serializeSave(game(3)), 3, '0.1.0'))
    fake.files.delete('current')
    expect(await restart(fake)).toMatchObject({ kind: 'loaded', from: 'current.tmp', savedAtWallMs: 3, passedOver: [] })
  })

  it('a save from a newer version of the game blocks the start and is not touched', async () => {
    for (const newer of [newerFile(), JSON.stringify({ format: 2, anything: true })]) {
      const fake = await twoSaves()
      fake.files.set('current', newer)
      const filesBefore = new Map(fake.files)
      const callsBefore = fake.calls.length
      expect(await restart(fake)).toEqual({ kind: 'blocked', reason: 'newerVersion', passedOver: [] })
      expect(fake.files).toEqual(filesBefore)
      expect(fake.calls.slice(callsBefore).every((call) => call.kind === 'read')).toBe(true)
    }
  })

  it('a newer save behind a broken main file blocks the start too', async () => {
    const fake = await twoSaves()
    cut(fake, 'current')
    fake.files.set('previous', newerFile())
    expect(await restart(fake)).toMatchObject({ kind: 'blocked', reason: 'newerVersion' })
  })

  it('when no file can be used the start is blocked, and nothing is changed', async () => {
    const fake = await twoSaves()
    cut(fake, 'current')
    cut(fake, 'previous')
    const filesBefore = new Map(fake.files)
    const loaded = await restart(fake)
    expect(loaded).toMatchObject({ kind: 'blocked', reason: 'unreadable' })
    expect(loaded.kind === 'blocked' && loaded.passedOver.map((passed) => passed.file)).toEqual(['current', 'previous'])
    expect(fake.files).toEqual(filesBefore)
  })

  it('a broken temporary file alone is a first save that never finished: a first start', async () => {
    const fake = createFakeStorage()
    fake.files.set('current.tmp', '{"format":1,"savedAtWa')
    expect(await restart(fake)).toEqual({ kind: 'none' })
  })
})

describe('a new game after a blocked start (F6)', () => {
  /** Every save file broken in its own way, `backup-1` one the device will not open. */
  const invalidSave = (n: number): string => wrapSave(serializeSave({ ...game(n), characters: 'none' } as unknown as GameState), n, '0.1.0')
  const allBroken = (fake: FakeStorage, n: number): Map<string, string> => {
    fake.files.set('current', `current ${n}, cut sho`)
    fake.files.set('previous', wrapSave(serializeSave({ ...game(n), characters: 'none' } as unknown as GameState), n, '0.1.0'))
    fake.files.set('backup-1', `backup-1 ${n}`)
    fake.files.set('backup-2', `{"format":1,"backup-2 ${n}`)
    fake.files.delete('backup-3')
    fake.files.delete('current.tmp')
    fake.setFaults((call) => (call.kind === 'read' && call.name === 'backup-1' ? 'refuse' : null))
    return new Map([...fake.files].filter(([name]) => !name.startsWith('set-aside')))
  }
  const blockedStart = async (fake: FakeStorage) => {
    const file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.load()).toMatchObject({ kind: 'blocked', reason: 'unreadable' })
    fake.setFaults(() => null)
    file.newGameAfterBlock()
    return file
  }

  it('every file passed over, the unreadable one too, is moved to a name of its own before the first save', async () => {
    const fake = createFakeStorage()
    const broken = allBroken(fake, 1)
    const file = await blockedStart(fake)
    await file.write(game(50), 50)
    for (const [name, text] of broken) expect(fake.files.get(`set-aside-1-${name}`), name).toBe(text)
    expect(numberOf(await restart(fake))).toBe(50)
  })

  it('later saves and a second blocked start never write over what was set aside', async () => {
    const fake = createFakeStorage()
    const first = allBroken(fake, 1)
    let file = await blockedStart(fake)
    for (let n = 1; n <= 4 * SAVES_PER_BACKUP; n++) await file.write(game(n), n)
    const second = allBroken(fake, 2)
    file = await blockedStart(fake)
    for (let n = 1; n <= 4 * SAVES_PER_BACKUP; n++) await file.write(game(n), n)
    // Newest first: the second start's files are `set-aside-1-…`, the first one's moved on to `set-aside-2-…`.
    for (const [name, text] of second) expect(fake.files.get(`set-aside-1-${name}`), name).toBe(text)
    for (const [name, text] of first) expect(fake.files.get(`set-aside-2-${name}`), name).toBe(text)
  })

  it('a temporary file the rules refuse is set aside too; a cut-off one is only a write that never finished', async () => {
    const fake = createFakeStorage()
    const broken = allBroken(fake, 1)
    fake.files.set('current.tmp', invalidSave(7))
    let file = await blockedStart(fake)
    await file.write(game(50), 50)
    for (const [name, text] of broken) expect(fake.files.get(`set-aside-1-${name}`), name).toBe(text)
    expect(fake.files.get('set-aside-1-current.tmp')).toBe(invalidSave(7))

    allBroken(fake, 2)
    fake.files.set('current.tmp', '{"format":1,"cut')
    file = await blockedStart(fake)
    await file.write(game(51), 51)
    expect(fake.files.get('set-aside-1-current.tmp')).toBe(invalidSave(7))
  })

  it('L2: a whole current.tmp the rules refuse, passed over for previous, is set aside before the first write', async () => {
    const fake = createFakeStorage()
    const file0 = createSaveFile(fake.storage, '0.1.0')
    await file0.write(game(1), 1)
    await file0.write(game(2), 2)
    // A crash between moving current to previous and writing current, the newest game failing validation.
    fake.files.delete('current')
    fake.files.set('current.tmp', invalidSave(7))
    const file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.load()).toMatchObject({ from: 'previous', passedOver: [] })
    await file.write(game(50), 50)
    expect(fake.files.get('set-aside-1-current.tmp')).toBe(invalidSave(7))
    expect(numberOf(await restart(fake))).toBe(50)
  })

  it('L2: a cut-off current.tmp passed over for previous is only written over, not set aside', async () => {
    const fake = createFakeStorage()
    const file0 = createSaveFile(fake.storage, '0.1.0')
    await file0.write(game(1), 1)
    await file0.write(game(2), 2)
    fake.files.delete('current')
    fake.files.set('current.tmp', '{"format":1,"cut')
    const file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.load()).toMatchObject({ from: 'previous' })
    await file.write(game(50), 50)
    expect(fake.files.has('set-aside-1-current.tmp')).toBe(false)
  })

  it('keeps the three newest set-aside copies of each file, and never reads them to find a free name', async () => {
    const fake = createFakeStorage()
    for (let n = 1; n <= 5; n++) {
      allBroken(fake, n)
      const file = await blockedStart(fake)
      await file.write(game(n), n)
    }
    const kept = [...fake.files.keys()].filter((name) => name.startsWith('set-aside')).sort()
    expect(kept).toEqual(['current', 'previous', 'backup-1', 'backup-2'].flatMap((file) => [1, 2, 3].map((k) => `set-aside-${k}-${file}`)).sort())
    expect(fake.files.get('set-aside-1-current')).toBe('current 5, cut sho')
    expect(fake.files.get('set-aside-3-current')).toBe('current 3, cut sho')
    expect(fake.calls.filter((call) => call.kind === 'read' && call.name.startsWith('set-aside'))).toEqual([])
  })

  it('a move that keeps failing gives way after three saves: the new game is saved over that file, and that is logged', async () => {
    const fake = createFakeStorage()
    allBroken(fake, 1)
    const log: string[] = []
    const file = createSaveFile(fake.storage, '0.1.0', (line) => void log.push(line))
    expect(await file.load()).toMatchObject({ kind: 'blocked' })
    file.newGameAfterBlock()
    fake.setFaults((call) => (call.kind === 'move' && call.name === 'current' ? 'refuse' : null))
    for (let n = 1; n <= 3; n++) await expect(file.write(game(n), n)).rejects.toThrow('move current')
    await file.write(game(4), 4)
    expect(log).toEqual([expect.stringMatching(/^could not set current aside .*; saved without it$/)])
    expect(fake.files.has('set-aside-1-previous')).toBe(true)
    fake.setFaults(() => null)
    expect(numberOf(await restart(fake))).toBe(4)
  })

  it('a move that fails stops the save before anything is written; the next save moves the rest', async () => {
    const fake = createFakeStorage()
    const broken = allBroken(fake, 1)
    const file = await blockedStart(fake)
    fake.setFaults((call) => (call.kind === 'move' && call.name === 'backup-1' ? 'refuse' : null))
    await expect(file.write(game(50), 50)).rejects.toThrow('move backup-1')
    expect(fake.calls.filter((call) => call.kind === 'write')).toEqual([])
    expect(fake.files.get('backup-1')).toBe(broken.get('backup-1'))
    fake.setFaults(() => null)
    await file.write(game(51), 51)
    for (const [name, text] of broken) expect(fake.files.get(`set-aside-1-${name}`), name).toBe(text)
    expect(fake.files.has('set-aside-2-current')).toBe(false)
    expect(numberOf(await restart(fake))).toBe(51)
  })

  it('a load after the choice forgets it: only the broken main file is set aside, as after any load', async () => {
    const fake = createFakeStorage()
    allBroken(fake, 1)
    const file = createSaveFile(fake.storage, '0.1.0')
    await file.load()
    fake.setFaults(() => null)
    file.newGameAfterBlock()
    await file.load()
    await file.write(game(50), 50)
    expect([...fake.files.keys()].filter((name) => name.startsWith('set-aside-'))).toEqual(['set-aside-1-current'])
  })
})

describe('replacing the game (an import)', () => {
  it('keeps the replaced game as `before-import` and leaves `previous` alone', async () => {
    const fake = createFakeStorage()
    const file = createSaveFile(fake.storage, '0.1.0')
    await file.write(game(1), 1)
    await file.write(game(2), 2)
    await file.write(game(99), 3, 'replacing')
    expect(fake.files.get(SAVE_FILES.beforeImport)).toBe(wrapSave(serializeSave(game(2)), 2, '0.1.0'))
    expect(fake.files.get('previous')).toBe(wrapSave(serializeSave(game(1)), 1, '0.1.0'))
    expect((await file.loadBeforeImport())?.clockMs).toBe(2)
    expect(numberOf(await restart(fake))).toBe(99)
  })

  it('has nothing to bring back when no import was made', async () => {
    expect(await createSaveFile(createFakeStorage().storage, '0.1.0').loadBeforeImport()).toBeNull()
  })
})

describe('rawText', () => {
  it('gives the newest file as it lies there, broken or not', async () => {
    const fake = createFakeStorage()
    const file = createSaveFile(fake.storage, '0.1.0')
    expect(await file.rawText()).toBeNull()
    fake.files.set('previous', 'older')
    expect(await file.rawText()).toBe('older')
    fake.files.set('current', 'half a sa')
    expect(await file.rawText()).toBe('half a sa')
  })
})
