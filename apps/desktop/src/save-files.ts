import { randomBytes } from 'node:crypto'
import * as fsp from 'node:fs/promises'
import path from 'node:path'

export type FsImpl = Pick<typeof fsp, 'readFile' | 'writeFile' | 'rename' | 'rm' | 'mkdir' | 'open'>

const NAME = /^[a-z0-9-]+$/
export const MAX_SAVE_NAME = 64
// Names Windows keeps for devices (also with any extension): `con.json` cannot be a file.
const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/

/** A save name the shell accepts: `[a-z0-9-]`, 1 to 64 characters, not a Windows device name. */
export function isSaveName(name: unknown): name is string {
  return typeof name === 'string' && name.length <= MAX_SAVE_NAME && NAME.test(name) && !RESERVED.test(name)
}

function filePathFor(dir: string, name: string): string {
  if (!isSaveName(name)) throw new Error(`invalid save name: ${String(name)}`)
  return path.join(dir, `${name}.json`)
}

// readSave only ever opens `<name>.json`; temp files are `<name>.json.<pid>.<id>.tmp` and are never read.
export async function readSave(dir: string, name: string, fsImpl: FsImpl = fsp): Promise<string | null> {
  const file = filePathFor(dir, name)
  try {
    return await fsImpl.readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

// Writes and renames touching the same file run one after another, in call order.
const tails = new Map<string, Promise<void>>()

/** Runs `work` after every earlier write or rename of any of `files`, and before any later one. */
function inTurn(files: string[], work: () => Promise<void>): Promise<void> {
  const before = Promise.all(files.map((file) => tails.get(file) ?? Promise.resolve()))
  const run = before.then(work)
  const tail = run.catch(() => undefined)
  for (const file of files) tails.set(file, tail)
  void tail.then(() => {
    for (const file of files) if (tails.get(file) === tail) tails.delete(file)
  })
  return run
}

export function writeSave(dir: string, name: string, text: string, fsImpl: FsImpl = fsp): Promise<void> {
  let file: string
  try {
    file = filePathFor(dir, name)
  } catch (error) {
    return Promise.reject(error)
  }
  return inTurn([file], () => writeOnce(dir, file, text, fsImpl))
}

/**
 * Renames save `from` to `to`, replacing `to`, in one step of the file system (so a crash leaves one or the other,
 * never both or neither). Does nothing when there is no `from`.
 */
export function renameSave(dir: string, from: string, to: string, fsImpl: FsImpl = fsp): Promise<void> {
  let source: string
  let target: string
  try {
    source = filePathFor(dir, from)
    target = filePathFor(dir, to)
  } catch (error) {
    return Promise.reject(error)
  }
  return inTurn([source, target], async () => {
    try {
      await renameWithRetry(fsImpl, source, target)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  })
}

/**
 * Deletes temp files left by writes that never finished (the app was killed mid-write), when older than
 * `maxAgeMs`; a younger one may belong to a write under way. Called once at start. Never throws.
 */
export async function removeStaleTemps(
  dir: string,
  nowMs: number,
  maxAgeMs = 60_000,
  fsImpl: Pick<typeof fsp, 'readdir' | 'stat' | 'rm'> = fsp
): Promise<string[]> {
  const removed: string[] = []
  let names: string[]
  try {
    names = await fsImpl.readdir(dir)
  } catch {
    return removed
  }
  for (const name of names) {
    if (!/^[a-z0-9-]+\.json\.\d+\.[0-9a-f]+\.tmp$/.test(name)) continue
    try {
      const file = path.join(dir, name)
      if (nowMs - (await fsImpl.stat(file)).mtimeMs < maxAgeMs) continue
      await fsImpl.rm(file, { force: true })
      removed.push(name)
    } catch {
      // Held by something else: try again next start.
    }
  }
  return removed
}

async function renameWithRetry(fsImpl: FsImpl, from: string, to: string): Promise<void> {
  try {
    await fsImpl.rename(from, to)
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code !== 'EPERM' && code !== 'EBUSY') throw error
    // Antivirus or an indexer can hold the target for a moment on Windows.
    await new Promise((resolve) => setTimeout(resolve, 50))
    await fsImpl.rename(from, to)
  }
}

async function writeOnce(dir: string, file: string, text: string, fsImpl: FsImpl): Promise<void> {
  await fsImpl.mkdir(dir, { recursive: true })
  const temp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
  try {
    const handle = await fsImpl.open(temp, 'w')
    try {
      await handle.writeFile(text, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await renameWithRetry(fsImpl, temp, file)
  } catch (error) {
    await fsImpl.rm(temp, { force: true }).catch(() => undefined)
    throw error
  }
}

export async function removeSave(dir: string, name: string, fsImpl: FsImpl = fsp): Promise<void> {
  await fsImpl.rm(filePathFor(dir, name), { force: true })
}
