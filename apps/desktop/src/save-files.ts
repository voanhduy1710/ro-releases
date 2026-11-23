import { randomBytes } from 'node:crypto'
import * as fsp from 'node:fs/promises'
import path from 'node:path'

export type FsImpl = Pick<typeof fsp, 'readFile' | 'writeFile' | 'rename' | 'rm' | 'mkdir' | 'open'>

const NAME = /^[a-z0-9-]+$/

function filePathFor(dir: string, name: string): string {
  if (typeof name !== 'string' || !NAME.test(name)) throw new Error(`invalid save name: ${String(name)}`)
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

// Writes of the same (dir, name) run one after another, in call order.
const tails = new Map<string, Promise<void>>()

export function writeSave(dir: string, name: string, text: string, fsImpl: FsImpl = fsp): Promise<void> {
  let file: string
  try {
    file = filePathFor(dir, name)
  } catch (error) {
    return Promise.reject(error)
  }
  const prev = tails.get(file) ?? Promise.resolve()
  const run = prev.then(() => writeOnce(dir, file, text, fsImpl))
  const tail = run.catch(() => undefined)
  tails.set(file, tail)
  void tail.then(() => {
    if (tails.get(file) === tail) tails.delete(file)
  })
  return run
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
