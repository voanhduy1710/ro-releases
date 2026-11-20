import { join } from 'node:path'
import { GrfArchive, normalizeName } from './grf-archive.ts'

/** Several archives searched in priority order: the first archive that has a file wins. */
export class GrfSet {
  constructor(private readonly archives: readonly GrfArchive[]) {}

  static open(directory: string, archiveNames: readonly string[]): GrfSet {
    return new GrfSet(archiveNames.map((name) => GrfArchive.open(join(directory, name))))
  }

  close(): void {
    for (const archive of this.archives) archive.close()
  }

  /** The archive a read of this name would come from. */
  source(name: string): GrfArchive | undefined {
    return this.archives.find((archive) => archive.has(name))
  }

  has(name: string): boolean {
    return this.source(name) !== undefined
  }

  read(name: string): Buffer {
    const archive = this.source(name)
    if (!archive) throw new Error(`${name} not found in ${this.archives.map((a) => a.path).join(', ')}`)
    return archive.read(name)
  }

  /** Every distinct file name across the archives, as stored by the highest-priority archive that has it. */
  list(): string[] {
    const names = new Map<string, string>()
    for (const archive of this.archives) {
      for (const name of archive.list()) {
        const key = normalizeName(name)
        if (!names.has(key)) names.set(key, name)
      }
    }
    return [...names.values()]
  }
}
