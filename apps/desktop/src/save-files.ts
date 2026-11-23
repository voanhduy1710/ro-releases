import * as fsp from 'node:fs/promises'
import path from 'node:path'

export type FsImpl = Pick<typeof fsp, 'readFile' | 'writeFile' | 'rename' | 'rm' | 'mkdir'>

const NAME = /^[a-z0-9-]+$/

function filePathFor(dir: string, name: string): string {
  if (typeof name !== 'string' || !NAME.test(name)) throw new Error(`invalid save name: ${String(name)}`)
  return path.join(dir, `${name}.json`)
}

export async function readSave(dir: string, name: string, fsImpl: FsImpl = fsp): Promise<string | null> {
  const file = filePathFor(dir, name)
  try {
    return await fsImpl.readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export async function writeSave(dir: string, name: string, text: string, fsImpl: FsImpl = fsp): Promise<void> {
  const file = filePathFor(dir, name)
  await fsImpl.mkdir(dir, { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  try {
    await fsImpl.writeFile(temp, text, 'utf8')
    await fsImpl.rename(temp, file)
  } catch (error) {
    await fsImpl.rm(temp, { force: true }).catch(() => undefined)
    throw error
  }
}

export async function removeSave(dir: string, name: string, fsImpl: FsImpl = fsp): Promise<void> {
  await fsImpl.rm(filePathFor(dir, name), { force: true })
}
